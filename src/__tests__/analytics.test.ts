import { describe, expect, it } from 'vitest';
import type { Expense } from '../domain/entities/Expense';
import {
  buildComparison,
  distributionByRootCategory,
  monthlyTrend,
  percentChange,
  rankDeviations,
  summarizeMonth,
} from '../domain/services/ExpenseAnalytics';
import { Period } from '../domain/value-objects/Period';
import { BASE_CATEGORIES } from '../infrastructure/memory/demoData';

const LUZ = '10000000-0000-0000-0000-000000000011';
const GAS = '10000000-0000-0000-0000-000000000013';
const SUPER = '10000000-0000-0000-0000-000000000002';

let n = 0;
function exp(period: string, concept: string, categoryId: string, amount: number, status: Expense['status'] = 'paid'): Expense {
  const p = Period.parse(period);
  return {
    id: `e${n++}`, householdId: 'h', concept, categoryId, paymentMethodId: null, recurringTemplateId: null,
    amount, currency: 'ARS', expenseDate: p.toISODate(), period: p, dueDate: null, status,
    paidAt: null, notes: null, sourceType: 'manual', externalReferenceId: null, isEstimated: false,
    createdAt: '', updatedAt: '',
  };
}

describe('Period', () => {
  it('navega entre años', () => {
    expect(Period.of(2026, 1).previous().key).toBe('2025-12');
    expect(Period.of(2026, 12).next().key).toBe('2027-01');
    expect(Period.of(2026, 3).precedingPeriods(3).map((p) => p.key)).toEqual(['2025-12', '2026-01', '2026-02']);
    expect(Period.of(2026, 2).lastDayISO()).toBe('2026-02-28');
  });
});

describe('percentChange', () => {
  it('calcula variaciones y maneja base cero', () => {
    expect(percentChange(112, 100)).toBe(12);
    expect(percentChange(95, 100)).toBe(-5);
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
  });
});

describe('summarizeMonth', () => {
  it('separa pagado y pendiente', () => {
    const p = Period.parse('2026-11');
    const s = summarizeMonth(
      [exp('2026-11', 'Luz', LUZ, 100), exp('2026-11', 'Gas', GAS, 50, 'pending')],
      [exp('2026-10', 'Luz', LUZ, 120)],
      p,
    );
    expect(s).toMatchObject({ total: 150, paid: 100, pending: 50, pendingCount: 1, totalChangePct: 25 });
  });
});

describe('buildComparison + rankDeviations', () => {
  const history = [
    // Luz: 100 x 6 meses, sube a 150 en el actual
    ...['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map((p) => exp(p, 'Luz', LUZ, 100)),
    exp('2026-11', 'luz ', LUZ, 150),
    // Gas: baja
    exp('2026-10', 'Gas', GAS, 200),
    exp('2026-11', 'Gas', GAS, 180),
    // Súper: sube 10%
    exp('2026-10', 'Super', SUPER, 1000),
    exp('2026-11', 'Super', SUPER, 1100),
  ];
  const period = Period.parse('2026-11');

  it('compara rubro por rubro con promedios', () => {
    const rows = buildComparison(history, period, { grouping: 'concept', categories: BASE_CATEGORIES });
    const luz = rows.find((r) => r.label.trim().toLowerCase() === 'luz')!;
    expect(luz).toMatchObject({ current: 150, previous: 100, avg3: 100, avg6: 100, diffAmount: 50, diffPct: 50 });
    const gas = rows.find((r) => r.label === 'Gas')!;
    expect(gas.diffPct).toBe(-10);
  });

  it('agrupa por categoría raíz (Luz y Gas => Servicios)', () => {
    const rows = buildComparison(history, period, { grouping: 'rootCategory', categories: BASE_CATEGORIES });
    expect(rows.find((r) => r.label === 'Servicios')).toMatchObject({ current: 330, previous: 300 });
  });

  it('rankea dónde ajustarse por % de suba', () => {
    const rows = buildComparison(history, period, { grouping: 'concept', categories: BASE_CATEGORIES });
    const alerts = rankDeviations(rows);
    expect(alerts.map((a) => a.label)).toEqual(['luz', 'Super']);
    expect(alerts[0].severity).toBe('high');
    expect(alerts[1].severity).toBe('medium');
  });

  it('distribución y tendencia', () => {
    const current = history.filter((e) => e.period.equals(period));
    const slices = distributionByRootCategory(current, BASE_CATEGORIES);
    expect(slices[0]).toMatchObject({ label: 'Supermercado / Almacén', amount: 1100 });
    expect(slices.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(100, 0);
    const trend = monthlyTrend(history, BASE_CATEGORIES, period, 6);
    expect(trend).toHaveLength(6);
    expect(trend.at(-1)!.total).toBe(1430);
  });
});
