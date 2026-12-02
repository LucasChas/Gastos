import type { Category } from '../../domain/entities/Category';
import type { Expense, ExpenseSearchFilters } from '../../domain/entities/Expense';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { CategoryRepository, ExpenseRepository, PaymentMethodRepository } from '../../domain/repositories';
import { normalizeConcept, round2 } from '../../domain/services/ExpenseAnalytics';

/** Máximo de gastos que se traen por búsqueda (un hogar rara vez llega a esto). */
export const SEARCH_LIMIT = 500;

export interface SearchResultItem {
  expense: Expense;
  category: Category | null;
  paymentMethod: PaymentMethod | null;
}

export interface SearchResult {
  items: SearchResultItem[];
  total: number;
  paid: number;
  pending: number;
  /** true si se alcanzó el límite y puede haber más resultados. */
  truncated: boolean;
}

/** Texto del gasto que se busca: concepto y notas, sin mayúsculas ni acentos. */
export function matchesText(expense: Pick<Expense, 'concept' | 'notes'>, text: string): boolean {
  const words = normalizeConcept(text).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeConcept(`${expense.concept} ${expense.notes ?? ''}`);
  return words.every((w) => haystack.includes(w));
}

/**
 * Al filtrar por una categoría principal (ej. Servicios) se incluyen sus
 * subcategorías (Luz, Agua, Gas, Internet y las propias).
 */
export function expandCategoryIds(selected: readonly string[], categories: readonly Category[]): string[] {
  const ids = new Set(selected);
  for (const c of categories) {
    if (c.parentId && ids.has(c.parentId)) ids.add(c.id);
  }
  return [...ids];
}

export class SearchExpenses {
  constructor(
    private readonly expenses: ExpenseRepository,
    private readonly categories: CategoryRepository,
    private readonly paymentMethods: PaymentMethodRepository,
  ) {}

  async execute(householdId: string, filters: ExpenseSearchFilters): Promise<SearchResult> {
    // Archivados incluidos: un gasto viejo de una categoría archivada también se busca.
    const [categories, methods] = await Promise.all([
      this.categories.findAll(householdId, { includeArchived: true }),
      this.paymentMethods.findAll(householdId, { includeInactive: true }),
    ]);
    const rows = await this.expenses.search(
      householdId,
      {
        period: filters.period ?? null,
        categoryIds: filters.categoryIds?.length ? expandCategoryIds(filters.categoryIds, categories) : undefined,
        paymentMethodIds: filters.paymentMethodIds,
        status: filters.status ?? null,
      },
      SEARCH_LIMIT,
    );

    const byCategory = new Map(categories.map((c) => [c.id, c]));
    const byMethod = new Map(methods.map((m) => [m.id, m]));
    const items = rows
      .filter((e) => matchesText(e, filters.text ?? ''))
      .map((expense) => ({
        expense,
        category: byCategory.get(expense.categoryId) ?? null,
        paymentMethod: expense.paymentMethodId ? byMethod.get(expense.paymentMethodId) ?? null : null,
      }));

    let total = 0;
    let paid = 0;
    for (const { expense } of items) {
      total += expense.amount;
      if (expense.status === 'paid') paid += expense.amount;
    }
    return { items, total: round2(total), paid: round2(paid), pending: round2(total - paid), truncated: rows.length >= SEARCH_LIMIT };
  }
}
