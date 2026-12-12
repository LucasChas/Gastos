import type { LocalFile } from '../../domain/entities/Attachment';
import type { Expense, ExpenseDraft } from '../../domain/entities/Expense';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type {
  CategoryRepository,
  ExpenseItemRepository,
  ExpenseRepository,
  PaymentMethodRepository,
} from '../../domain/repositories';
import { CategoryResolver } from '../../domain/services/CategoryResolver';
import { normalizeConcept, round2 } from '../../domain/services/ExpenseAnalytics';
import { Period } from '../../domain/value-objects/Period';
import type {
  ParsedStatement,
  PaymentOption,
  StatementDetail,
  StatementItem,
  StatementReader,
} from '../ports/StatementReader';
import type { IngestExpenses } from './IngestExpenses';
import type { ManageAttachments } from './ManageAttachments';

/** Por qué lo leído se parece a algo ya cargado. */
export type CandidateMatch =
  /** Ya se importó este mismo PDF (misma referencia). */
  | { kind: 'imported'; expense: Expense }
  /** Gasto cargado a mano con el mismo monto (D6). */
  | { kind: 'similar'; expense: Expense }
  /** Gasto fijo pre-cargado (estimado) del mes: se completa en vez de duplicarlo (D8). */
  | { kind: 'estimated'; expense: Expense };

/** Gasto que se va a cargar (una factura o el resumen de la tarjeta). */
export interface ImportCandidate {
  key: string;
  item: StatementItem;
  amount: number;
  categoryId: string;
  selected: boolean;
  match: CandidateMatch | null;
  note: string | null;
}

/** Compra cargada a mano que también figura en el resumen (E3): se propone quitarla. */
export interface CardDuplicate {
  detail: StatementDetail;
  expense: Expense;
}

export interface ImportPreview {
  statement: ParsedStatement;
  candidates: ImportCandidate[];
  /** Sólo resúmenes de tarjeta. */
  duplicates: CardDuplicate[];
}

export interface ImportChoice {
  selected: boolean;
  categoryId: string;
}

/** Cuánto se va a pagar del resumen (E4 B). */
export type CardPayment = { optionId: PaymentOption['id'] } | { optionId: 'custom'; amount: number };

export interface ImportConfirmation {
  choices: Record<string, ImportChoice>;
  payment?: CardPayment;
  /** Gastos cargados a mano que se quitan porque ya están en el resumen (E3). */
  removeExpenseIds?: string[];
}

export interface ImportOutcome {
  created: Expense[];
  updated: Expense[];
  /** Gastos fijos estimados que se completaron con el monto real. */
  completed: Expense[];
  /** Renglones guardados como detalle del resumen. */
  detailCount: number;
  /** Gastos sueltos quitados por estar en el resumen. */
  removed: number;
  attachedTo: Expense | null;
  attachmentError: string | null;
}

const SOURCE = 'pdf_parser' as const;
const ref = (item: StatementItem) => `pdf:${item.externalId}`;
const SIMILAR_DAYS = 3;

/** Pesos a pagar con una opción del resumen: suma los dólares si corresponde. */
export function paymentOptionAmount(statement: ParsedStatement, option: PaymentOption): number {
  const usd = option.plusUsd && statement.totalUsd && statement.usdRate ? statement.totalUsd * statement.usdRate : 0;
  return round2(option.amount + usd);
}

/**
 * Importar una factura o resumen en PDF en dos pasos:
 *  1. `preview`: lee el PDF y propone qué cargar, marcando lo que ya existe.
 *  2. `confirm`: guarda lo elegido. Un resumen de tarjeta es UN gasto por lo que se
 *     paga, con los consumos como detalle.
 * Nunca guarda nada si el PDF no se pudo leer completo.
 */
export class ImportStatement {
  constructor(
    private readonly reader: StatementReader,
    private readonly ingest: IngestExpenses,
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
    private readonly paymentMethods: PaymentMethodRepository,
    private readonly attachments: ManageAttachments,
    private readonly items: ExpenseItemRepository,
  ) {}

  async preview(householdId: string, file: LocalFile): Promise<ImportPreview> {
    const statement = await this.reader.read({ fileUri: file.uri });
    return this.previewParsed(householdId, statement);
  }

