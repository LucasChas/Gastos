import { describe, expect, it } from 'vitest';
import { isValidEmail, passwordIssues } from '../application/ports/AuthService';
import { GetUpcomingDues } from '../application/use-cases/GetUpcomingDues';
import { slugify } from '../domain/entities/Category';
import type { Expense } from '../domain/entities/Expense';
import {
  buildDueReminders,
  DEFAULT_REMINDER_PREFS,
  dueLabel,
  dueStatus,
  nextDueDateForDay,
} from '../domain/services/DueReminders';
import { Period } from '../domain/value-objects/Period';
import { InMemoryCategoryRepository, InMemoryExpenseRepository } from '../infrastructure/memory/InMemoryRepositories';
import { BASE_CATEGORIES } from '../infrastructure/memory/demoData';

const fmt = (n: number) => `$ ${n}`;

function expense(id: string, dueDate: string | null, status: Expense['status'] = 'pending'): Expense {
  return {
    id, householdId: 'h', concept: `Gasto ${id}`, categoryId: BASE_CATEGORIES[0].id, paymentMethodId: null,
    recurringTemplateId: null, amount: 1000, currency: 'ARS', expenseDate: '2026-12-01', period: Period.parse('2026-12'),
    dueDate, status, paidAt: null, notes: null, sourceType: 'manual', externalReferenceId: null, isEstimated: false,
    createdAt: '', updatedAt: '',
  };
}

describe('buildDueReminders', () => {
  const now = new Date(2026, 11, 1, 10, 0); // 1/12/2026 10:00

  it('programa el aviso del día anterior y el del mismo día, a la hora elegida', () => {
    const r = buildDueReminders([expense('a', '2026-12-10')], now, DEFAULT_REMINDER_PREFS, fmt);
    expect(r.map((x) => [x.kind, x.fireAt.getDate(), x.fireAt.getHours()])).toEqual([
      ['day_before', 9, 9],
      ['same_day', 10, 9],
    ]);
    expect(r[0].title).toBe('Mañana vence: Gasto a');
    expect(r[0].id).toBe('due-a-day_before');
  });

  it('ignora pagados, sin vencimiento y avisos que ya pasaron', () => {
    const r = buildDueReminders(
      [expense('pagado', '2026-12-10', 'paid'), expense('sin', null), expense('hoy', '2026-12-01'), expense('manana', '2026-12-02')],
      now,
      DEFAULT_REMINDER_PREFS,
      fmt,
    );
    // "hoy": el aviso de las 9:00 ya pasó (son las 10:00) y el del día anterior también.
    // "manana": el del día anterior (hoy 9:00) pasó; queda el del mismo día.
    expect(r.map((x) => x.id)).toEqual(['due-manana-same_day']);
  });

  it('respeta las preferencias', () => {
    const e = [expense('a', '2026-12-10')];
    expect(buildDueReminders(e, now, { ...DEFAULT_REMINDER_PREFS, enabled: false }, fmt)).toEqual([]);
    expect(buildDueReminders(e, now, { ...DEFAULT_REMINDER_PREFS, sameDay: false }, fmt).map((x) => x.kind)).toEqual(['day_before']);
    expect(buildDueReminders(e, now, { ...DEFAULT_REMINDER_PREFS, hour: 20 }, fmt)[0].fireAt.getHours()).toBe(20);
  });

  it('cruza fin de mes y año (vence el 1/1 → aviso el 31/12)', () => {
    const r = buildDueReminders([expense('a', '2027-01-01')], now, DEFAULT_REMINDER_PREFS, fmt);
    expect(r[0].fireAt.getFullYear()).toBe(2026);
    expect(r[0].fireAt.getMonth()).toBe(11);
    expect(r[0].fireAt.getDate()).toBe(31);
  });
});

describe('estado del vencimiento', () => {
  const today = new Date(2026, 11, 10);
  it.each([
    ['2026-12-08', 'overdue', 'Vencido hace 2 días'],
    ['2026-12-09', 'overdue', 'Venció ayer'],
    ['2026-12-10', 'today', 'Vence hoy'],
    ['2026-12-11', 'tomorrow', 'Vence mañana'],
    ['2026-12-15', 'soon', 'Vence en 5 días'],
  ])('%s → %s', (iso, status, label) => {
    expect(dueStatus(iso, today).status).toBe(status);
    expect(dueLabel(iso, today)).toBe(label);
  });
});

describe('nextDueDateForDay (día de vencimiento de la tarjeta)', () => {
  it('usa este mes si todavía no pasó, si no el siguiente', () => {
    expect(nextDueDateForDay(10, '2026-12-05')).toBe('2026-12-10');
    expect(nextDueDateForDay(10, '2026-12-10')).toBe('2026-12-10');
    expect(nextDueDateForDay(10, '2026-12-20')).toBe('2027-01-10');
  });
  it('ajusta meses cortos', () => {
    expect(nextDueDateForDay(31, '2027-02-03')).toBe('2027-02-28');
    expect(nextDueDateForDay(31, '2026-11-05')).toBe('2026-11-30');
  });
});

describe('GetUpcomingDues', () => {
  it('trae pendientes con vencimiento de cualquier mes, ordenados', async () => {
    const repo = new InMemoryExpenseRepository([
      expense('lejos', '2027-01-20'),
      expense('cerca', '2026-12-03'),
      expense('vencido', '2026-11-28'),
      expense('pagado', '2026-12-02', 'paid'),
      { ...expense('otro-mes', '2026-12-05'), period: Period.parse('2026-11') },
    ]);
    const result = await new GetUpcomingDues(repo, new InMemoryCategoryRepository(BASE_CATEGORIES)).execute('h', new Date(2026, 11, 1));
    expect(result.map((r) => [r.expense.id, r.days])).toEqual([
      ['vencido', -3],
      ['cerca', 2],
      ['otro-mes', 4],
      ['lejos', 50],
    ]);
  });
});

describe('categorías propias', () => {
  it('se crean y aparecen junto a las base', async () => {
    const repo = new InMemoryCategoryRepository([...BASE_CATEGORIES]);
    const created = await repo.create({ householdId: 'h', name: 'Celular / Teléfono', parentId: BASE_CATEGORIES[0].id, color: '#257DE0', icon: 'smartphone' });
    expect(created.slug).toBe('celular-telefono');
    expect((await repo.findAll('h')).some((c) => c.id === created.id)).toBe(true);
    expect((await repo.findAll('otro-hogar')).some((c) => c.id === created.id)).toBe(false);
  });
  it('slugify', () => {
    expect(slugify('  Mascotas & Veterinaria ')).toBe('mascotas-veterinaria');
    expect(slugify('***')).toBe('categoria');
  });
});

describe('validaciones de acceso', () => {
  it('contraseñas', () => {
    expect(passwordIssues('abc')).toEqual(['Al menos 8 caracteres', 'Letras y números']);
    expect(passwordIssues('abcdefgh')).toEqual(['Letras y números']);
    expect(passwordIssues('secreto123')).toEqual([]);
  });
  it('e-mails', () => {
    expect(isValidEmail(' lucas@ejemplo.com ')).toBe(true);
    expect(isValidEmail('lucas@ejemplo')).toBe(false);
  });
});
