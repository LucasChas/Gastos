import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Icon, type IconName } from './Icon';

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, minHeight: 56 },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  subtitle: { fontSize: 12, color: c.textTertiary, marginTop: 2 },
  divider: { height: 1, backgroundColor: c.border, marginLeft: 52 },
}));

/** Fila de lista/menú: ícono, título, subtítulo y algo a la derecha (o una flecha si es navegable). */
export function ListRow({
  icon,
  iconColor,
  leading,
  title,
  subtitle,
  right,
  onPress,
  divider,
  muted,
  accessibilityLabel,
}: {
  icon?: IconName;
  iconColor?: string;
  /** Reemplaza al ícono (ej. CategoryBadge). */
  leading?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  /** Línea divisoria arriba (para todas las filas menos la primera). */
  divider?: boolean;
  muted?: boolean;
  accessibilityLabel?: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const content = (
    <>
      {leading ?? (icon ? (
        <View style={s.icon}>
          <Icon name={icon} size={18} color={iconColor ?? colors.textSecondary} />
        </View>
      ) : null)}
      <View style={s.body}>
        <Text style={[s.title, muted && { color: colors.textTertiary }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" size={18} color={colors.textTertiary} /> : null)}
    </>
  );
  return (
    <View>
      {divider ? <View style={s.divider} /> : null}
      {onPress ? (
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [s.row, { opacity: pressed ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title)}
        >
          {content}
        </Pressable>
      ) : (
        <View style={s.row}>{content}</View>
      )}
    </View>
  );
}

/** Botón de texto chico para acciones dentro de una fila ("Editar", "Restaurar"). */
export function RowAction({ label, onPress, tone = 'accent', disabled }: { label: string; onPress: () => void; tone?: 'accent' | 'danger' | 'muted'; disabled?: boolean }) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.increase : tone === 'muted' ? colors.textSecondary : colors.accent;
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={{ paddingVertical: 6, paddingLeft: 8, opacity: disabled ? 0.4 : 1 }}>
      <Text style={{ color, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}
