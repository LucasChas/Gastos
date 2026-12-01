import { Text, View } from 'react-native';
import { formatPct } from '../format';
import { radius, useTheme } from '../theme/theme';

/**
 * Variación vs. mes anterior. Para gastos, subir es malo (rojo) y bajar es
 * bueno (verde). La dirección también se comunica con flecha y signo, nunca
 * sólo con color.
 */
export function VariationBadge({
  pct,
  size = 'sm',
  neutralThreshold = 0.5,
}: {
  /** null = no hay base de comparación */
  pct: number | null;
  size?: 'sm' | 'md';
  neutralThreshold?: number;
}) {
  const { colors } = useTheme();

  let label: string;
  let fg = colors.textSecondary;
  let bg = colors.surfaceMuted;
  let a11y: string;

  if (pct === null) {
    label = 'Nuevo';
    a11y = 'Sin datos del mes anterior';
  } else if (Math.abs(pct) < neutralThreshold) {
    label = '= 0 %';
    a11y = 'Sin variación';
  } else if (pct > 0) {
    label = `▲ ${formatPct(pct)}`;
    fg = colors.increase;
    bg = colors.increaseBg;
    a11y = `Subió ${Math.round(pct)} por ciento`;
  } else {
    label = `▼ ${formatPct(pct)}`;
    fg = colors.decrease;
    bg = colors.decreaseBg;
    a11y = `Bajó ${Math.round(Math.abs(pct))} por ciento`;
  }

  return (
    <View
      accessible
      accessibilityLabel={a11y}
      style={{
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: size === 'md' ? 10 : 7,
        paddingVertical: size === 'md' ? 4 : 2,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: fg, fontSize: size === 'md' ? 13 : 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
        {label}
      </Text>
    </View>
  );
}
