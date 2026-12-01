import type { ExpenseStatus } from '../../domain/entities/Expense';

/** Datos tal como salen del formulario de carga rápida. */
export interface ManualExpenseInput {
  concept: string;
  /** Acepta número o texto ("12.345,67"). */
  amount: number | string;
  /** 'YYYY-MM-DD' */
  expenseDate: string;
  categoryId: string;
  paymentMethodId?: string | null;
  status: ExpenseStatus;
  notes?: string | null;
  /** Mes al que imputar si difiere de la fecha (ej. resumen de tarjeta). 'YYYY-MM' */
  periodKey?: string | null;
  dueDate?: string | null;
}
