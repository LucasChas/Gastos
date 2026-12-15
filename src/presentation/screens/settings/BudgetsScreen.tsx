import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { BudgetSetting } from '../../../application/use-cases/ManageBudgets';
import { Period } from '../../../domain/value-objects/Period';
import { parseAmount } from '../../../domain/value-objects/parseAmount';
import { CategoryBadge, Icon } from '../../components/Icon';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { Button, Card, LoadingView, SectionHeader, TextField } from '../../components/ui';
import { formatMoney } from '../../format';
import { useBudgetSettings } from '../../hooks/useExpenses';
import { useHousehold } from '../../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  text: { fontSize: 14, color: c.textSecondary, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, minHeight: 56 },
  divider: { height: 1, backgroundColor: c.border },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: '600', color: c.textPrimary },
  sub: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  amount: { fontSize: 15, fontWeight: '700', color: c.textPrimary, fontVariant: ['tabular-nums'] },
  none: { fontSize: 13, color: c.textTertiary },
  totalIcon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentMuted },
  editor: { paddingBottom: spacing.md, gap: spacing.sm },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  suggestionText: { fontSize: 13, color: c.accent, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  error: { fontSize: 13, color: c.increase, fontWeight: '600' },
}));

/** 3.1 — Ajustes → Presupuestos: el total del mes y uno por categoría principal. */
export function BudgetsScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const household = useHousehold();
  const period = Period.current();
  const { settings, set } = useBudgetSettings(period);
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const money = (n: number) => formatMoney(n, household.currency);

  if (settings.isLoading || !settings.data) return <LoadingView />;

  const startEdit = (row: BudgetSetting) => {
    setError(null);
    setEditing(row.key);
    const initial = row.amount ?? row.suggestion;
    setValue(initial ? String(initial).replace('.', ',') : '');
  };

  const save = async (row: BudgetSetting, amount: number | null) => {
    setError(null);
    if (amount !== null && !(amount > 0)) return setError('Ingresá un monto mayor a cero.');
    try {
      await set.mutateAsync({ categoryId: row.categoryId, amount });
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <Card>
        <SectionHeader title="Presupuestos" subtitle={`Rigen desde ${period.label.toLowerCase()} y se repiten cada mes`} />
        <Text style={s.text}>
          Cuenta todo lo del mes, pagado o pendiente. Avisa al llegar al 80 % y al pasar el 100 %. Lo comprado con tarjeta suma en
          Tarjetas de Crédito, con el resumen.
        </Text>
      </Card>

      <Card>
        {settings.data.map((row, i) => {
          const open = editing === row.key;
          const name = row.category?.name ?? 'Total del mes';
          return (
            <View key={row.key || 'total'}>
              {i > 0 ? <View style={s.divider} /> : null}
              <Pressable
                style={s.row}
                onPress={() => (open ? setEditing(null) : startEdit(row))}
                accessibilityRole="button"
                accessibilityLabel={`${name}: ${row.amount ? money(row.amount) : 'sin presupuesto'}`}
              >
                {row.category ? (
                  <CategoryBadge category={row.category} size={32} />
                ) : (
                  <View style={s.totalIcon}>
                    <Icon name="target" size={16} color={colors.accent} />
                  </View>
                )}
                <View style={s.body}>
                  <Text style={s.name} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={s.sub}>
                    {row.amount
                      ? `${money(row.spent)} usado · ${Math.round((row.spent / row.amount) * 100)} %`
                      : row.spent
                        ? `${money(row.spent)} este mes`
                        : 'Sin gastos este mes'}
                  </Text>
                </View>
                {row.amount ? <Text style={s.amount}>{money(row.amount)}</Text> : <Text style={s.none}>Sin presupuesto</Text>}
                <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textTertiary} />
              </Pressable>
              {open ? (
                <View style={s.editor}>
                  <TextField
                    value={value}
                    onChangeText={setValue}
                    placeholder="Monto por mes"
                    keyboardType="decimal-pad"
                    icon="dollar-sign"
                    accessibilityLabel={`Presupuesto de ${name}`}
                  />
                  {row.suggestion ? (
                    <Pressable style={s.suggestion} onPress={() => setValue(String(row.suggestion))} hitSlop={6}>
                      <Icon name="trending-up" size={14} color={colors.accent} />
                      <Text style={s.suggestionText}>Promedio de los últimos 3 meses: {money(row.suggestion)}</Text>
                    </Pressable>
                  ) : null}
                  {error ? <Text style={s.error}>{error}</Text> : null}
                  <View style={s.actions}>
                    <View style={{ flex: 1 }}>
                      <Button label="Guardar" icon="check" loading={set.isPending} onPress={() => void save(row, parseAmount(value))} />
                    </View>
                    {row.amount ? (
                      <View style={{ flex: 1 }}>
                        <Button label="Quitar" variant="secondary" disabled={set.isPending} onPress={() => void save(row, null)} />
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>
    </KeyboardAwareScrollView>
  );
}
