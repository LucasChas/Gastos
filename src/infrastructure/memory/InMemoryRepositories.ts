/**
 * Implementaciones en memoria de los puertos de persistencia.
 * Se usan en tests y en "modo demo" (cuando no hay credenciales de Supabase),
 * lo que permite probar la app con Expo Go sin backend.
 */
import type { Attachment, LocalFile } from '../../domain/entities/Attachment';
import type { Budget } from '../../domain/entities/Budget';
import { slugify, type Category } from '../../domain/entities/Category';
import type { Expense, ExpenseSearchFilters, ExpenseUpdate } from '../../domain/entities/Expense';
import type { ExpenseItem, ExpenseItemDraft } from '../../domain/entities/ExpenseItem';
import type { Household, HouseholdMember } from '../../domain/entities/Household';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type {
  RecurringTemplate,
  RecurringTemplateDraft,
  RecurringTemplateUpdate,
} from '../../domain/entities/RecurringTemplate';
import { NotFoundError } from '../../domain/errors';
import type {
  AttachmentRepository,
  BudgetRepository,
  CategoryDraft,
  CategoryRepository,
  CategoryUpdate,
  ExpenseChangeFeed,
  ExpenseItemRepository,
  ExpenseRepository,
  HouseholdRepository,
  PaymentMethodRepository,
  PaymentMethodUpdate,
  PersistableExpenseDraft,
  RecurringTemplateRepository,
  UpsertOutcome,
} from '../../domain/repositories';
import { normalizeConcept } from '../../domain/services/ExpenseAnalytics';
import type { Period } from '../../domain/value-objects/Period';

