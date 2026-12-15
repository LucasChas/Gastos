import { Pressable, Switch, Text, View } from 'react-native';
import type { Amount, CategoryGrowth, MemberShare, SameMonthComparison, YearStatistics } from '../../application/use-cases/GetYearStatistics';
import { Period } from '../../domain/value-objects/Period';
import { formatMoney, formatPct } from '../format';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { CategoryBadge, Icon } from './Icon';
import { Card, SectionHeader } from './ui';
import { VariationBadge } from './VariationBadge';

const useStyles = makeStyles((c) => ({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toggleText: { flex: 1 },
  toggleTitle: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  hint: { fontSize: 12, color: c.textSecondary, marginTop: 2, lineHeight: 17 },
  warn: { fontSize: 12, color: c.pending, marginTop: 2, lineHeight: 17, fontWeight: '600' },
  big: { fontSize: 28, fontWeight: '800', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  label: { fontSize: 12, color: c.textSecondary },
  value: { fontSize: 17, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, rowGap: spacing.sm, marginTop: spacing.md, alignItems: 'flex-end' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 120, marginTop: spacing.lg },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  bar: { width: '100%', borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 2 },
  barLabel: { fontSize: 10, color: c.textTertiary, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  rowBody: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 14, fontWeight: '600', color: c.textPrimary },
  rowSub: { fontSize: 12, color: c.textSecondary, marginTop: 1 },
  track: { height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted, marginTop: 6, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: c.accent },
  year: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  yearText: { fontSize: 20, fontWeight: '800', color: c.textPrimary },
  arrow: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface },
}));

const INITIALS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Monto a mostrar: en pesos de hoy si se pidió y hay IPC. */
export const pick = (a: Amount, real: boolean) => (real && a.real !== null ? a.real : a.nominal);

const latestLabel = (key: string | null) => (key ? Period.parse(key).label.toLowerCase() : '');

export function RealToggle({
  value,
  onChange,
  loading,
  failed,
  latest,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  loading: boolean;
  failed: boolean;
  latest: string | null;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Card>
      <View style={s.toggle}>
        <View style={s.toggleText}>
          <Text style={s.toggleTitle}>En pesos de hoy</Text>
          {failed ? (
            <Text style={s.warn}>No se pudo bajar el IPC del INDEC: se muestran los montos de cada momento.</Text>
          ) : (
            <Text style={s.hint}>
              {value && latest
                ? `Ajustado por IPC (INDEC) a ${latestLabel(latest)}, el último publicado.`
                : value && loading
                  ? 'Bajando el IPC del INDEC…'
                  : 'Lleva cada mes al valor actual con el IPC, para comparar sin la inflación.'}
            </Text>
          )}
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: colors.accent, false: colors.border }}
          thumbColor="#FFFFFF"
          accessibilityLabel="Mostrar en pesos de hoy"
        />
      </View>
    </Card>
  );
}

