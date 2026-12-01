import type { Category } from '../../domain/entities/Category';
import type { Expense } from '../../domain/entities/Expense';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type {
  CategoryRepository,
  ExpenseRepository,
  PaymentMethodRepository,
} from '../../domain/repositories';
import {
  groupKeyOf,
  percentChange,
  round2,
  summarizeMonth,
  type MonthSummary,
} from '../../domain/services/ExpenseAnalytics';
import type { Period } from '../../domain/value-objects/Period';

export interface DashboardExpenseItem {
  expense: Expense;
  category: Category | null;
  paymentMethod: PaymentMethod | null;
  /** Monto del mismo concepto el mes anterior (null = no existía). */
  previousAmount: number | null;
  /** % vs. mes anterior (null = nuevo / sin base). */
  changePct: number | null;
}

export interface DashboardCategoryGroup {
  category: Category | null;
  total: number;
  previousTotal: number;
  changePct: number | null;
  items: DashboardExpenseItem[];
}

export interface MonthlyDashboard {
  summary: MonthSummary;
  /** Orden cronológico (más reciente primero). */
  items: DashboardExpenseItem[];
  /** Agrupado por categoría (de mayor a menor total). */
  groups: DashboardCategoryGroup[];
}

export class GetMonthlyDashboard {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
    private readonly paymentMethods: PaymentMethodRepository,
  ) {}

  async execute(householdId: string, period: Period): Promise<MonthlyDashboard> {
    const [all, categories, methods] = await Promise.all([
      this.expenses.findByPeriodRange(householdId, period.previous(), period),
      this.categories.findAll(householdId),
      this.paymentMethods.findAll(householdId),
    ]);
    const categoriesById = new Map(categories.map((c) => [c.id, c]));
    const methodsById = new Map(methods.map((m) => [m.id, m]));

    const current = all.filter((e) => e.period.equals(period));
    const previous = all.filter((e) => e.period.equals(period.previous()));

    // Monto del mes anterior por concepto (misma plantilla o mismo texto).
    const previousByConcept = new Map<string, number>();
    for (const e of previous) {
      const { key } = groupKeyOf(e, 'concept', categoriesById);
      previousByConcept.set(key, (previousByConcept.get(key) ?? 0) + e.amount);
    }

    const items: DashboardExpenseItem[] = current
      .map((expense) => {
        const { key } = groupKeyOf(expense, 'concept', categoriesById);
        const prev = previousByConcept.get(key);
        return {
          expense,
          category: categoriesById.get(expense.categoryId) ?? null,
          paymentMethod: expense.paymentMethodId ? methodsById.get(expense.paymentMethodId) ?? null : null,
          previousAmount: prev ?? null,
          changePct: prev === undefined ? null : percentChange(expense.amount, prev),
        };
      })
      .sort(
        (a, b) =>
          b.expense.expenseDate.localeCompare(a.expense.expenseDate) ||
          b.expense.createdAt.localeCompare(a.expense.createdAt),
      );

    const previousByCategory = new Map<string, number>();
    for (const e of previous) {
      previousByCategory.set(e.categoryId, (previousByCategory.get(e.categoryId) ?? 0) + e.amount);
    }
    const groupsMap = new Map<string, DashboardCategoryGroup>();
    for (const item of items) {
      const id = item.expense.categoryId;
      let group = groupsMap.get(id);
      if (!group) {
        const previousTotal = round2(previousByCategory.get(id) ?? 0);
        group = { category: item.category, total: 0, previousTotal, changePct: null, items: [] };
        groupsMap.set(id, group);
      }
      group.total = round2(group.total + item.expense.amount);
      group.items.push(item);
    }
    const groups = [...groupsMap.values()]
      .map((g) => ({ ...g, changePct: percentChange(g.total, g.previousTotal) }))
      .sort((a, b) => b.total - a.total);

    return { summary: summarizeMonth(current, previous, period), items, groups };
  }
}
