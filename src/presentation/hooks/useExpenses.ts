import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { RegisterManualExpenseInput } from '../../application/use-cases/RegisterManualExpense';
import type { ImportConfirmation, ImportPreview } from '../../application/use-cases/ImportStatement';
import type { LocalFile } from '../../domain/entities/Attachment';
import type { Expense, ExpenseStatus, ExpenseUpdate } from '../../domain/entities/Expense';
import type { ComparisonGrouping } from '../../domain/services/ExpenseAnalytics';
import type { PriceIndex } from '../../domain/services/PriceIndex';
import { Period } from '../../domain/value-objects/Period';
import { alertText } from '../../application/use-cases/ManageBudgets';
import { useContainer, useHousehold } from '../providers/AppProviders';

/** Todas las claves de gastos cuelgan de ['expenses', householdId] para invalidar en bloque. */
const keys = {
  all: (h: string) => ['expenses', h] as const,
  dashboard: (h: string, p: Period) => ['expenses', h, 'dashboard', p.key] as const,
  stats: (h: string, p: Period, g: ComparisonGrouping) => ['expenses', h, 'stats', p.key, g] as const,
  detail: (h: string, id: string) => ['expenses', h, 'detail', id] as const,
  upcoming: (h: string) => ['expenses', h, 'upcoming'] as const,
  catalog: (h: string) => ['catalog', h] as const,
  budgets: (h: string, p: Period) => ['expenses', h, 'budgets', p.key] as const,
  budgetSettings: (h: string, p: Period) => ['expenses', h, 'budget-settings', p.key] as const,
  year: (h: string, y: number, real: boolean) => ['expenses', h, 'year', y, real] as const,
  sameMonth: (h: string, p: Period, real: boolean) => ['expenses', h, 'same-month', p.key, real] as const,
};

/** IPC del INDEC; se baja sólo si se pide "en pesos de hoy" y se guarda medio día. */
export function usePriceIndex(enabled: boolean) {
  const { priceIndex } = useContainer();
  return useQuery({
    queryKey: ['price-index'],
    queryFn: () => priceIndex.fetch(),
    enabled,
    staleTime: 12 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
}

export function useYearStatistics(year: number, index: PriceIndex | null) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.year(household.id, year, Boolean(index)),
    queryFn: () => useCases.getYearStatistics.year(household.id, year, index),
  });
}

export function useSameMonthComparison(period: Period, index: PriceIndex | null) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.sameMonth(household.id, period, Boolean(index)),
    queryFn: () => useCases.getYearStatistics.sameMonth(household.id, period, index),
  });
}

/**
 * Después de cargar o cambiar gastos: si un presupuesto del mes cruzó el 80 % o el
 * 100 %, avisa una sola vez (notificación en este celular; en la app lo ven todos).
 */
function useBudgetAlerts() {
  const { useCases, reminders } = useContainer();
  const household = useHousehold();
  return (periods: Period[]) => {
    const unique = [...new Map(periods.map((p) => [p.key, p])).values()];
    for (const period of unique) {
      useCases.manageBudgets
        .newAlerts(household.id, period)
        .then((alerts) => Promise.all(alerts.map((a) => {
          const { title, body } = alertText(a, period.label.toLowerCase());
          return reminders.notifyNow(title, body);
        })))
        .catch(() => {});
    }
  };
}

export function useBudgetLines(period: Period) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.budgets(household.id, period),
    queryFn: () => useCases.manageBudgets.lines(household.id, period),
  });
}

export function useBudgetSettings(period: Period) {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  return {
    settings: useQuery({
      queryKey: keys.budgetSettings(household.id, period),
      queryFn: () => useCases.manageBudgets.settings(household.id, period),
    }),
    set: useMutation({
      mutationFn: ({ categoryId, amount }: { categoryId: string | null; amount: number | null }) =>
        useCases.manageBudgets.set(household.id, categoryId, amount, period),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all(household.id) }),
    }),
  };
}

export function useMonthlyDashboard(period: Period) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.dashboard(household.id, period),
    queryFn: () => useCases.getMonthlyDashboard.execute(household.id, period),
  });
}

export function useMonthlyStatistics(period: Period, grouping: ComparisonGrouping) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.stats(household.id, period, grouping),
    queryFn: () => useCases.getMonthlyStatistics.execute(household.id, period, { grouping }),
  });
}

