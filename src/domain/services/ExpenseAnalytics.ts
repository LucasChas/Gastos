/**
 * Lógica de negocio pura (sin I/O) para el análisis de gastos.
 * Todo lo que se muestra en Dashboard y Estadísticas sale de acá, lo que la
 * hace 100% testeable y agnóstica del origen de los datos.
 */
import { rootCategoryOf, type Category } from '../entities/Category';
import type { Expense } from '../entities/Expense';
import { Period } from '../value-objects/Period';

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Variación porcentual. Devuelve null cuando no hay base de comparación
 * (mes anterior en 0): la UI lo muestra como "Nuevo".
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return round2(((current - previous) / previous) * 100);
}

// ---------------------------------------------------------------------------
// Resumen mensual
// ---------------------------------------------------------------------------
export interface MonthSummary {
  period: Period;
  total: number;
  paid: number;
  pending: number;
  count: number;
  pendingCount: number;
  previousTotal: number;
  /** % vs. mes anterior (null = sin datos previos). */
  totalChangePct: number | null;
}

export function summarizeMonth(
  current: readonly Expense[],
  previous: readonly Expense[],
  period: Period,
): MonthSummary {
  let total = 0;
  let paid = 0;
  let pendingCount = 0;
  for (const e of current) {
    total += e.amount;
    if (e.status === 'paid') paid += e.amount;
    else pendingCount++;
  }
  const previousTotal = sum(previous);
  return {
    period,
    total: round2(total),
    paid: round2(paid),
    pending: round2(total - paid),
    count: current.length,
    pendingCount,
    previousTotal,
    totalChangePct: percentChange(total, previousTotal),
  };
}

// ---------------------------------------------------------------------------
// Comparativa rubro por rubro
// ---------------------------------------------------------------------------
export type ComparisonGrouping = 'concept' | 'category' | 'rootCategory';

export interface ComparisonRow {
  key: string;
  label: string;
  categoryId: string | null;
  current: number;
  previous: number;
  /** Promedio de los 3 meses anteriores al actual (con datos). */
  avg3: number;
  /** Promedio de los 6 meses anteriores al actual (con datos). */
  avg6: number;
  diffAmount: number;
  /** null = no existía el mes anterior */
  diffPct: number | null;
  diffVsAvg3Pct: number | null;
}

export interface ComparisonOptions {
  grouping: ComparisonGrouping;
  categories: readonly Category[];
}

/** Clave de agrupación de un gasto según el modo de comparación. */
export function groupKeyOf(
  expense: Expense,
  grouping: ComparisonGrouping,
  categoriesById: ReadonlyMap<string, Category>,
): { key: string; label: string; categoryId: string | null } {
  const category = categoriesById.get(expense.categoryId);
  switch (grouping) {
    case 'concept': {
      // Las instancias de una misma plantilla siempre comparan juntas aunque
      // el usuario edite el texto del concepto.
      const key = expense.recurringTemplateId
        ? `tpl:${expense.recurringTemplateId}`
        : `txt:${normalizeConcept(expense.concept)}`;
      return { key, label: expense.concept.trim(), categoryId: expense.categoryId };
    }
    case 'category':
      return {
        key: expense.categoryId,
        label: category?.name ?? 'Sin categoría',
        categoryId: expense.categoryId,
      };
    case 'rootCategory': {
      const root = category ? rootCategoryOf(category, categoriesById) : undefined;
      return {
        key: root?.id ?? expense.categoryId,
        label: root?.name ?? 'Sin categoría',
        categoryId: root?.id ?? expense.categoryId,
      };
    }
  }
}

