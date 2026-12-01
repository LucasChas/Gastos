import { Text, View } from 'react-native';
import type { DeviationAlert } from '../../domain/services/ExpenseAnalytics';
import { formatMoney, formatPct } from '../format';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';

const SEVERITY_LABEL = { high: 'Desvío alto', medium: 'Desvío medio', low: 'Leve' } as const;

const useStyles = makeStyles((c) => ({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  rank: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: c.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontWeight: '800', color: c.textPrimary },
  body: { flex: 1 },
  label: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  detail: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  pct: { fontSize: 16, fontWeight: '800', color: c.increase, fontVariant: ['tabular-nums'], textAlign: 'right' },
  pill: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4, alignSelf: 'flex-end' },
  pillText: { fontSize: 10, fontWeight: '700' },
  ok: { fontSize: 14, color: c.textSecondary, paddingVertical: spacing.md },
}));

/** "¿Dónde ajustarnos?": ranking de rubros que más subieron. */
export function DeviationAlerts({ alerts, currency }: { alerts: DeviationAlert[]; currency: string }) {
  const s = useStyles();
  const { colors } = useTheme();

  if (alerts.length === 0) {
    return <Text style={s.ok}>✅ Ningún rubro subió de forma significativa respecto del mes anterior.</Text>;
  }

  return (
    <View accessibilityRole="list">
      {alerts.map((a, i) => (
        <View key={a.key} style={s.item}>
          <View style={s.rank}>
            <Text style={s.rankText}>{i + 1}</Text>
          </View>
          <View style={s.body}>
            <Text style={s.label} numberOfLines={1}>
              {a.label}
            </Text>
            <Text style={s.detail}>
              {formatMoney(a.previous, currency)} → {formatMoney(a.current, currency)} · +{formatMoney(a.diffAmount, currency)}
              {a.shareOfIncreasePct > 0 ? ` · ${Math.round(a.shareOfIncreasePct)} % del aumento total` : ''}
            </Text>
          </View>
          <View>
            <Text style={s.pct}>▲ {formatPct(a.diffPct ?? 0)}</Text>
            <View style={[s.pill, { backgroundColor: a.severity === 'low' ? colors.surfaceMuted : colors.increaseBg }]}>
              <Text style={[s.pillText, { color: a.severity === 'low' ? colors.textSecondary : colors.increase }]}>
                {SEVERITY_LABEL[a.severity]}
              </Text>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}
