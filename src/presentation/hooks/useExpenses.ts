import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { RegisterManualExpenseInput } from '../../application/use-cases/RegisterManualExpense';
import type { ImportChoice, ImportPreview } from '../../application/use-cases/ImportStatement';
import type { LocalFile } from '../../domain/entities/Attachment';
import type { Expense, ExpenseStatus, ExpenseUpdate } from '../../domain/entities/Expense';
import type { ComparisonGrouping } from '../../domain/services/ExpenseAnalytics';
import { Period } from '../../domain/value-objects/Period';
import { useContainer, useHousehold } from '../providers/AppProviders';

/** Todas las claves de gastos cuelgan de ['expenses', householdId] para invalidar en bloque. */
const keys = {
  all: (h: string) => ['expenses', h] as const,
  dashboard: (h: string, p: Period) => ['expenses', h, 'dashboard', p.key] as const,
  stats: (h: string, p: Period, g: ComparisonGrouping) => ['expenses', h, 'stats', p.key, g] as const,
  detail: (h: string, id: string) => ['expenses', h, 'detail', id] as const,
  upcoming: (h: string) => ['expenses', h, 'upcoming'] as const,
  catalog: (h: string) => ['catalog', h] as const,
};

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

  return {
    register: useMutation({
      mutationFn: (input: Omit<RegisterManualExpenseInput, 'householdId'>) =>
        useCases.registerManualExpense.execute({ ...input, householdId: household.id }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, changes }: { id: string; changes: ExpenseUpdate }) =>
        useCases.manageExpense.update(id, changes),
      onSuccess: invalidate,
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
    markStatementPaid: useMutation({
      mutationFn: ({ expense, paymentMethodId }: { expense: Expense; paymentMethodId?: string | null }) =>
        useCases.manageExpense.markStatementPaid(expense, paymentMethodId),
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

/** Otros consumos del mismo resumen de tarjeta importado (para "marcar resumen pagado"). */
export function useStatementSiblings(expense: Expense | null) {
  const { useCases } = useContainer();
  const household = useHousehold();
  return useQuery({
    queryKey: [...keys.all(household.id), 'statement', expense?.id ?? ''],
    queryFn: () => useCases.manageExpense.statementSiblings(expense!),
    enabled: expense?.sourceType === 'pdf_parser',
  });
}

/** Importar una factura o resumen en PDF: leer (preview) y cargar lo elegido (confirm). */
export function useImportStatement() {
  const { useCases } = useContainer();
  const household = useHousehold();
  const queryClient = useQueryClient();
  return {
    preview: useMutation({
      mutationFn: (file: LocalFile) => useCases.importStatement.preview(household.id, file),
    }),
    confirm: useMutation({
      mutationFn: ({ preview, choices, file }: { preview: ImportPreview; choices: Record<string, ImportChoice>; file: LocalFile }) =>
        useCases.importStatement.confirm(household.id, preview, choices, file),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: keys.all(household.id) });
        void queryClient.invalidateQueries({ queryKey: ['attachments', household.id] });
      },
    }),
  };
}
