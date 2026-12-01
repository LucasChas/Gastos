import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, Text, View } from 'react-native';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';
import { Icon } from './Icon';
import { TextField } from './ui';

const useStyles = makeStyles((c) => ({
  button: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: c.surface,
  },
  text: { fontSize: 16, color: c.textPrimary },
}));

const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const toDisplay = (iso: string) => iso.split('-').reverse().join('/');

/** Selector de fecha nativo (ISO 'YYYY-MM-DD' de entrada/salida). */
export function DateField({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const s = useStyles();
  const { colors, isDark } = useTheme();

  if (Platform.OS === 'ios') {
    return (
      <View style={{ alignItems: 'flex-start' }}>
        <DateTimePicker
          value={toDate(value)}
          mode="date"
          display="compact"
          themeVariant={isDark ? 'dark' : 'light'}
          accentColor={colors.accent}
          locale="es-AR"
          onValueChange={(_e, date) => onChange(toISO(date))}
        />
      </View>
    );
  }

  if (Platform.OS === 'android') {
    return (
      <Pressable
        style={s.button}
        accessibilityRole="button"
        accessibilityLabel={`Fecha ${toDisplay(value)}. Tocar para cambiar`}
        onPress={() =>
          DateTimePickerAndroid.open({
            value: toDate(value),
            mode: 'date',
            onValueChange: (_e, date) => onChange(toISO(date)),
          })
        }
      >
        <Icon name="calendar" size={18} color={colors.textSecondary} />
        <Text style={s.text}>{toDisplay(value)}</Text>
      </Pressable>
    );
  }

  // Web
  return <TextField value={value} onChangeText={onChange} placeholder="AAAA-MM-DD" />;
}
