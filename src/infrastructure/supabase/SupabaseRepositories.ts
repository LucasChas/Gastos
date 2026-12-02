import type { SupabaseClient } from '@supabase/supabase-js';
import type { Expense, ExpenseSearchFilters, ExpenseUpdate } from '../../domain/entities/Expense';
import type { HouseholdMember } from '../../domain/entities/Household';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { RecurringTemplateDraft, RecurringTemplateUpdate } from '../../domain/entities/RecurringTemplate';
import { slugify } from '../../domain/entities/Category';
import type {
  CategoryDraft,
  CategoryRepository,
  CategoryUpdate,
  PaymentMethodUpdate,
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
import {
  fromDraft,
  fromUpdate,
  toCategory,
  toExpense,
  toHousehold,
  toPaymentMethod,
  toRecurringTemplate,
  type CategoryRow,
  type ExpenseRow,
  type HouseholdRow,
  type PaymentMethodRow,
  type RecurringTemplateRow,
} from './mappers';

const UNIQUE_VIOLATION = '23505';

/** Lanza el error de PostgREST (conservando el código SQLSTATE) o devuelve los datos. */
function unwrap({ data, error }: { data: unknown; error: { message: string; code?: string } | null }): unknown {
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}

async function currentUserId(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.auth.getSession();
  return data.session?.user.id ?? null;
}

export class SupabaseExpenseRepository implements ExpenseRepository {
  constructor(private readonly db: SupabaseClient) {}

  private table() {
    return this.db.from('expenses');
  }

  async findById(id: string): Promise<Expense | null> {
    const row = unwrap(await this.table().select('*').eq('id', id).is('deleted_at', null).maybeSingle());
    return row ? toExpense(row as ExpenseRow) : null;
  }

  async findByPeriodRange(householdId: string, from: Period, to: Period): Promise<Expense[]> {
    const rows = unwrap(
      await this.table()
        .select('*')
        .eq('household_id', householdId)
        .is('deleted_at', null)
        .gte('period', from.toISODate())
        .lte('period', to.toISODate())
        .order('expense_date', { ascending: false }),
    );
    return (rows as ExpenseRow[]).map(toExpense);
  }

  async create(draft: PersistableExpenseDraft): Promise<Expense> {
    const row = unwrap(
      await this.table().insert(fromDraft(draft, await currentUserId(this.db))).select('*').single(),
    );
    return toExpense(row as ExpenseRow);
  }

  async upsertByExternalReference(
    draft: PersistableExpenseDraft & { externalReferenceId: string },
    onConflict: 'update' | 'ignore',
  ): Promise<UpsertOutcome> {
    const existing = unwrap(
      await this.table()
        .select('id, deleted_at')
        .eq('household_id', draft.householdId)
        .eq('source_type', draft.sourceType)
        .eq('external_reference_id', draft.externalReferenceId)
        .maybeSingle(),
    ) as { id: string; deleted_at: string | null } | null;

    if (!existing) {
      try {
        return { status: 'created', expense: await this.create(draft) };
      } catch (e) {
        // Otro dispositivo del hogar lo insertó en paralelo.
        if ((e as { code?: string }).code === UNIQUE_VIOLATION) return { status: 'skipped', expense: null };
        throw e;
      }
    }
    if (onConflict === 'ignore' || existing.deleted_at) return { status: 'skipped', expense: null };

    // Sólo se actualizan los datos que provienen del origen; estado y notas son del usuario.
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
    const row = unwrap(await this.table().update(fromUpdate(changes)).eq('id', id).select('*').single());
    return toExpense(row as ExpenseRow);
  }

  async findPendingWithDueDate(householdId: string, fromISO: string, toISO: string): Promise<Expense[]> {
    const rows = unwrap(
      await this.table()
        .select('*')
        .eq('household_id', householdId)
        .eq('status', 'pending')
        .is('deleted_at', null)
        .gte('due_date', fromISO)
        .lte('due_date', toISO)
        .order('due_date'),
    );
    return (rows as ExpenseRow[]).map(toExpense);
  }

  async softDelete(id: string): Promise<void> {
    // deleted_by lo completa la base (trigger) con el usuario autenticado.
    unwrap(await this.table().update({ deleted_at: new Date().toISOString() }).eq('id', id));
  }

  async search(householdId: string, filters: Omit<ExpenseSearchFilters, 'text'>, limit: number): Promise<Expense[]> {
    let query = this.table().select('*').eq('household_id', householdId).is('deleted_at', null);
    if (filters.period) query = query.eq('period', filters.period.toISODate());
    if (filters.categoryIds?.length) query = query.in('category_id', filters.categoryIds);
    if (filters.paymentMethodIds?.length) query = query.in('payment_method_id', filters.paymentMethodIds);
    if (filters.status) query = query.eq('status', filters.status);
    const rows = unwrap(
      await query.order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(limit),
    );
    return (rows as ExpenseRow[]).map(toExpense);
  }

  async findDeleted(householdId: string, limit: number): Promise<Expense[]> {
    const rows = unwrap(
      await this.table()
        .select('*')
        .eq('household_id', householdId)
        .not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false })
        .limit(limit),
    );
    return (rows as ExpenseRow[]).map(toExpense);
  }

  async restore(id: string): Promise<Expense> {
    const row = unwrap(await this.table().update({ deleted_at: null }).eq('id', id).select('*').single());
    return toExpense(row as ExpenseRow);
  }
}

