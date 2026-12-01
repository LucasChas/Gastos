export type PaymentMethodType =
  | 'cash'
  | 'debit'
  | 'credit_card'
  | 'bank_transfer'
  | 'digital_wallet'
  | 'other';

export interface PaymentMethod {
  id: string;
  householdId: string;
  name: string;
  type: PaymentMethodType;
  issuer: string | null;
  lastFour: string | null;
  closingDay: number | null;
  dueDay: number | null;
  isActive: boolean;
}

export const PAYMENT_METHOD_TYPE_LABEL: Record<PaymentMethodType, string> = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit_card: 'Tarjeta de crédito',
  bank_transfer: 'Transferencia',
  digital_wallet: 'Billetera virtual',
  other: 'Otro',
};
