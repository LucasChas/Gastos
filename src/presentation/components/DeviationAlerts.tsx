import { Text, View } from 'react-native';
import type { DeviationAlert } from '../../domain/services/ExpenseAnalytics';
import { formatMoney, formatPct } from '../format';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Icon } from './Icon';

const SEVERITY_LABEL = { high: 'Desvío alto', medium: 'Desvío medio', low: 'Leve' } as const;

const useStyles = makeStyles((c) => ({
  item: { paddingVertical: spacing.md, gap: spacing.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rank: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontWeight: '800', color: c.textSecondary, fontSize: 13 },
  body: { flex: 1, minWidth: 0 },
  label: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  detail: { fontSize: 12, color: c.textTertiary, marginTop: 2, fontVariant: ['tabular-nums'] },
  pct: { fontSize: 16, fontWeight: '800', color: c.increase, fontVariant: ['tabular-nums'] },
  pctRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: c.surfaceMuted, overflow: 'hidden', marginLeft: 42 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-end', marginTop: 4 },
  pillText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
  ok: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  okText: { fontSize: 14, color: c.textSecondary, flex: 1 },
}));

/** "¿Dónde ajustarnos?": ranking de rubros que más subieron. */
export function DeviationAlerts({ alerts, currency }: { alerts: DeviationAlert[]; currency: string }) {
  const s = useStyles();
  const { colors } = useTheme();

  if (alerts.length === 0) {
    return (
      <View style={s.ok}>
        <Icon name="check-circle" size={20} color={colors.decrease} />
        <Text style={s.okText}>Ningún rubro subió de forma significativa respecto del mes anterior.</Text>
      </View>
    );
  }

  const maxPct = Math.max(...alerts.map((a) => a.diffPct ?? 0), 1);

  return (
    <View accessibilityRole="list">
      {alerts.map((a, i) => (
        <View key={a.key} style={s.item}>
          <View style={s.top}>
            <View style={s.rank}>
              <Text style={s.rankText}>{i + 1}</Text>
            </View>
            <View style={s.body}>
              <Text style={s.label} numberOfLines={1}>
                {a.label}
              </Text>
              <Text style={s.detail} numberOfLines={1}>
                {formatMoney(a.previous, currency)} → {formatMoney(a.current, currency)}  ·  +{formatMoney(a.diffAmount, currency)}
              </Text>
            </View>
            <View>
              <View style={s.pctRow}>
                <Icon name="arrow-up-right" size={15} color={colors.increase} />
                <Text style={s.pct}>{formatPct(a.diffPct ?? 0)}</Text>
              </View>
              <View style={[s.pill, { backgroundColor: a.severity === 'low' ? colors.surfaceMuted : colors.increaseBg }]}>
                <Text style={[s.pillText, { color: a.severity === 'low' ? colors.textSecondary : colors.increase }]}>
                  {SEVERITY_LABEL[a.severity]}
                </Text>
              </View>
            </View>
          </View>
          <View style={s.track}>
            <View
              style={{
                width: `${Math.max(4, ((a.diffPct ?? 0) / maxPct) * 100)}%`,
                height: '100%',
                backgroundColor: colors.increase,
                opacity: a.severity === 'low' ? 0.45 : 0.85,
                borderRadius: radius.pill,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}
