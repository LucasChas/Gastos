import { Text, View } from 'react-native';
import { formatShortDate } from '../format';
import { makeStyles, spacing } from '../theme/theme';

/** Renglón de un resumen: lo leído del PDF o lo guardado como detalle del gasto. */
export interface DetailRow {
  date: string | null;
  description: string;
  amount: number;
  usdAmount: number | null;
  installment: string | null;
  group: string | null;
  notes: string | null;
}

const useStyles = makeStyles((c) => ({
  group: { fontSize: 12, fontWeight: '700', color: c.textTertiary, letterSpacing: 0.5, marginTop: spacing.sm, marginBottom: 2 },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: 6, alignItems: 'flex-start' },
  text: { flex: 1, minWidth: 0 },
  concept: { fontSize: 14, fontWeight: '600', color: c.textPrimary },
  note: { fontSize: 12, color: c.textSecondary, lineHeight: 16 },
  amount: { fontSize: 14, fontWeight: '600', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  sumRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 2,
    borderTopColor: c.textPrimary,
    paddingTop: 6,
    marginTop: 6,
  },
  sum: { fontSize: 15, fontWeight: '800', color: c.textPrimary, fontVariant: ['tabular-nums'] },
}));

const usd = (n: number) => n.toFixed(2).replace('.', ',');

/** Detalle de un resumen agrupado (Titular, adicionales, cargos de la tarjeta), con la suma. Sólo lectura. */
export function DetailList({ details, money }: { details: DetailRow[]; money: (n: number) => string }) {
  const s = useStyles();
  const groups = new Map<string, DetailRow[]>();
  for (const d of details) {
    const key = d.group ?? 'Consumos';
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const total = details.reduce((sum, d) => sum + d.amount, 0);
  return (
    <View>
      {[...groups.entries()].map(([group, rows]) => (
        <View key={group}>
          <Text style={s.group}>{group.toUpperCase()}</Text>
          {rows.map((d, i) => {
            const meta = [d.date ? formatShortDate(d.date) : null, d.installment, d.usdAmount !== null ? `u$s ${usd(d.usdAmount)}` : null, d.notes]
              .filter(Boolean)
              .join(' · ');
            return (
              <View key={`${group}-${i}`} style={s.row}>
                <View style={s.text}>
                  <Text style={s.concept} numberOfLines={2}>
                    {d.description}
                  </Text>
                  {meta ? <Text style={s.note}>{meta}</Text> : null}
                </View>
                <Text style={s.amount}>{money(d.amount)}</Text>
              </View>
            );
          })}
        </View>
      ))}
      <View style={s.sumRow}>
        <Text style={s.sum}>Suma</Text>
        <Text style={s.sum}>{money(total)}</Text>
      </View>
    </View>
  );
}
