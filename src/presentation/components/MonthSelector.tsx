import { Pressable, Text, View } from 'react-native';
import { Period } from '../../domain/value-objects/Period';
import { makeStyles, radius, spacing } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: spacing.xs,
  },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 22, color: c.accent, fontWeight: '600' },
  center: { alignItems: 'center', flex: 1 },
  label: { fontSize: 17, fontWeight: '700', color: c.textPrimary },
  today: { fontSize: 12, color: c.accent, fontWeight: '600', marginTop: 2 },
  hint: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
}));

/** Selector Mes / Año con flechas; tocar el centro vuelve al mes actual. */
export function MonthSelector({ period, onChange }: { period: Period; onChange: (p: Period) => void }) {
  const s = useStyles();
  const current = Period.current();
  const isCurrent = period.equals(current);

  return (
    <View style={s.row}>
      <Pressable
        style={s.arrow}
        onPress={() => onChange(period.previous())}
        accessibilityRole="button"
        accessibilityLabel="Mes anterior"
        hitSlop={8}
      >
        <Text style={s.arrowText}>‹</Text>
      </Pressable>
      <Pressable
        style={s.center}
        onPress={() => onChange(current)}
        disabled={isCurrent}
        accessibilityRole="button"
        accessibilityLabel={`${period.label}${isCurrent ? '' : '. Tocar para volver al mes actual'}`}
      >
        <Text style={s.label}>{period.label}</Text>
        {isCurrent ? <Text style={s.hint}>Mes actual</Text> : <Text style={s.today}>Volver a hoy</Text>}
      </Pressable>
      <Pressable
        style={s.arrow}
        onPress={() => onChange(period.next())}
        accessibilityRole="button"
        accessibilityLabel="Mes siguiente"
        hitSlop={8}
      >
        <Text style={s.arrowText}>›</Text>
      </Pressable>
    </View>
  );
}
