import { Pressable, Text, View } from 'react-native';
import type { DashboardExpenseItem } from '../../application/use-cases/GetMonthlyDashboard';
import { formatMoney, formatShortDate } from '../format';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { CategoryBadge, Icon } from './Icon';
import { VariationBadge } from './VariationBadge';

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, gap: spacing.md, minHeight: 68 },
  body: { flex: 1, minWidth: 0, gap: 5 },
  concept: { fontSize: 15, fontWeight: '600', color: c.textPrimary, letterSpacing: -0.1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  meta: { fontSize: 12, color: c.textTertiary, flexShrink: 1 },
  right: { alignItems: 'flex-end', gap: 5 },
  amount: { fontSize: 15, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  estimated: { color: c.textSecondary },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { fontSize: 11, fontWeight: '700' },
}));

export function ExpenseRow({
  item,
  currency,
  onPress,
  onToggleStatus,
  showPeriod,
}: {
  item: DashboardExpenseItem;
  /** Antepone el mes (ej. "Oct 26"): útil en búsquedas de todo el historial. */
  showPeriod?: boolean;
  currency: string;
  onPress: () => void;
  onToggleStatus: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const { expense, category, paymentMethod, changePct, previousAmount } = item;
  const paid = expense.status === 'paid';
  const when =
    expense.dueDate && !paid ? `Vence ${formatShortDate(expense.dueDate)}` : formatShortDate(expense.expenseDate);
  const meta = [showPeriod ? expense.period.shortLabel : null, when, paymentMethod?.name].filter(Boolean).join(' · ');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.row, { opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`${expense.concept}, ${formatMoney(expense.amount, currency)}, ${paid ? 'pagado' : 'pendiente'}`}
      accessibilityHint="Abre el detalle para editar"
    >
      <CategoryBadge category={category} size={44} />

      <View style={s.body}>
        <Text style={s.concept} numberOfLines={1}>
          {expense.concept}
        </Text>
        <View style={s.metaRow}>
          <Pressable
            onPress={onToggleStatus}
            hitSlop={10}
            accessibilityRole="switch"
            accessibilityState={{ checked: paid }}
            accessibilityLabel={paid ? 'Pagado. Tocar para marcar como pendiente' : 'Pendiente. Tocar para marcar como pagado'}
            style={[s.status, { backgroundColor: paid ? colors.paidBg : colors.pendingBg }]}
          >
            <Icon name={paid ? 'check' : 'clock'} size={11} color={paid ? colors.paid : colors.pending} />
            <Text style={[s.statusText, { color: paid ? colors.paid : colors.pending }]}>{paid ? 'Pagado' : 'Pendiente'}</Text>
          </Pressable>
          <Text style={s.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </View>

      <View style={s.right}>
        <Text style={[s.amount, expense.isEstimated && s.estimated]}>
          {expense.isEstimated ? '≈ ' : ''}
          {formatMoney(expense.amount, currency)}
        </Text>
        {previousAmount !== null || changePct !== null ? <VariationBadge pct={changePct} /> : null}
      </View>
    </Pressable>
  );
}
