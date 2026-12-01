import { useMemo } from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textOnAccent: string;
  accent: string;
  accentMuted: string;
  /** Subas de gasto (malo). Siempre acompañado de signo "+" y flecha. */
  increase: string;
  increaseBg: string;
  /** Bajas de gasto (bueno). Siempre acompañado de signo "−" y flecha. */
  decrease: string;
  decreaseBg: string;
  paid: string;
  paidBg: string;
  pending: string;
  pendingBg: string;
  gridLine: string;
}

const light: ThemeColors = {
  background: '#F4F5F7',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0F3',
  border: '#E1E4E8',
  textPrimary: '#191919',
  textSecondary: '#5F6670',
  textOnAccent: '#FFFFFF',
  accent: '#1F6FD1',
  accentMuted: '#E3EEFB',
  increase: '#C62828',
  increaseBg: '#FDECEC',
  decrease: '#1B7F3A',
  decreaseBg: '#E7F5EC',
  paid: '#1B7F3A',
  paidBg: '#E7F5EC',
  pending: '#A15C00',
  pendingBg: '#FFF3DF',
  gridLine: '#E6E8EB',
};

const dark: ThemeColors = {
  background: '#111214',
  surface: '#1B1C1F',
  surfaceMuted: '#26282C',
  border: '#2F3237',
  textPrimary: '#EFEFEF',
  textSecondary: '#A0A4AA',
  textOnAccent: '#FFFFFF',
  accent: '#4A93EE',
  accentMuted: '#1D2C40',
  increase: '#F07070',
  increaseBg: '#3A1F21',
  decrease: '#4CC774',
  decreaseBg: '#18301F',
  paid: '#4CC774',
  paidBg: '#18301F',
  pending: '#F0B35A',
  pendingBg: '#3A2D17',
  gridLine: '#2A2C30',
};

/**
 * Paleta categórica (orden fijo, validada para daltonismo). Las categorías
 * base ya traen su color desde la BD; esta tabla da la variante para modo
 * oscuro del mismo tono.
 */
const DARK_SERIES: Record<string, string> = {
  '#257DE0': '#338CED',
  '#F47230': '#E76624',
  '#00B894': '#00A888',
  '#F2A600': '#D28E05',
  '#EE7FAC': '#E24D8B',
  '#008A17': '#0AAC23',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 6, md: 10, lg: 16, pill: 999 } as const;

export function useTheme() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return useMemo(
    () => ({
      isDark,
      colors: isDark ? dark : light,
      seriesColor: (hex: string | null | undefined) => {
        const base = (hex ?? '#7A8290').toUpperCase();
        return isDark ? DARK_SERIES[base] ?? base : base;
      },
    }),
    [isDark],
  );
}

export type Theme = ReturnType<typeof useTheme>;

/** Crea estilos dependientes del tema, memoizados. */
type NamedStyles = Record<string, ViewStyle | TextStyle | ImageStyle>;

/** Mismo patrón de inferencia que `StyleSheet.create` (S & NamedStyles). */
export function makeStyles<S extends NamedStyles>(factory: (c: ThemeColors) => S & NamedStyles) {
  return () => {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