export function YearSelector({ year, onChange }: { year: number; onChange: (y: number) => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const max = Period.current().year;
  return (
    <View style={s.year}>
      <Pressable style={s.arrow} onPress={() => onChange(year - 1)} accessibilityLabel="Año anterior">
        <Icon name="chevron-left" size={20} color={colors.textPrimary} />
      </Pressable>
      <Text style={s.yearText}>{year}</Text>
      <Pressable
        style={[s.arrow, year >= max && { opacity: 0.35 }]}
        disabled={year >= max}
        onPress={() => onChange(year + 1)}
        accessibilityLabel="Año siguiente"
      >
        <Icon name="chevron-right" size={20} color={colors.textPrimary} />
      </Pressable>
    </View>
  );
}

export function YearSummaryCard({ data, real, currency }: { data: YearStatistics; real: boolean; currency: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const values = data.months.map((m) => pick(m.total, real));
  const max = Math.max(...values, 1);
  const change = real ? (data.realChange ?? data.nominalChange) : data.nominalChange;
  const partial = data.comparedMonths > 0 && data.comparedMonths < 12;
  const range = partial ? `enero a ${Period.of(data.year, data.comparedMonths).label.split(' ')[0].toLowerCase()}` : 'todo el año';
  return (
    <Card>
      <SectionHeader title={`Gasto de ${data.year}`} subtitle={partial ? `De ${range}` : undefined} />
      <Text style={s.big}>{formatMoney(Math.round(pick(data.total, real)), currency)}</Text>
      <View style={s.stats}>
        <View>
          <Text style={s.label}>
            {data.year - 1}, {range}
          </Text>
          <Text style={s.value}>{data.previous.nominal ? formatMoney(Math.round(pick(data.previous, real)), currency) : 'sin datos'}</Text>
        </View>
        {data.previous.nominal ? (
          <View>
            <Text style={s.label}>{real && data.realChange !== null ? 'Variación real' : 'Variación'}</Text>
            <VariationBadge pct={change} size="md" />
          </View>
        ) : null}
      </View>
      <View style={s.bars} accessibilityLabel="Gasto de cada mes del año">
        {data.months.map((m, i) => (
          <View key={m.period.key} style={s.barCol}>
            <View
              style={[
                s.bar,
                {
                  height: `${Math.max(1, (values[i] / max) * 100)}%`,
                  backgroundColor: i < data.comparedMonths || data.comparedMonths === 0 ? colors.accent : colors.border,
                },
              ]}
            />
            <Text style={s.barLabel}>{INITIALS[i]}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function GrowthCard({ rows, real, currency, year }: { rows: CategoryGrowth[]; real: boolean; currency: string; year: number }) {
  const s = useStyles();
  if (!rows.length) return null;
  const useReal = real && rows.some((r) => r.realChange !== null);
  return (
    <Card>
      <SectionHeader
        title="Qué categorías crecieron más"
        subtitle={useReal ? `vs. ${year - 1}, descontada la inflación` : `vs. ${year - 1}, en pesos de cada momento`}
      />
      {rows.map((r) => {
        const pct = useReal ? r.realChange : r.nominalChange;
        return (
          <View key={r.category?.id ?? 'none'} style={s.row}>
            <CategoryBadge category={r.category} size={28} />
            <View style={s.rowBody}>
              <Text style={s.rowName} numberOfLines={1}>
                {r.category?.name ?? 'Sin categoría'}
              </Text>
              <Text style={s.rowSub}>
                {formatMoney(Math.round(pick(r.total, useReal)), currency)} · antes {formatMoney(Math.round(pick(r.previous, useReal)), currency)}
                {useReal && pct !== null ? (pct > 0 ? ' · más que la inflación' : ' · menos que la inflación') : ''}
              </Text>
            </View>
            <VariationBadge pct={pct} />
          </View>
        );
      })}
    </Card>
  );
}

export function MembersCard({ rows, currency, subtitle }: { rows: MemberShare[]; currency: string; subtitle: string }) {
  const s = useStyles();
  if (!rows.length) return null;
  return (
    <Card>
      <SectionHeader title="Por miembro" subtitle={subtitle} />
      {rows.map((m) => (
        <View key={m.userId ?? 'auto'} style={{ marginTop: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
            <Text style={s.rowName} numberOfLines={1}>
              {m.name}
            </Text>
            <Text style={s.rowSub}>
              {formatMoney(Math.round(m.total), currency)} · {m.share} %
            </Text>
          </View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${m.share}%` }]} />
          </View>
        </View>
      ))}
    </Card>
  );
}

export function SameMonthCard({ data, real, currency }: { data: SameMonthComparison; real: boolean; currency: string }) {
  const s = useStyles();
  const change = real ? (data.realChange ?? data.nominalChange) : data.nominalChange;
  return (
    <Card>
      <SectionHeader title={`vs. ${data.lastYear.label.toLowerCase()}`} subtitle="El mismo mes del año anterior" />
      {data.previous.nominal ? (
        <View style={s.stats}>
          <View>
            <Text style={s.label}>{data.period.label}</Text>
            <Text style={s.value}>{formatMoney(Math.round(pick(data.total, real)), currency)}</Text>
          </View>
          <View>
            <Text style={s.label}>{data.lastYear.label}</Text>
            <Text style={s.value}>{formatMoney(Math.round(pick(data.previous, real)), currency)}</Text>
          </View>
          <View>
            <Text style={s.label}>{real && data.realChange !== null ? 'Variación real' : 'Variación'}</Text>
            <VariationBadge pct={change} size="md" />
          </View>
        </View>
      ) : (
        <Text style={s.hint}>Sin datos de {data.lastYear.label.toLowerCase()} para comparar.</Text>
      )}
      {real && data.realChange !== null && data.previous.nominal ? (
        <Text style={[s.hint, { marginTop: spacing.sm }]}>
          En pesos de cada momento: {formatPct(data.nominalChange ?? 0)}.
        </Text>
      ) : null}
    </Card>
  );
}
