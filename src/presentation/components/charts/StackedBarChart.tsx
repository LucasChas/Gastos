import { useState } from 'react';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Category } from '../../../domain/entities/Category';
import type { TrendPoint } from '../../../domain/services/ExpenseAnalytics';
import { formatCompactMoney, formatMoney } from '../../format';
import { spacing, useTheme } from '../../theme/theme';

const HEIGHT = 200;
const PAD = { top: 12, right: 8, bottom: 28, left: 48 };
const GAP = 2; // separación de superficie entre segmentos
const CORNER = 4;
const FONT = Platform.select({ web: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', default: undefined });

/** Rectángulo con esquinas superiores redondeadas (anclado a la base). */
function topRoundedRect(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

function niceMax(value: number) {
  if (value <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const n = value / exp;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * exp;
}

/**
 * Evolución del gasto total de los últimos meses, apilado por categoría.
 * Tocar una barra muestra el detalle (equivalente táctil del hover).
 */
export function StackedBarChart({
  data,
  categories,
  currency,
  selectedKey,
}: {
  data: TrendPoint[];
  categories: Category[];
  currency: string;
  /** Período resaltado (el seleccionado en el selector). */
  selectedKey: string;
}) {
  const { colors, seriesColor } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth - spacing.lg * 4, 640);
  const [active, setActive] = useState<string>(selectedKey);
  const byId = new Map(categories.map((c) => [c.id, c]));

  // Orden fijo de categorías (por sort_order), nunca por ranking.
  const order = categories.filter((c) => !c.parentId).map((c) => c.id);
  const max = niceMax(Math.max(...data.map((d) => d.total), 0));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(data.length, 1);
  const barW = Math.min(36, slot * 0.6);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];

  const activePoint = data.find((d) => d.period.key === active) ?? data[data.length - 1];

  return (
    <View>
      <Svg width={width} height={HEIGHT} accessibilityLabel="Gráfico de barras de los últimos meses">
        {ticks.map((t) => (
          <Line key={t} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={colors.gridLine} strokeWidth={1} />
        ))}
        {ticks.map((t) => (
          <SvgText key={`l${t}`} x={PAD.left - 6} y={y(t) + 4} fontSize={10} fontFamily={FONT} fill={colors.textTertiary} textAnchor="end">
            {formatCompactMoney(t)}
          </SvgText>
        ))}
        {data.map((d, i) => {
          const x = PAD.left + slot * i + (slot - barW) / 2;
          const isActive = d.period.key === activePoint?.period.key;
          const segments = [...d.segments].sort((a, b) => order.indexOf(a.categoryId) - order.indexOf(b.categoryId));
          let acc = 0;
          return (
            <Svg key={d.period.key}>
              {isActive ? (
                <Rect
                  x={PAD.left + slot * i + 2}
                  y={PAD.top - 6}
                  width={slot - 4}
                  height={plotH + 6 + 24}
                  rx={10}
                  fill={colors.surfaceMuted}
                />
              ) : null}
              {segments.map((seg, si) => {
                const y0 = y(acc);
                acc += seg.amount;
                const y1 = y(acc);
                const isTop = si === segments.length - 1;
                const h = Math.max(0, y0 - y1 - (isTop ? 0 : GAP));
                const fill = seriesColor(byId.get(seg.categoryId)?.color);
                const opacity = 1;
                return isTop ? (
                  <Path key={seg.categoryId} d={topRoundedRect(x, y1, barW, h, CORNER)} fill={fill} opacity={opacity} />
                ) : (
                  <Rect key={seg.categoryId} x={x} y={y1 + GAP} width={barW} height={h} fill={fill} opacity={opacity} />
                );
              })}
              <SvgText
                x={x + barW / 2}
                y={HEIGHT - 8}
                fontSize={11}
                fontFamily={FONT}
                fontWeight={isActive ? '700' : '400'}
                fill={isActive ? colors.textPrimary : colors.textSecondary}
                textAnchor="middle"
              >
                {d.period.shortLabel}
              </SvgText>
            </Svg>
          );
        })}
      </Svg>

      {/* Áreas táctiles más grandes que la barra */}
      <View style={{ position: 'absolute', left: PAD.left, top: 0, width: plotW, height: HEIGHT, flexDirection: 'row' }}>
        {data.map((d) => (
          <Pressable
            key={d.period.key}
            style={{ flex: 1 }}
            onPress={() => setActive(d.period.key)}
            accessibilityRole="button"
            accessibilityLabel={`${d.period.label}: ${formatMoney(d.total, currency)}`}
          />
        ))}
      </View>

      {activePoint ? (
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: spacing.sm }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{activePoint.period.label}: </Text>
          {formatMoney(activePoint.total, currency)}
        </Text>
      ) : null}
    </View>
  );
}
