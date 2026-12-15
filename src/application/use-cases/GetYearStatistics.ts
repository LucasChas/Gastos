import type { Category } from '../../domain/entities/Category';
import type { Expense } from '../../domain/entities/Expense';
import { memberLabel, type HouseholdMember } from '../../domain/entities/Household';
import type { CategoryRepository, ExpenseRepository, HouseholdRepository } from '../../domain/repositories';
import { rootCategoryId } from '../../domain/services/Budgets';
import { percentChange, round2 } from '../../domain/services/ExpenseAnalytics';
import { latestIndexPeriod, toTodayFactor, type PriceIndex } from '../../domain/services/PriceIndex';
import { Period } from '../../domain/value-objects/Period';

/** Un monto en pesos de su momento y en "pesos de hoy" (null si no hay IPC). */
export interface Amount {
  nominal: number;
  real: number | null;
}

export interface MonthBar {
  period: Period;
  total: Amount;
}

export interface CategoryGrowth {
  category: Category | null;
  total: Amount;
  previous: Amount;
  nominalChange: number | null;
  /** Crecimiento por encima (+) o por debajo (−) de la inflación. */
  realChange: number | null;
}

export interface MemberShare {
  userId: string | null;
  name: string;
  total: number;
  /** 0–100 */
  share: number;
}

export interface YearStatistics {
  year: number;
  months: MonthBar[];
  /** Meses que entran en la comparación (en el año en curso, hasta el mes actual). */
  comparedMonths: number;
  total: Amount;
  previous: Amount;
  nominalChange: number | null;
  realChange: number | null;
  /** Categorías que más crecieron vs. el año anterior (mismos meses). */
  growth: CategoryGrowth[];
  byMember: MemberShare[];
  /** Último mes con IPC publicado ('YYYY-MM'), base de "pesos de hoy". */
  indexLatest: string | null;
}

export interface SameMonthComparison {
  period: Period;
  lastYear: Period;
  total: Amount;
  previous: Amount;
  nominalChange: number | null;
  realChange: number | null;
  byMember: MemberShare[];
  indexLatest: string | null;
}

const live = (list: Expense[]) => list.filter((e) => !e.deletedAt);

function sum(expenses: Expense[], index: PriceIndex | null): Amount {
  let nominal = 0;
  let real: number | null = index ? 0 : null;
  for (const e of expenses) {
    nominal += e.amount;
    if (real !== null) {
      const factor = toTodayFactor(index!, e.period);
      real = factor === null ? null : real + e.amount * factor;
    }
  }
  return { nominal: round2(nominal), real: real === null ? null : round2(real) };
}

const changeOf = (current: Amount, previous: Amount) => ({
  nominalChange: previous.nominal > 0 ? percentChange(current.nominal, previous.nominal) : null,
  realChange: previous.real && current.real !== null ? percentChange(current.real, previous.real) : null,
});

function byMember(expenses: Expense[], members: HouseholdMember[]): MemberShare[] {
  const totals = new Map<string | null, number>();
  for (const e of expenses) totals.set(e.createdBy ?? null, (totals.get(e.createdBy ?? null) ?? 0) + e.amount);
  const all = [...totals.values()].reduce((a, b) => a + b, 0);
  return [...totals.entries()]
    .map(([userId, total]) => ({
      userId,
      name: userId ? memberLabel(userId, members) : 'Automático',
      total: round2(total),
      share: all ? Math.round((total / all) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

/** 3.2 — Vista anual, mismo mes del año anterior y gasto por miembro (quién lo cargó). */
export class GetYearStatistics {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
    private readonly households: HouseholdRepository,
  ) {}

  async year(householdId: string, year: number, index: PriceIndex | null, today = Period.current()): Promise<YearStatistics> {
    const start = Period.of(year - 1, 1);
    const end = Period.of(year, 12);
    const [all, categories, members] = await Promise.all([
      this.expenses.findByPeriodRange(householdId, start, end),
      this.categories.findAll(householdId, { includeArchived: true }),
      this.households.members(householdId),
    ]);
    const expenses = live(all);
    // En el año en curso se compara enero → mes actual con los mismos meses del anterior.
    const comparedMonths = year === today.year ? today.month : year > today.year ? 0 : 12;
    const inYear = (e: Expense, y: number) => e.period.year === y && e.period.month <= comparedMonths;
    const current = expenses.filter((e) => inYear(e, year));
    const previous = expenses.filter((e) => inYear(e, year - 1));

    const months = Array.from({ length: 12 }, (_, i) => {
      const period = Period.of(year, i + 1);
      return { period, total: sum(expenses.filter((e) => e.period.equals(period)), index) };
    });

    const byId = new Map(categories.map((c) => [c.id, c]));
    const roots = new Set([...current, ...previous].map((e) => rootCategoryId(e.categoryId, byId)));
    const growth = [...roots]
      .map((root) => {
        const total = sum(current.filter((e) => rootCategoryId(e.categoryId, byId) === root), index);
        const prev = sum(previous.filter((e) => rootCategoryId(e.categoryId, byId) === root), index);
        return { category: byId.get(root) ?? null, total, previous: prev, ...changeOf(total, prev) };
      })
      .filter((g) => g.previous.nominal > 0 && (g.realChange ?? g.nominalChange) !== null)
      .sort((a, b) => (b.realChange ?? b.nominalChange ?? 0) - (a.realChange ?? a.nominalChange ?? 0))
      .slice(0, 5);

    const total = sum(current, index);
    const prev = sum(previous, index);
    return {
      year,
      months,
      comparedMonths,
      total,
      previous: prev,
      ...changeOf(total, prev),
      growth,
      byMember: byMember(current, members),
      indexLatest: index ? latestIndexPeriod(index) : null,
    };
  }

  async sameMonth(householdId: string, period: Period, index: PriceIndex | null): Promise<SameMonthComparison> {
    const lastYear = period.addMonths(-12);
    const [all, members] = await Promise.all([
      this.expenses.findByPeriodRange(householdId, lastYear, period),
      this.households.members(householdId),
    ]);
    const expenses = live(all);
    const current = expenses.filter((e) => e.period.equals(period));
    const total = sum(current, index);
    const prev = sum(expenses.filter((e) => e.period.equals(lastYear)), index);
    return {
      period,
      lastYear,
      total,
      previous: prev,
      ...changeOf(total, prev),
      byMember: byMember(current, members),
      indexLatest: index ? latestIndexPeriod(index) : null,
    };
  }
}
