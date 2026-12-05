import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { templateState, type RecurringTemplate } from '../../../domain/entities/RecurringTemplate';
import { ValidationError } from '../../../domain/errors';
import { parseAmount } from '../../../domain/value-objects/parseAmount';
import { CategoryBadge } from '../../components/Icon';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { ListRow, RowAction } from '../../components/ListRow';
import { Button, Card, EmptyState, Field, LoadingView, SectionHeader, TextField } from '../../components/ui';
import { formatMoney } from '../../format';
import { useCatalog } from '../../hooks/useExpenses';
import { useTemplateMutations, useTemplates } from '../../hooks/useManagement';
import { useHousehold } from '../../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  hint: { fontSize: 13, color: c.textSecondary, lineHeight: 19 },
  error: { color: c.increase, fontSize: 13, marginBottom: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  switchText: { flex: 1, fontSize: 14, color: c.textPrimary },
  switchHint: { fontSize: 12, color: c.textSecondary, marginTop: 2 },
  actions: { gap: spacing.sm },
}));

/** Gastos fijos: ver, editar monto y vencimiento, pausar y dar de baja. */
export function RecurringScreen() {
  const s = useStyles();
  const household = useHousehold();
  const { data: templates, isLoading } = useTemplates();
  const catalog = useCatalog();
  const [editing, setEditing] = useState<string | null>(null);

  if (isLoading || !templates) return <LoadingView />;

  const categories = new Map((catalog.data?.categories ?? []).map((c) => [c.id, c]));
  const methods = new Map((catalog.data?.paymentMethods ?? []).map((m) => [m.id, m]));
  const visible = templates.filter((t) => templateState(t) !== 'ended').sort((a, b) => a.concept.localeCompare(b.concept));
  const ended = templates.filter((t) => templateState(t) === 'ended');

  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.hint}>
        Se pre-cargan solos cada mes como pendientes. Los cambios valen desde el mes siguiente: el gasto de este mes se edita
        directo en el Resumen.
      </Text>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon="repeat"
            title="Todavía no hay gastos fijos"
            text='Al cargar un gasto, activá "Recurrente mensual" para que se pre-cargue cada mes.'
          />
        </Card>
      ) : (
        <Card>
          {visible.map((t, i) => {
            const paused = templateState(t) === 'paused';
            const method = t.paymentMethodId ? methods.get(t.paymentMethodId) : undefined;
            const meta = [paused ? 'Pausado' : t.dueDay ? `Vence el ${t.dueDay}` : 'Sin vencimiento', method?.name]
              .filter(Boolean)
              .join(' · ');
            return (
              <View key={t.id}>
                <ListRow
                  divider={i > 0}
                  leading={<CategoryBadge category={categories.get(t.categoryId)} size={40} />}
                  title={t.concept}
                  subtitle={`${meta}\n${t.useLastAmount ? 'Último monto real' : 'Monto fijo'}: ${formatMoney(t.estimatedAmount, household.currency)}`}
                  muted={paused}
                  right={<RowAction label={editing === t.id ? 'Cerrar' : 'Editar'} onPress={() => setEditing(editing === t.id ? null : t.id)} />}
                />
                {editing === t.id ? <TemplateEditor template={t} onDone={() => setEditing(null)} /> : null}
              </View>
            );
          })}
        </Card>
      )}

      {ended.length > 0 ? (
        <Card>
          <SectionHeader title="Dados de baja" subtitle="Ya no se pre-cargan. Sus gastos siguen en el historial." />
          {ended.map((t, i) => (
            <ListRow key={t.id} divider={i > 0} leading={<CategoryBadge category={categories.get(t.categoryId)} size={32} />} title={t.concept} muted />
          ))}
        </Card>
      ) : null}
    </KeyboardAwareScrollView>
  );
}

function TemplateEditor({ template, onDone }: { template: RecurringTemplate; onDone: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const { update, setActive, end } = useTemplateMutations();
  const [amount, setAmount] = useState(String(template.estimatedAmount).replace('.', ','));
  const [dueDay, setDueDay] = useState(template.dueDay ? String(template.dueDay) : '');
  const [useLast, setUseLast] = useState(template.useLastAmount);
  const [error, setError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const paused = templateState(template) === 'paused';

  const save = async () => {
    const parsed = parseAmount(amount);
    if (parsed === null || parsed < 0) return setError('Ingresá un monto válido.');
    setError(null);
    try {
      await update.mutateAsync({
        id: template.id,
        changes: { estimatedAmount: parsed, dueDay: dueDay ? Number(dueDay) : null, useLastAmount: useLast },
      });
      onDone();
    } catch (e) {
      setError(e instanceof ValidationError ? Object.values(e.issues)[0] : 'No se pudo guardar. Probá de nuevo.');
    }
  };

  return (
    <View style={{ paddingBottom: spacing.lg }}>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Field label="Monto estimado">
        <TextField icon="dollar-sign" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
      </Field>
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.switchText}>Usar el último monto real</Text>
          <Text style={s.switchHint}>Si está activo, se pre-carga con lo que pagaste el mes anterior en vez del estimado.</Text>
        </View>
        <Switch value={useLast} onValueChange={setUseLast} trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#FFFFFF" accessibilityLabel="Usar el último monto real" />
      </View>
      <Field label="Día de vencimiento (opcional)">
        <TextField icon="calendar" value={dueDay} onChangeText={(v) => setDueDay(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="Ej.: 10" maxLength={2} />
      </Field>
      <View style={s.actions}>
        <Button label="Guardar cambios" icon="check" onPress={save} loading={update.isPending} />
        <Button
          label={paused ? 'Reactivar' : 'Pausar'}
          icon={paused ? 'play' : 'pause'}
          variant="secondary"
          onPress={() => setActive.mutate({ id: template.id, active: paused }, { onSuccess: onDone })}
          loading={setActive.isPending}
        />
        {confirmEnd ? (
          <Card style={{ backgroundColor: colors.increaseBg, borderColor: colors.increaseBg }}>
            <Text style={[s.hint, { color: colors.increase, marginBottom: spacing.md }]}>
              No se va a pre-cargar más. Los gastos que ya tiene quedan en el historial.
            </Text>
            <Button label="Sí, dar de baja" variant="danger" onPress={() => end.mutate(template.id, { onSuccess: onDone })} loading={end.isPending} />
            <Button label="Cancelar" variant="ghost" onPress={() => setConfirmEnd(false)} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : (
          <Button label="Dar de baja" icon="x-circle" variant="danger" onPress={() => setConfirmEnd(true)} />
        )}
      </View>
    </View>
  );
}
