import { describe, expect, it } from 'vitest';
import { alertText, ManageBudgets } from '../application/use-cases/ManageBudgets';
import { budgetLines, effectiveBudgets, suggestedBudget } from '../domain/services/Budgets';
import { Period } from '../domain/value-objects/Period';
import {
  InMemoryBudgetRepository,
  InMemoryCategoryRepository,
  InMemoryExpenseRepository,
} from '../infrastructure/memory/InMemoryRepositories';
import { BASE_CATEGORIES } from '../infrastructure/memory/demoData';

const H = 'h1';
const SUPER = '10000000-0000-0000-0000-000000000002';
const DEC = Period.parse('2026-12');
const base = { householdId: H, sourceType: 'manual' as const, status: 'pending' as const };
const sub = BASE_CATEGORIES.find((c) => c.parentId === SUPER);

async function setup() {
  const budgets = new InMemoryBudgetRepository();
  const expenses = new InMemoryExpenseRepository();
  const categories = new InMemoryCategoryRepository(BASE_CATEGORIES);
  const add = (amount: number, month: string, categoryId = SUPER, status: 'pending' | 'paid' = 'pending') =>
    expenses.create({ ...base, status, concept: 'x', categoryId, amount, expenseDate: `${month}-10`, period: Period.parse(month) });
  return { budgets, expenses, add, useCase: new ManageBudgets(budgets, expenses, categories) };
}

describe('Presupuestos (3.1)', () => {
  it('rige desde su mes y el cambio más reciente gana; quitar = null', async () => {
    const { budgets } = await setup();
    await budgets.set(H, SUPER, 500000, Period.parse('2026-10'));
    await budgets.set(H, SUPER, 600000, Period.parse('2026-12'));
    await budgets.set(H, null, 2000000, Period.parse('2026-11'));
    await budgets.set(H, null, null, Period.parse('2027-01'));
    const all = await budgets.findAll(H);
    expect(effectiveBudgets(all, Period.parse('2026-09')).size).toBe(0);
    expect([...effectiveBudgets(all, Period.parse('2026-11'))]).toEqual([[SUPER, 500000], ['', 2000000]]);
    expect(effectiveBudgets(all, DEC).get(SUPER)).toBe(600000);
    expect(effectiveBudgets(all, Period.parse('2027-01')).has('')).toBe(false);
  });

  it('cuenta pagados y pendientes, suma subcategorías en su categoría y marca el nivel', async () => {
    const { budgets, add, useCase } = await setup();
    await budgets.set(H, SUPER, 100000, DEC);
    await budgets.set(H, null, 500000, DEC);
    await add(50000, '2026-12', SUPER, 'paid');
    await add(36000, '2026-12', sub?.id ?? SUPER);
    await add(999999, '2026-11');
    const lines = await useCase.lines(H, DEC);
    expect(lines.map((l) => [l.key, l.spent, l.pct, l.level])).toEqual([
      ['', 86000, 17, 'ok'],
      [SUPER, 86000, 86, 'warn'],
    ]);
  });

  it('avisa una sola vez por umbral y por mes', async () => {
    const { budgets, add, useCase } = await setup();
    await budgets.set(H, SUPER, 100000, DEC);
    await add(85000, '2026-12');
    const first = await useCase.newAlerts(H, DEC);
    expect(first.map((a) => [a.line.key, a.threshold])).toEqual([[SUPER, 80]]);
    expect(await useCase.newAlerts(H, DEC)).toEqual([]);
    await add(20000, '2026-12');
    const over = await useCase.newAlerts(H, DEC);
    expect(over.map((a) => a.threshold)).toEqual([100]);
    expect(alertText(over[0], 'diciembre').title).toBe('Supermercado / Almacén: presupuesto superado');
    expect(await useCase.newAlerts(H, Period.parse('2027-01'))).toEqual([]);
  });

  it('al pasar de golpe al 100 % avisa sólo el 100', async () => {
    const { budgets, add, useCase } = await setup();
    await budgets.set(H, null, 1000, DEC);
    await add(5000, '2026-12');
    expect((await useCase.newAlerts(H, DEC)).map((a) => [a.line.key, a.threshold])).toEqual([['', 100]]);
  });

  it('sugiere el promedio de los últimos 3 meses con gastos, redondeado a miles', async () => {
    const { expenses, add, useCase } = await setup();
    await add(100000, '2026-09');
    await add(120500, '2026-11');
    const all = await expenses.findByPeriodRange(H, Period.parse('2026-01'), DEC);
    expect(suggestedBudget(SUPER, all, BASE_CATEGORIES, DEC)).toBe(111000);
    expect(suggestedBudget('otra', all, BASE_CATEGORIES, DEC)).toBeNull();
    const settings = await useCase.settings(H, DEC);
    expect(settings[0]).toMatchObject({ key: '', category: null, amount: null, suggestion: 111000 });
    expect(settings.find((r) => r.key === SUPER)).toMatchObject({ suggestion: 111000, spent: 0 });
    expect(settings.every((r) => !r.category?.parentId)).toBe(true);
  });

  it('no deja poner un presupuesto de cero', async () => {
    const { useCase } = await setup();
    await expect(useCase.set(H, SUPER, 0, DEC)).rejects.toThrow(/mayor a cero/);
    expect(budgetLines([], [], BASE_CATEGORIES, DEC)).toEqual([]);
  });
});
