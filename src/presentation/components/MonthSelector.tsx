import { Pressable, Text, View } from 'react-native';
import { Period } from '../../domain/value-objects/Period';
import { makeStyles, radius, spacing } from '../theme/theme';
import { Icon } from './Icon';

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.surfaceMuted,
    borderRadius: radius.pill,
    padding: 4,
  },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.surfaceElevated,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm },
  label: { fontSize: 16, fontWeight: '700', color: c.textPrimary, letterSpacing: -0.2 },
  todayPill: { backgroundColor: c.accentMuted, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  todayText: { fontSize: 11, fontWeight: '700', color: c.accent },
}));

/** Selector Mes / Año. Tocar el centro vuelve al mes actual. */
export function MonthSelector({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  const s = useStyles();
  const current = Period.current();
  const isCurrent = period.equals(current);

  return (
    <View style={s.row}>
      <Pressable
        style={({ pressed }) => [s.arrow, { opacity: pressed ? 0.7 : 1 }]}
        onPress={() => onChange(period.previous())}
        accessibilityRole="button"
        accessibilityLabel="Mes anterior"
        hitSlop={6}
      >
        <Icon name="chevron-left" size={20} />
      </Pressable>
      <Pressable
        style={s.center}
        onPress={() => onChange(current)}
        disabled={isCurrent}
        accessibilityRole="button"
        accessibilityLabel={`${period.label}${isCurrent ? ', mes actual' : '. Tocar para volver al mes actual'}`}
      >
        <Text style={s.label}>{period.label}</Text>
        <View style={s.todayPill}>
          <Text style={s.todayText}>{isCurrent ? 'Actual' : 'Ir a hoy'}</Text>
        </View>
      </Pressable>
      <Pressable
        style={({ pressed }) => [s.arrow, { opacity: pressed ? 0.7 : 1 }]}
        onPress={() => onChange(period.next())}
        accessibilityRole="button"
        accessibilityLabel="Mes siguiente"
        hitSlop={6}
      >
        <Icon name="chevron-right" size={20} />
      </Pressable>
    </View>
  );
}
