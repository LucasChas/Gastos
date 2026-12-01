import { useContext, useMemo } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { ThemeContext } from './ThemeProvider';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textOnAccent: string;
  accent: string;
  /** Fondo de botones/chips rellenos: siempre con buen contraste para texto blanco. */
  accentStrong: string;
  accentMuted: string;
  /** Degradé de la tarjeta principal. */
  heroFrom: string;
  heroTo: string;
  /** Subas de gasto (malo). Siempre con flecha y signo, nunca sólo color. */
  increase: string;
  increaseBg: string;
  /** Bajas de gasto (bueno). */
  decrease: string;
  decreaseBg: string;
  paid: string;
  paidBg: string;
  pending: string;
  pendingBg: string;
  gridLine: string;
  shadow: string;
}

export const lightColors: ThemeColors = {
  background: '#F5F6FA',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F1F6',
  surfaceElevated: '#FFFFFF',
  border: '#E6E8EF',
  textPrimary: '#111827',
  textSecondary: '#5B6473',
  textTertiary: '#8A93A3',
  textOnAccent: '#FFFFFF',
  accent: '#4F46E5',
  accentStrong: '#4F46E5',
  accentMuted: '#EEF0FF',
  heroFrom: '#4F46E5',
  heroTo: '#7C3AED',
  increase: '#DC2650',
  increaseBg: '#FDEBF0',
  decrease: '#0A8F63',
  decreaseBg: '#E3F6EE',
  paid: '#0A8F63',
  paidBg: '#E3F6EE',
  pending: '#B45309',
  pendingBg: '#FEF3E2',
  gridLine: '#ECEEF3',
  shadow: '#1B1F3B',
};

export const darkColors: ThemeColors = {
  background: '#0B0D14',
  surface: '#151822',
  surfaceMuted: '#1D2130',
  surfaceElevated: '#1A1E2B',
  border: '#252A3A',
  textPrimary: '#F2F4F8',
  textSecondary: '#A3ABBB',
  textTertiary: '#6E7689',
  textOnAccent: '#FFFFFF',
  accent: '#8B8DF9',
  accentStrong: '#5550E6',
  accentMuted: '#23264A',
  heroFrom: '#3B33C4',
  heroTo: '#6A2BC9',
  increase: '#FB7193',
  increaseBg: '#3A1A26',
  decrease: '#3DD39A',
  decreaseBg: '#12322A',
  paid: '#3DD39A',
  paidBg: '#12322A',
  pending: '#F6B44C',
  pendingBg: '#3A2B14',
  gridLine: '#222738',
  shadow: '#000000',
};

/**
 * Paleta categórica (orden fijo, validada para daltonismo). Las categorías
 * base traen su color de la BD; esta tabla da el mismo tono ajustado para
 * la superficie oscura.
 */
const DARK_SERIES: Record<string, string> = {
  '#257DE0': '#338CED',
  '#F47230': '#E76624',
  '#00B894': '#00A888',
  '#F2A600': '#D28E05',
  '#EE7FAC': '#E24D8B',
  '#008A17': '#0AAC23',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, xl: 28, pill: 999 } as const;

export const typography = {
  display: { fontSize: 36, fontWeight: '800', letterSpacing: -1 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '500' },
  caption: { fontSize: 13, fontWeight: '500' },
  overline: { fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
} satisfies Record<string, TextStyle>;

/** Agrega transparencia a un color hex (#RRGGBB). */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}

export function useTheme() {
  const { scheme, preference, setPreference } = useContext(ThemeContext);
  const isDark = scheme === 'dark';
  return useMemo(() => {
    const colors = isDark ? darkColors : lightColors;
    return {
      isDark,
      colors,
      preference,
      setPreference,
      seriesColor: (hex: string | null | undefined) => {
        const base = (hex ?? '#7A8290').toUpperCase();
        return isDark ? DARK_SERIES[base] ?? base : base;
      },
      /** Sombra suave en claro; en oscuro se usa borde. */
      elevation: isDark
        ? ({} as ViewStyle)
        : ({
            shadowColor: colors.shadow,
            shadowOpacity: 0.06,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: 2,
          } as ViewStyle),
    };
  }, [isDark, preference, setPreference]);
}

export type Theme = ReturnType<typeof useTheme>;

type NamedStyles = Record<string, ViewStyle | TextStyle | ImageStyle>;

/** Estilos dependientes del tema, memoizados (misma inferencia que `StyleSheet.create`). */
export function makeStyles<S extends NamedStyles>(factory: (c: ThemeColors) => S & NamedStyles) {
  return () => {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
