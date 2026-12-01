import { Text, View } from 'react-native';
import type { MonthSummary } from '../../domain/services/ExpenseAnalytics';
import { formatMoney } from '../format';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Card } from './ui';
import { VariationBadge } from './VariationBadge';

const useStyles = makeStyles((c) => ({
  label: { fontSize: 13, color: c.textSecondary, fontWeight: '600' },
  total: { fontSize: 34, fontWeight: '800', color: c.textPrimary, fontVariant: ['tabular-nums'], marginVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  vsText: { fontSize: 12, color: c.textSecondary },
  bar: { height: 10, borderRadius: radius.pill, backgroundColor: c.pendingBg, overflow: 'hidden', marginTop: spacing.lg, flexDirection: 'row' },
  split: { flexDirection: 'row', marginTop: spacing.md, gap: spacing.md },
  splitItem: { flex: 1 },
  splitLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  splitLabel: { fontSize: 13, color: c.textSecondary },
  splitValue: { fontSize: 17, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'], marginTop: 2 },
  splitHint: { fontSize: 12, color: c.textSecondary },
}));

/** Total del mes + Pagado vs. Pendiente. */
export function MonthSummaryCard({ summary, currency }: { summary: MonthSummary; currency: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const paidRatio = summary.total === 0 ? 0 : summary.paid / summary.total;

  return (
    <Card>
      <Text style={s.label}>Total del mes</Text>
      <Text style={s.total} accessibilityLabel={`Total del mes ${formatMoney(summary.total, currency)}`}>
        {formatMoney(summary.total, currency)}
      </Text>
      <View style={s.row}>
        <VariationBadge pct={summary.previousTotal === 0 ? null : summary.totalChangePct} size="md" />
        <Text style={s.vsText}>vs. {formatMoney(summary.previousTotal, currency)} el mes anterior</Text>
      </View>

      <View
        style={s.bar}
        accessible
        accessibilityLabel={`Pagado ${Math.round(paidRatio * 100)} por ciento del total`}
      >
        <View style={{ flex: paidRatio, backgroundColor: colors.paid }} />
        {paidRatio > 0 && paidRatio < 1 ? <View style={{ width: 2, backgroundColor: colors.surface }} /> : null}
        <View style={{ flex: 1 - paidRatio }} />
      </View>

      <View style={s.split}>
        <View style={s.splitItem}>
          <View style={s.splitLabelRow}>
            <View style={[s.dot, { backgroundColor: colors.paid }]} />
            <Text style={s.splitLabel}>Pagado</Text>
          </View>
          <Text style={s.splitValue}>{formatMoney(summary.paid, currency)}</Text>
        </View>
        <View style={s.splitItem}>
          <View style={s.splitLabelRow}>
            <View style={[s.dot, { backgroundColor: colors.pending }]} />
            <Text style={s.splitLabel}>Pendiente</Text>
          </View>
          <Text style={s.splitValue}>{formatMoney(summary.pending, currency)}</Text>
          <Text style={s.splitHint}>
            {summary.pendingCount === 0 ? 'Todo al día' : `${summary.pendingCount} por pagar`}
          </Text>
        </View>
      </View>
    </Card>
  );
}