  /** Separado de `preview` para poder probarlo sin PDF. */
  async previewParsed(householdId: string, statement: ParsedStatement): Promise<ImportPreview> {
    const [categories, methods] = await Promise.all([
      this.categories.findAll(householdId),
      this.paymentMethods.findAll(householdId),
    ]);
    const dates = [
      ...statement.items.flatMap((i) => [i.periodKey ?? i.date, i.date]),
      ...(statement.details ?? []).flatMap((d) => (d.date ? [d.date] : [])),
    ].map((d) => Period.parse(d));
    const from = dates.reduce((a, b) => (b.key < a.key ? b : a)).addMonths(-6);
    const to = dates.reduce((a, b) => (b.key > a.key ? b : a));
    const existing = (await this.expenses.findByPeriodRange(householdId, from, to)).filter((e) => !e.deletedAt);

    const resolver = new CategoryResolver(categories);
    const active = new Set(categories.map((c) => c.id));
    const claimed = new Set<string>();

    const candidates = statement.items.map((item): ImportCandidate => {
      const amount = round2(Number(item.amount));
      const match = findMatch(item, amount, existing, claimed);
      if (match && match.kind !== 'imported') claimed.add(match.expense.id);
      const categoryId =
        (match && active.has(match.expense.categoryId) ? match.expense.categoryId : null) ??
        learnedCategory(item, existing, active) ??
        resolver.resolve({ categoryHint: item.categoryHint, concept: item.description })?.id ??
        categories[0]?.id ??
        '';
      const selected = !match || match.kind === 'estimated' || match.kind === 'imported';
      return { key: item.externalId, item, amount, categoryId, selected, match, note: noteFor(match) };
    });

    const duplicates =
      statement.kind === 'card_statement'
        ? findCardDuplicates(statement, existing, findCardMethod(statement.issuer, methods))
        : [];
    return { statement, candidates, duplicates };
  }

  async confirm(
    householdId: string,
    preview: ImportPreview,
    { choices, payment, removeExpenseIds = [] }: ImportConfirmation,
    file: LocalFile | null,
  ): Promise<ImportOutcome> {
    const outcome: ImportOutcome = {
      created: [], updated: [], completed: [], detailCount: 0, removed: 0, attachedTo: null, attachmentError: null,
    };
    const { statement } = preview;
    const isCard = statement.kind === 'card_statement';
    const chosen = preview.candidates.filter((c) => choices[c.key]?.selected ?? c.selected);
    const drafts: ExpenseDraft[] = [];

    for (const c of chosen) {
      const categoryId = choices[c.key]?.categoryId ?? c.categoryId;
      const { item } = c;
      const { amount, isEstimated, notes } = isCard
        ? cardAmount(statement, payment)
        : { amount: c.amount, isEstimated: Boolean(item.isEstimated), notes: item.notes ?? null };

      if (c.match?.kind === 'estimated') {
        // D8: el gasto fijo pre-cargado pasa a tener el monto real y deja de ser estimado.
        const current = c.match.expense;
        outcome.completed.push(
          await this.expenses.update(current.id, {
            amount,
            categoryId,
            dueDate: item.dueDate ?? current.dueDate,
            isEstimated,
            notes: [current.notes, notes].filter(Boolean).join(' · ') || null,
            ...(item.status === 'paid' ? { status: 'paid' as const } : {}),
          }),
        );
        continue;
      }
      drafts.push({
        householdId,
        concept: item.description,
        categoryId,
        paymentMethodId: null,
        amount,
        expenseDate: item.date,
        period: item.periodKey ? Period.parse(item.periodKey) : undefined,
        dueDate: item.dueDate ?? null,
        status: item.status ?? 'pending',
        notes,
        sourceType: SOURCE,
        externalReferenceId: ref(item),
        isEstimated,
        rawPayload: item.raw,
      });
    }

    if (drafts.length) {
      const summary = await this.ingest.persist('pdf', drafts, householdId, { onDuplicate: 'update' });
      outcome.created.push(...summary.created);
      // Al reimportar un resumen, las notas dicen la opción de pago elegida ahora.
      for (const updated of summary.updated) {
        const draft = drafts.find((d) => d.externalReferenceId === updated.externalReferenceId);
        outcome.updated.push(
          isCard && draft && draft.notes !== updated.notes ? await this.expenses.update(updated.id, { notes: draft.notes }) : updated,
        );
      }
    }

    const target = outcome.completed[0] ?? outcome.created[0] ?? outcome.updated[0] ?? null;

    if (isCard && target) {
      const saved = await this.items.replaceForExpense(
        householdId,
        target.id,
        (statement.details ?? []).map((d) => ({
          date: d.date, description: d.description, amount: d.amount, usdAmount: d.usdAmount,
          installment: d.installment, group: d.group, notes: d.notes,
        })),
      );
      outcome.detailCount = saved.length;
      // E3: las compras cargadas a mano que ya están en el resumen dejan de contar aparte.
      const allowed = new Set(preview.duplicates.map((d) => d.expense.id));
      for (const id of removeExpenseIds.filter((x) => allowed.has(x))) {
        await this.expenses.softDelete(id);
        outcome.removed++;
      }
    }

    if (file && target) {
      try {
        const already = await this.attachments.list(target.id);
        if (!already.some((a) => a.fileName === file.name && a.sizeBytes === file.size)) {
          await this.attachments.attach(householdId, target.id, file);
        }
        outcome.attachedTo = target;
      } catch (e) {
        outcome.attachmentError = (e as Error).message || 'No se pudo adjuntar el PDF.';
      }
    }
    return outcome;
  }
}

