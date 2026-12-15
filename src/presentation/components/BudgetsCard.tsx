import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import type { BudgetLine } from '../../domain/services/Budgets';
import { Period } from '../../domain/value-objects/Period';
import { formatMoney } from '../format';
import { useBudgetLines } from '../hooks/useExpenses';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Icon } from './Icon';
import { Card, SectionHeader } from './ui';

const useStyles = makeStyles((c) => ({
  alert: { flexDirection: 'row', gap: spacing.sm, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  alertText: { flex: 1, fontSize: 13, color: c.textPrimary, lineHeight: 18 },
  row: { marginTop: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  name: { flex: 1, fontSize: 14, fontWeight: '600', color: c.textPrimary },
  amounts: { fontSize: 13, color: c.textSecondary, fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, marginTop: 6, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  link: { color: c.accent, fontWeight: '600', fontSize: 14 },
}));

const lineName = (l: BudgetLine) => (l.key === '' ? 'Total del mes' : (l.category?.name ?? 'Categoría archivada'));

/** 3.1 — Barras de los presupuestos del mes en el Resumen (sólo si hay alguno). */
export function BudgetsCard({ period, currency }: { period: Period; currency: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { data } = useBudgetLines(period);
  if (!data?.length) return null;

  const colorOf = (l: BudgetLine) => (l.level === 'over' ? colors.increase : l.level === 'warn' ? colors.pending : colors.paid);
  const isCurrent = period.equals(Period.current());
  const daysLeft = isCurrent ? Number(period.lastDayISO().slice(8, 10)) - new Date().getDate() : 0;
  const flagged = data.filter((l) => l.level !== 'ok');

  return (
    <Card>
      <SectionHeader
        title="Presupuestos"
        subtitle={period.label}
        right={
          <Pressable onPress={() => router.push('/settings/budgets')} hitSlop={8} accessibilityRole="button">
            <Text style={s.link}>Editar</Text>
          </Pressable>
        }
      />
      {flagged.map((l) => (
        <View
          key={`alert-${l.key}`}
          style={[s.alert, { backgroundColor: l.level === 'over' ? colors.increaseBg : colors.pendingBg }]}
          accessibilityRole="alert"
        >
          <Icon name="alert-triangle" size={16} color={colorOf(l)} />
          <Text style={s.alertText}>
            {l.level === 'over'
              ? `${lineName(l)} pasó el presupuesto: ${formatMoney(l.spent - l.limit, currency)} de más.`
              : `${lineName(l)} llegó al ${l.pct} %${isCurrent && daysLeft > 0 ? ` y faltan ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}` : ''}.`}
          </Text>
        </View>
      ))}
      {data.map((l) => (
        <View key={l.key} style={s.row} accessibilityLabel={`${lineName(l)}: ${l.pct} por ciento del presupuesto`}>
          <View style={s.head}>
            <Text style={s.name} numberOfLines={1}>
              {lineName(l)}
            </Text>
            <Text style={s.amounts}>
              {formatMoney(l.spent, currency)} de {formatMoney(l.limit, currency)}
            </Text>
          </View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.min(100, l.pct)}%`, backgroundColor: colorOf(l) }]} />
          </View>
        </View>
      ))}
    </Card>
  );
}
