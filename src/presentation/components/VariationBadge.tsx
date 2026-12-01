import { Text, View } from 'react-native';
import { formatPct } from '../format';
import { radius, useTheme } from '../theme/theme';
import { Icon } from './Icon';

/**
 * Variación vs. mes anterior. En gastos, subir es malo (rojo) y bajar es
 * bueno (verde). La dirección también va con flecha y signo, nunca sólo color.
 */
export function VariationBadge({
  pct,
  size = 'sm',
  neutralThreshold = 0.5,
  onDark,
}: {
  /** null = no hay base de comparación */
  pct: number | null;
  size?: 'sm' | 'md';
  neutralThreshold?: number;
  /** Variante sobre fondos de color (tarjeta principal). */
  onDark?: boolean;
}) {
  const { colors } = useTheme();

  let label: string;
  let fg = colors.textSecondary;
  let bg = colors.surfaceMuted;
  let icon: 'arrow-up-right' | 'arrow-down-right' | 'minus' | 'star' = 'minus';
  let a11y: string;

  if (pct === null) {
    label = 'Nuevo';
    icon = 'star';
    a11y = 'Sin datos del mes anterior';
  } else if (Math.abs(pct) < neutralThreshold) {
    label = '0 %';
    a11y = 'Sin variación';
  } else if (pct > 0) {
    label = formatPct(pct);
    fg = colors.increase;
    bg = colors.increaseBg;
    icon = 'arrow-up-right';
    a11y = `Subió ${Math.round(pct)} por ciento`;
  } else {
    label = formatPct(pct);
    fg = colors.decrease;
    bg = colors.decreaseBg;
    icon = 'arrow-down-right';
    a11y = `Bajó ${Math.round(Math.abs(pct))} por ciento`;
  }

  if (onDark) {
    fg = '#FFFFFF';
    bg = 'rgba(255,255,255,0.18)';
  }

  const md = size === 'md';
  return (
    <View
      accessible
      accessibilityLabel={a11y}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: md ? 10 : 7,
        paddingVertical: md ? 5 : 3,
        alignSelf: 'flex-start',
      }}
    >
      <Icon name={icon} size={md ? 14 : 11} color={fg} />
      <Text style={{ color: fg, fontSize: md ? 13 : 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{label}</Text>
    </View>
  );
}
