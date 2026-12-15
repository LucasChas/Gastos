import type { Period } from '../value-objects/Period';

/**
 * Presupuesto de una categoría principal (o del total del mes, `categoryId` null).
 * Cada cambio es una fila nueva que rige desde `validFrom`; `amount` null =
 * "sin presupuesto desde ese mes". Así los meses pasados conservan el que tenían.
 */
export interface Budget {
  id: string;
  householdId: string;
  categoryId: string | null;
  amount: number | null;
  validFrom: Period;
}

/** Clave del presupuesto: '' = total del mes; si no, el id de la categoría. */
export const budgetKey = (categoryId: string | null): string => categoryId ?? '';
