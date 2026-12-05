import { useState } from 'react';
import { Text, View } from 'react-native';
import { AuthFailure, passwordIssues } from '../../../application/ports/AuthService';
import { KeyboardAwareScrollView } from '../../components/KeyboardAwareScrollView';
import { ListRow } from '../../components/ListRow';
import { Button, Card, Field, SectionHeader, TextField } from '../../components/ui';
import { useHouseholdMutations, useMembers } from '../../hooks/useManagement';
import { useContainer, useHousehold, useSession } from '../../providers/AppProviders';
import { makeStyles, spacing, useTheme } from '../../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 48 },
  hint: { fontSize: 13, color: c.textSecondary, lineHeight: 19, marginBottom: spacing.md },
  ok: { color: c.paid, fontSize: 13, marginBottom: spacing.md, fontWeight: '600' },
  error: { color: c.increase, fontSize: 13, marginBottom: spacing.md },
  danger: { borderColor: c.increaseBg },
  dangerTitle: { color: c.increase },
}));

export function AccountScreen() {
  const s = useStyles();
  const { mode } = useContainer();
  const { user } = useSession();
  return (
    <KeyboardAwareScrollView style={s.screen} contentContainerStyle={s.content}>
      <NameCard />
      {mode === 'supabase' ? (
        <>
          <Card>
            <SectionHeader title="E-mail" />
            <ListRow icon="mail" title={user?.email ?? '—'} />
          </Card>
          <PasswordCard />
          <DeleteAccountCard />
        </>
      ) : (
        <Card>
          <Text style={s.hint}>En el modo demo no hay una cuenta: cambiar la contraseña y borrar la cuenta están disponibles al usar Supabase.</Text>
        </Card>
      )}
    </KeyboardAwareScrollView>
  );
}

function NameCard() {
  const s = useStyles();
  const members = useMembers();
  const { setMyName } = useHouseholdMutations();
  const me = members.data?.find((m) => m.isMe);
  const [name, setName] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const value = name ?? me?.displayName ?? '';

  const save = () => {
    setSaved(false);
    setMyName.mutate(value.trim(), { onSuccess: () => setSaved(true) });
  };

  return (
    <Card>
      <SectionHeader title="Tu nombre en el hogar" subtitle='Es el que ven los demás, por ejemplo en "eliminado por".' />
      {saved ? <Text style={s.ok}>Guardado.</Text> : null}
      {setMyName.isError ? <Text style={s.error}>No se pudo guardar. Usá entre 1 y 40 caracteres.</Text> : null}
      <Field label="Nombre">
        <TextField icon="user" value={value} onChangeText={(v) => { setName(v); setSaved(false); }} placeholder="Ej.: Lucas, Mamá" maxLength={40} />
      </Field>
      <Button label="Guardar nombre" icon="check" variant="secondary" onPress={save} loading={setMyName.isPending} disabled={!value.trim()} />
    </Card>
  );
}

function PasswordCard() {
  const s = useStyles();
  const { repositories } = useContainer();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const issues = passwordIssues(next);
    if (!current) return setMessage({ ok: false, text: 'Ingresá tu contraseña actual.' });
    if (issues.length) return setMessage({ ok: false, text: `La nueva contraseña necesita: ${issues.join(' y ').toLowerCase()}.` });
    if (next !== confirm) return setMessage({ ok: false, text: 'Las contraseñas nuevas no coinciden.' });
    setLoading(true);
    setMessage(null);
    try {
      await repositories.auth.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setMessage({ ok: true, text: 'Listo: tu contraseña cambió.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof AuthFailure ? e.message : 'No se pudo cambiar. Probá de nuevo.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <SectionHeader title="Cambiar contraseña" />
      {message ? <Text style={message.ok ? s.ok : s.error}>{message.text}</Text> : null}
      <Field label="Contraseña actual">
        <TextField icon="lock" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" textContentType="password" />
      </Field>
      <Field label="Nueva contraseña">
        <TextField icon="lock" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="8 caracteres o más, con letras y números" />
      </Field>
      <Field label="Repetir nueva contraseña">
        <TextField icon="lock" value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      </Field>
      <Button label="Cambiar contraseña" icon="key" onPress={submit} loading={loading} />
    </Card>
  );
}

function DeleteAccountCard() {
  const s = useStyles();
  const { colors } = useTheme();
  const { repositories } = useContainer();
  const household = useHousehold();
  const members = useMembers();
  const [step, setStep] = useState<'idle' | 'confirm'>('idle');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const others = (members.data ?? []).filter((m) => !m.isMe);
  const consequence =
    others.length > 0
      ? `El hogar ${household.name} y todos sus gastos quedan para ${others.map((m) => m.displayName).join(', ')}. Tu acceso se elimina y no se puede deshacer.`
      : `Sos el único miembro: se borran el hogar ${household.name} y todos sus gastos, categorías y medios de pago. No se puede deshacer.`;

  const confirm = async () => {
    setLoading(true);
    setError(null);
    try {
      await repositories.auth.deleteAccount();
      // La sesión se cierra y la app vuelve sola a la pantalla de ingreso.
    } catch (e) {
      setError(e instanceof AuthFailure ? e.message : 'No se pudo borrar la cuenta. No se borró nada.');
      setLoading(false);
    }
  };

  return (
    <Card style={s.danger}>
      <SectionHeader title="Borrar mi cuenta" />
      <Text style={s.hint}>{consequence}</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {step === 'idle' ? (
        <Button label="Borrar mi cuenta" icon="trash-2" variant="danger" onPress={() => setStep('confirm')} />
      ) : (
        <View>
          <Field label="Para confirmar, escribí BORRAR">
            <TextField value={typed} onChangeText={setTyped} autoCapitalize="characters" placeholder="BORRAR" />
          </Field>
          <View style={{ gap: spacing.sm }}>
            <Button label="Borrar definitivamente" variant="danger" onPress={confirm} loading={loading} disabled={typed.trim().toUpperCase() !== 'BORRAR'} />
            <Button label="Cancelar" variant="ghost" onPress={() => { setStep('idle'); setTyped(''); }} />
          </View>
        </View>
      )}
      <Text style={[s.hint, { marginTop: spacing.md, marginBottom: 0, color: colors.textTertiary }]}>
        Los gastos que cargaste quedan en el hogar como cargados por un ex miembro.
      </Text>
    </Card>
  );
}
