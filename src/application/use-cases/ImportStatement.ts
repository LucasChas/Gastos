import type { ParsedStatement, StatementItem, StatementReader } from '../ports/StatementReader';
import type { LocalFile } from '../../domain/entities/Attachment';
import type { Expense, ExpenseDraft } from '../../domain/entities/Expense';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { CategoryRepository, ExpenseRepository, PaymentMethodRepository } from '../../domain/repositories';
import { CategoryResolver } from '../../domain/services/CategoryResolver';
import { normalizeConcept, round2 } from '../../domain/services/ExpenseAnalytics';
import { Period } from '../../domain/value-objects/Period';
import type { IngestExpenses } from './IngestExpenses';
import type { ManageAttachments } from './ManageAttachments';

/** Por qué un ítem del PDF se parece a algo ya cargado. */
export type CandidateMatch =
  /** Ya se importó este mismo ítem (misma referencia). */
  | { kind: 'imported'; expense: Expense }
  /** Gasto cargado a mano con el mismo monto y fecha cercana (D6). */
  | { kind: 'similar'; expense: Expense }
  /** Gasto fijo pre-cargado (estimado) del mes: se completa en vez de duplicarlo (D8). */
  | { kind: 'estimated'; expense: Expense };

export interface ImportCandidate {
  /** Referencia del ítem en el PDF; sirve de clave en la pantalla. */
  key: string;
  item: StatementItem;
  amount: number;
  categoryId: string;
  /** Tildado por defecto. */
  selected: boolean;
  match: CandidateMatch | null;
  /** Explicación para mostrar si arranca destildado. */
  note: string | null;
}

export interface ImportPreview {
  statement: ParsedStatement;
  candidates: ImportCandidate[];
  /** Medio de pago de la tarjeta del resumen (si el hogar lo tiene cargado). */
  cardMethod: PaymentMethod | null;
}

export interface ImportChoice {
  selected: boolean;
  categoryId: string;
}

export interface ImportOutcome {
  created: Expense[];
  updated: Expense[];
  /** Gastos fijos estimados que se completaron con el monto real. */
  completed: Expense[];
  /** Gasto al que se adjuntó el PDF (facturas). */
  attachedTo: Expense | null;
  attachmentError: string | null;
}

const SOURCE = 'pdf_parser' as const;
const ref = (item: StatementItem) => `pdf:${item.externalId}`;
const SIMILAR_DAYS = 3;

