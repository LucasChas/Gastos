import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import type { CategorySlice } from '../../../domain/services/ExpenseAnalytics';
import { formatMoney, formatPct } from '../../format';
import { spacing, useTheme } from '../../theme/theme';

const SIZE = 180;
const STROKE = 26;
const R = (SIZE - STROKE) / 2;
const GAP_DEG = 1.5; // separación entre porciones
const FONT = Platform.select({ web: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', default: undefined });

function arcPath(startDeg: number, endDeg: number) {
  const toXY = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [SIZE / 2 + R * Math.cos(rad), SIZE / 2 + R * Math.sin(rad)];
  };
  const [x0, y0] = toXY(startDeg);
  const [x1, y1] = toXY(endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1}`;
}

/** Distribución porcentual del mes por categoría, con leyenda que es a la vez la tabla de datos. */
export function DonutChart({ slices, currency }: { slices: CategorySlice[]; currency: string }) {
  const { colors, seriesColor } = useTheme();
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + x.amount, 0);
  const focused = slices.find((s) => s.categoryId === active);

  const pad = slices.length > 1 ? GAP_DEG / 2 : 0;
  const arcs = slices.map((slice, i) => {
    const before = slices.slice(0, i).reduce((sum, s) => sum + s.amount, 0);
    const startAngle = (before / total) * 360;
    const sweep = (slice.amount / total) * 360;
    const start = startAngle + pad;
    const end = startAngle + sweep - pad;
    return { slice, start, end: Math.max(end, start + 0.5) };
  });

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.lg }}>
      <Svg width={SIZE} height={SIZE} accessibilityLabel="Gráfico de dona por categoría">
        {slices.length === 1 ? (
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} stroke={seriesColor(slices[0].color)} strokeWidth={STROKE} fill="none" />
        ) : (
          <G>
            {arcs.map(({ slice, start, end }) => (
              <Path
                key={slice.categoryId}
                d={arcPath(start, end)}
                stroke={seriesColor(slice.color)}
                strokeWidth={active === slice.categoryId ? STROKE + 4 : STROKE}
                opacity={active && active !== slice.categoryId ? 0.4 : 1}
                fill="none"
              />
            ))}
          </G>
        )}
        <SvgText x={SIZE / 2} y={SIZE / 2 - 4} fontSize={12} fontFamily={FONT} fill={colors.textSecondary} textAnchor="middle">
          {focused ? focused.label.split(' /')[0] : 'Total'}
        </SvgText>
        <SvgText x={SIZE / 2} y={SIZE / 2 + 16} fontSize={15} fontFamily={FONT} fontWeight="700" fill={colors.textPrimary} textAnchor="middle">
          {focused ? formatPct(focused.pct).replace('+', '') : formatMoney(Math.round(total), currency)}
        </SvgText>
      </Svg>

      <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
        {slices.map((slice) => (
          <Pressable
            key={slice.categoryId}
            onPress={() => setActive(active === slice.categoryId ? null : slice.categoryId)}
            accessibilityRole="button"
            accessibilityLabel={`${slice.label}: ${formatMoney(slice.amount, currency)}, ${Math.round(slice.pct)} por ciento`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 }}
          >
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: seriesColor(slice.color) }} />
            <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 13 }} numberOfLines={1}>
              {slice.label}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontVariant: ['tabular-nums'], width: 44, textAlign: 'right' }}>
              {Math.round(slice.pct)} %
            </Text>
            <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'], minWidth: 86, textAlign: 'right' }}>
              {formatMoney(Math.round(slice.amount), currency)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
