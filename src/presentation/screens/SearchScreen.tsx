import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { ExpenseStatus } from '../../domain/entities/Expense';
import { ExpenseRow } from '../components/ExpenseRow';
import { categoryIconName, Icon, PAYMENT_METHOD_ICONS } from '../components/Icon';
import { KeyboardAwareScrollView } from '../components/KeyboardAwareScrollView';
import { Card, Chip, ChipGroup, EmptyState, LoadingView, SegmentedControl, TextField } from '../components/ui';
import { formatMoney } from '../format';
import { useCatalog, useExpenseMutations } from '../hooks/useExpenses';
import { useExpenseSearch } from '../hooks/useManagement';
import { useHousehold, useSelectedPeriod } from '../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../theme/theme';

type Scope = 'month' | 'all';
type StatusFilter = 'all' | ExpenseStatus;

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  label: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginBottom: spacing.sm },
  filterBlock: { gap: spacing.md },
  clearRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: c.accent, fontWeight: '600', fontSize: 14 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, rowGap: spacing.sm },
  sumItem: { minWidth: 90 },
  sumLabel: { fontSize: 12, color: c.textSecondary },
  sumValue: { fontSize: 17, fontWeight: '800', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: c.border, marginLeft: 56 },
  note: { fontSize: 12, color: c.textTertiary, marginTop: spacing.sm },
}));

