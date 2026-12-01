/** Primitivas de UI reutilizables. */
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeStyles, radius, spacing, typography, useTheme } from '../theme/theme';
import { Icon, type IconName } from './Icon';
import { useRevealOnFocus } from './KeyboardAwareScrollView';

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: spacing.lg + 2,
    borderWidth: 1,
    borderColor: c.border,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md, gap: spacing.md },
  sectionTitle: { ...typography.heading, color: c.textPrimary },
  sectionSubtitle: { ...typography.caption, color: c.textSecondary, marginTop: 2 },
  screenHeader: { paddingHorizontal: spacing.lg + 4, paddingBottom: spacing.md, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  eyebrow: { ...typography.overline, color: c.textTertiary },
  screenTitle: { ...typography.title, color: c.textPrimary, marginTop: 2 },
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  buttonPrimary: { backgroundColor: c.accentStrong },
  buttonSecondary: { backgroundColor: c.accentMuted },
  buttonDanger: { backgroundColor: c.increaseBg },
  buttonGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.border },
  buttonText: { fontSize: 16, fontWeight: '700' },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginBottom: spacing.sm },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    fontSize: 16,
    color: c.textPrimary,
    backgroundColor: c.surface,
  },
  inputBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, paddingRight: spacing.sm },
  inputInner: { flex: 1, minWidth: 0, width: '100%', minHeight: 50, fontSize: 16, color: c.textPrimary, paddingVertical: 0 },
  inputFocused: { borderColor: c.accent },
  inputError: { borderColor: c.increase },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  errorText: { color: c.increase, fontSize: 12, fontWeight: '500' },
  chip: {
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
  },
  chipSelected: { backgroundColor: c.accentStrong, borderColor: c.accentStrong },
  chipText: { fontSize: 14, color: c.textPrimary, fontWeight: '500' },
  chipTextSelected: { color: c.textOnAccent, fontWeight: '600' },
  segmented: { flexDirection: 'row', backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 4 },
  segment: { flex: 1, paddingVertical: 9, borderRadius: radius.sm + 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  segmentSelected: { backgroundColor: c.surfaceElevated },
  segmentText: { fontSize: 13, color: c.textSecondary, fontWeight: '600' },
  segmentTextSelected: { color: c.textPrimary, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.sm },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: c.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyTitle: { ...typography.heading, color: c.textPrimary, textAlign: 'center' },
  emptyText: { fontSize: 14, color: c.textSecondary, textAlign: 'center', lineHeight: 20 },
}));

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const s = useStyles();
  const { elevation } = useTheme();
  return <View style={[s.card, elevation, style]}>{children}</View>;
}

export function SectionHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.sectionHeader}>
      <View style={{ flexShrink: 1 }}>
        <Text style={s.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? <Text style={s.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** Encabezado grande de pantalla (reemplaza al header nativo en las pestañas). */
export function ScreenHeader({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screenHeader, { paddingTop: insets.top + spacing.lg }]}>
      <View style={{ flexShrink: 1 }}>
        {eyebrow ? <Text style={s.eyebrow}>{eyebrow}</Text> : null}
        <Text style={s.screenTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const textColor =
    variant === 'primary'
      ? colors.textOnAccent
      : variant === 'danger'
        ? colors.increase
        : variant === 'ghost'
          ? colors.textPrimary
          : colors.accent;
  const variantStyle = {
    primary: s.buttonPrimary,
    secondary: s.buttonSecondary,
    danger: s.buttonDanger,
    ghost: s.buttonGhost,
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.button, variantStyle, { opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={textColor} /> : null}
          <Text style={[s.buttonText, { color: textColor }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  disabled,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  disabled?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [s.iconButton, { opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Icon name={icon} size={18} color={colors.textPrimary} />
    </Pressable>
  );
}

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: spacing.xl - 2 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
      {error ? (
        <View style={s.errorRow}>
          <Icon name="alert-circle" size={13} color={colors.increase} />
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

const WEB_NO_OUTLINE = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;

/**
 * Campo de texto. Con `icon` y/o `right` se dibuja como caja con ícono a la
 * izquierda y un accesorio a la derecha (ej. mostrar contraseña).
 */
export function TextField({
  error,
  style,
  onFocus,
  onBlur,
  icon,
  right,
  ...props
}: TextInputProps & { error?: boolean; icon?: IconName; right?: ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const reveal = useRevealOnFocus();
  const handlers = {
    onFocus: (e: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => {
      setFocused(true);
      reveal();
      onFocus?.(e);
    },
    onBlur: (e: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => {
      setFocused(false);
      onBlur?.(e);
    },
  };

  if (!icon && !right) {
    return (
      <TextInput
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.accent}
        {...handlers}
        style={[s.input, WEB_NO_OUTLINE, focused && s.inputFocused, error && s.inputError, style]}
        {...props}
      />
    );
  }

  return (
    <View style={[s.input, s.inputBox, focused && s.inputFocused, error && s.inputError]}>
      {icon ? <Icon name={icon} size={18} color={focused ? colors.accent : colors.textTertiary} /> : null}
      <TextInput
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.accent}
        {...handlers}
        style={[s.inputInner, WEB_NO_OUTLINE, style]}
        {...props}
      />
      {right}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  iconColor,
  dotColor,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  iconColor?: string;
  dotColor?: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [s.chip, selected && s.chipSelected, { opacity: pressed ? 0.8 : 1 }]}
    >
      {dotColor ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: selected ? colors.textOnAccent : dotColor }} /> : null}
      {icon ? <Icon name={icon} size={15} color={selected ? colors.textOnAccent : iconColor ?? colors.textSecondary} /> : null}
      <Text style={[s.chipText, selected && s.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function ChipGroup({ children, scroll }: { children: ReactNode; scroll?: boolean }) {
  if (scroll) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {children}
      </ScrollView>
    );
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const s = useStyles();
  const { colors, elevation } = useTheme();
  return (
    <View style={s.segmented} accessibilityRole="tablist">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[s.segment, selected && [s.segmentSelected, elevation]]}
          >
            {o.icon ? <Icon name={o.icon} size={14} color={selected ? colors.textPrimary : colors.textSecondary} /> : null}
            <Text style={[s.segmentText, selected && s.segmentTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Icon name={icon} size={26} color={colors.accent} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={s.emptyText}>{text}</Text> : null}
      {action ? <View style={{ marginTop: spacing.md, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function LoadingView() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, minHeight: 200, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
      <ActivityIndicator size="large" color={colors.accent} />
    </View>
  );
}
