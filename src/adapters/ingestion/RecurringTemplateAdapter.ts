import type {
  AdapterDescriptor,
  AdapterValidationResult,
  ExpenseIngestionAdapter,
  IngestionContext,
  IngestionResult,
} from '../../application/ports/ExpenseIngestionAdapter';
import type { RecurringTemplateInput } from '../../application/dto/RecurringTemplateInput';
import type { ExpenseDraft } from '../../domain/entities/Expense';
import { isTemplateActiveIn } from '../../domain/entities/RecurringTemplate';
import type { ExpenseRepository, RecurringTemplateRepository } from '../../domain/repositories';
import type { Period } from '../../domain/value-objects/Period';

export type { RecurringTemplateInput };

/** Referencia externa determinística: hace la generación idempotente entre dispositivos. */
export const recurringReference = (templateId: string, period: Period) => `tpl:${templateId}:${period.key}`;

/**
 * Las plantillas de gastos fijos son, conceptualmente, otro "origen" de gastos:
 * al abrir un mes nuevo se pre-cargan Luz, Agua, Internet... con el último
 * monto real (o el estimado), en estado Pendiente, listos para completar.
 */
export class RecurringTemplateAdapter implements ExpenseIngestionAdapter<RecurringTemplateInput> {
  readonly descriptor: AdapterDescriptor = {
    id: 'recurring',
    sourceType: 'recurring',
    displayName: 'Gastos fijos del mes',
    mode: 'automated',
    capabilities: {
      requiresCredentials: false,
      requiresFile: false,
      supportsPeriodSelection: true,
      runsServerSide: false,
    },
  };

  constructor(
    private readonly templates: RecurringTemplateRepository,
    private readonly expenses: ExpenseRepository,
  ) {}

  validate(input: RecurringTemplateInput): AdapterValidationResult {
    return input?.period ? { ok: true } : { ok: false, errors: { period: 'Falta el período' } };
  }

  async extract({ period }: RecurringTemplateInput, context: IngestionContext): Promise<IngestionResult> {
    const templates = (await this.templates.findActive(context.householdId)).filter((t) =>
      isTemplateActiveIn(t, period),
    );
    if (templates.length === 0) return { drafts: [], warnings: [] };

    // Últimos 12 meses (+ el actual) para encontrar el último monto real de
    // cada plantilla y no duplicar las que ya tienen gasto en el período.
    const history = await this.expenses.findByPeriodRange(context.householdId, period.addMonths(-12), period);
    const alreadyLoaded = new Set(
      history.filter((e) => e.period.equals(period) && e.recurringTemplateId).map((e) => e.recurringTemplateId),
    );

    const drafts: ExpenseDraft[] = templates.filter((t) => !alreadyLoaded.has(t.id)).map((t) => {
      const lastReal = history
        .filter((e) => e.recurringTemplateId === t.id && !e.isEstimated && e.period.compare(period) < 0)
        .sort((a, b) => b.period.compare(a.period))[0];
      const amount = t.useLastAmount && lastReal ? lastReal.amount : t.estimatedAmount;
      const lastDay = Number(period.lastDayISO().slice(-2));
      return {
        householdId: context.householdId,
        concept: t.concept,
        categoryId: t.categoryId,
        paymentMethodId: t.paymentMethodId,
        recurringTemplateId: t.id,
        amount,
        expenseDate: period.toISODate(),
        period,
        dueDate: t.dueDay ? `${period.key}-${String(Math.min(t.dueDay, lastDay)).padStart(2, '0')}` : null,
        status: 'pending',
        notes: t.notes,
        sourceType: 'recurring',
        externalReferenceId: recurringReference(t.id, period),
        isEstimated: true,
      };
    });

    return { drafts, warnings: [] };
  }
}
