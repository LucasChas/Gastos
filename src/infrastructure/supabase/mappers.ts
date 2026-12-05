/**
 * Traducción filas de PostgreSQL (snake_case) <-> entidades de dominio.
 * El dominio nunca ve la forma de las tablas.
 */
import type { Category } from '../../domain/entities/Category';
import type { Expense, ExpenseSourceType, ExpenseStatus, ExpenseUpdate } from '../../domain/entities/Expense';
import type { Household } from '../../domain/entities/Household';
import type { PaymentMethod, PaymentMethodType } from '../../domain/entities/PaymentMethod';
import type { RecurringTemplate } from '../../domain/entities/RecurringTemplate';
import type { PersistableExpenseDraft } from '../../domain/repositories';
import { Period } from '../../domain/value-objects/Period';

export interface ExpenseRow {
  id: string;
  household_id: string;
  concept: string;
  category_id: string;
  payment_method_id: string | null;
  recurring_template_id: string | null;
  amount: string | number; // numeric llega como string
  currency: string;
  expense_date: string;
  period: string;
  due_date: string | null;
  status: ExpenseStatus;
  paid_at: string | null;
  notes: string | null;
  source_type: ExpenseSourceType;
  external_reference_id: string | null;
  is_estimated: boolean;
  created_at: string;
  updated_at: string;
  created_by?: string | null;
  deleted_at?: string | null;
  deleted_by?: string | null;
}

export interface CategoryRow {
  id: string;
  household_id: string | null;
  parent_id: string | null;
  slug: string;
  name: string;
  kind: 'fixed' | 'variable';
  icon: string | null;
  color: string | null;
  sort_order: number;
  is_archived?: boolean;
}

export interface PaymentMethodRow {
  id: string;
  household_id: string;
  name: string;
  type: PaymentMethodType;
  issuer: string | null;
  last_four: string | null;
  closing_day: number | null;
  due_day: number | null;
  is_active: boolean;
}

export interface RecurringTemplateRow {
  id: string;
  household_id: string;
  concept: string;
  category_id: string;
  payment_method_id: string | null;
  estimated_amount: string | number;
  use_last_amount: boolean;
  due_day: number | null;
  start_period: string;
  end_period: string | null;
  is_active: boolean;
  notes: string | null;
  preferred_source: ExpenseSourceType;
}

export interface HouseholdRow {
  id: string;
  name: string;
  currency: string;
  invite_code: string;
}

export const toExpense = (r: ExpenseRow): Expense => ({
  id: r.id,
  householdId: r.household_id,
  concept: r.concept,
  categoryId: r.category_id,
  paymentMethodId: r.payment_method_id,
  recurringTemplateId: r.recurring_template_id,
  amount: Number(r.amount),
  currency: r.currency,
  expenseDate: r.expense_date,
  period: Period.parse(r.period),
  dueDate: r.due_date,
  status: r.status,
  paidAt: r.paid_at,
  notes: r.notes,
  sourceType: r.source_type,
  externalReferenceId: r.external_reference_id,
  isEstimated: r.is_estimated,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  createdBy: r.created_by ?? null,
  deletedAt: r.deleted_at ?? null,
  deletedBy: r.deleted_by ?? null,
});

export const fromDraft = (d: PersistableExpenseDraft, userId: string | null) => ({
  household_id: d.householdId,
  concept: d.concept,
  category_id: d.categoryId,
  payment_method_id: d.paymentMethodId ?? null,
  recurring_template_id: d.recurringTemplateId ?? null,
  amount: d.amount,
  ...(d.currency ? { currency: d.currency } : {}),
  expense_date: d.expenseDate,
  period: d.period.toISODate(),
  due_date: d.dueDate ?? null,
  status: d.status,
  notes: d.notes ?? null,
  source_type: d.sourceType,
  external_reference_id: d.externalReferenceId ?? null,
  is_estimated: d.isEstimated ?? false,
  raw_payload: d.rawPayload ?? null,
  created_by: userId,
});

export function fromUpdate(u: ExpenseUpdate): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (u.concept !== undefined) row.concept = u.concept;
  if (u.categoryId !== undefined) row.category_id = u.categoryId;
  if (u.paymentMethodId !== undefined) row.payment_method_id = u.paymentMethodId;
  if (u.recurringTemplateId !== undefined) row.recurring_template_id = u.recurringTemplateId;
  if (u.amount !== undefined) row.amount = u.amount;
  if (u.expenseDate !== undefined) row.expense_date = u.expenseDate;
  if (u.period !== undefined) row.period = u.period.toISODate();
  if (u.dueDate !== undefined) row.due_date = u.dueDate;
  if (u.status !== undefined) row.status = u.status; // paid_at lo resuelve el trigger
  if (u.notes !== undefined) row.notes = u.notes;
  if (u.isEstimated !== undefined) row.is_estimated = u.isEstimated;
  return row;
}

export const toCategory = (r: CategoryRow): Category => ({
  id: r.id,
  householdId: r.household_id,
  parentId: r.parent_id,
  slug: r.slug,
  name: r.name,
  kind: r.kind,
  icon: r.icon,
  color: r.color,
  sortOrder: r.sort_order,
  isArchived: r.is_archived ?? false,
});

export const toPaymentMethod = (r: PaymentMethodRow): PaymentMethod => ({
  id: r.id,
  householdId: r.household_id,
  name: r.name,
  type: r.type,
  issuer: r.issuer,
  lastFour: r.last_four,
  closingDay: r.closing_day,
  dueDay: r.due_day,
  isActive: r.is_active,
});

export const toRecurringTemplate = (r: RecurringTemplateRow): RecurringTemplate => ({
  id: r.id,
  householdId: r.household_id,
  concept: r.concept,
  categoryId: r.category_id,
  paymentMethodId: r.payment_method_id,
  estimatedAmount: Number(r.estimated_amount),
  useLastAmount: r.use_last_amount,
  dueDay: r.due_day,
  startPeriod: Period.parse(r.start_period),
  endPeriod: r.end_period ? Period.parse(r.end_period) : null,
  isActive: r.is_active,
  notes: r.notes,
  preferredSource: r.preferred_source,
});

export const toHousehold = (r: HouseholdRow): Household => ({
  id: r.id,
  name: r.name,
  currency: r.currency,
  inviteCode: r.invite_code,
});
