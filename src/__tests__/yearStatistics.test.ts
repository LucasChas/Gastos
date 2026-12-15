import { describe, expect, it } from 'vitest';
import { GetYearStatistics } from '../application/use-cases/GetYearStatistics';
import type { Expense } from '../domain/entities/Expense';
import type { CategoryRepository, ExpenseRepository, HouseholdRepository } from '../domain/repositories';
import { indexFor, latestIndexPeriod, toTodayFactor, type PriceIndex } from '../domain/services/PriceIndex';
import { Period } from '../domain/value-objects/Period';
import { BASE_CATEGORIES } from '../infrastructure/memory/demoData';

const H = 'h1';
const SUPER = '10000000-0000-0000-0000-000000000002';
const SUB = BASE_CATEGORIES.find((c) => c.parentId === SUPER)?.id ?? SUPER;
const OTHER = BASE_CATEGORIES.find((c) => !c.parentId && c.id !== SUPER)!.id;

const index: PriceIndex = new Map([
  ['2025-01', 100],
  ['2025-06', 120],
  ['2026-01', 150],
  ['2026-06', 200],
]);

let seq = 0;
function exp(month: string, amount: number, categoryId = SUPER, createdBy: string | null = 'u1', deleted = false): Expense {
  return {
    id: `e${++seq}`,
    householdId: H,
    concept: 'x',
    categoryId,
    paymentMethodId: null,
    recurringTemplateId: null,
    amount,
    currency: 'ARS',
    expenseDate: `${month}-10`,
    period: Period.parse(month),
    dueDate: null,
    status: 'paid',
    paidAt: null,
    notes: null,
    sourceType: 'manual',
    externalReferenceId: null,
    isEstimated: false,
    createdAt: '',
    updatedAt: '',
    createdBy,
    deletedAt: deleted ? '2026-01-01' : null,
    deletedBy: null,
  } as Expense;
}

function useCase(rows: Expense[]) {
  const expenses = {
    findByPeriodRange: async (_h: string, from: Period, to: Period) =>
      rows.filter((e) => e.period.key >= from.key && e.period.key <= to.key),
  } as unknown as ExpenseRepository;
  const categories = { findAll: async () => BASE_CATEGORIES } as unknown as CategoryRepository;
  const households = {
    members: async () => [
      { userId: 'u1', displayName: 'Lucas', role: 'owner', joinedAt: '', isMe: true },
      { userId: 'u2', displayName: 'Mamá', role: 'member', joinedAt: '', isMe: false },
    ],
  } as unknown as HouseholdRepository;
  return new GetYearStatistics(expenses, categories, households);
}

describe('IPC (3.2)', () => {
  it('usa el último índice publicado y, si falta el mes, el anterior disponible', () => {
    expect(latestIndexPeriod(index)).toBe('2026-06');
    expect(indexFor(index, Period.parse('2025-03'))).toBe(100);
    expect(indexFor(index, Period.parse('2024-12'))).toBeNull();
    expect(toTodayFactor(index, Period.parse('2025-01'))).toBe(2);
    expect(toTodayFactor(index, Period.parse('2026-11'))).toBe(1);
    expect(toTodayFactor(index, Period.parse('2024-01'))).toBeNull();
  });
});

describe('Estadísticas anuales (3.2)', () => {
  it('compara el año en curso con los mismos meses del anterior, nominal y real', async () => {
    const stats = await useCase([
      exp('2025-01', 1000),
      exp('2025-06', 1000),
      exp('2025-11', 5000), // fuera de los meses comparados
      exp('2026-01', 1500),
      exp('2026-06', 2000, SUB, 'u2'),
      exp('2026-06', 9999, SUPER, 'u1', true), // eliminado
    ]).year(H, 2026, index, Period.parse('2026-06'));

    expect(stats.comparedMonths).toBe(6);
    expect(stats.total.nominal).toBe(3500);
    expect(stats.previous.nominal).toBe(2000);
    expect(stats.nominalChange).toBe(75);
    // pesos de hoy: 2025 → 1000*2 + 1000*(200/120); 2026 → 1500*(200/150) + 2000
    expect(stats.previous.real).toBeCloseTo(3666.67, 1);
    expect(stats.total.real).toBe(4000);
    expect(stats.realChange).toBeCloseTo(9.09, 1);
    expect(stats.months).toHaveLength(12);
    expect(stats.months[5].total.nominal).toBe(2000);
    expect(stats.indexLatest).toBe('2026-06');
    expect(stats.byMember.map((m) => [m.name, m.share])).toEqual([
      ['Mamá', 57],
      ['Lucas (vos)', 43],
    ]);
  });

  it('marca qué categorías crecieron (subcategorías dentro de su categoría)', async () => {
    const stats = await useCase([
      exp('2025-03', 1000, SUPER),
      exp('2025-03', 1000, OTHER),
      exp('2026-03', 3000, SUB),
      exp('2026-03', 1100, OTHER),
      exp('2026-03', 500, OTHER, null),
    ]).year(H, 2026, null, Period.parse('2026-12'));

    expect(stats.realChange).toBeNull();
    expect(stats.growth.map((g) => [g.category?.id, g.nominalChange])).toEqual([
      [SUPER, 200],
      [OTHER, 60],
    ]);
    expect(stats.byMember.find((m) => m.userId === null)?.name).toBe('Automático');
  });

  it('compara un mes con el mismo mes del año anterior', async () => {
    const cmp = await useCase([exp('2025-06', 1000), exp('2026-05', 7777), exp('2026-06', 2000)]).sameMonth(
      H,
      Period.parse('2026-06'),
      index,
    );
    expect(cmp.lastYear.key).toBe('2025-06');
    expect(cmp.nominalChange).toBe(100);
    expect(cmp.previous.real).toBeCloseTo(1666.67, 1);
    expect(cmp.realChange).toBeCloseTo(20, 1);
  });
});
