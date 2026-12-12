import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { UpcomingDue } from '../../application/use-cases/GetUpcomingDues';
import { dueLabel } from '../../domain/services/DueReminders';
import { formatMoney, formatShortDate } from '../format';
import { useUpcomingDues } from '../hooks/useExpenses';
import { usePayPrompt } from './PayPrompt';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { CategoryBadge, Icon } from './Icon';
import { Card, SectionHeader } from './ui';

const VISIBLE = 4;

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  divider: { height: 1, backgroundColor: c.border, marginLeft: 52 },
  open: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  body: { flex: 1, minWidth: 0, gap: 4 },
  concept: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: '700' },
  right: { alignItems: 'flex-end', gap: 6 },
  amount: { fontSize: 15, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  pay: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: c.paidBg },
  payText: { fontSize: 12, fontWeight: '700', color: c.paid },
  more: { paddingTop: spacing.sm, alignItems: 'center' },
  moreText: { color: c.accent, fontWeight: '600', fontSize: 14 },
  count: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 13, fontWeight: '800' },
}));

/**
 * Vencidos y próximos 30 días, de cualquier mes. Se oculta si no hay nada
 * que pagar pronto, para no ocupar lugar.
 */
export function UpcomingDuesCard({ currency }: { currency: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { data } = useUpcomingDues();
  const pay = usePayPrompt(currency);
  const [expanded, setExpanded] = useState(false);

  const relevant = (data ?? []).filter((d) => d.days <= 30);
  if (relevant.length === 0) return null;

  const urgent = relevant.filter((d) => d.days <= 1).length;
  const shown = expanded ? relevant : relevant.slice(0, VISIBLE);
  const today = new Date();

  const tone = (d: UpcomingDue) =>
    d.status === 'overdue' || d.status === 'today'
      ? { fg: colors.increase, bg: colors.increaseBg, icon: 'alert-circle' as const }
      : d.status === 'tomorrow'
        ? { fg: colors.pending, bg: colors.pendingBg, icon: 'bell' as const }
        : { fg: colors.textSecondary, bg: colors.surfaceMuted, icon: 'calendar' as const };

  return (
    <Card>
      <SectionHeader
        title="Próximos vencimientos"
        subtitle={urgent > 0 ? `${urgent} vence${urgent === 1 ? '' : 'n'} hoy, mañana o ya venció` : 'Pendientes de los próximos 30 días'}
        right={
          <View style={[s.count, { backgroundColor: urgent > 0 ? colors.increaseBg : colors.surfaceMuted }]}>
            <Text style={[s.countText, { color: urgent > 0 ? colors.increase : colors.textSecondary }]}>{relevant.length}</Text>
          </View>
        }
      />
      {shown.map((d, i) => {
        const t = tone(d);
        return (
          <View key={d.expense.id}>
            {i > 0 ? <View style={s.divider} /> : null}
            <View style={s.row}>
              <Pressable
                style={({ pressed }) => [s.open, { opacity: pressed ? 0.7 : 1 }]}
                onPress={() => router.push(`/expense/${d.expense.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${d.expense.concept}, ${formatMoney(d.expense.amount, currency)}, ${dueLabel(d.expense.dueDate!, today)}`}
              >
                <CategoryBadge category={d.category} size={40} />
                <View style={s.body}>
                  <Text style={s.concept} numberOfLines={1}>
                    {d.expense.concept}
                  </Text>
                  <View style={[s.pill, { backgroundColor: t.bg }]}>
                    <Icon name={t.icon} size={11} color={t.fg} />
                    <Text style={[s.pillText, { color: t.fg }]}>
                      {dueLabel(d.expense.dueDate!, today)} · {formatShortDate(d.expense.dueDate!)}
                    </Text>
                  </View>
                </View>
              </Pressable>
              <View style={s.right}>
                <Text style={s.amount}>
                  {d.expense.isEstimated ? '≈ ' : ''}
                  {formatMoney(d.expense.amount, currency)}
                </Text>
                <Pressable
                  onPress={() => pay.ask(d.expense)}
                  style={({ pressed }) => [s.pay, { opacity: pressed ? 0.7 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Marcar ${d.expense.concept} como pagado`}
                  hitSlop={8}
                >
                  <Icon name="check" size={12} color={colors.paid} />
                  <Text style={s.payText}>Pagar</Text>
                </Pressable>
              </View>
            </View>
          </View>
        );
      })}
      {relevant.length > VISIBLE ? (
        <Pressable style={s.more} onPress={() => setExpanded((e) => !e)} accessibilityRole="button" hitSlop={8}>
          <Text style={s.moreText}>{expanded ? 'Ver menos' : `Ver los ${relevant.length}`}</Text>
        </Pressable>
      ) : null}
      {pay.element}
    </Card>
  );
}
