import { budgetKey, type Budget } from '../entities/Budget';
import type { Category } from '../entities/Category';
import type { Expense } from '../entities/Expense';
import type { Period } from '../value-objects/Period';
import { round2 } from './ExpenseAnalytics';

export type BudgetLevel = 'ok' | 'warn' | 'over';
export const WARN_PCT = 80;

export interface BudgetLine {
  key: string;
  /** null = total del mes. */
  category: Category | null;
  limit: number;
  spent: number;
  /** Porcentaje usado (0–∞), redondeado. */
  pct: number;
  level: BudgetLevel;
}

/** Monto vigente de cada presupuesto en un mes: el cambio más reciente que no lo supera. */
export function effectiveBudgets(budgets: Budget[], period: Period): Map<string, number> {
  const latest = new Map<string, Budget>();
  for (const b of budgets) {
    if (b.validFrom.compare(period) > 0) continue;
    const key = budgetKey(b.categoryId);
    const current = latest.get(key);
    if (!current || b.validFrom.compare(current.validFrom) > 0) latest.set(key, b);
  }
  const out = new Map<string, number>();
  for (const [key, b] of latest) if (b.amount !== null) out.set(key, b.amount);
  return out;
}

/** Categoría principal de un gasto (las subcategorías suman en su madre). */
export function rootCategoryId(categoryId: string, byId: Map<string, Category>): string {
  const c = byId.get(categoryId);
  return c?.parentId ?? categoryId;
}

export const levelOf = (pct: number): BudgetLevel => (pct >= 100 ? 'over' : pct >= WARN_PCT ? 'warn' : 'ok');

/**
 * Estado de los presupuestos del mes. Cuenta todo lo del mes, pagado o pendiente,
 * incluidos los fijos estimados (P3 A). Orden: total primero, después de mayor a menor uso.
 */
export function budgetLines(
  budgets: Budget[],
  expenses: Expense[],
  categories: Category[],
  period: Period,
): BudgetLine[] {
  const limits = effectiveBudgets(budgets, period);
  if (!limits.size) return [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  const spentByRoot = new Map<string, number>();
  let total = 0;
  for (const e of expenses) {
    if (e.deletedAt || !e.period.equals(period)) continue;
    const root = rootCategoryId(e.categoryId, byId);
    spentByRoot.set(root, (spentByRoot.get(root) ?? 0) + e.amount);
    total += e.amount;
  }
  const lines: BudgetLine[] = [];
  for (const [key, limit] of limits) {
    const spent = round2(key === '' ? total : (spentByRoot.get(key) ?? 0));
    const pct = Math.round((spent / limit) * 100);
    lines.push({ key, category: key === '' ? null : (byId.get(key) ?? null), limit, spent, pct, level: levelOf(pct) });
  }
  return lines.sort((a, b) => (a.key === '' ? -1 : b.key === '' ? 1 : b.pct - a.pct));
}

/** Umbrales (80 y/o 100) alcanzados por una línea. */
export function reachedThresholds(line: BudgetLine): (80 | 100)[] {
  return line.pct >= 100 ? [80, 100] : line.pct >= WARN_PCT ? [80] : [];
}

/**
 * Sugerencia al crear un presupuesto: promedio de los últimos 3 meses cerrados
 * (los que tengan gastos), redondeado a miles hacia arriba.
 */
export function suggestedBudget(key: string, expenses: Expense[], categories: Category[], period: Period): number | null {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const months = [period.addMonths(-3), period.addMonths(-2), period.addMonths(-1)];
  const totals = months.map((m) =>
    expenses
      .filter((e) => !e.deletedAt && e.period.equals(m) && (key === '' || rootCategoryId(e.categoryId, byId) === key))
      .reduce((sum, e) => sum + e.amount, 0),
  );
  const used = totals.filter((t) => t > 0);
  if (!used.length) return null;
  const avg = used.reduce((a, b) => a + b, 0) / used.length;
  return Math.ceil(avg / 1000) * 1000;
}