export class SupabaseCategoryRepository implements CategoryRepository {
  constructor(private readonly db: SupabaseClient) {}

  async findAll(householdId: string, options: { includeArchived?: boolean } = {}) {
    let query = this.db.from('categories').select('*').or(`household_id.is.null,household_id.eq.${householdId}`);
    if (!options.includeArchived) query = query.eq('is_archived', false);
    const rows = unwrap(await query.order('sort_order').order('name'));
    return (rows as CategoryRow[]).map(toCategory);
  }

  async update(id: string, changes: CategoryUpdate) {
    const row: Record<string, unknown> = {};
    if (changes.name !== undefined) row.name = changes.name.trim();
    if (changes.icon !== undefined) row.icon = changes.icon;
    if (changes.color !== undefined) row.color = changes.color;
    // La política RLS sólo permite modificar categorías del hogar (no las del sistema).
    const data = unwrap(await this.db.from('categories').update(row).eq('id', id).select('*').single());
    return toCategory(data as CategoryRow);
  }

  async setArchived(id: string, archived: boolean) {
    const data = unwrap(await this.db.from('categories').update({ is_archived: archived }).eq('id', id).select('*').single());
    return toCategory(data as CategoryRow);
  }

  async create(draft: CategoryDraft) {
    const base = slugify(draft.name);
    // El slug es único por hogar: si choca, se agrega un sufijo.
    for (let attempt = 0; attempt < 3; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
      const { data, error } = await this.db
        .from('categories')
        .insert({
          household_id: draft.householdId,
          parent_id: draft.parentId,
          slug,
          name: draft.name.trim(),
          kind: draft.kind ?? 'variable',
          icon: draft.icon,
          color: draft.color,
          sort_order: 1000,
        })
        .select('*')
        .single();
      if (!error) return toCategory(data as CategoryRow);
      if (error.code !== UNIQUE_VIOLATION) throw Object.assign(new Error(error.message), { code: error.code });
    }
    throw new Error('Ya existe una categoría con ese nombre.');
  }
}

export class SupabasePaymentMethodRepository implements PaymentMethodRepository {
  constructor(private readonly db: SupabaseClient) {}

  async findAll(householdId: string, options: { includeInactive?: boolean } = {}) {
    let query = this.db.from('payment_methods').select('*').eq('household_id', householdId);
    if (!options.includeInactive) query = query.eq('is_active', true);
    const rows = unwrap(await query.order('name'));
    return (rows as PaymentMethodRow[]).map(toPaymentMethod);
  }

  async update(id: string, changes: PaymentMethodUpdate) {
    const row: Record<string, unknown> = {};
    if (changes.name !== undefined) row.name = changes.name.trim();
    if (changes.type !== undefined) row.type = changes.type;
    if (changes.dueDay !== undefined) row.due_day = changes.dueDay;
    if (changes.closingDay !== undefined) row.closing_day = changes.closingDay;
    if (changes.issuer !== undefined) row.issuer = changes.issuer;
    if (changes.lastFour !== undefined) row.last_four = changes.lastFour;
    const data = unwrap(await this.db.from('payment_methods').update(row).eq('id', id).select('*').single());
    return toPaymentMethod(data as PaymentMethodRow);
  }

  async setActive(id: string, active: boolean) {
    const data = unwrap(await this.db.from('payment_methods').update({ is_active: active }).eq('id', id).select('*').single());
    return toPaymentMethod(data as PaymentMethodRow);
  }

  async create(m: Omit<PaymentMethod, 'id' | 'isActive'>) {
    const row = unwrap(
      await this.db
        .from('payment_methods')
        .insert({
          household_id: m.householdId,
          name: m.name,
          type: m.type,
          issuer: m.issuer,
          last_four: m.lastFour,
          closing_day: m.closingDay,
          due_day: m.dueDay,
        })
        .select('*')
        .single(),
    );
    return toPaymentMethod(row as PaymentMethodRow);
  }
}

export class SupabaseRecurringTemplateRepository implements RecurringTemplateRepository {
  constructor(private readonly db: SupabaseClient) {}

  async findActive(householdId: string) {
    const rows = unwrap(
      await this.db.from('recurring_templates').select('*').eq('household_id', householdId).eq('is_active', true),
    );
    return (rows as RecurringTemplateRow[]).map(toRecurringTemplate);
  }

