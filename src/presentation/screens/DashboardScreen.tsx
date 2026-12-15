import { BudgetsCard } from '../components/BudgetsCard';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import type { DashboardExpenseItem } from '../../application/use-cases/GetMonthlyDashboard';
import { ExpenseRow } from '../components/ExpenseRow';
import { CategoryBadge, Icon } from '../components/Icon';
import { MonthSelector } from '../components/MonthSelector';
import { MonthSummaryCard } from '../components/MonthSummaryCard';
import { usePayPrompt } from '../components/PayPrompt';
import { UpcomingDuesCard } from '../components/UpcomingDuesCard';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  LoadingView,
  ScreenHeader,
  SectionHeader,
  SegmentedControl,
} from '../components/ui';
import { formatMoney } from '../format';
import { useAutoPrepareRecurring, useExpenseMutations, useMonthlyDashboard } from '../hooks/useExpenses';
import { useContainer, useHousehold, useSelectedPeriod } from '../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../theme/theme';

type ViewMode = 'category' | 'chronological';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 120 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  groupTitle: { fontSize: 13, fontWeight: '700', color: c.textSecondary, flex: 1 },
  groupTotal: { fontSize: 13, fontWeight: '700', color: c.textSecondary, fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: c.border, marginLeft: 56 },
  fab: {
    position: 'absolute',
    right: spacing.lg + 4,
    bottom: spacing.lg + 4,
    backgroundColor: c.accentStrong,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.accentStrong,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  error: { color: c.increase, textAlign: 'center' },
  demo: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', backgroundColor: c.pendingBg, borderRadius: 12, padding: spacing.md },
  demoText: { flex: 1, color: c.pending, fontSize: 13, lineHeight: 19, fontWeight: '600' },
}));

export function DashboardScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const household = useHousehold();
  const { period, setPeriod } = useSelectedPeriod();
  const [mode, setMode] = useState<ViewMode>('category');

  useAutoPrepareRecurring(period);
  const { data, isLoading, isRefetching, refetch, error } = useMonthlyDashboard(period);
  const { mode: dataMode } = useContainer();
  const { prepareRecurring } = useExpenseMutations();
  const pay = usePayPrompt(household.currency);

  const openExpense = (item: DashboardExpenseItem) => router.push(`/expense/${item.expense.id}`);
  const toggleStatus = (item: DashboardExpenseItem) => pay.toggle(item.expense);

  const renderRow = (item: DashboardExpenseItem, index: number) => (
    <View key={item.expense.id}>
      {index > 0 ? <View style={s.divider} /> : null}
      <ExpenseRow
        item={item}
        currency={household.currency}
        onPress={() => openExpense(item)}
        onToggleStatus={() => toggleStatus(item)}
      />
    </View>
  );

  return (
    <View style={s.screen}>
      <ScrollView
        contentContainerStyle={s.content}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.accent} />}
      >
        <View style={{ marginHorizontal: -spacing.lg }}>
          <ScreenHeader
            eyebrow={household.name}
            title="Mis gastos"
            right={
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <IconButton icon="search" label="Buscar gastos" onPress={() => router.push('/search')} />
                <IconButton icon="file-text" label="Importar factura o resumen en PDF" onPress={() => router.push('/import')} />
                <IconButton
                  icon="refresh-cw"
                  label="Pre-cargar gastos fijos del mes"
                  onPress={() => prepareRecurring.mutate(period)}
                  disabled={prepareRecurring.isPending}
                />
              </View>
            }
          />
        </View>

        {dataMode === 'demo' ? (
          <View style={s.demo} accessibilityRole="alert">
            <Icon name="alert-triangle" size={18} color={colors.pending} />
            <Text style={s.demoText}>
              Modo demo: datos de ejemplo que no se guardan. Falta configurar Supabase en esta versión de la app.
            </Text>
          </View>
        ) : null}

        <MonthSelector period={period} onChange={setPeriod} />

        {isLoading || !data ? (
          error ? <Text style={s.error}>No se pudieron cargar los gastos: {String((error as Error).message)}</Text> : <LoadingView />
        ) : (
          <>
            <MonthSummaryCard summary={data.summary} currency={household.currency} />

            <BudgetsCard period={period} currency={household.currency} />

            <UpcomingDuesCard currency={household.currency} />

            <Card>
              <SectionHeader title="Movimientos" subtitle={`${data.summary.count} en ${period.label.toLowerCase()}`} />
              <SegmentedControl
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'category', label: 'Por categoría', icon: 'grid' },
                  { value: 'chronological', label: 'Por fecha', icon: 'calendar' },
                ]}
              />

              {data.items.length === 0 ? (
                <EmptyState
                  icon="inbox"
                  title="Todavía no hay gastos este mes"
                  text="Cargá tu primer gasto o pre-cargá los fijos: luz, agua, internet…"
                  action={
                    <Button label="Cargar gastos fijos" icon="refresh-cw" variant="secondary" onPress={() => prepareRecurring.mutate(period)} />
                  }
                />
              ) : mode === 'chronological' ? (
                <View style={{ marginTop: spacing.sm }}>{data.items.map(renderRow)}</View>
              ) : (
                data.groups.map((group) => (
                  <View key={group.category?.id ?? 'none'}>
                    <View style={s.groupHeader}>
                      <CategoryBadge category={group.category} size={22} />
                      <Text style={s.groupTitle} numberOfLines={1}>
                        {group.category?.name ?? 'Sin categoría'}
                      </Text>
                      <Text style={s.groupTotal}>{formatMoney(group.total, household.currency)}</Text>
                    </View>
                    {group.items.map(renderRow)}
                  </View>
                ))
              )}
            </Card>
          </>
        )}
      </ScrollView>

      <Pressable
        style={({ pressed }) => [s.fab, { transform: [{ scale: pressed ? 0.95 : 1 }] }]}
        onPress={() => router.push('/expense/new')}
        accessibilityRole="button"
        accessibilityLabel="Cargar nuevo gasto"
      >
        <Icon name="plus" size={28} color={colors.textOnAccent} />
      </Pressable>
      {pay.element}
    </View>
  );
}