export function useExpense(id: string | undefined) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.detail(household.id, id ?? ''),
    queryFn: () => useCases.manageExpense.get(id!),
    enabled: Boolean(id),
  });
}

/** Gastos pendientes con vencimiento (vencidos recientes y próximos 60 días). */
export function useUpcomingDues() {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.upcoming(household.id),
    queryFn: () => useCases.getUpcomingDues.execute(household.id, new Date()),
  });
}

/** Categorías y medios de pago del hogar. */
export function useCatalog() {
  const { repositories } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: keys.catalog(household.id),
    queryFn: async () => {
      const [categories, paymentMethods] = await Promise.all([
        repositories.categories.findAll(household.id),
        repositories.paymentMethods.findAll(household.id),
      ]);
      return { categories, paymentMethods };
    },
    staleTime: 5 * 60_000,
  });
}

export function useExpenseMutations() {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: keys.all(household.id) });
  const checkBudgets = useBudgetAlerts();

  return {
    register: useMutation({
      mutationFn: (input: Omit<RegisterManualExpenseInput, 'householdId'>) =>
        useCases.registerManualExpense.execute({ ...input, householdId: household.id }),
      onSuccess: (expense) => {
        checkBudgets([expense.period]);
        return invalidate();
      },
    }),
    update: useMutation({
      mutationFn: ({ id, changes }: { id: string; changes: ExpenseUpdate }) =>
        useCases.manageExpense.update(id, changes),
      onSuccess: (expense) => {
        checkBudgets([expense.period]);
        return invalidate();
      },
    }),
    setStatus: useMutation({
      mutationFn: ({ id, status }: { id: string; status: ExpenseStatus }) =>
        useCases.manageExpense.setStatus(id, status),
      onSuccess: invalidate,
    }),
    markPaid: useMutation({
      mutationFn: ({ id, paymentMethodId }: { id: string; paymentMethodId?: string | null }) =>
        useCases.manageExpense.markPaid(id, paymentMethodId),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: string) => useCases.manageExpense.delete(id),
      onSuccess: invalidate,
    }),
    prepareRecurring: useMutation({
      mutationFn: (period: Period) => useCases.prepareRecurringExpenses.execute(household.id, period),
      onSuccess: invalidate,
    }),
  };
}

/**
 * Al abrir el mes en curso se pre-cargan automáticamente los gastos fijos
 * (para otros meses hay un botón explícito en el Dashboard). Una vez por período y sesión; la operación es idempotente.
 */
export function useAutoPrepareRecurring(period: Period) {
  const { prepareRecurring } = useExpenseMutations();
  const done = useRef(new Set<string>());
  const { mutate } = prepareRecurring;

  useEffect(() => {
    if (!period.equals(Period.current()) || done.current.has(period.key)) return;
    done.current.add(period.key);
    mutate(period);
  }, [period, mutate]);
}

/** Detalle del gasto (consumos de un resumen de tarjeta importado). */
export function useExpenseItems(expense: Pick<Expense, 'id' | 'sourceType'> | null | undefined) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: [...keys.all(household.id), 'items', expense?.id ?? ''],
    queryFn: () => useCases.manageExpense.items(expense!.id),
    enabled: expense?.sourceType === 'pdf_parser',
  });
}

/** Importar una factura o resumen en PDF: leer (preview) y cargar lo elegido (confirm). */
export function useImportStatement() {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  const checkBudgets = useBudgetAlerts();
  return {
    preview: useMutation({
      mutationFn: (file: LocalFile) => useCases.importStatement.preview(household.id, file),
    }),
    confirm: useMutation({
      mutationFn: ({ preview, confirmation, file }: { preview: ImportPreview; confirmation: ImportConfirmation; file: LocalFile }) =>
        useCases.importStatement.confirm(household.id, preview, confirmation, file),
      onSuccess: (outcome) => {
        checkBudgets([...outcome.created, ...outcome.updated, ...outcome.completed].map((e) => e.period));
        void queryClient.invalidateQueries({ queryKey: keys.all(household.id) });
        void queryClient.invalidateQueries({ queryKey: ['attachments', household.id] });
      },
    }),
  };
}
