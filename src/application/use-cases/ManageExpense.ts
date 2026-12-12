import type { Expense, ExpenseStatus, ExpenseUpdate } from '../../domain/entities/Expense';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import { NotFoundError, ValidationError } from '../../domain/errors';
import type { ExpenseItem } from '../../domain/entities/ExpenseItem';
import type { ExpenseItemRepository, ExpenseRepository } from '../../domain/repositories';
import { round2 } from '../../domain/services/ExpenseAnalytics';

/** Comandos sobre un gasto existente (editar, pagar, eliminar). */
export class ManageExpense {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly itemsRepo?: ExpenseItemRepository,
  ) {}

  async get(id: string): Promise<Expense> {
    const expense = await this.expenses.findById(id);
    if (!expense) throw new NotFoundError('Gasto', id);
    return expense;
  }

  update(id: string, changes: ExpenseUpdate): Promise<Expense> {
    if (changes.amount !== undefined) {
      if (!Number.isFinite(changes.amount) || changes.amount < 0) {
        throw new ValidationError({ amount: 'Monto inválido' });
      }
      changes = { ...changes, amount: round2(changes.amount), isEstimated: false };
    }
    if (changes.concept !== undefined && !changes.concept.trim()) {
      throw new ValidationError({ concept: 'Ingresá un concepto' });
    }
    return this.expenses.update(id, changes);
  }

  setStatus(id: string, status: ExpenseStatus): Promise<Expense> {
    return this.expenses.update(id, { status });
  }

  /**
   * Marca el gasto como pagado y registra con qué se pagó.
   * `paymentMethodId` undefined = deja el medio que tenía; null = sin especificar.
   */
  markPaid(id: string, paymentMethodId?: string | null): Promise<Expense> {
    const changes: ExpenseUpdate = { status: 'paid' };
    if (paymentMethodId !== undefined) changes.paymentMethodId = paymentMethodId;
    return this.expenses.update(id, changes);
  }

  /** Detalle del gasto (consumos de un resumen de tarjeta); vacío si no tiene. */
  items(expenseId: string): Promise<ExpenseItem[]> {
    return this.itemsRepo ? this.itemsRepo.listForExpense(expenseId) : Promise.resolve([]);
  }

  /** Cualquier miembro puede eliminar; la base registra quién y cuándo. */
  delete(id: string): Promise<void> {
    return this.expenses.softDelete(id);
  }

  /** Gastos eliminados del hogar, del más reciente al más antiguo. */
  listDeleted(householdId: string, limit = 100): Promise<Expense[]> {
    return this.expenses.findDeleted(householdId, limit);
  }

  /** Cualquier miembro puede restaurar, sin límite de tiempo. */
  restore(id: string): Promise<Expense> {
    return this.expenses.restore(id);
  }
}

/**
 * Medio de pago sugerido al marcar un gasto como pagado: el que ya tenía (si
 * sigue activo); si no, la primera transferencia; si no hay, ninguno.
 */
export function suggestPaymentMethodId(expense: Pick<Expense, 'paymentMethodId'>, methods: PaymentMethod[]): string | null {
  const active = methods.filter((m) => m.isActive);
  if (expense.paymentMethodId && active.some((m) => m.id === expense.paymentMethodId)) return expense.paymentMethodId;
  return active.find((m) => m.type === 'bank_transfer')?.id ?? null;
}