/**
 * Importar una factura o resumen en PDF en dos pasos:
 *  1. `preview`: lee el PDF y propone qué cargar, marcando lo que ya existe.
 *  2. `confirm`: guarda lo que el usuario dejó tildado, con la categoría elegida.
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
    const periods = statement.items.flatMap((i) => [Period.parse(i.periodKey ?? i.date), Period.parse(i.date)]);
    const from = periods.reduce((a, b) => (b.key < a.key ? b : a)).addMonths(-6);
    const to = periods.reduce((a, b) => (b.key > a.key ? b : a));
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
      const selected = !item.skipReason && (!match || match.kind === 'estimated');
      return { key: item.externalId, item, amount, categoryId, selected, match, note: noteFor(item, match) };
    });

    return { statement, candidates, cardMethod: statement.kind === 'card_statement' ? findCardMethod(statement.issuer, methods) : null };
  }

  async confirm(
    householdId: string,
    preview: ImportPreview,
    choices: Record<string, ImportChoice>,
    file: LocalFile | null,
  ): Promise<ImportOutcome> {
    const outcome: ImportOutcome = { created: [], updated: [], completed: [], attachedTo: null, attachmentError: null };
    const chosen = preview.candidates.filter((c) => choices[c.key]?.selected ?? c.selected);
    const drafts: ExpenseDraft[] = [];

    for (const c of chosen) {
      const categoryId = choices[c.key]?.categoryId ?? c.categoryId;
      const { item } = c;
      if (c.match?.kind === 'estimated') {
        // D8: el gasto fijo pre-cargado pasa a tener el monto real y deja de ser estimado.
        const current = c.match.expense;
        outcome.completed.push(
          await this.expenses.update(current.id, {
            amount: c.amount,
            categoryId,
            dueDate: item.dueDate ?? current.dueDate,
            isEstimated: Boolean(item.isEstimated),
            notes: [current.notes, item.notes].filter(Boolean).join(' · ') || null,
            ...(item.status === 'paid' ? { status: 'paid' as const } : {}),
          }),
        );
        continue;
      }
      drafts.push({
        householdId,
        concept: item.description,
        categoryId,
        paymentMethodId: item.paidWithCard ? (preview.cardMethod?.id ?? null) : null,
        amount: c.amount,
        expenseDate: item.date,
        period: item.periodKey ? Period.parse(item.periodKey) : undefined,
        dueDate: item.dueDate ?? null,
        status: item.status ?? 'pending',
        notes: item.notes ?? null,
        sourceType: SOURCE,
        externalReferenceId: ref(item),
        isEstimated: Boolean(item.isEstimated),
        rawPayload: item.raw,
      });
    }

    if (drafts.length) {
      const summary = await this.ingest.persist('pdf', drafts, householdId, { onDuplicate: 'update' });
      outcome.created.push(...summary.created);
      outcome.updated.push(...summary.updated);
    }

    // El PDF de una factura queda como comprobante del gasto (D8). En los resúmenes
    // de tarjeta no se adjunta: serían decenas de copias del mismo archivo.
    const target = preview.statement.kind === 'bill' ? (outcome.completed[0] ?? outcome.created[0] ?? outcome.updated[0]) : null;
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

function findMatch(item: StatementItem, amount: number, existing: Expense[], claimed: Set<string>): CandidateMatch | null {
  const imported = existing.find((e) => e.externalReferenceId === ref(item));
  if (imported) return { kind: 'imported', expense: imported };

  const available = existing.filter((e) => !claimed.has(e.id) && e.sourceType !== SOURCE);
  const period = item.periodKey ?? item.date.slice(0, 7);
  const keywords = item.matchKeywords ?? [];

  if (keywords.length) {
    const sameService = available.filter((e) => e.period.key === period && mentions(e.concept, keywords));
    const estimated = sameService.find((e) => e.isEstimated);
    if (estimated) return { kind: 'estimated', expense: estimated };
    const loaded = sameService.find((e) => Math.abs(e.amount - amount) < 1);
    if (loaded) return { kind: 'similar', expense: loaded };
    return null;
  }

  // Consumos: mismo monto y fecha cercana (D6).
  const similar = available.find(
    (e) => Math.abs(e.amount - amount) < 0.5 && Math.abs(daysBetween(e.expenseDate, item.date)) <= SIMILAR_DAYS,
  );
  return similar ? { kind: 'similar', expense: similar } : null;
}

/** Categoría que el hogar ya usó para el mismo concepto (ej. "ALMACOR" → Supermercado). */
function learnedCategory(item: StatementItem, existing: Expense[], active: Set<string>): string | null {
  const concept = normalizeConcept(stripInstallment(item.description));
  const keywords = item.matchKeywords ?? [];
  const sorted = [...existing].sort((a, b) => (a.expenseDate < b.expenseDate ? 1 : -1));
  const hit = sorted.find(
    (e) =>
      active.has(e.categoryId) &&
      (normalizeConcept(stripInstallment(e.concept)) === concept || (keywords.length > 0 && mentions(e.concept, keywords))),
  );
  return hit?.categoryId ?? null;
}

function noteFor(item: StatementItem, match: CandidateMatch | null): string | null {
  if (item.skipReason) return item.skipReason;
  if (!match) return null;
  if (match.kind === 'imported') return 'Ya importado antes. Si lo tildás, se actualiza.';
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

const stripInstallment = (concept: string) => concept.replace(/\s*\(cuota \d+\/\d+\)$/i, '');

function daysBetween(a: string, b: string): number {
  return (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

const formatDay = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');
