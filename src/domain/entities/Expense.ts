import type { Period } from '../value-objects/Period';

export type ExpenseStatus = 'pending' | 'paid';

/**
 * Origen del gasto. Cada valor corresponde a un adaptador de ingesta.
 * Debe mantenerse sincronizado con el enum `expense_source_type` de PostgreSQL.
 */
export type ExpenseSourceType =
  | 'manual'
  | 'recurring'
  | 'web_scraping'
  | 'api_bank'
  | 'pdf_parser'
  | 'email_parser';

export interface Expense {
  id: string;
  householdId: string;
  concept: string;
  categoryId: string;
  paymentMethodId: string | null;
  recurringTemplateId: string | null;
  amount: number;
  currency: string;
  /** 'YYYY-MM-DD' */
  expenseDate: string;
  /** Mes al que se imputa el gasto. */
  period: Period;
  /** 'YYYY-MM-DD' */
  dueDate: string | null;
  status: ExpenseStatus;
  paidAt: string | null;
  notes: string | null;
  sourceType: ExpenseSourceType;
  externalReferenceId: string | null;
  /** true si fue pre-cargado desde una plantilla y aún no se confirmó el monto real. */
  isEstimated: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Gasto normalizado, listo para persistir, independiente de su origen.
 * Es el "idioma común" que todo ExpenseIngestionAdapter debe producir.
 */
export interface ExpenseDraft {
  householdId: string;
  concept: string;
  /** Id de categoría ya resuelto... */
  categoryId?: string;
  /** ...o una pista (slug/texto) que el dominio resolverá: 'luz', 'tarjetas', etc. */
  categoryHint?: string;
  paymentMethodId?: string | null;
  recurringTemplateId?: string | null;
  amount: number;
  currency?: string;
  expenseDate: string;
  period?: Period;
  dueDate?: string | null;
  status: ExpenseStatus;
  notes?: string | null;
  sourceType: ExpenseSourceType;
  /** Identificador estable en el sistema origen (nro. de factura, id de transacción). */
  externalReferenceId?: string | null;
  isEstimated?: boolean;
  /** Dato crudo del origen, para auditoría / re-procesamiento. */
  rawPayload?: unknown;
}

export interface ExpenseUpdate {
  concept?: string;
  categoryId?: string;
  paymentMethodId?: string | null;
  recurringTemplateId?: string | null;
  amount?: number;
  expenseDate?: string;
  period?: Period;
  dueDate?: string | null;
  status?: ExpenseStatus;
  notes?: string | null;
  isEstimated?: boolean;
}
