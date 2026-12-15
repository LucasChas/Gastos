import { budgetKey } from '../../domain/entities/Budget';
import type { Category } from '../../domain/entities/Category';
import type { BudgetRepository, CategoryRepository, ExpenseRepository } from '../../domain/repositories';
import {
  budgetLines,
  effectiveBudgets,
  reachedThresholds,
  rootCategoryId,
  suggestedBudget,
  type BudgetLine,
} from '../../domain/services/Budgets';
import { round2 } from '../../domain/services/ExpenseAnalytics';
import type { Period } from '../../domain/value-objects/Period';

/** Fila de la pantalla de presupuestos: el total del mes y cada categoría principal. */
export interface BudgetSetting {
  key: string;
  categoryId: string | null;
  category: Category | null;
  /** Vigente este mes (null = sin presupuesto). */
  amount: number | null;
  /** Gastado este mes (para comparar al editar). */
  spent: number;
  /** Promedio de los últimos 3 meses, redondeado (null = sin historia). */
  suggestion: number | null;
}

export interface BudgetAlert {
  line: BudgetLine;
  threshold: 80 | 100;
}

export class ManageBudgets {
  constructor(
    private readonly budgets: BudgetRepository,
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
  ) {}

  /** Barras del Resumen: sólo los presupuestos vigentes en el mes. */
  async lines(householdId: string, period: Period): Promise<BudgetLine[]> {
    const [budgets, expenses, categories] = await Promise.all([
      this.budgets.findAll(householdId),
      this.expenses.findByPeriodRange(householdId, period, period),
      this.categories.findAll(householdId, { includeArchived: true }),
    ]);
    return budgetLines(budgets, expenses, categories, period);
  }

  /** Pantalla de Ajustes → Presupuestos. */
  async settings(householdId: string, period: Period): Promise<BudgetSetting[]> {
    const [budgets, expenses, categories] = await Promise.all([
      this.budgets.findAll(householdId),
      this.expenses.findByPeriodRange(householdId, period.addMonths(-3), period),
      this.categories.findAll(householdId),
    ]);
    const limits = effectiveBudgets(budgets, period);
    const byId = new Map(categories.map((c) => [c.id, c]));
    const thisMonth = expenses.filter((e) => !e.deletedAt && e.period.equals(period));
    const spentOf = (key: string) =>
      round2(thisMonth.filter((e) => key === '' || rootCategoryId(e.categoryId, byId) === key).reduce((sum, e) => sum + e.amount, 0));
    const roots = categories.filter((c) => !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder);
    return [null, ...roots].map((category) => {
      const key = budgetKey(category?.id ?? null);
      return {
        key,
        categoryId: category?.id ?? null,
        category,
        amount: limits.get(key) ?? null,
        spent: spentOf(key),
        suggestion: suggestedBudget(key, expenses, categories, period),
      };
    });
  }

  /** Fija o quita (amount null) un presupuesto desde ese mes en adelante. */
  async set(householdId: string, categoryId: string | null, amount: number | null, from: Period): Promise<void> {
    if (amount !== null && !(amount > 0)) throw new Error('El presupuesto tiene que ser mayor a cero.');
    await this.budgets.set(householdId, categoryId, amount === null ? null : Math.round(amount * 100) / 100, from);
  }

  /**
   * Después de cargar o cambiar un gasto: avisos nuevos del mes (80 % o 100 %).
   * Cada uno se devuelve una sola vez por mes para todo el hogar.
   */
  async newAlerts(householdId: string, period: Period): Promise<BudgetAlert[]> {
    const out: BudgetAlert[] = [];
    for (const line of await this.lines(householdId, period)) {
      // Del umbral más alto al más bajo: al pasar de golpe al 100 % se avisa sólo eso.
      const reached = reachedThresholds(line).reverse();
      for (const threshold of reached) {
        if (await this.budgets.claimAlert(householdId, line.key, period, threshold)) {
          if (!out.some((a) => a.line.key === line.key)) out.push({ line, threshold });
        }
      }
    }
    return out;
  }
}

/** Texto del aviso: "Supermercado llegó al 86 % del presupuesto de diciembre". */
export function alertText({ line, threshold }: BudgetAlert, monthLabel: string): { title: string; body: string } {
  const name = line.category?.name ?? 'El total del mes';
  return threshold === 100
    ? { title: `${name}: presupuesto superado`, body: `Va ${line.pct} % del presupuesto de ${monthLabel}.` }
    : { title: `${name}: ${line.pct} % del presupuesto`, body: `Llegó al ${line.pct} % de lo previsto para ${monthLabel}.` };
}
