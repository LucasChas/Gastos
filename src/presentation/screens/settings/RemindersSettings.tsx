import { Platform, Pressable, Switch, Text, View } from 'react-native';
import { Icon, type IconName } from '../../components/Icon';
import { Card, Chip, ChipGroup, SectionHeader } from '../../components/ui';
import { useReminders } from '../../providers/RemindersProvider';
import { makeStyles, radius, spacing, useTheme } from '../../theme/theme';

const HOURS = [8, 9, 12, 18, 21];

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  divider: { height: 1, backgroundColor: c.border, marginLeft: 52 },
  icon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  hint: { fontSize: 12, color: c.textTertiary, marginTop: 2, lineHeight: 17 },
  label: { fontSize: 13, fontWeight: '600', color: c.textSecondary, marginTop: spacing.md, marginBottom: spacing.sm },
  notice: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: '500' },
  noticeLink: { fontWeight: '700', textDecorationLine: 'underline' },
}));

function ToggleRow({
  icon,
  title,
  hint,
  value,
  onChange,
  disabled,
}: {
  icon: IconName;
  title: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[s.row, disabled && { opacity: 0.45 }]}>
      <View style={s.icon}>
        <Icon name={icon} size={18} color={colors.textSecondary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.hint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.accent, false: colors.border }}
        thumbColor="#FFFFFF"
        accessibilityLabel={title}
      />
    </View>
  );
}

/** Avisos de vencimiento: activar, cuándo y a qué hora. */
export function RemindersSettings() {
  const s = useStyles();
  const { colors } = useTheme();
  const { prefs, setPrefs, permission, requestPermission } = useReminders();
  const off = !prefs.enabled;
  const time = (h: number) => `${String(h).padStart(2, '0')}:00`;

  return (
    <Card>
      <SectionHeader title="Avisos de vencimiento" subtitle="Notificaciones en este teléfono para gastos pendientes" />

      <ToggleRow
        icon="bell"
        title="Avisarme de los vencimientos"
        hint="Sólo para gastos con fecha de vencimiento que sigan pendientes."
        value={prefs.enabled}
        onChange={(v) => {
          setPrefs({ enabled: v });
          if (v && permission === 'undetermined') void requestPermission();
        }}
      />
      <View style={s.divider} />
      <ToggleRow
        icon="sunset"
        title="Un día antes"
        hint={`El día anterior a las ${time(prefs.hour)}.`}
        value={prefs.dayBefore}
        onChange={(v) => setPrefs({ dayBefore: v })}
        disabled={off}
      />
      <View style={s.divider} />
      <ToggleRow
        icon="alert-circle"
        title="El mismo día"
        hint={`El día del vencimiento a las ${time(prefs.hour)}.`}
        value={prefs.sameDay}
        onChange={(v) => setPrefs({ sameDay: v })}
        disabled={off}
      />

      <Text style={s.label}>Hora del aviso</Text>
      <View style={off ? { opacity: 0.45 } : undefined} pointerEvents={off ? 'none' : 'auto'}>
        <ChipGroup>
          {HOURS.map((h) => (
            <Chip key={h} label={time(h)} selected={prefs.hour === h} onPress={() => setPrefs({ hour: h, minute: 0 })} />
          ))}
        </ChipGroup>
      </View>

      {permission === 'unsupported' ? (
        <View style={[s.notice, { backgroundColor: colors.surfaceMuted }]}>
          <Icon name="smartphone" size={16} color={colors.textSecondary} />
          <Text style={[s.noticeText, { color: colors.textSecondary }]}>
            Los avisos llegan en la app instalada en Android o iPhone. En la versión web se ven en {'"Próximos vencimientos"'} del Resumen.
          </Text>
        </View>
      ) : permission === 'denied' && prefs.enabled ? (
        <View style={[s.notice, { backgroundColor: colors.increaseBg }]}>
          <Icon name="bell-off" size={16} color={colors.increase} />
          <Text style={[s.noticeText, { color: colors.increase }]}>
            Las notificaciones están bloqueadas para esta app. Activalas desde los ajustes del teléfono.
          </Text>
        </View>
      ) : permission === 'undetermined' && prefs.enabled ? (
        <Pressable
          onPress={() => void requestPermission()}
          accessibilityRole="button"
          style={[s.notice, { backgroundColor: colors.accentMuted }]}
        >
          <Icon name="bell" size={16} color={colors.accent} />
          <Text style={[s.noticeText, { color: colors.accent }]}>
            Falta permitir las notificaciones. <Text style={s.noticeLink}>Permitir ahora</Text>
          </Text>
        </Pressable>
      ) : Platform.OS !== 'web' && prefs.enabled ? (
        <View style={[s.notice, { backgroundColor: colors.paidBg }]}>
          <Icon name="check-circle" size={16} color={colors.paid} />
          <Text style={[s.noticeText, { color: colors.paid }]}>Notificaciones permitidas.</Text>
        </View>
      ) : null}
    </Card>
  );
}
