/**
 * Implementaciones en memoria de los puertos de persistencia.
 * Se usan en tests y en "modo demo" (cuando no hay credenciales de Supabase),
 * lo que permite probar la app con Expo Go sin backend.
 */
import type { Category } from '../../domain/entities/Category';
import type { Expense, ExpenseUpdate } from '../../domain/entities/Expense';
import type { Household } from '../../domain/entities/Household';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { RecurringTemplate, RecurringTemplateDraft } from '../../domain/entities/RecurringTemplate';
import { NotFoundError } from '../../domain/errors';
import { slugify } from '../../domain/entities/Category';
import type {
  CategoryDraft,
  CategoryRepository,
  ExpenseChangeFeed,
  ExpenseRepository,
  HouseholdRepository,
  PaymentMethodRepository,
  PersistableExpenseDraft,
  RecurringTemplateRepository,
  UpsertOutcome,
} from '../../domain/repositories';
import { normalizeConcept } from '../../domain/services/ExpenseAnalytics';
import type { Period } from '../../domain/value-objects/Period';

let sequence = 0;
export const newId = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${(sequence++).toString(36)}`;

type Listener = () => void;

export class InMemoryExpenseRepository implements ExpenseRepository, ExpenseChangeFeed {
  private readonly rows = new Map<string, Expense & { deleted?: boolean }>();
  private readonly listeners = new Set<Listener>();

  constructor(seed: Expense[] = []) {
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
    return [...this.rows.values()].filter((e) => !e.deleted);
  }

  async findById(id: string) {
    const row = this.rows.get(id);
    return row && !row.deleted ? { ...row } : null;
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
    if (onConflict === 'ignore' || existing.deleted) return { status: 'skipped', expense: null };
    const expense = await this.update(existing.id, {
      concept: draft.concept,
      amount: draft.amount,
      categoryId: draft.categoryId,
      expenseDate: draft.expenseDate,
      period: draft.period,
      dueDate: draft.dueDate ?? null,
    });
    return { status: 'updated', expense };
  }

  async update(id: string, changes: ExpenseUpdate): Promise<Expense> {
    const row = this.rows.get(id);
    if (!row || row.deleted) throw new NotFoundError('Gasto', id);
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
          e.dueDate !== null &&
          e.dueDate >= fromISO &&
          e.dueDate <= toISO,
      )
      .map((e) => ({ ...e }));
  }

  async softDelete(id: string) {
    const row = this.rows.get(id);
    if (row) this.rows.set(id, { ...row, deleted: true });
    this.emit();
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
    };
    this.categories.push(category);
    return category;
  }
  async findAll(householdId: string) {
    return this.categories
      .filter((c) => c.householdId === null || c.householdId === householdId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }
}

export class InMemoryPaymentMethodRepository implements PaymentMethodRepository {
  constructor(private readonly methods: PaymentMethod[] = []) {}
  async findAll(householdId: string) {
    return this.methods.filter((m) => m.householdId === householdId && m.isActive);
  }
  async create(method: Omit<PaymentMethod, 'id' | 'isActive'>) {
    const created: PaymentMethod = { ...method, id: newId('pm'), isActive: true };
    this.methods.push(created);
    return created;
  }
}

export class InMemoryRecurringTemplateRepository implements RecurringTemplateRepository {
  constructor(private readonly templates: RecurringTemplate[] = []) {}
  async findActive(householdId: string) {
    return this.templates.filter((t) => t.householdId === householdId && t.isActive);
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
    return template;
  }
}

export class InMemoryHouseholdRepository implements HouseholdRepository {
  constructor(private readonly households: Household[]) {}
  async findForCurrentUser() {
    return this.households;
  }
  async create(name: string, currency = 'ARS') {
    const household = { id: newId('hh'), name, currency, inviteCode: 'DEMO0000' };
    this.households.push(household);
    return household;
  }
  async joinWithInviteCode(): Promise<Household> {
    throw new Error('No disponible en modo demo');
  }
}
