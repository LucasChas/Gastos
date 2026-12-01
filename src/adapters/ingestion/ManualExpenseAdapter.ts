import type {
  AdapterDescriptor,
  AdapterValidationResult,
  ExpenseIngestionAdapter,
  IngestionContext,
  IngestionResult,
} from '../../application/ports/ExpenseIngestionAdapter';
import type { ManualExpenseInput } from '../../application/dto/ManualExpenseInput';
import { Period } from '../../domain/value-objects/Period';
import { parseAmount } from '../../domain/value-objects/parseAmount';

export type { ManualExpenseInput };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Adaptador inicial (MVP): traduce la carga manual al `ExpenseDraft` común.
 * No tiene I/O; existe para que el formulario use exactamente el mismo
 * pipeline que usarán los conectores automáticos.
 */
export class ManualExpenseAdapter implements ExpenseIngestionAdapter<ManualExpenseInput> {
  readonly descriptor: AdapterDescriptor = {
    id: 'manual',
    sourceType: 'manual',
    displayName: 'Carga manual',
    mode: 'interactive',
    capabilities: {
      requiresCredentials: false,
      requiresFile: false,
      supportsPeriodSelection: true,
      runsServerSide: false,
    },
  };

  validate(input: ManualExpenseInput): AdapterValidationResult {
    const errors: Record<string, string> = {};
    const amount = parseAmount(input.amount);

    if (!input.concept?.trim()) errors.concept = 'Ingresá un concepto';
    else if (input.concept.trim().length > 120) errors.concept = 'Máximo 120 caracteres';

    if (amount === null) errors.amount = 'Ingresá un monto válido';
    else if (amount < 0) errors.amount = 'El monto no puede ser negativo';

    if (!ISO_DATE.test(input.expenseDate) || Number.isNaN(Date.parse(input.expenseDate))) {
      errors.expenseDate = 'Fecha inválida';
    }
    if (!input.categoryId) errors.categoryId = 'Elegí una categoría';
    if (input.status !== 'pending' && input.status !== 'paid') errors.status = 'Estado inválido';
    if (input.periodKey && !/^\d{4}-\d{2}$/.test(input.periodKey)) errors.periodKey = 'Período inválido';
    if (input.dueDate && !ISO_DATE.test(input.dueDate)) errors.dueDate = 'Vencimiento inválido';

    return Object.keys(errors).length === 0 ? { ok: true } : { ok: false, errors };
  }

  async extract(input: ManualExpenseInput, context: IngestionContext): Promise<IngestionResult> {
    return {
      drafts: [
        {
          householdId: context.householdId,
          concept: input.concept.trim(),
          categoryId: input.categoryId,
          paymentMethodId: input.paymentMethodId ?? null,
          amount: parseAmount(input.amount) ?? 0,
          expenseDate: input.expenseDate,
          period: input.periodKey ? Period.parse(input.periodKey) : Period.parse(input.expenseDate),
          dueDate: input.dueDate ?? null,
          status: input.status,
          notes: input.notes?.trim() || null,
          sourceType: 'manual',
          externalReferenceId: null,
          isEstimated: false,
        },
      ],
      warnings: [],
    };
  }
}
