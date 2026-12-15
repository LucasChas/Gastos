import type { SupabaseClient } from '@supabase/supabase-js';
import type { Budget } from '../../domain/entities/Budget';
import type { BudgetRepository } from '../../domain/repositories';
import { Period } from '../../domain/value-objects/Period';

interface BudgetRow {
  id: string;
  household_id: string;
  category_id: string | null;
  amount: number | string | null;
  valid_from: string;
}

const toBudget = (r: BudgetRow): Budget => ({
  id: r.id,
  householdId: r.household_id,
  categoryId: r.category_id,
  amount: r.amount === null ? null : Number(r.amount),
  validFrom: Period.parse(r.valid_from),
});

export class SupabaseBudgetRepository implements BudgetRepository {
  constructor(private readonly db: SupabaseClient) {}

  async findAll(householdId: string): Promise<Budget[]> {
    const { data, error } = await this.db.from('budgets').select('*').eq('household_id', householdId).order('valid_from');
    if (error) throw new Error(error.message);
    return (data as BudgetRow[]).map(toBudget);
  }

  async set(householdId: string, categoryId: string | null, amount: number | null, from: Period): Promise<Budget> {
    // Un cambio en el mismo mes reemplaza al anterior de ese mes; si no, es una versión nueva.
    let query = this.db.from('budgets').select('id').eq('household_id', householdId).eq('valid_from', from.toISODate());
    query = categoryId === null ? query.is('category_id', null) : query.eq('category_id', categoryId);
    const found = await query.maybeSingle();
    if (found.error) throw new Error(found.error.message);
    const existing = found.data as { id: string } | null;

    const result = existing
      ? await this.db.from('budgets').update({ amount }).eq('id', existing.id).select('*').single()
      : await this.db
          .from('budgets')
          .insert({ household_id: householdId, category_id: categoryId, amount, valid_from: from.toISODate() })
          .select('*')
          .single();
    if (result.error) throw new Error(result.error.message);
    return toBudget(result.data as BudgetRow);
  }

  async claimAlert(householdId: string, key: string, period: Period, threshold: 80 | 100): Promise<boolean> {
    const { data, error } = await this.db.rpc('claim_budget_alert', {
      p_household_id: householdId,
      p_budget_key: key,
      p_period: period.toISODate(),
      p_threshold: threshold,
    });
    if (error) throw new Error(error.message);
    return data === true;
  }
}
