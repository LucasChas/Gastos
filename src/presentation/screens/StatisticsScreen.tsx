import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import type { ComparisonGrouping } from '../../domain/services/ExpenseAnalytics';
import { ComparisonTable } from '../components/ComparisonTable';
import { DeviationAlerts } from '../components/DeviationAlerts';
import { MonthSelector } from '../components/MonthSelector';
import { DonutChart } from '../components/charts/DonutChart';
import { StackedBarChart } from '../components/charts/StackedBarChart';
import { Card, EmptyState, LoadingView, ScreenHeader, SectionHeader, SegmentedControl } from '../components/ui';
import { GrowthCard, MembersCard, RealToggle, SameMonthCard, YearSelector, YearSummaryCard } from '../components/YearStats';
import { useMonthlyStatistics, usePriceIndex, useSameMonthComparison, useYearStatistics } from '../hooks/useExpenses';
import { useHousehold, useSelectedPeriod } from '../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 12, color: c.textSecondary },
  error: { color: c.increase, textAlign: 'center' },
}));

export function StatisticsScreen() {
  const s = useStyles();
  const { colors, seriesColor } = useTheme();
  const household = useHousehold();
  const { period, setPeriod } = useSelectedPeriod();
  const [grouping, setGrouping] = useState<ComparisonGrouping>('concept');
  const [avgWindow, setAvgWindow] = useState<'3' | '6'>('3');
  const [view, setView] = useState<'month' | 'year'>('month');
  const [year, setYear] = useState(period.year);
  const [real, setReal] = useState(false);
  const ipc = usePriceIndex(real);
  const index = real && ipc.data ? ipc.data : null;
  const { data, isLoading, isRefetching, refetch, error } = useMonthlyStatistics(period, grouping);
  const sameMonth = useSameMonthComparison(period, index);
  const yearStats = useYearStatistics(year, index);
  const showReal = index !== null;
  const toggle = (
    <RealToggle
      value={real}
      onChange={setReal}
      loading={ipc.isLoading}
      failed={real && ipc.isError}
      latest={index ? (yearStats.data?.indexLatest ?? sameMonth.data?.indexLatest ?? null) : null}
    />
  );

  const hasData = data && data.trend.some((t) => t.total > 0);
  const roots = data?.categories.filter((c) => !c.parentId) ?? [];
  const usedRootIds = new Set(data?.trend.flatMap((t) => t.segments.map((seg) => seg.categoryId)));

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={colors.accent} />}
    >
      <View style={{ marginHorizontal: -spacing.lg }}>
        <ScreenHeader eyebrow="Análisis" title="Estadísticas" />
      </View>
      <SegmentedControl
        value={view}
        onChange={setView}
        options={[
          { value: 'month', label: 'Mes', icon: 'calendar' },
          { value: 'year', label: 'Año', icon: 'bar-chart-2' },
        ]}
      />

      {view === 'year' ? (
        <>
          <YearSelector year={year} onChange={setYear} />
          {toggle}
          {yearStats.isLoading || !yearStats.data ? (
            yearStats.error ? <Text style={s.error}>{String((yearStats.error as Error).message)}</Text> : <LoadingView />
          ) : yearStats.data.total.nominal === 0 ? (
            <EmptyState icon="bar-chart-2" title={`Sin gastos en ${year}`} />
          ) : (
            <>
              <YearSummaryCard data={yearStats.data} real={showReal} currency={household.currency} />
              <GrowthCard rows={yearStats.data.growth} real={showReal} currency={household.currency} year={year} />
              <MembersCard rows={yearStats.data.byMember} currency={household.currency} subtitle={`Quién cargó los gastos de ${year}`} />
            </>
          )}
        </>
      ) : null}

      {view === 'year' ? null : <MonthSelector period={period} onChange={setPeriod} />}

      {view === 'year' ? null : isLoading || !data ? (
        error ? <Text style={s.error}>{String((error as Error).message)}</Text> : <LoadingView />
      ) : !hasData ? (
        <EmptyState icon="bar-chart-2" title="Sin datos para comparar" text="Cargá gastos durante al menos dos meses para ver la evolución." />
      ) : (
        <>
          <Card>
            <SectionHeader
              title="¿Dónde ajustarnos?"
              subtitle={`Rubros que más subieron vs. ${period.previous().label}`}
            />
            <DeviationAlerts alerts={data.deviations} currency={household.currency} />
          </Card>

          <Card>
            <SectionHeader title="Evolución del gasto" subtitle="Últimos 6 meses, por categoría" />
            <StackedBarChart
              key={period.key}
              data={data.trend}
              categories={data.categories}
              currency={household.currency}
              selectedKey={period.key}
            />
            <View style={s.legend}>
              {roots
                .filter((c) => usedRootIds.has(c.id))
                .map((c) => (
                  <View key={c.id} style={s.legendItem}>
                    <View style={[s.legendSwatch, { backgroundColor: seriesColor(c.color) }]} />
                    <Text style={s.legendText}>{c.name}</Text>
                  </View>
                ))}
            </View>
          </Card>

          {toggle}
          {sameMonth.data ? <SameMonthCard data={sameMonth.data} real={showReal} currency={household.currency} /> : null}

          <Card>
            <SectionHeader title="Distribución del mes" subtitle={period.label} />
            {data.distribution.length > 0 ? (
              <DonutChart slices={data.distribution} currency={household.currency} />
            ) : (
              <EmptyState icon="pie-chart" title="Sin gastos este mes" />
            )}
          </Card>

          <Card>
            <SectionHeader title="Comparativa rubro por rubro" subtitle={`${period.label} vs. ${period.previous().label}`} />
            <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
              <SegmentedControl
                value={grouping}
                onChange={setGrouping}
                options={[
                  { value: 'concept', label: 'Concepto' },
                  { value: 'category', label: 'Subcateg.' },
                  { value: 'rootCategory', label: 'Categoría' },
                ]}
              />
              <SegmentedControl
                value={avgWindow}
                onChange={setAvgWindow}
                options={[
                  { value: '3', label: 'Prom. 3 meses' },
                  { value: '6', label: 'Prom. 6 meses' },
                ]}
              />
            </View>
            <ComparisonTable rows={data.comparison} currency={household.currency} showAverages={avgWindow === '3' ? 3 : 6} />
          </Card>

          {sameMonth.data ? (
            <MembersCard rows={sameMonth.data.byMember} currency={household.currency} subtitle={`Quién cargó los gastos de ${period.label}`} />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
