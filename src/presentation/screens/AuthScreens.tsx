import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { Button, Field, SegmentedControl, TextField } from '../components/ui';
import { useContainer, useSession } from '../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.xl, paddingTop: 96, gap: spacing.sm, maxWidth: 480, width: '100%', alignSelf: 'center' },
  logo: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    backgroundColor: c.accentStrong,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: c.textPrimary, textAlign: 'center' },
  subtitle: { fontSize: 15, color: c.textSecondary, textAlign: 'center', marginBottom: spacing.xl },
}));

export function LoginScreen() {
  const s = useStyles();
  const { repositories } = useContainer();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      if (mode === 'signIn') await repositories.auth.signIn(email.trim(), password);
      else {
        await repositories.auth.signUp(email.trim(), password);
        Alert.alert('Cuenta creada', 'Si tu proyecto exige confirmación, revisá tu e-mail.');
      }
    } catch (e) {
      Alert.alert('Error', (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Logo icon="home" />
        <Text style={s.title}>Gastos del Hogar</Text>
        <Text style={s.subtitle}>Registrá, compará y encontrá dónde ahorrar.</Text>
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: 'signIn', label: 'Ingresar' },
            { value: 'signUp', label: 'Crear cuenta' },
          ]}
        />
        <Field label="E-mail">
          <TextField value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        </Field>
        <Field label="Contraseña">
          <TextField value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
        </Field>
        <Button label={mode === 'signIn' ? 'Ingresar' : 'Crear cuenta'} onPress={submit} loading={loading} disabled={!email || password.length < 6} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Primer ingreso: crear un hogar o unirse a uno existente con código de invitación. */
export function HouseholdSetupScreen() {
  const s = useStyles();
  const { repositories } = useContainer();
  const { reloadHouseholds } = useSession();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      if (mode === 'create') await repositories.households.create(value.trim());
      else await repositories.households.joinWithInviteCode(value.trim());
      await reloadHouseholds();
    } catch (e) {
      Alert.alert('Error', (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Logo icon="users" />
      <Text style={s.title}>Tu hogar</Text>
      <Text style={s.subtitle}>Los gastos se comparten entre todos los miembros del hogar, en tiempo real.</Text>
      <SegmentedControl
        value={mode}
        onChange={(m) => {
          setMode(m);
          setValue('');
        }}
        options={[
          { value: 'create', label: 'Crear hogar' },
          { value: 'join', label: 'Tengo un código' },
        ]}
      />
      <Field label={mode === 'create' ? 'Nombre del hogar' : 'Código de invitación'}>
        <TextField
          value={value}
          onChangeText={setValue}
          placeholder={mode === 'create' ? 'Ej.: Casa' : 'Ej.: A1B2C3D4'}
          autoCapitalize={mode === 'join' ? 'characters' : 'sentences'}
        />
      </Field>
      <Button label="Continuar" onPress={submit} loading={loading} disabled={!value.trim()} />
    </ScrollView>
  );
}

function Logo({ icon }: { icon: IconName }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.logo}>
      <Icon name={icon} size={32} color={colors.textOnAccent} />
    </View>
  );
}