let sequence = 0;
export const newId = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${(sequence++).toString(36)}`;

/** Usuario del modo demo. */
export const DEMO_USER_ID = 'demo-user';

type Listener = () => void;

export class InMemoryExpenseRepository implements ExpenseRepository, ExpenseChangeFeed {
  private readonly rows = new Map<string, Expense>();
  private readonly listeners = new Set<Listener>();

  constructor(
    seed: Expense[] = [],
    /** Quién figura como autor de altas y bajas (en Supabase lo pone la base). */
    private readonly currentUserId: string = DEMO_USER_ID,
  ) {
    seed.forEach((e) => this.rows.set(e.id, e));
  }

  subscribe(_householdId: string, onChange: Listener): () => void {
    this.listeners.add(onChange);
    return () => this.listeners.delete(onChange);
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  private alive() {
    return [...this.rows.values()].filter((e) => !e.deletedAt);
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row && !row.deletedAt ? { ...row } : null;
  }

  async findByPeriodRange(householdId: string, from: Period, to: Period) {
    return this.alive()
      .filter((e) => e.householdId === householdId && e.period.compare(from) >= 0 && e.period.compare(to) <= 0)
      .map((e) => ({ ...e }));
  }

  async create(draft: PersistableExpenseDraft): Promise<Expense> {
    const now = new Date().toISOString();
    const expense: Expense = {
      id: newId('exp'),
      householdId: draft.householdId,
      concept: draft.concept,
      categoryId: draft.categoryId,
      paymentMethodId: draft.paymentMethodId ?? null,
      recurringTemplateId: draft.recurringTemplateId ?? null,
      amount: draft.amount,
      currency: draft.currency ?? 'ARS',
      expenseDate: draft.expenseDate,
      period: draft.period,
      dueDate: draft.dueDate ?? null,
      status: draft.status,
      paidAt: draft.status === 'paid' ? now : null,
      notes: draft.notes ?? null,
      sourceType: draft.sourceType,
      externalReferenceId: draft.externalReferenceId ?? null,
      isEstimated: draft.isEstimated ?? false,
      createdAt: now,
      updatedAt: now,
      createdBy: this.currentUserId,
      deletedAt: null,
      deletedBy: null,
    };
    this.rows.set(expense.id, expense);
    this.emit();
    return { ...expense };
  }

  async upsertByExternalReference(
    draft: PersistableExpenseDraft & { externalReferenceId: string },
    onConflict: 'update' | 'ignore',
  ): Promise<UpsertOutcome> {
    // Igual que el índice único de Postgres: incluye filas borradas (no resucita).
    const existing = [...this.rows.values()].find(
      (e) =>
        e.householdId === draft.householdId &&
        e.sourceType === draft.sourceType &&
        e.externalReferenceId === draft.externalReferenceId,
    );
    if (!existing) return { status: 'created', expense: await this.create(draft) };
    if (onConflict === 'ignore' || existing.deletedAt) return { status: 'skipped', expense: null };
    const expense = await this.update(existing.id, {
      concept: draft.concept,
      amount: draft.amount,
      categoryId: draft.categoryId,
      expenseDate: draft.expenseDate,
      period: draft.period,
      dueDate: draft.dueDate ?? null,
      isEstimated: draft.isEstimated ?? false,
    });
    return { status: 'updated', expense };
  }

  async update(id: string, changes: ExpenseUpdate): Promise<Expense> {
    const row = this.rows.get(id);
    if (!row || row.deletedAt) throw new NotFoundError('Gasto', id);
    const now = new Date().toISOString();
    const next: Expense = { ...row, ...changes, updatedAt: now };
    if (changes.status) next.paidAt = changes.status === 'paid' ? row.paidAt ?? now : null;
    this.rows.set(id, next);
    this.emit();
    return { ...next };
  }

  async findPendingWithDueDate(householdId: string, fromISO: string, toISO: string) {
    return this.alive()
      .filter(
        (e) =>
          e.householdId === householdId &&
          e.status === 'pending' &&
          e.dueDate != null &&
          e.dueDate >= fromISO &&
          e.dueDate <= toISO,
      )
      .map((e) => ({ ...e }));
  }

  async search(householdId: string, filters: Omit<ExpenseSearchFilters, 'text'>, limit: number) {
    const categories = filters.categoryIds?.length ? new Set(filters.categoryIds) : null;
    const methods = filters.paymentMethodIds?.length ? new Set(filters.paymentMethodIds) : null;
    return this.alive()
      .filter(
        (e) =>
          e.householdId === householdId &&
          (!filters.period || e.period.equals(filters.period)) &&
          (!categories || categories.has(e.categoryId)) &&
          (!methods || (e.paymentMethodId !== null && methods.has(e.paymentMethodId))) &&
          (!filters.status || e.status === filters.status),
      )
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((e) => ({ ...e }));
  }

  async softDelete(id: string) {
    const row = this.rows.get(id);
    if (row && !row.deletedAt) {
      this.rows.set(id, { ...row, deletedAt: new Date().toISOString(), deletedBy: this.currentUserId });
    }
    this.emit();
  }

  async findDeleted(householdId: string, limit: number) {
    return [...this.rows.values()]
      .filter((e) => e.householdId === householdId && e.deletedAt)
      .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
      .slice(0, limit)
      .map((e) => ({ ...e }));
  }

  async restore(id: string): Promise<Expense> {
    const row = this.rows.get(id);
    if (!row) throw new NotFoundError('Gasto', id);
    const next: Expense = { ...row, deletedAt: null, deletedBy: null, updatedAt: new Date().toISOString() };
    this.rows.set(id, next);
    this.emit();
    return { ...next };
  }
}

export class InMemoryCategoryRepository implements CategoryRepository {
  constructor(private readonly categories: Category[]) {}

  async create(draft: CategoryDraft): Promise<Category> {
    const siblings = this.categories.filter((c) => c.parentId === draft.parentId);
    const category: Category = {
      id: newId('cat'),
      householdId: draft.householdId,
      parentId: draft.parentId,
      slug: slugify(draft.name),
      name: draft.name.trim(),
      kind: draft.kind ?? 'variable',
      icon: draft.icon,
      color: draft.color,
      sortOrder: Math.max(0, ...siblings.map((c) => c.sortOrder)) + 1,
      isArchived: false,
    };
    this.categories.push(category);
    return category;
  }

  async findAll(householdId: string, options: { includeArchived?: boolean } = {}) {
    return this.categories
      .filter((c) => (c.householdId === null || c.householdId === householdId) && (options.includeArchived || !c.isArchived))
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({ ...c }));
  }

  private mutate(id: string, fn: (c: Category) => Category): Category {
    const i = this.categories.findIndex((c) => c.id === id);
    if (i < 0) throw new NotFoundError('Categoría', id);
    // Igual que la política de la base: las del sistema no se modifican.
    if (this.categories[i].householdId === null) throw new Error('Las categorías del sistema no se pueden modificar');
    this.categories[i] = fn(this.categories[i]);
    return { ...this.categories[i] };
  }

  async update(id: string, changes: CategoryUpdate) {
    return this.mutate(id, (c) => ({ ...c, ...changes, name: changes.name?.trim() ?? c.name }));
  }

  async setArchived(id: string, archived: boolean) {
    return this.mutate(id, (c) => ({ ...c, isArchived: archived }));
  }
}

export class InMemoryPaymentMethodRepository implements PaymentMethodRepository {
  constructor(private readonly methods: PaymentMethod[] = []) {}

  async findAll(householdId: string, options: { includeInactive?: boolean } = {}) {
    return this.methods
      .filter((m) => m.householdId === householdId && (options.includeInactive || m.isActive))
      .map((m) => ({ ...m }));
  }

  async create(method: Omit<PaymentMethod, 'id' | 'isActive'>) {
    const created: PaymentMethod = { ...method, id: newId('pm'), isActive: true };
    this.methods.push(created);
    return { ...created };
  }

  private mutate(id: string, fn: (m: PaymentMethod) => PaymentMethod) {
    const i = this.methods.findIndex((m) => m.id === id);
    if (i < 0) throw new NotFoundError('Medio de pago', id);
    this.methods[i] = fn(this.methods[i]);
    return { ...this.methods[i] };
  }

  async update(id: string, changes: PaymentMethodUpdate) {
    return this.mutate(id, (m) => ({ ...m, ...changes }));
  }

  async setActive(id: string, active: boolean) {
    return this.mutate(id, (m) => ({ ...m, isActive: active }));
  }
}

export class InMemoryRecurringTemplateRepository implements RecurringTemplateRepository {
  constructor(private readonly templates: RecurringTemplate[] = []) {}

  async findActive(householdId: string) {
    return this.templates.filter((t) => t.householdId === householdId && t.isActive).map((t) => ({ ...t }));
  }

  async findAll(householdId: string) {
    return this.templates.filter((t) => t.householdId === householdId).map((t) => ({ ...t }));
  }

  async findByConcept(householdId: string, concept: string) {
    const key = normalizeConcept(concept);
    return this.templates.find((t) => t.householdId === householdId && normalizeConcept(t.concept) === key) ?? null;
  }

  async create(draft: RecurringTemplateDraft) {
    const template: RecurringTemplate = {
      id: newId('tpl'),
      householdId: draft.householdId,
      concept: draft.concept,
      categoryId: draft.categoryId,
      paymentMethodId: draft.paymentMethodId ?? null,
      estimatedAmount: draft.estimatedAmount,
      useLastAmount: draft.useLastAmount ?? true,
      dueDay: draft.dueDay ?? null,
      startPeriod: draft.startPeriod,
      endPeriod: null,
      isActive: true,
      notes: draft.notes ?? null,
      preferredSource: 'manual',
    };
    this.templates.push(template);
    return { ...template };
  }

  private mutate(id: string, fn: (t: RecurringTemplate) => RecurringTemplate) {
    const i = this.templates.findIndex((t) => t.id === id);
    if (i < 0) throw new NotFoundError('Gasto fijo', id);
    this.templates[i] = fn(this.templates[i]);
    return { ...this.templates[i] };
  }

  async update(id: string, changes: RecurringTemplateUpdate) {
    return this.mutate(id, (t) => ({ ...t, ...changes }));
  }

  async setActive(id: string, active: boolean) {
    return this.mutate(id, (t) => ({ ...t, isActive: active }));
  }

  async end(id: string, lastPeriod: Period) {
    return this.mutate(id, (t) => ({
      ...t,
      isActive: false,
      // Igual que el CHECK de la base: el fin no puede ser anterior al inicio.
      endPeriod: lastPeriod.compare(t.startPeriod) < 0 ? t.startPeriod : lastPeriod,
    }));
  }
}

export class InMemoryHouseholdRepository implements HouseholdRepository {
  private readonly names = new Map<string, string>();

  constructor(
    private readonly households: Household[],
    private readonly currentUserId: string = DEMO_USER_ID,
  ) {}

  async findForCurrentUser() {
    return this.households.map((h) => ({ ...h }));
  }

  async create(name: string, currency = 'ARS') {
    const household = { id: newId('hh'), name, currency, inviteCode: 'DEMO0000' };
    this.households.push(household);
    return household;
  }

  async joinWithInviteCode(): Promise<Household> {
    throw new Error('No disponible en modo demo');
  }

  async members(householdId: string): Promise<HouseholdMember[]> {
    if (!this.households.some((h) => h.id === householdId)) return [];
    return [
      {
        userId: this.currentUserId,
        displayName: this.names.get(householdId) ?? 'Usuario demo',
        role: 'owner',
        joinedAt: '2026-06-01T12:00:00.000Z',
        isMe: true,
      },
    ];
  }

  async setMyDisplayName(householdId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 40) throw new Error('El nombre tiene que tener entre 1 y 40 caracteres');
    this.names.set(householdId, trimmed);
  }

  async regenerateInviteCode(householdId: string) {
    const household = this.households.find((h) => h.id === householdId);
    if (!household) throw new NotFoundError('Hogar', householdId);
    household.inviteCode = Math.random().toString(36).slice(2, 10).toUpperCase().padEnd(8, '0');
    return household.inviteCode;
  }
}

/** Demo y tests: el "archivo" queda en la URI local del celular. */
export class InMemoryAttachmentRepository implements AttachmentRepository {
  private items: Attachment[] = [];
  private seq = 0;

  async listForExpense(expenseId: string) {
    return this.items.filter((a) => a.expenseId === expenseId);
  }

  async upload(householdId: string, expenseId: string, file: LocalFile, bytes: ArrayBuffer) {
    const attachment: Attachment = {
      id: `att-${++this.seq}`,
      householdId,
      expenseId,
      storagePath: file.uri,
      fileName: file.name,
      mimeType: file.mimeType,
      sizeBytes: bytes.byteLength,
      uploadedBy: 'demo-user',
      createdAt: new Date().toISOString(),
    };
    this.items.push(attachment);
    return attachment;
  }

  async remove(attachment: Attachment) {
    this.items = this.items.filter((a) => a.id !== attachment.id);
  }

  async viewUrl(attachment: Attachment) {
    return attachment.storagePath;
  }
}

export class InMemoryExpenseItemRepository implements ExpenseItemRepository {
  private items: ExpenseItem[] = [];

  async listForExpense(expenseId: string) {
    return this.items.filter((i) => i.expenseId === expenseId).sort((a, b) => a.position - b.position);
  }

  async listForExpenses(expenseIds: string[]) {
    const ids = new Set(expenseIds);
    return this.items.filter((i) => ids.has(i.expenseId)).sort((a, b) => a.position - b.position);
  }

  async replaceForExpense(_householdId: string, expenseId: string, drafts: ExpenseItemDraft[]) {
    this.items = this.items.filter((i) => i.expenseId !== expenseId);
    const created = drafts.map((d, position) => ({ ...d, id: newId('item'), expenseId, position }));
    this.items.push(...created);
    return created;
  }
}

export class InMemoryBudgetRepository implements BudgetRepository {
  private budgets: Budget[] = [];
  private readonly alerts = new Set<string>();

  async findAll(householdId: string) {
    return this.budgets.filter((b) => b.householdId === householdId).map((b) => ({ ...b }));
  }

  async set(householdId: string, categoryId: string | null, amount: number | null, from: Period) {
    const same = (b: Budget) => b.householdId === householdId && b.categoryId === categoryId && b.validFrom.equals(from);
    const existing = this.budgets.find(same);
    if (existing) {
      existing.amount = amount;
      return { ...existing };
    }
    const created: Budget = { id: newId('bud'), householdId, categoryId, amount, validFrom: from };
    this.budgets.push(created);
    return { ...created };
  }

  async claimAlert(householdId: string, key: string, period: Period, threshold: 80 | 100) {
    const id = `${householdId}|${key}|${period.key}|${threshold}`;
    if (this.alerts.has(id)) return false;
    this.alerts.add(id);
    return true;
  }
}