export function normalizeConcept(concept: string): string {
  return concept
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Construye la tabla comparativa del `period` contra el mes anterior y los
 * promedios de 3 y 6 meses. `history` debe contener al menos los 6 meses
 * previos y el período actual.
 */
export function buildComparison(
  history: readonly Expense[],
  period: Period,
  options: ComparisonOptions,
): ComparisonRow[] {
  const categoriesById = new Map(options.categories.map((c) => [c.id, c]));
  const prevPeriod = period.previous();
  const window6 = period.precedingPeriods(6);
  const window3 = window6.slice(3);

  // Para no "diluir" promedios con meses previos a empezar a usar la app,
  // sólo se promedian meses en los que hay algún gasto registrado.
  const periodsWithData = new Set(history.map((e) => e.period.key));
  const active3 = window3.filter((p) => periodsWithData.has(p.key));
  const active6 = window6.filter((p) => periodsWithData.has(p.key));

  interface Acc {
    label: string;
    categoryId: string | null;
    labelPeriod: Period;
    byPeriod: Map<string, number>;
  }
  const groups = new Map<string, Acc>();

  for (const expense of history) {
    const { key, label, categoryId } = groupKeyOf(expense, options.grouping, categoriesById);
    let acc = groups.get(key);
    if (!acc) {
      acc = { label, categoryId, labelPeriod: expense.period, byPeriod: new Map() };
      groups.set(key, acc);
    } else if (expense.period.compare(acc.labelPeriod) > 0) {
      // La etiqueta más reciente gana (el usuario pudo renombrar el concepto).
      acc.label = label;
      acc.labelPeriod = expense.period;
    }
    acc.byPeriod.set(expense.period.key, (acc.byPeriod.get(expense.period.key) ?? 0) + expense.amount);
  }

  const average = (acc: Acc, periods: Period[]) =>
    periods.length === 0
      ? 0
      : round2(periods.reduce((s, p) => s + (acc.byPeriod.get(p.key) ?? 0), 0) / periods.length);

  const rows: ComparisonRow[] = [];
  for (const [key, acc] of groups) {
    const current = round2(acc.byPeriod.get(period.key) ?? 0);
    const previous = round2(acc.byPeriod.get(prevPeriod.key) ?? 0);
    const avg3 = average(acc, active3);
    const avg6 = average(acc, active6);
    if (current === 0 && previous === 0 && avg6 === 0) continue;
    rows.push({
      key,
      label: acc.label,
      categoryId: acc.categoryId,
      current,
      previous,
      avg3,
      avg6,
      diffAmount: round2(current - previous),
      diffPct: percentChange(current, previous),
      diffVsAvg3Pct: avg3 === 0 ? null : percentChange(current, avg3),
    });
  }

  return rows.sort((a, b) => b.current - a.current || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------
// Alertas de desvío: "¿Dónde ajustarnos?"
// ---------------------------------------------------------------------------
export type DeviationSeverity = 'high' | 'medium' | 'low';

export interface DeviationAlert extends ComparisonRow {
  severity: DeviationSeverity;
  /** Peso del aumento sobre el aumento total del mes (0..100). */
  shareOfIncreasePct: number;
}

export interface DeviationOptions {
  /** % mínimo de suba para considerarlo alerta. */
  minIncreasePct?: number;
  /** Ignora rubros con base muy chica (ej. $500 -> $1.000 = +100% irrelevante). */
  minPreviousAmount?: number;
  limit?: number;
}

export function rankDeviations(
  rows: readonly ComparisonRow[],
  { minIncreasePct = 5, minPreviousAmount = 0, limit = 5 }: DeviationOptions = {},
): DeviationAlert[] {
  const increases = rows.filter(
    (r) =>
      r.diffPct !== null &&
      r.diffPct >= minIncreasePct &&
      r.diffAmount > 0 &&
      r.previous >= minPreviousAmount,
  );
  const totalIncrease = increases.reduce((s, r) => s + r.diffAmount, 0);

  return increases
    .sort((a, b) => (b.diffPct ?? 0) - (a.diffPct ?? 0) || b.diffAmount - a.diffAmount)
    .slice(0, limit)
    .map((r) => ({
      ...r,
      severity: (r.diffPct ?? 0) >= 25 ? 'high' : (r.diffPct ?? 0) >= 10 ? 'medium' : 'low',
      shareOfIncreasePct: totalIncrease === 0 ? 0 : round2((r.diffAmount / totalIncrease) * 100),
    }));
}

// ---------------------------------------------------------------------------
// Gráficos
// ---------------------------------------------------------------------------
export interface CategorySlice {
  categoryId: string;
  label: string;
  color: string;
  amount: number;
  pct: number;
}

/** Distribución del mes por categoría raíz (gráfico de dona). */
export function distributionByRootCategory(
  expenses: readonly Expense[],
  categories: readonly Category[],
): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, number>();
  for (const e of expenses) {
    const category = byId.get(e.categoryId);
    const root = category ? rootCategoryOf(category, byId) : undefined;
    const id = root?.id ?? e.categoryId;
    totals.set(id, (totals.get(id) ?? 0) + e.amount);
  }
  const total = sum(expenses);
  return [...totals.entries()]
    .map(([categoryId, amount]) => {
      const category = byId.get(categoryId);
      return {
        categoryId,
        label: category?.name ?? 'Sin categoría',
        color: category?.color ?? '#7A8290',
        amount: round2(amount),
        pct: total === 0 ? 0 : round2((amount / total) * 100),
      };
    })
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

export interface TrendPoint {
  period: Period;
  total: number;
  /** Desglose por categoría raíz (para barras apiladas). */
  segments: { categoryId: string; amount: number }[];
}

/** Evolución del total de los últimos `months` meses (incluye `period`). */
export function monthlyTrend(
  expenses: readonly Expense[],
  categories: readonly Category[],
  period: Period,
  months = 6,
): TrendPoint[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return period.lastPeriods(months).map((p) => {
    const inPeriod = expenses.filter((e) => e.period.equals(p));
    const segments = new Map<string, number>();
    for (const e of inPeriod) {
      const category = byId.get(e.categoryId);
      const rootId = category ? rootCategoryOf(category, byId).id : e.categoryId;
      segments.set(rootId, (segments.get(rootId) ?? 0) + e.amount);
    }
    return {
      period: p,
      total: sum(inPeriod),
      segments: [...segments.entries()].map(([categoryId, amount]) => ({
        categoryId,
        amount: round2(amount),
      })),
    };
  });
}

function sum(expenses: readonly Expense[]): number {
  return round2(expenses.reduce((s, e) => s + e.amount, 0));
}
