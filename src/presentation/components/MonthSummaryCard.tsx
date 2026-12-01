import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { MonthSummary } from '../../domain/services/ExpenseAnalytics';
import { formatMoney } from '../format';
import { radius, spacing, useTheme } from '../theme/theme';
import { VariationBadge } from './VariationBadge';

const WHITE = '#FFFFFF';
const WHITE_70 = 'rgba(255,255,255,0.72)';

/** Tarjeta principal: total del mes, variación y Pagado vs. Pendiente. */
export function MonthSummaryCard({ summary, currency }: { summary: MonthSummary; currency: string }) {
  const { colors } = useTheme();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const paidRatio = summary.total === 0 ? 0 : summary.paid / summary.total;

  return (
    <View
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{
        borderRadius: radius.xl,
        overflow: 'hidden',
        padding: spacing.xl,
        shadowColor: colors.heroFrom,
        shadowOpacity: 0.35,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 12 },
        elevation: 6,
      }}
    >
      {/* Fondo: degradé + formas suaves */}
      <Svg width={size.w} height={size.h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <LinearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.heroFrom} />
            <Stop offset="1" stopColor={colors.heroTo} />
          </LinearGradient>
        </Defs>
        <Rect width={size.w} height={size.h} fill="url(#hero)" />
        <Circle cx={size.w - 30} cy={20} r={110} fill={WHITE} opacity={0.07} />
        <Circle cx={size.w - 10} cy={size.h + 10} r={70} fill={WHITE} opacity={0.06} />
      </Svg>

      <Text style={{ color: WHITE_70, fontSize: 14, fontWeight: '600' }}>Total del mes</Text>
      <Text
        style={{ color: WHITE, fontSize: 38, fontWeight: '800', letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: 4 }}
        accessibilityLabel={`Total del mes ${formatMoney(summary.total, currency)}`}
        adjustsFontSizeToFit
        numberOfLines={1}
      >
        {formatMoney(summary.total, currency)}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
        <VariationBadge pct={summary.previousTotal === 0 ? null : summary.totalChangePct} size="md" onDark />
        <Text style={{ color: WHITE_70, fontSize: 13 }} numberOfLines={1}>
          vs. {formatMoney(summary.previousTotal, currency)} el mes pasado
        </Text>
      </View>

      <View
        style={{
          height: 8,
          borderRadius: radius.pill,
          backgroundColor: 'rgba(255,255,255,0.22)',
          overflow: 'hidden',
          marginTop: spacing.xl,
        }}
        accessible
        accessibilityLabel={`Pagado ${Math.round(paidRatio * 100)} por ciento del total`}
      >
        <View style={{ width: `${paidRatio * 100}%`, height: '100%', backgroundColor: WHITE, borderRadius: radius.pill }} />
      </View>

      <View style={{ flexDirection: 'row', marginTop: spacing.lg, gap: spacing.md }}>
        <Stat label="Pagado" value={formatMoney(summary.paid, currency)} hint={`${Math.round(paidRatio * 100)} % del total`} solid />
        <View style={{ width: 1, backgroundColor: 'rgba(255,255,255,0.2)' }} />
        <Stat
          label="Pendiente"
          value={formatMoney(summary.pending, currency)}
          hint={summary.pendingCount === 0 ? 'Todo al día' : `${summary.pendingCount} por pagar`}
        />
      </View>
    </View>
  );
}

function Stat({ label, value, hint, solid }: { label: string; value: string; hint: string; solid?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: solid ? WHITE : 'transparent',
            borderWidth: 1.5,
            borderColor: WHITE,
          }}
        />
        <Text style={{ color: WHITE_70, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      </View>
      <Text style={{ color: WHITE, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={{ color: WHITE_70, fontSize: 12, marginTop: 2 }}>{hint}</Text>
    </View>
  );
}
