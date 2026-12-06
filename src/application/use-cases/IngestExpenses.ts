import type { Expense, ExpenseDraft } from '../../domain/entities/Expense';
import { ValidationError } from '../../domain/errors';
import type {
  CategoryRepository,
  ExpenseRepository,
  PersistableExpenseDraft,
} from '../../domain/repositories';
import { CategoryResolver } from '../../domain/services/CategoryResolver';
import { round2 } from '../../domain/services/ExpenseAnalytics';
import { Period } from '../../domain/value-objects/Period';
import type { AdapterRegistry } from '../ingestion/AdapterRegistry';
import type { IngestionContext, IngestionWarning } from '../ports/ExpenseIngestionAdapter';

export interface IngestionSummary {
  adapterId: string;
  created: Expense[];
  updated: Expense[];
  skipped: number;
  warnings: IngestionWarning[];
}

export interface IngestOptions {
  /**
   * Qué hacer si ya existe un gasto con el mismo externalReferenceId:
   *  - 'update': el origen manda (ej. un resumen re-emitido corrige el monto).
   *  - 'ignore': respetar lo que ya cargó el usuario (ej. plantillas recurrentes).
   */
  onDuplicate?: 'update' | 'ignore';
}

/**
 * Caso de uso ÚNICO de alta de gastos, sea cual sea el origen.
 * Orquesta: adaptador → validación → normalización de dominio → persistencia.
 */
export class IngestExpenses {
  constructor(
    private readonly registry: AdapterRegistry,
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async execute<TInput>(
    adapterId: string,
    input: TInput,
    context: IngestionContext,
    { onDuplicate = 'update' }: IngestOptions = {},
  ): Promise<IngestionSummary> {
    const adapter = this.registry.get<TInput>(adapterId);

    const validation = adapter.validate(input);
    if (!validation.ok) throw new ValidationError(validation.errors);

    const { drafts, warnings } = await adapter.extract(input, context);
    return this.persist(adapterId, drafts, context.householdId, { onDuplicate, warnings });
  }

  /**
   * Valida, normaliza y guarda borradores ya extraídos (también lo usa la
   * importación de PDF, que deja revisar los ítems antes de guardarlos).
   */
  async persist(
    adapterId: string,
    drafts: ExpenseDraft[],
    householdId: string,
    { onDuplicate = 'update', warnings = [] }: IngestOptions & { warnings?: IngestionWarning[] } = {},
  ): Promise<IngestionSummary> {
    const resolver = new CategoryResolver(await this.categories.findAll(householdId));

    const summary: IngestionSummary = {
      adapterId,
      created: [],
      updated: [],
      skipped: 0,
      warnings: [...warnings],
    };

    for (const [index, draft] of drafts.entries()) {
      const issues = validateDraft(draft);
      if (issues) {
        summary.skipped++;
        summary.warnings.push({ code: 'invalid_draft', message: issues, draftIndex: index });
        continue;
      }

      const category = resolver.resolve(draft);
      if (!category) {
        summary.skipped++;
        summary.warnings.push({ code: 'no_category', message: 'No hay categorías disponibles', draftIndex: index });
        continue;
      }

      const persistable: PersistableExpenseDraft = {
        ...draft,
        householdId,
        concept: draft.concept.trim(),
        amount: round2(draft.amount),
        categoryId: category.id,
        period: draft.period ?? Period.parse(draft.expenseDate),
      };

      if (persistable.externalReferenceId) {
        const outcome = await this.expenses.upsertByExternalReference(
          { ...persistable, externalReferenceId: persistable.externalReferenceId },
          onDuplicate,
        );
        if (outcome.status === 'created') summary.created.push(outcome.expense);
        else if (outcome.status === 'updated') summary.updated.push(outcome.expense);
        else summary.skipped++;
      } else {
        summary.created.push(await this.expenses.create(persistable));
      }
    }

    return summary;
  }
}

function validateDraft(draft: ExpenseDraft): string | null {
  if (!draft.concept?.trim()) return 'Concepto vacío';
  if (!Number.isFinite(draft.amount) || draft.amount < 0) return `Monto inválido: ${draft.amount}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.expenseDate)) return `Fecha inválida: ${draft.expenseDate}`;
  return null;
}