export function SearchScreen() {
  const s = useStyles();
  const { colors, seriesColor } = useTheme();
  const router = useRouter();
  const household = useHousehold();
  const { period } = useSelectedPeriod();
  const catalog = useCatalog();
  const { setStatus } = useExpenseMutations();

  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [scope, setScope] = useState<Scope>('month');
  const [status, setStatusFilter] = useState<StatusFilter>('all');
  const [rootId, setRootId] = useState<string | null>(null);
  const [childId, setChildId] = useState<string | null>(null);
  const [methodId, setMethodId] = useState<string | null>(null);

  // Espera a que se termine de escribir para no buscar en cada letra.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  const categories = useMemo(() => catalog.data?.categories ?? [], [catalog.data]);
  const roots = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const children = useMemo(() => (rootId ? categories.filter((c) => c.parentId === rootId) : []), [categories, rootId]);
  const methods = catalog.data?.paymentMethods ?? [];

  const filters = {
    text: debounced,
    period: scope === 'month' ? period : null,
    categoryIds: childId ? [childId] : rootId ? [rootId] : undefined,
    paymentMethodIds: methodId ? [methodId] : undefined,
    status: status === 'all' ? null : status,
  };
  const { data, isLoading, isFetching } = useExpenseSearch(filters, true);

  const hasFilters = Boolean(rootId || methodId || status !== 'all' || text);
  const clear = () => {
    setText('');
    setRootId(null);
    setChildId(null);
    setMethodId(null);
    setStatusFilter('all');
  };

  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <TextField
        icon="search"
        value={text}
        onChangeText={setText}
        placeholder="Buscar por concepto o notas"
        autoFocus
        returnKeyType="search"
        accessibilityLabel="Buscar gastos"
        right={
          text ? (
            <Pressable onPress={() => setText('')} accessibilityRole="button" accessibilityLabel="Borrar texto" hitSlop={8} style={{ padding: 8 }}>
              <Icon name="x" size={18} color={colors.textSecondary} />
            </Pressable>
          ) : undefined
        }
      />

      <SegmentedControl
        value={scope}
        onChange={setScope}
        options={[
          { value: 'month', label: period.label, icon: 'calendar' },
          { value: 'all', label: 'Todo el historial', icon: 'clock' },
        ]}
      />

      <Card>
        <View style={s.filterBlock}>
          <View style={s.clearRow}>
            <Text style={[s.label, { marginBottom: 0 }]}>Estado</Text>
            {hasFilters ? (
              <Pressable onPress={clear} accessibilityRole="button" hitSlop={8}>
                <Text style={s.link}>Limpiar filtros</Text>
              </Pressable>
            ) : null}
          </View>
          <ChipGroup>
            <Chip label="Todos" selected={status === 'all'} onPress={() => setStatusFilter('all')} />
            <Chip label="Pendientes" icon="clock" selected={status === 'pending'} onPress={() => setStatusFilter('pending')} />
            <Chip label="Pagados" icon="check" selected={status === 'paid'} onPress={() => setStatusFilter('paid')} />
          </ChipGroup>

          <View>
            <Text style={s.label}>Categoría</Text>
            <ChipGroup scroll>
              <Chip label="Todas" selected={!rootId} onPress={() => { setRootId(null); setChildId(null); }} />
              {roots.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  icon={categoryIconName(c)}
                  iconColor={seriesColor(c.color)}
                  selected={rootId === c.id}
                  onPress={() => {
                    setRootId(rootId === c.id ? null : c.id);
                    setChildId(null);
                  }}
                />
              ))}
            </ChipGroup>
            {children.length > 0 ? (
              <View style={{ marginTop: spacing.sm }}>
                <ChipGroup scroll>
                  <Chip label="Todas las subcategorías" selected={!childId} onPress={() => setChildId(null)} />
                  {children.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.name}
                      icon={categoryIconName(c)}
                      iconColor={seriesColor(c.color)}
                      selected={childId === c.id}
                      onPress={() => setChildId(childId === c.id ? null : c.id)}
                    />
                  ))}
                </ChipGroup>
              </View>
            ) : null}
          </View>

          {methods.length > 0 ? (
            <View>
              <Text style={s.label}>Medio de pago</Text>
              <ChipGroup scroll>
                <Chip label="Todos" selected={!methodId} onPress={() => setMethodId(null)} />
                {methods.map((m) => (
                  <Chip
                    key={m.id}
                    label={m.name}
                    icon={PAYMENT_METHOD_ICONS[m.type]}
                    selected={methodId === m.id}
                    onPress={() => setMethodId(methodId === m.id ? null : m.id)}
                  />
                ))}
              </ChipGroup>
            </View>
          ) : null}
        </View>
      </Card>

      {isLoading || !data ? (
        <LoadingView />
      ) : data.items.length === 0 ? (
        <EmptyState
          icon="search"
          title="No hay gastos con esos filtros"
          text={scope === 'month' ? 'Probá buscar en todo el historial o quitar algún filtro.' : 'Probá con otra palabra o quitá algún filtro.'}
        />
      ) : (
        <Card style={{ opacity: isFetching ? 0.6 : 1 }}>
          <View style={s.summary} accessibilityRole="summary">
            <View style={s.sumItem}>
              <Text style={s.sumLabel}>{data.items.length === 1 ? '1 gasto' : `${data.items.length} gastos`}</Text>
              <Text style={s.sumValue}>{formatMoney(data.total, household.currency)}</Text>
            </View>
            <View style={s.sumItem}>
              <Text style={s.sumLabel}>Pagado</Text>
              <Text style={[s.sumValue, { color: colors.paid }]}>{formatMoney(data.paid, household.currency)}</Text>
            </View>
            <View style={s.sumItem}>
              <Text style={s.sumLabel}>Pendiente</Text>
              <Text style={[s.sumValue, { color: colors.pending }]}>{formatMoney(data.pending, household.currency)}</Text>
            </View>
          </View>
          <View style={{ marginTop: spacing.md }}>
            {data.items.map((item, i) => (
              <View key={item.expense.id}>
                {i > 0 ? <View style={s.divider} /> : null}
                <ExpenseRow
                  item={{ ...item, previousAmount: null, changePct: null }}
                  currency={household.currency}
                  showPeriod={scope === 'all'}
                  onPress={() => router.push(`/expense/${item.expense.id}`)}
                  onToggleStatus={() =>
                    setStatus.mutate({ id: item.expense.id, status: item.expense.status === 'paid' ? 'pending' : 'paid' })
                  }
                />
              </View>
            ))}
          </View>
          {data.truncated ? <Text style={s.note}>Se muestran los 500 más recientes. Sumá un filtro para acotar.</Text> : null}
        </Card>
      )}
    </KeyboardAwareScrollView>
  );
}
