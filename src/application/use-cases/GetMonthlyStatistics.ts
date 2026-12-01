import type { Category } from '../../domain/entities/Category';
import type { CategoryRepository, ExpenseRepository } from '../../domain/repositories';
import {
  buildComparison,
  distributionByRootCategory,
  monthlyTrend,
  rankDeviations,
  type CategorySlice,
  type ComparisonGrouping,
  type ComparisonRow,
  type DeviationAlert,
  type TrendPoint,
} from '../../domain/services/ExpenseAnalytics';
import type { Period } from '../../domain/value-objects/Period';

export interface MonthlyStatistics {
  period: Period;
  comparison: ComparisonRow[];
  deviations: DeviationAlert[];
  trend: TrendPoint[];
  distribution: CategorySlice[];
  categories: Category[];
}

export interface StatisticsOptions {
  grouping?: ComparisonGrouping;
  /** Base mínima para alertas, evita "+300%" sobre montos insignificantes. */
  minPreviousAmountForAlerts?: number;
}

export class GetMonthlyStatistics {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async execute(
    householdId: string,
    period: Period,
    { grouping = 'concept', minPreviousAmountForAlerts = 1000 }: StatisticsOptions = {},
  ): Promise<MonthlyStatistics> {
    const [history, categories] = await Promise.all([
      // 6 meses previos + actual: alcanza para promedios de 3/6 y la tendencia.
      this.expenses.findByPeriodRange(householdId, period.addMonths(-6), period),
      this.categories.findAll(householdId),
    ]);

    const comparison = buildComparison(history, period, { grouping, categories });
    const current = history.filter((e) => e.period.equals(period));

    return {
      period,
      comparison,
      deviations: rankDeviations(comparison, { minPreviousAmount: minPreviousAmountForAlerts, limit: 5 }),
      trend: monthlyTrend(history, categories, period, 6),
      distribution: distributionByRootCategory(current, categories),
      categories,
    };
  }
}
