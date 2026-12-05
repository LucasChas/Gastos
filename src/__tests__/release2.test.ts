import { describe, expect, it } from 'vitest';
import { ManageExpense, suggestPaymentMethodId } from '../application/use-cases/ManageExpense';
import type { PaymentMethod } from '../domain/entities/PaymentMethod';
import { Period } from '../domain/value-objects/Period';
import { InMemoryExpenseRepository } from '../infrastructure/memory/InMemoryRepositories';

const H = 'h1';
const pm = (id: string, type: PaymentMethod['type'], isActive = true): PaymentMethod => ({
  id, householdId: H, name: id, type, issuer: null, lastFour: null, closingDay: null, dueDay: null, isActive,
});

describe('Medio de pago al marcar pagado', () => {
  it('sugiere el que ya tenía, si sigue activo', () => {
    const methods = [pm('naranja', 'credit_card'), pm('transf', 'bank_transfer')];
    expect(suggestPaymentMethodId({ paymentMethodId: 'naranja' }, methods)).toBe('naranja');
  });

  it('si no tenía (o está archivado) sugiere una transferencia', () => {
    const methods = [pm('viejo', 'cash', false), pm('efectivo', 'cash'), pm('transf', 'bank_transfer')];
    expect(suggestPaymentMethodId({ paymentMethodId: null }, methods)).toBe('transf');
    expect(suggestPaymentMethodId({ paymentMethodId: 'viejo' }, methods)).toBe('transf');
  });

  it('sin transferencias no sugiere nada', () => {
    expect(suggestPaymentMethodId({ paymentMethodId: null }, [pm('efectivo', 'cash')])).toBeNull();
  });

  it('markPaid guarda estado y medio; undefined conserva el medio anterior', async () => {
    const repo = new InMemoryExpenseRepository();
    const period = Period.parse('2026-12');
    const base = {
      householdId: H, concept: 'Luz EPEC', categoryId: 'c', amount: 1000, expenseDate: '2026-12-01',
      period, status: 'pending' as const, sourceType: 'manual' as const,
    };
    const manage = new ManageExpense(repo);
    const a = await repo.create({ ...base, paymentMethodId: null });
    const paid = await manage.markPaid(a.id, 'transf');
    expect(paid.status).toBe('paid');
    expect(paid.paymentMethodId).toBe('transf');

    const b = await repo.create({ ...base, paymentMethodId: 'naranja' });
    expect((await manage.markPaid(b.id)).paymentMethodId).toBe('naranja');
    expect((await manage.markPaid(b.id, null)).paymentMethodId).toBeNull();
  });
});
