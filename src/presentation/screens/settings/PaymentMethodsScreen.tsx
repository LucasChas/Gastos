import { useState } from 'react';
import { Text, View } from 'react-native';
import { PAYMENT_METHOD_TYPE_LABEL, type PaymentMethod, type PaymentMethodType } from '../../../domain/entities/PaymentMethod';
import { ValidationError } from '../../../domain/errors';
import { PAYMENT_METHOD_ICONS } from '../../components/Icon';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { ListRow, RowAction } from '../../components/ListRow';
import { Button, Card, Chip, ChipGroup, Field, LoadingView, SectionHeader, TextField } from '../../components/ui';
import { useAdminPaymentMethods, usePaymentMethodMutations } from '../../hooks/useManagement';
import { makeStyles, spacing } from '../../theme/theme';

const TYPES: PaymentMethodType[] = ['credit_card', 'debit', 'cash', 'bank_transfer', 'digital_wallet'];

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  hint: { fontSize: 13, color: c.textSecondary, lineHeight: 19 },
  msgError: { color: c.increase, fontSize: 13, marginBottom: spacing.md },
  msgOk: { color: c.paid, fontSize: 13, marginBottom: spacing.md },
}));

const subtitleOf = (m: PaymentMethod) =>
  [m.name !== PAYMENT_METHOD_TYPE_LABEL[m.type] ? PAYMENT_METHOD_TYPE_LABEL[m.type] : null, m.dueDay ? `vence el día ${m.dueDay}` : null]
    .filter(Boolean)
    .join(' · ') || undefined;

export function PaymentMethodsScreen() {
  const s = useStyles();
  const { data, isLoading } = useAdminPaymentMethods();
  const { setActive } = usePaymentMethodMutations();
  const [editing, setEditing] = useState<string | null>(null);

  if (isLoading || !data) return <LoadingView />;
  const active = data.filter((m) => m.isActive);
  const archived = data.filter((m) => !m.isActive);

  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={s.hint}>
        Si una tarjeta tiene día de vencimiento, al cargar un gasto con ella se propone esa fecha. Archivar no borra: sus gastos
        quedan en el historial.
      </Text>

      <Card>
        {active.map((m, i) => (
          <View key={m.id}>
            <ListRow
              divider={i > 0}
              icon={PAYMENT_METHOD_ICONS[m.type]}
              title={m.name}
              subtitle={subtitleOf(m)}
              right={<RowAction label={editing === m.id ? 'Cerrar' : 'Editar'} onPress={() => setEditing(editing === m.id ? null : m.id)} />}
            />
            {editing === m.id ? <MethodEditor method={m} onDone={() => setEditing(null)} /> : null}
          </View>
        ))}
      </Card>

      {archived.length > 0 ? (
        <Card>
          <SectionHeader title="Archivados" subtitle="No aparecen al cargar gastos nuevos." />
          {archived.map((m, i) => (
            <ListRow
              key={m.id}
              divider={i > 0}
              icon={PAYMENT_METHOD_ICONS[m.type]}
              title={m.name}
              muted
              right={<RowAction label="Reactivar" onPress={() => setActive.mutate({ id: m.id, active: true })} disabled={setActive.isPending} />}
            />
          ))}
        </Card>
      ) : null}

      <Card>
        <SectionHeader title="Nuevo medio de pago" />
        <MethodEditor onDone={() => {}} />
      </Card>
    </KeyboardAwareScrollView>
  );
}

/** Alta (sin `method`) o edición. */
function MethodEditor({ method, onDone }: { method?: PaymentMethod; onDone: () => void }) {
  const s = useStyles();
  const { create, update, setActive } = usePaymentMethodMutations();
  const [name, setName] = useState(method?.name ?? '');
  const [type, setType] = useState<PaymentMethodType>(method?.type ?? 'credit_card');
  const [dueDay, setDueDay] = useState(method?.dueDay ? String(method.dueDay) : '');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setMessage({ ok: false, text: 'Ingresá un nombre.' });
    const day = dueDay ? Number(dueDay) : null;
    if (day !== null && (day < 1 || day > 31)) return setMessage({ ok: false, text: 'El día de vencimiento tiene que estar entre 1 y 31.' });
    setMessage(null);
    try {
      const changes = { name: trimmed, type, dueDay: type === 'credit_card' ? day : null };
      if (method) {
        await update.mutateAsync({ id: method.id, changes });
        onDone();
      } else {
        await create.mutateAsync({ ...changes, issuer: null, lastFour: null, closingDay: null });
        setName('');
        setDueDay('');
        setMessage({ ok: true, text: `Listo: "${trimmed}" ya está disponible.` });
      }
    } catch (e) {
      const msg = e instanceof ValidationError ? Object.values(e.issues)[0] : String((e as Error).message ?? '');
      setMessage({ ok: false, text: /duplicate|unique/i.test(msg) ? 'Ya existe un medio de pago con ese nombre.' : msg || 'No se pudo guardar.' });
    }
  };

  return (
    <View style={{ paddingBottom: method ? spacing.lg : 0 }}>
      {message ? <Text style={message.ok ? s.msgOk : s.msgError}>{message.text}</Text> : null}
      <Field label="Nombre">
        <TextField value={name} onChangeText={setName} placeholder="Ej.: Tarjeta Naranja, Visa Galicia" />
      </Field>
      <Field label="Tipo">
        <ChipGroup scroll>
          {TYPES.map((t) => (
            <Chip key={t} label={PAYMENT_METHOD_TYPE_LABEL[t]} icon={PAYMENT_METHOD_ICONS[t]} selected={type === t} onPress={() => setType(t)} />
          ))}
        </ChipGroup>
      </Field>
      {type === 'credit_card' ? (
        <Field label="Día de vencimiento del resumen (opcional)">
          <TextField icon="calendar" value={dueDay} onChangeText={(v) => setDueDay(v.replace(/\D/g, '').slice(0, 2))} placeholder="Ej.: 10" keyboardType="number-pad" maxLength={2} />
        </Field>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Button label={method ? 'Guardar cambios' : 'Agregar'} icon={method ? 'check' : 'plus'} variant={method ? 'primary' : 'secondary'} onPress={save} loading={create.isPending || update.isPending} />
        {method ? (
          <Button
            label="Archivar (sus gastos quedan en el historial)"
            icon="archive"
            variant="ghost"
            onPress={() => setActive.mutate({ id: method.id, active: false }, { onSuccess: onDone })}
            loading={setActive.isPending}
          />
        ) : null}
      </View>
    </View>
  );
}
