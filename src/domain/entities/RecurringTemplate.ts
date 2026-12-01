import type { ExpenseSourceType } from './Expense';
import type { Period } from '../value-objects/Period';

export interface RecurringTemplate {
  id: string;
  householdId: string;
  concept: string;
  categoryId: string;
  paymentMethodId: string | null;
  estimatedAmount: number;
  /** Si es true, el monto pre-cargado es el último monto real registrado. */
  useLastAmount: boolean;
  dueDay: number | null;
  startPeriod: Period;
  endPeriod: Period | null;
  isActive: boolean;
  notes: string | null;
  /** Adaptador preferido para obtener el monto real (futuro). */
  preferredSource: ExpenseSourceType;
}

export interface RecurringTemplateDraft {
  householdId: string;
  concept: string;
  categoryId: string;
  paymentMethodId?: string | null;
  estimatedAmount: number;
  useLastAmount?: boolean;
  dueDay?: number | null;
  startPeriod: Period;
  notes?: string | null;
}

export function isTemplateActiveIn(template: RecurringTemplate, period: Period): boolean {
  return (
    template.isActive &&
    template.startPeriod.compare(period) <= 0 &&
    (template.endPeriod === null || template.endPeriod.compare(period) >= 0)
  );
}
