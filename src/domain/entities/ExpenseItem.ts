/**
 * Renglón del detalle de un gasto: por ejemplo, cada consumo de un resumen de
 * tarjeta. No es un gasto: no suma en el mes ni en las estadísticas.
 */
export interface ExpenseItem {
  id: string;
  expenseId: string;
  position: number;
  /** 'YYYY-MM-DD' */
  date: string | null;
  description: string;
  /** En pesos; los consumos en dólares, convertidos con la cotización del resumen. */
  amount: number;
  usdAmount: number | null;
  /** "05/06", "Zeta", "Deb.Aut." */
  installment: string | null;
  /** "Titular", "Adicional (Ana)", "Cargos de la tarjeta" */
  group: string | null;
  notes: string | null;
}

export type ExpenseItemDraft = Omit<ExpenseItem, 'id' | 'expenseId' | 'position'>;
