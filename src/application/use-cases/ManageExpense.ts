import type { Expense, ExpenseStatus, ExpenseUpdate } from '../../domain/entities/Expense';
import { NotFoundError, ValidationError } from '../../domain/errors';
import type { ExpenseRepository } from '../../domain/repositories';
import { round2 } from '../../domain/services/ExpenseAnalytics';

/** Comandos sobre un gasto existente (editar, pagar, eliminar). */
export class ManageExpense {
  constructor(private readonly expenses: ExpenseRepository) {}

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
