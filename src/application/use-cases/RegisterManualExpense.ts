import type { ManualExpenseInput } from '../dto/ManualExpenseInput';
import type { Expense } from '../../domain/entities/Expense';
import type { ExpenseRepository, RecurringTemplateRepository } from '../../domain/repositories';
import type { IngestExpenses } from './IngestExpenses';

export interface RegisterManualExpenseInput extends ManualExpenseInput {
  householdId: string;
  /** Marcar como "Recurrente mensual": crea (o reutiliza) una plantilla. */
  makeRecurring?: boolean;
  dueDay?: number | null;
}

/**
 * Alta desde el formulario. Pasa por el pipeline de ingesta con el adaptador
 * 'manual' y, si corresponde, crea la plantilla de gasto fijo vinculada.
 */
export class RegisterManualExpense {
  constructor(
    private readonly ingest: IngestExpenses,
    private readonly templates: RecurringTemplateRepository,
    private readonly expenses: ExpenseRepository,
  ) {}

  async execute({ householdId, makeRecurring, dueDay, ...form }: RegisterManualExpenseInput): Promise<Expense> {
    const { created } = await this.ingest.execute<ManualExpenseInput>('manual', form, { householdId });
    const expense = created[0];
    if (!expense) throw new Error('No se pudo registrar el gasto');
    if (!makeRecurring) return expense;

    const existing = await this.templates.findByConcept(householdId, expense.concept);
    const template =
      existing ??
      (await this.templates.create({
        householdId,
        concept: expense.concept,
        categoryId: expense.categoryId,
        paymentMethodId: expense.paymentMethodId,
        estimatedAmount: expense.amount,
        useLastAmount: true,
        dueDay: dueDay ?? null,
        startPeriod: expense.period.next(),
        notes: expense.notes,
      }));

    // Vincula este gasto a la plantilla para que la comparativa lo agrupe.
    return this.expenses.update(expense.id, { recurringTemplateId: template.id });
  }
}
