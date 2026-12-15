import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExpenseItem, ExpenseItemDraft } from '../../domain/entities/ExpenseItem';
import type { ExpenseItemRepository } from '../../domain/repositories';

interface ExpenseItemRow {
  id: string;
  expense_id: string;
  position: number;
  item_date: string | null;
  description: string;
  amount: number | string;
  usd_amount: number | string | null;
  installment: string | null;
  group_label: string | null;
  notes: string | null;
}

const toItem = (r: ExpenseItemRow): ExpenseItem => ({
  id: r.id,
  expenseId: r.expense_id,
  position: r.position,
  date: r.item_date,
  description: r.description,
  amount: Number(r.amount),
  usdAmount: r.usd_amount === null ? null : Number(r.usd_amount),
  installment: r.installment,
  group: r.group_label,
  notes: r.notes,
});

export class SupabaseExpenseItemRepository implements ExpenseItemRepository {
  constructor(private readonly db: SupabaseClient) {}

  async listForExpense(expenseId: string): Promise<ExpenseItem[]> {
    const { data, error } = await this.db.from('expense_items').select('*').eq('expense_id', expenseId).order('position');
    if (error) throw new Error(error.message);
    return (data as ExpenseItemRow[]).map(toItem);
  }

  async listForExpenses(expenseIds: string[]): Promise<ExpenseItem[]> {
    const out: ExpenseItem[] = [];
    // De a 100 ids para no pasar el largo máximo de la URL.
    for (let i = 0; i < expenseIds.length; i += 100) {
      const { data, error } = await this.db
        .from('expense_items')
        .select('*')
        .in('expense_id', expenseIds.slice(i, i + 100))
        .order('position');
      if (error) throw new Error(error.message);
      out.push(...(data as ExpenseItemRow[]).map(toItem));
    }
    return out;
  }

  async replaceForExpense(householdId: string, expenseId: string, items: ExpenseItemDraft[]): Promise<ExpenseItem[]> {
    const removed = await this.db.from('expense_items').delete().eq('expense_id', expenseId);
    if (removed.error) throw new Error(removed.error.message);
    if (!items.length) return [];
    const { data, error } = await this.db
      .from('expense_items')
      .insert(
        items.map((i, position) => ({
          household_id: householdId,
          expense_id: expenseId,
          position,
          item_date: i.date,
          description: i.description.slice(0, 200),
          amount: i.amount,
          usd_amount: i.usdAmount,
          installment: i.installment,
          group_label: i.group,
          notes: i.notes,
        })),
      )
      .select('*');
    if (error) throw new Error(error.message);
    return (data as ExpenseItemRow[]).map(toItem).sort((a, b) => a.position - b.position);
  }
}
