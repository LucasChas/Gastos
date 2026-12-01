import { Pressable, Text, View } from 'react-native';
import type { DashboardExpenseItem } from '../../application/use-cases/GetMonthlyDashboard';
import { formatMoney, formatShortDate } from '../format';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { VariationBadge } from './VariationBadge';

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.md,
    minHeight: 64,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.surfaceMuted,
  },
  iconText: { fontSize: 18 },
  body: { flex: 1, minWidth: 0 },
  concept: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  meta: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 4 },
  amount: { fontSize: 15, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  estimated: { fontStyle: 'italic', color: c.textSecondary },
  status: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, minHeight: 26, justifyContent: 'center' },
  statusText: { fontSize: 11, fontWeight: '700' },
}));

export function ExpenseRow({
  item,
  currency,
  onPress,
  onToggleStatus,
}: {
  item: DashboardExpenseItem;
  currency: string;
  onPress: () => void;
  onToggleStatus: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const { expense, category, paymentMethod, changePct, previousAmount } = item;
  const paid = expense.status === 'paid';

  const meta = [formatShortDate(expense.dueDate ?? expense.expenseDate), category?.name, paymentMethod?.name]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.row, { opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`${expense.concept}, ${formatMoney(expense.amount, currency)}, ${paid ? 'pagado' : 'pendiente'}`}
      accessibilityHint="Abre el detalle para editar"
    >
      <View style={s.icon}>
        <Text style={s.iconText}>{category?.icon ?? '📦'}</Text>
      </View>
      <View style={s.body}>
        <Text style={s.concept} numberOfLines={1}>
          {expense.concept}
        </Text>
        <Text style={s.meta} numberOfLines={1}>
          {meta}
        </Text>
        {previousAmount !== null || changePct !== null ? (
          <View style={{ marginTop: 4 }}>
            <VariationBadge pct={changePct} />
          </View>
        ) : null}
      </View>
      <View style={s.right}>
        <Text style={[s.amount, expense.isEstimated && s.estimated]}>
          {expense.isEstimated ? '≈ ' : ''}
          {formatMoney(expense.amount, currency)}
        </Text>
        <Pressable
          onPress={onToggleStatus}
          hitSlop={10}
          accessibilityRole="switch"
          accessibilityState={{ checked: paid }}
          accessibilityLabel={paid ? 'Marcar como pendiente' : 'Marcar como pagado'}
          style={[s.status, { backgroundColor: paid ? colors.paidBg : colors.pendingBg }]}
        >
          <Text style={[s.statusText, { color: paid ? colors.paid : colors.pending }]}>
            {paid ? '✓ Pagado' : '○ Pendiente'}
          </Text>
        </Pressable>
      </View>
    </Pressable>
  );
}