/** Monto y notas del gasto del resumen según lo que se elige pagar (E2 A, E4 B). */
function cardAmount(statement: ParsedStatement, payment: CardPayment | undefined) {
  const options = statement.paymentOptions ?? [];
  const totalText = `Total del resumen ${statement.reference}: ${money(statement.total)}${statement.totalUsd ? ` + u$s ${usd(statement.totalUsd)}` : ''}`;
  const usdNote = statement.totalUsd && statement.usdRate ? `dólares a ${money(statement.usdRate)} (cotización del resumen)` : null;

  if (payment?.optionId === 'custom') {
    return { amount: round2(payment.amount), isEstimated: false, notes: [`Pago elegido: otro monto`, totalText].join(' · ') };
  }
  const option = options.find((o) => o.id === (payment?.optionId ?? 'total')) ?? options[0];
  if (!option) return { amount: round2(statement.total), isEstimated: false, notes: totalText };
  const plusUsd = option.plusUsd && Boolean(statement.totalUsd);
  const notes = [
    option.id === 'total' ? null : `Pago elegido: ${option.label}${option.detail ? ` ${option.detail} en los próximos resúmenes` : ''}`,
    totalText,
    plusUsd ? usdNote : null,
  ].filter(Boolean);
  return { amount: paymentOptionAmount(statement, option), isEstimated: plusUsd, notes: notes.join(' · ') };
}

function findMatch(item: StatementItem, amount: number, existing: Expense[], claimed: Set<string>): CandidateMatch | null {
  const imported = existing.find((e) => e.externalReferenceId === ref(item));
  if (imported) return { kind: 'imported', expense: imported };

  const available = existing.filter((e) => !claimed.has(e.id) && e.sourceType !== SOURCE);
  const period = item.periodKey ?? item.date.slice(0, 7);
  const keywords = item.matchKeywords ?? [];
  if (!keywords.length) return null;

  const sameService = available.filter((e) => e.period.key === period && mentions(e.concept, keywords));
  const estimated = sameService.find((e) => e.isEstimated);
  if (estimated) return { kind: 'estimated', expense: estimated };
  const loaded = sameService.find((e) => Math.abs(e.amount - amount) < 1);
  return loaded ? { kind: 'similar', expense: loaded } : null;
}

/** E3: compras cargadas a mano (con la tarjeta o sin medio) con el mismo monto y fecha cercana. */
function findCardDuplicates(statement: ParsedStatement, existing: Expense[], card: PaymentMethod | null): CardDuplicate[] {
  const claimed = new Set<string>();
  const out: CardDuplicate[] = [];
  for (const detail of statement.details ?? []) {
    if (detail.isCardCharge || !detail.date || detail.usdAmount !== null) continue;
    const hit = existing.find(
      (e) =>
        !claimed.has(e.id) &&
        e.sourceType !== SOURCE &&
        !e.recurringTemplateId &&
        (!card || e.paymentMethodId === card.id || e.paymentMethodId === null) &&
        Math.abs(e.amount - detail.amount) < 0.5 &&
        Math.abs(daysBetween(e.expenseDate, detail.date!)) <= SIMILAR_DAYS,
    );
    if (hit) {
      claimed.add(hit.id);
      out.push({ detail, expense: hit });
    }
  }
  return out;
}

/** Categoría que el hogar ya usó para el mismo concepto o servicio. */
function learnedCategory(item: StatementItem, existing: Expense[], active: Set<string>): string | null {
  const concept = normalizeConcept(item.description);
  const keywords = item.matchKeywords ?? [];
  const sorted = [...existing].sort((a, b) => (a.expenseDate < b.expenseDate ? 1 : -1));
  const hit = sorted.find(
    (e) =>
      active.has(e.categoryId) &&
      (normalizeConcept(e.concept) === concept || (keywords.length > 0 && mentions(e.concept, keywords))),
  );
  return hit?.categoryId ?? null;
}

function noteFor(match: CandidateMatch | null): string | null {
  if (!match) return null;
  if (match.kind === 'imported') return 'Ya importado antes: se actualiza con este PDF.';
  if (match.kind === 'estimated') return `Completa el gasto fijo "${match.expense.concept}" del mes (era estimado).`;
  return `Parece ya cargado: "${match.expense.concept}" del ${formatDay(match.expense.expenseDate)}.`;
}

function findCardMethod(issuer: string, methods: PaymentMethod[]): PaymentMethod | null {
  const cards = methods.filter((m) => m.isActive && m.type === 'credit_card');
  return cards.find((m) => normalizeConcept(`${m.name} ${m.issuer ?? ''}`).includes(issuer)) ?? null;
}

const mentions = (concept: string, keywords: string[]) => {
  const text = normalizeConcept(concept);
  return keywords.some((k) => text.includes(k));
};

function daysBetween(a: string, b: string): number {
  return (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

const formatDay = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

function money(value: number): string {
  const [int, dec] = value.toFixed(2).split('.');
  return `$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
}

const usd = (value: number) => value.toFixed(2).replace('.', ',');
