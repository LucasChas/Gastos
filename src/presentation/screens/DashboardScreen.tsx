import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DashboardExpenseItem } from '../../application/use-cases/GetMonthlyDashboard';
import { ExpenseRow } from '../components/ExpenseRow';
import { MonthSelector } from '../components/MonthSelector';
import { MonthSummaryCard } from '../components/MonthSummaryCard';
import { Button, Card, EmptyState, LoadingView, SectionHeader, SegmentedControl } from '../components/ui';
import { VariationBadge } from '../components/VariationBadge';
import { formatMoney } from '../format';
import { useAutoPrepareRecurring, useExpenseMutations, useMonthlyDashboard } from '../hooks/useExpenses';
import { useHousehold, useSelectedPeriod } from '../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';

type ViewMode = 'category' | 'chronological';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 120 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    gap: spacing.sm,
  },
  groupTitle: { fontSize: 14, fontWeight: '700', color: c.textPrimary, flex: 1 },
  groupTotal: { fontSize: 14, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: c.border },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    backgroundColor: c.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: { color: c.textOnAccent, fontSize: 16, fontWeight: '700' },
  link: { color: c.accent, fontWeight: '600', fontSize: 13 },
  error: { color: c.increase, textAlign: 'center' },
}));

export function DashboardScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const household = useHousehold();
  const { period, setPeriod } = useSelectedPeriod();
  const [mode, setMode] = useState<ViewMode>('category');

  useAutoPrepareRecurring(period);
  const { data, isLoading, isRefetching, refetch, error } = useMonthlyDashboard(period);
  const { setStatus, prepareRecurring } = useExpenseMutations();

  const openExpense = (item: DashboardExpenseItem) => router.push(`/expense/${item.expense.id}`);
  const toggleStatus = (item: DashboardExpenseItem) =>
    setStatus.mutate({ id: item.expense.id, status: item.expense.status === 'paid' ? 'pending' : 'paid' });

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
        <MonthSelector period={period} onChange={setPeriod} />

        {isLoading || !data ? (
          error ? <Text style={s.error}>No se pudieron cargar los gastos: {String((error as Error).message)}</Text> : <LoadingView />
        ) : (
          <>
            <MonthSummaryCard summary={data.summary} currency={household.currency} />

            <Card>
              <SectionHeader
                title="Gastos del mes"
                subtitle={`${data.summary.count} movimientos`}
                right={
                  <Pressable
                    onPress={() => prepareRecurring.mutate(period)}
                    disabled={prepareRecurring.isPending}
                    accessibilityRole="button"
                    accessibilityLabel="Pre-cargar gastos fijos del mes"
                    hitSlop={8}
                  >
                    <Text style={s.link}>{prepareRecurring.isPending ? 'Cargando…' : '↻ Cargar fijos'}</Text>
                  </Pressable>
                }
              />
              <SegmentedControl
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'category', label: 'Por categoría' },
                  { value: 'chronological', label: 'Cronológico' },
                ]}
              />

              {data.items.length === 0 ? (
                <EmptyState
                  icon="🧾"
                  title="Todavía no hay gastos este mes"
                  text="Cargá tu primer gasto o pre-cargá los gastos fijos (luz, agua, internet…)."
                  action={<Button label="Cargar gastos fijos" variant="secondary" onPress={() => prepareRecurring.mutate(period)} />}
                />
              ) : mode === 'chronological' ? (
                <View style={{ marginTop: spacing.sm }}>{data.items.map(renderRow)}</View>
              ) : (
                data.groups.map((group) => (
                  <View key={group.category?.id ?? 'none'} style={{ marginTop: spacing.sm }}>
                    <View style={s.groupHeader}>
                      <Text style={s.groupTitle} numberOfLines={1}>
                        {group.category?.icon} {group.category?.name ?? 'Sin categoría'}
                      </Text>
                      {group.previousTotal > 0 ? <VariationBadge pct={group.changePct} /> : null}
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
        style={({ pressed }) => [s.fab, { bottom: insets.bottom + spacing.lg, opacity: pressed ? 0.9 : 1 }]}
        onPress={() => router.push('/expense/new')}
        accessibilityRole="button"
        accessibilityLabel="Cargar nuevo gasto"
      >
        <Text style={s.fabText}>＋ Nuevo gasto</Text>
      </Pressable>
    </View>
  );
}
