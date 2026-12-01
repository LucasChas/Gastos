/**
 * Puertos de persistencia (Clean Architecture: el dominio define las interfaces,
 * la infraestructura las implementa — Supabase, memoria, SQLite offline, etc.).
 */
import type { Category } from '../entities/Category';
import type { Expense, ExpenseDraft, ExpenseUpdate } from '../entities/Expense';
import type { Household } from '../entities/Household';
import type { PaymentMethod } from '../entities/PaymentMethod';
import type { RecurringTemplate, RecurringTemplateDraft } from '../entities/RecurringTemplate';
import type { Period } from '../value-objects/Period';

/** Draft con categoría y período ya resueltos por el dominio. */
export type PersistableExpenseDraft = ExpenseDraft & { categoryId: string; period: Period };

export type UpsertOutcome =
  | { status: 'created'; expense: Expense }
  | { status: 'updated'; expense: Expense }
  | { status: 'skipped'; expense: null };

export interface ExpenseRepository {
  findById(id: string): Promise<Expense | null>;
  /** Gastos de un rango de períodos (ambos inclusive). */
  findByPeriodRange(householdId: string, from: Period, to: Period): Promise<Expense[]>;
  create(draft: PersistableExpenseDraft): Promise<Expense>;
  /**
   * Inserta o actualiza usando (householdId, sourceType, externalReferenceId)
   * como clave natural. Usado por adaptadores automáticos para ser idempotentes.
   */
  upsertByExternalReference(
    draft: PersistableExpenseDraft & { externalReferenceId: string },
    onConflict: 'update' | 'ignore',
  ): Promise<UpsertOutcome>;
  update(id: string, changes: ExpenseUpdate): Promise<Expense>;
  softDelete(id: string): Promise<void>;
  /** Gastos pendientes con vencimiento entre dos fechas 'YYYY-MM-DD' (ambas inclusive), de cualquier mes. */
  findPendingWithDueDate(householdId: string, fromISO: string, toISO: string): Promise<Expense[]>;
}

export interface CategoryDraft {
  householdId: string;
  name: string;
  /** Categoría madre (ej. crear "Celular" dentro de "Servicios"); null = categoría principal. */
  parentId: string | null;
  color: string;
  icon: string;
  kind?: 'fixed' | 'variable';
}

export interface CategoryRepository {
  findAll(householdId: string): Promise<Category[]>;
  create(draft: CategoryDraft): Promise<Category>;
}

export interface PaymentMethodRepository {
  findAll(householdId: string): Promise<PaymentMethod[]>;
  create(method: Omit<PaymentMethod, 'id' | 'isActive'>): Promise<PaymentMethod>;
}

export interface RecurringTemplateRepository {
  findActive(householdId: string): Promise<RecurringTemplate[]>;
  create(draft: RecurringTemplateDraft): Promise<RecurringTemplate>;
  findByConcept(householdId: string, concept: string): Promise<RecurringTemplate | null>;
}

export interface HouseholdRepository {
  findForCurrentUser(): Promise<Household[]>;
  create(name: string, currency?: string): Promise<Household>;
  joinWithInviteCode(code: string): Promise<Household>;
}

/** Notificación de cambios remotos (Supabase Realtime) para refrescar la UI. */
export interface ExpenseChangeFeed {
  subscribe(householdId: string, onChange: () => void): () => void;
}
