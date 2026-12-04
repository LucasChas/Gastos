/**
 * Hooks de la Release 1: búsqueda, catálogo (categorías, medios de pago,
 * gastos fijos), hogar (miembros, eliminados) y cuenta.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Category } from '../../domain/entities/Category';
import type { ExpenseSearchFilters } from '../../domain/entities/Expense';
import type { PaymentMethod } from '../../domain/entities/PaymentMethod';
import type { RecurringTemplateUpdate } from '../../domain/entities/RecurringTemplate';
import type { CategoryDraft, CategoryUpdate, PaymentMethodUpdate } from '../../domain/repositories';
import { Period } from '../../domain/value-objects/Period';
import { useContainer, useHousehold, useSession } from '../providers/AppProviders';

const keys = {
  expenses: (h: string) => ['expenses', h] as const,
  search: (h: string, f: ExpenseSearchFilters) =>
    ['expenses', h, 'search', f.text ?? '', f.period?.key ?? 'all', f.categoryIds ?? [], f.paymentMethodIds ?? [], f.status ?? ''] as const,
  deleted: (h: string) => ['expenses', h, 'deleted'] as const,
  catalog: (h: string) => ['catalog', h] as const,
  adminCategories: (h: string) => ['catalog', h, 'admin-categories'] as const,
  adminMethods: (h: string) => ['catalog', h, 'admin-methods'] as const,
  templates: (h: string) => ['templates', h] as const,
  members: (h: string) => ['members', h] as const,
};

// ---------------------------------------------------------------------------
// Búsqueda
// ---------------------------------------------------------------------------
export function useExpenseSearch(filters: ExpenseSearchFilters, enabled: boolean) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.search(household.id, filters),
    queryFn: () => useCases.searchExpenses.execute(household.id, filters),
    enabled,
    placeholderData: (prev) => prev,
  });
}

// ---------------------------------------------------------------------------
// Categorías y medios de pago (incluye archivados)
// ---------------------------------------------------------------------------
export function useAdminCategories() {
  const { repositories } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.adminCategories(household.id),
    queryFn: () => repositories.categories.findAll(household.id, { includeArchived: true }),
  });
}

export function useCategoryMutations() {
  const { repositories, useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  // Invalida también el catálogo del formulario de gastos y las pantallas de gastos.
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: keys.catalog(household.id) });
    await queryClient.invalidateQueries({ queryKey: keys.expenses(household.id) });
  };
  return {
    create: useMutation({
      mutationFn: (draft: Omit<CategoryDraft, 'householdId'>) =>
        repositories.categories.create({ ...draft, householdId: household.id }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ category, changes, all }: { category: Category; changes: CategoryUpdate; all: Category[] }) =>
        useCases.manageCatalog.updateCategory(category, changes, all),
      onSuccess: invalidate,
    }),
    setArchived: useMutation({
      mutationFn: ({ category, archived }: { category: Category; archived: boolean }) =>
        useCases.manageCatalog.setCategoryArchived(category, archived),
      onSuccess: invalidate,
    }),
  };
}

export function useAdminPaymentMethods() {
  const { repositories } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.adminMethods(household.id),
    queryFn: () => repositories.paymentMethods.findAll(household.id, { includeInactive: true }),
  });
}

export function usePaymentMethodMutations() {
  const { repositories, useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: keys.catalog(household.id) });
    await queryClient.invalidateQueries({ queryKey: keys.expenses(household.id) });
  };
  return {
    create: useMutation({
      mutationFn: (method: Omit<PaymentMethod, 'id' | 'isActive' | 'householdId'>) =>
        repositories.paymentMethods.create({ ...method, householdId: household.id }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, changes }: { id: string; changes: PaymentMethodUpdate }) =>
        useCases.manageCatalog.updatePaymentMethod(id, changes),
      onSuccess: invalidate,
    }),
    setActive: useMutation({
      mutationFn: ({ id, active }: { id: string; active: boolean }) => useCases.manageCatalog.setPaymentMethodActive(id, active),
      onSuccess: invalidate,
    }),
  };
}

// ---------------------------------------------------------------------------
// Gastos fijos
// ---------------------------------------------------------------------------
export function useTemplates() {
  const { repositories } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.templates(household.id),
    queryFn: () => repositories.templates.findAll(household.id),
  });
}

export function useTemplateMutations() {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: keys.templates(household.id) });
  return {
    update: useMutation({
      mutationFn: ({ id, changes }: { id: string; changes: RecurringTemplateUpdate }) => useCases.manageCatalog.updateTemplate(id, changes),
      onSuccess: invalidate,
    }),
    setActive: useMutation({
      mutationFn: ({ id, active }: { id: string; active: boolean }) => useCases.manageCatalog.setTemplateActive(id, active),
      onSuccess: invalidate,
    }),
    end: useMutation({
      mutationFn: (id: string) => useCases.manageCatalog.endTemplate(id, Period.current()),
      onSuccess: invalidate,
    }),
  };
}

// ---------------------------------------------------------------------------
// Hogar: miembros, código y gastos eliminados
// ---------------------------------------------------------------------------
export function useMembers() {
  const { repositories } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.members(household.id),
    queryFn: () => repositories.households.members(household.id),
    staleTime: 5 * 60_000,
  });
}

export function useHouseholdMutations() {
  const { repositories } = useContainer();
  const household = useHousehold();
  const { reloadHouseholds } = useSession();
  const queryClient = useQueryClient();
  return {
    setMyName: useMutation({
      mutationFn: (name: string) => repositories.households.setMyDisplayName(household.id, name),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.members(household.id) }),
    }),
    regenerateCode: useMutation({
      mutationFn: () => repositories.households.regenerateInviteCode(household.id),
      // El código vive en el hogar cargado en la sesión.
      onSuccess: () => reloadHouseholds(),
    }),
  };
}

export function useDeletedExpenses() {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.deleted(household.id),
    queryFn: () => useCases.manageExpense.listDeleted(household.id),
  });
}

export function useRestoreExpense() {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => useCases.manageExpense.restore(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.expenses(household.id) }),
  });
}
