import { Text, View } from 'react-native';
import type { ComparisonRow } from '../../domain/services/ExpenseAnalytics';
import { formatMoney } from '../format';
import { makeStyles, spacing, useTheme } from '../theme/theme';
import { VariationBadge } from './VariationBadge';

const useStyles = makeStyles((c) => ({
  row: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  label: { flex: 1, fontSize: 15, fontWeight: '600', color: c.textPrimary },
  grid: { flexDirection: 'row', marginTop: spacing.sm },
  cell: { flex: 1 },
  cellLabel: { fontSize: 11, color: c.textSecondary },
  cellValue: { fontSize: 13, color: c.textPrimary, fontVariant: ['tabular-nums'], marginTop: 2 },
  current: { fontWeight: '700' },
}));

/**
 * Comparativa rubro por rubro: Mes actual vs. anterior y promedios 3/6 meses,
 * con diferencia nominal ($) y porcentual (%).
 */
export function ComparisonTable({
  rows,
  currency,
  showAverages,
}: {
  rows: ComparisonRow[];
  currency: string;
  showAverages: 3 | 6;
}) {
  const s = useStyles();
  const { colors } = useTheme();

  return (
    <View accessibilityRole="list">
      {rows.map((r) => {
        const avg = showAverages === 3 ? r.avg3 : r.avg6;
        const diffColor = r.diffAmount > 0 ? colors.increase : r.diffAmount < 0 ? colors.decrease : colors.textSecondary;
        const sign = r.diffAmount > 0 ? '+' : r.diffAmount < 0 ? '−' : '';
        return (
          <View key={r.key} style={s.row}>
            <View style={s.top}>
              <Text style={s.label} numberOfLines={1}>
                {r.label}
              </Text>
              <VariationBadge pct={r.previous === 0 && r.current > 0 ? null : r.diffPct} />
            </View>
            <View style={s.grid}>
              <View style={s.cell}>
                <Text style={s.cellLabel}>Este mes</Text>
                <Text style={[s.cellValue, s.current]}>{formatMoney(r.current, currency)}</Text>
              </View>
              <View style={s.cell}>
                <Text style={s.cellLabel}>Anterior</Text>
                <Text style={s.cellValue}>{formatMoney(r.previous, currency)}</Text>
              </View>
              <View style={s.cell}>
                <Text style={s.cellLabel}>Prom. {showAverages}m</Text>
                <Text style={s.cellValue}>{formatMoney(Math.round(avg), currency)}</Text>
              </View>
              <View style={s.cell}>
                <Text style={s.cellLabel}>Dif. $</Text>
                <Text style={[s.cellValue, { color: diffColor }]}>
                  {sign}
                  {formatMoney(Math.abs(r.diffAmount), currency)}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