  async findAll(householdId: string) {
    const rows = unwrap(await this.db.from('recurring_templates').select('*').eq('household_id', householdId).order('concept'));
    return (rows as RecurringTemplateRow[]).map(toRecurringTemplate);
  }

  async update(id: string, c: RecurringTemplateUpdate) {
    const row: Record<string, unknown> = {};
    if (c.concept !== undefined) row.concept = c.concept.trim();
    if (c.categoryId !== undefined) row.category_id = c.categoryId;
    if (c.paymentMethodId !== undefined) row.payment_method_id = c.paymentMethodId;
    if (c.estimatedAmount !== undefined) row.estimated_amount = c.estimatedAmount;
    if (c.useLastAmount !== undefined) row.use_last_amount = c.useLastAmount;
    if (c.dueDay !== undefined) row.due_day = c.dueDay;
    if (c.notes !== undefined) row.notes = c.notes;
    const data = unwrap(await this.db.from('recurring_templates').update(row).eq('id', id).select('*').single());
    return toRecurringTemplate(data as RecurringTemplateRow);
  }

  async setActive(id: string, active: boolean) {
    const data = unwrap(
      await this.db.from('recurring_templates').update({ is_active: active }).eq('id', id).select('*').single(),
    );
    return toRecurringTemplate(data as RecurringTemplateRow);
  }

  async end(id: string, lastPeriod: Period) {
    const current = unwrap(await this.db.from('recurring_templates').select('start_period').eq('id', id).single()) as {
      start_period: string;
    };
    // El CHECK de la tabla exige end_period >= start_period.
    const end = current.start_period > lastPeriod.toISODate() ? current.start_period : lastPeriod.toISODate();
    const data = unwrap(
      await this.db.from('recurring_templates').update({ is_active: false, end_period: end }).eq('id', id).select('*').single(),
    );
    return toRecurringTemplate(data as RecurringTemplateRow);
  }

  async findByConcept(householdId: string, concept: string) {
    const rows = unwrap(await this.db.from('recurring_templates').select('*').eq('household_id', householdId));
    const key = normalizeConcept(concept);
    const match = (rows as RecurringTemplateRow[]).find((r) => normalizeConcept(r.concept) === key);
    return match ? toRecurringTemplate(match) : null;
  }

  async create(d: RecurringTemplateDraft) {
    const row = unwrap(
      await this.db
        .from('recurring_templates')
        .insert({
          household_id: d.householdId,
          concept: d.concept,
          category_id: d.categoryId,
          payment_method_id: d.paymentMethodId ?? null,
          estimated_amount: d.estimatedAmount,
          use_last_amount: d.useLastAmount ?? true,
          due_day: d.dueDay ?? null,
          start_period: d.startPeriod.toISODate(),
          notes: d.notes ?? null,
          created_by: await currentUserId(this.db),
        })
        .select('*')
        .single(),
    );
    return toRecurringTemplate(row as RecurringTemplateRow);
  }
}

export class SupabaseHouseholdRepository implements HouseholdRepository {
  constructor(private readonly db: SupabaseClient) {}

  async findForCurrentUser() {
    const rows = unwrap(await this.db.from('households').select('id, name, currency, invite_code').order('created_at'));
    return (rows as HouseholdRow[]).map(toHousehold);
  }

  async create(name: string, currency = 'ARS') {
    const row = unwrap(await this.db.rpc('create_household', { p_name: name, p_currency: currency }).single());
    return toHousehold(row as HouseholdRow);
  }

  async joinWithInviteCode(code: string) {
    const row = unwrap(await this.db.rpc('join_household', { p_invite_code: code }).single());
    return toHousehold(row as HouseholdRow);
  }

  async members(householdId: string): Promise<HouseholdMember[]> {
    const rows = unwrap(await this.db.rpc('household_members_view', { p_household_id: householdId })) as {
      user_id: string;
      display_name: string;
      role: 'owner' | 'member';
      joined_at: string;
      is_me: boolean;
    }[];
    return rows.map((r) => ({
      userId: r.user_id,
      displayName: r.display_name,
      role: r.role,
      joinedAt: r.joined_at,
      isMe: r.is_me,
    }));
  }

  async setMyDisplayName(householdId: string, name: string) {
    unwrap(await this.db.rpc('set_my_display_name', { p_household_id: householdId, p_name: name }));
  }

  async regenerateInviteCode(householdId: string) {
    return unwrap(await this.db.rpc('regenerate_invite_code', { p_household_id: householdId })) as string;
  }
}

/** Supabase Realtime: cualquier cambio de otro miembro del hogar refresca la UI. */
export class SupabaseExpenseChangeFeed implements ExpenseChangeFeed {
  constructor(private readonly db: SupabaseClient) {}

  subscribe(householdId: string, onChange: () => void): () => void {
    const channel = this.db
      .channel(`expenses:${householdId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses', filter: `household_id=eq.${householdId}` },
        () => onChange(),
      )
      .subscribe();
    return () => {
      void this.db.removeChannel(channel);
    };
  }
}
