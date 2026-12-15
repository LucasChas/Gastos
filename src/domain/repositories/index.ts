/**
 * Puertos de persistencia (Clean Architecture: el dominio define las interfaces,
 * la infraestructura las implementa — Supabase, memoria, SQLite offline, etc.).
 */
import type { Attachment, LocalFile } from '../entities/Attachment';
import type { Budget } from '../entities/Budget';
import type { ExpenseItem, ExpenseItemDraft } from '../entities/ExpenseItem';
import type { Category } from '../entities/Category';
import type { Expense, ExpenseDraft, ExpenseSearchFilters, ExpenseUpdate } from '../entities/Expense';
import type { Household, HouseholdMember } from '../entities/Household';
import type { PaymentMethod } from '../entities/PaymentMethod';
import type { RecurringTemplate, RecurringTemplateDraft, RecurringTemplateUpdate } from '../entities/RecurringTemplate';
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
  /**
   * Búsqueda por filtros estructurados (mes, categorías, medios de pago, estado).
   * El texto libre lo aplica el caso de uso (sin acentos), no el repositorio.
   */
  search(householdId: string, filters: Omit<ExpenseSearchFilters, 'text'>, limit: number): Promise<Expense[]>;
  /** Gastos eliminados, del más reciente al más antiguo. */
  findDeleted(householdId: string, limit: number): Promise<Expense[]>;
  restore(id: string): Promise<Expense>;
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

export interface CategoryUpdate {
  name?: string;
  icon?: string;
  color?: string;
}

export interface CategoryRepository {
  /** Por defecto sólo las vigentes; `includeArchived` para la pantalla de administración. */
  findAll(householdId: string, options?: { includeArchived?: boolean }): Promise<Category[]>;
  create(draft: CategoryDraft): Promise<Category>;
  update(id: string, changes: CategoryUpdate): Promise<Category>;
  setArchived(id: string, archived: boolean): Promise<Category>;
}

export type PaymentMethodUpdate = Partial<Pick<PaymentMethod, 'name' | 'type' | 'dueDay' | 'closingDay' | 'issuer' | 'lastFour'>>;

export interface PaymentMethodRepository {
  /** Por defecto sólo los activos; `includeInactive` incluye los archivados. */
  findAll(householdId: string, options?: { includeInactive?: boolean }): Promise<PaymentMethod[]>;
  create(method: Omit<PaymentMethod, 'id' | 'isActive'>): Promise<PaymentMethod>;
  update(id: string, changes: PaymentMethodUpdate): Promise<PaymentMethod>;
  setActive(id: string, active: boolean): Promise<PaymentMethod>;
}

export interface RecurringTemplateRepository {
  findActive(householdId: string): Promise<RecurringTemplate[]>;
  /** Todas: activas, pausadas y dadas de baja. */
  findAll(householdId: string): Promise<RecurringTemplate[]>;
  create(draft: RecurringTemplateDraft): Promise<RecurringTemplate>;
  findByConcept(householdId: string, concept: string): Promise<RecurringTemplate | null>;
  update(id: string, changes: RecurringTemplateUpdate): Promise<RecurringTemplate>;
  setActive(id: string, active: boolean): Promise<RecurringTemplate>;
  /** Da de baja: no se vuelve a pre-cargar después de `lastPeriod`. */
  end(id: string, lastPeriod: Period): Promise<RecurringTemplate>;
}

export interface HouseholdRepository {
  findForCurrentUser(): Promise<Household[]>;
  create(name: string, currency?: string): Promise<Household>;
  joinWithInviteCode(code: string): Promise<Household>;
  members(householdId: string): Promise<HouseholdMember[]>;
  setMyDisplayName(householdId: string, name: string): Promise<void>;
  regenerateInviteCode(householdId: string): Promise<string>;
}

/** Notificación de cambios remotos (Supabase Realtime) para refrescar la UI. */
export interface ExpenseChangeFeed {
  subscribe(householdId: string, onChange: () => void): () => void;
}

export interface AttachmentRepository {
  listForExpense(expenseId: string): Promise<Attachment[]>;
  /** Sube el archivo y registra el comprobante. `bytes` ya leídos del celular. */
  upload(householdId: string, expenseId: string, file: LocalFile, bytes: ArrayBuffer): Promise<Attachment>;
  remove(attachment: Attachment): Promise<void>;
  /** Dirección temporal (1 hora) para ver o descargar el archivo. */
  viewUrl(attachment: Attachment): Promise<string>;
}

/** Detalle de un gasto (consumos de un resumen de tarjeta). */
export interface ExpenseItemRepository {
  listForExpense(expenseId: string): Promise<ExpenseItem[]>;
  /** Detalle de varios gastos a la vez (exportar). */
  listForExpenses(expenseIds: string[]): Promise<ExpenseItem[]>;
  /** Reemplaza todo el detalle (reimportar el mismo resumen no duplica renglones). */
  replaceForExpense(householdId: string, expenseId: string, items: ExpenseItemDraft[]): Promise<ExpenseItem[]>;
}

/** Presupuestos del hogar (3.1). */
export interface BudgetRepository {
  findAll(householdId: string): Promise<Budget[]>;
  /** Fija (o quita, con `amount` null) el presupuesto desde ese mes en adelante. */
  set(householdId: string, categoryId: string | null, amount: number | null, from: Period): Promise<Budget>;
  /**
   * Reserva el aviso de un umbral para el mes: true sólo la primera vez (aunque
   * lo pidan dos celulares a la vez), así cada aviso sale una sola vez.
   */
  claimAlert(householdId: string, key: string, period: Period, threshold: 80 | 100): Promise<boolean>;
}
