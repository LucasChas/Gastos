import type { Category } from '../../domain/entities/Category';
import type { Expense } from '../../domain/entities/Expense';
import type { CategoryRepository, ExpenseRepository } from '../../domain/repositories';
import { dueStatus, toLocalISO, type DueStatus } from '../../domain/services/DueReminders';

export interface UpcomingDue {
  expense: Expense;
  category: Category | null;
  status: DueStatus;
  /** Días hasta el vencimiento (negativo = vencido). */
  days: number;
}

/**
 * Gastos pendientes con vencimiento: los vencidos de los últimos `pastDays`
 * días y los que vencen en los próximos `aheadDays`. Independiente del mes
 * seleccionado: un resumen de tarjeta de este mes puede vencer el próximo.
 */
export class GetUpcomingDues {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async execute(householdId: string, today: Date, { aheadDays = 60, pastDays = 60 } = {}): Promise<UpcomingDue[]> {
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - pastDays);
    const to = new Date(today.getFullYear(), today.getMonth(), today.getDate() + aheadDays);
    const [rows, categories] = await Promise.all([
      this.expenses.findPendingWithDueDate(householdId, toLocalISO(from), toLocalISO(to)),
      this.categories.findAll(householdId),
    ]);
    const byId = new Map(categories.map((c) => [c.id, c]));
    return rows
      .map((expense) => ({ expense, category: byId.get(expense.categoryId) ?? null, ...dueStatus(expense.dueDate!, today) }))
      .sort((a, b) => a.days - b.days);
  }
}
