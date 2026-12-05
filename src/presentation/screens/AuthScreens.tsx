import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthFailure, isValidEmail, passwordIssues } from '../../application/ports/AuthService';
import { BrandMark } from '../components/BrandMark';
import { Icon, type IconName } from '../components/Icon';
import { KeyboardAwareScrollView, useRevealOnFocus } from '../components/KeyboardAwareScrollView';
import { Button, Card, Field, SegmentedControl, TextField } from '../components/ui';
import { useContainer, useSession } from '../providers/AppProviders';
import { makeStyles, radius, spacing, useTheme } from '../theme/theme';

const RESEND_SECONDS = 60;

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.background },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, maxWidth: 460, width: '100%', alignSelf: 'center' },
  logo: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: c.accentStrong,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, color: c.textPrimary, textAlign: 'center' },
  subtitle: { fontSize: 15, lineHeight: 21, color: c.textSecondary, textAlign: 'center', marginTop: spacing.sm },
  strong: { color: c.textPrimary, fontWeight: '700' },
  card: { marginTop: spacing.xl, gap: spacing.xs },
  segmentGap: { marginBottom: spacing.xl },
  rowEnd: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: -spacing.md, marginBottom: spacing.lg },
  link: { color: c.accent, fontWeight: '600', fontSize: 14 },
  linkMuted: { color: c.textSecondary, fontWeight: '600', fontSize: 14 },
  linkDisabled: { color: c.textTertiary },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.lg, marginTop: spacing.xl, flexWrap: 'wrap' },
  eye: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  banner: { flexDirection: 'row', gap: spacing.sm + 2, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.lg, alignItems: 'flex-start' },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  checklist: { gap: 6, marginTop: -spacing.sm, marginBottom: spacing.lg },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkText: { fontSize: 13 },
  code: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius.md,
    backgroundColor: c.surface,
    color: c.textPrimary,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 12,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  codeFocused: { borderColor: c.accent },
  codeError: { borderColor: c.increase },
}));

// ---------------------------------------------------------------------------
// Piezas compartidas
// ---------------------------------------------------------------------------
type BannerTone = 'error' | 'info' | 'success';

function Banner({ tone, children }: { tone: BannerTone; children: ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  const palette = {
    error: { fg: colors.increase, bg: colors.increaseBg, icon: 'alert-circle' as const },
    info: { fg: colors.accent, bg: colors.accentMuted, icon: 'mail' as const },
    success: { fg: colors.paid, bg: colors.paidBg, icon: 'check-circle' as const },
  }[tone];
  return (
    <View style={[s.banner, { backgroundColor: palette.bg }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Icon name={palette.icon} size={18} color={palette.fg} />
      <Text style={[s.bannerText, { color: palette.fg }]}>{children}</Text>
    </View>
  );
}

function PasswordField({
  value,
  onChangeText,
  placeholder,
  error,
  isNew,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  error?: boolean;
  /** Contraseña nueva (alta / reseteo): ayuda a los gestores de contraseñas. */
  isNew?: boolean;
  onSubmitEditing?: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      icon="lock"
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      textContentType={isNew ? 'newPassword' : 'password'}
      error={error}
      returnKeyType="done"
      onSubmitEditing={onSubmitEditing}
      right={
        <Pressable
          onPress={() => setVisible((v) => !v)}
          style={({ pressed }) => [s.eye, { opacity: pressed ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          hitSlop={6}
        >
          <Icon name={visible ? 'eye-off' : 'eye'} size={19} color={colors.textSecondary} />
        </Pressable>
      }
    />
  );
}

function EmailField({ value, onChangeText, error }: { value: string; onChangeText: (v: string) => void; error?: boolean }) {
  return (
    <TextField
      icon="mail"
      value={value}
      onChangeText={onChangeText}
      placeholder="tu@email.com"
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="email-address"
      autoComplete="email"
      textContentType="emailAddress"
      error={error}
      returnKeyType="next"
    />
  );
}

/** Requisitos de contraseña que se tildan mientras se escribe. */
function PasswordChecklist({ password, confirm }: { password: string; confirm: string }) {
  const s = useStyles();
  const { colors } = useTheme();
  const issues = passwordIssues(password);
  const rules = [
    { label: 'Al menos 8 caracteres', ok: !issues.includes('Al menos 8 caracteres') },
    { label: 'Letras y números', ok: password.length > 0 && !issues.includes('Letras y números') },
    { label: 'Las dos contraseñas coinciden', ok: confirm.length > 0 && confirm === password },
  ];
  return (
    <View style={s.checklist}>
      {rules.map((r) => (
        <View key={r.label} style={s.checkRow} accessibilityLabel={`${r.label}: ${r.ok ? 'cumplido' : 'pendiente'}`}>
          <Icon name={r.ok ? 'check-circle' : 'circle'} size={15} color={r.ok ? colors.paid : colors.textTertiary} />
          <Text style={[s.checkText, { color: r.ok ? colors.textPrimary : colors.textSecondary }]}>{r.label}</Text>
        </View>
      ))}
    </View>
  );
}

function CodeField({ value, onChangeText, error }: { value: string; onChangeText: (v: string) => void; error?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const reveal = useRevealOnFocus();
  return (
    <TextInput
      value={value}
      onChangeText={(v) => onChangeText(v.replace(/\D/g, '').slice(0, 10))}
      placeholder="000000"
      placeholderTextColor={colors.textTertiary}
      selectionColor={colors.accent}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      maxLength={10}
      onFocus={() => {
        setFocused(true);
        reveal();
      }}
      onBlur={() => setFocused(false)}
      accessibilityLabel="Código de verificación"
      style={[s.code, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object), focused && s.codeFocused, error && s.codeError]}
    />
  );
}

/** Cuenta regresiva para "Reenviar código". */
function useCooldown() {
  const [remaining, setRemaining] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);
  const start = () => {
    setRemaining(RESEND_SECONDS);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1 && timer.current) clearInterval(timer.current);
        return Math.max(0, r - 1);
      });
    }, 1000);
  };
  return { remaining, start };
}

function messageOf(e: unknown): string {
  return e instanceof AuthFailure ? e.message : 'Algo salió mal. Probá de nuevo en un momento.';
}

/** `icon: 'brand'` muestra el logo de la app; si no, un ícono sobre el mismo cuadrado. */
function Header({ icon, title, children }: { icon: IconName | 'brand'; title: string; children?: ReactNode }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View>
      {icon === 'brand' ? (
        <View style={{ alignSelf: 'center', marginBottom: spacing.lg }}>
          <BrandMark size={64} />
        </View>
      ) : (
        <View style={s.logo}>
          <Icon name={icon} size={28} color={colors.textOnAccent} />
        </View>
      )}
      <Text style={s.title} accessibilityRole="header">
        {title}
      </Text>
      {children ? <Text style={s.subtitle}>{children}</Text> : null}
    </View>
  );
}

function Screen({ children }: { children: ReactNode }) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAwareScrollView
      style={s.screen}
      contentContainerStyle={[s.content, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + spacing.xxl }]}
    >
      {children}
    </KeyboardAwareScrollView>
  );
}

function TextLink({ label, onPress, muted, disabled }: { label: string; onPress: () => void; muted?: boolean; disabled?: boolean }) {
  const s = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="link" hitSlop={8}>
      <Text style={[muted ? s.linkMuted : s.link, disabled && s.linkDisabled]}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Login: ingresar / crear cuenta / confirmar e-mail / recuperar contraseña
// ---------------------------------------------------------------------------
type Step = 'credentials' | 'verify' | 'forgot' | 'reset';
type Errors = Partial<Record<'email' | 'password' | 'confirm' | 'code', string>>;

export function LoginScreen() {
  const s = useStyles();
  const { repositories } = useContainer();
  const auth = repositories.auth;
  const cooldown = useCooldown();

  const [step, setStep] = useState<Step>('credentials');
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState<{ tone: BannerTone; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const go = (next: Step, message?: { tone: BannerTone; text: string }) => {
    setStep(next);
    setErrors({});
    setCode('');
    setBanner(message ?? null);
  };

  const run = async (fn: () => Promise<void>) => {
    setLoading(true);
    setBanner(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof AuthFailure && e.code === 'email_not_confirmed') {
        await auth.resendSignupCode(email.trim()).catch(() => {});
        cooldown.start();
        go('verify', { tone: 'info', text: e.message });
      } else {
        setBanner({ tone: 'error', text: messageOf(e) });
      }
    } finally {
      setLoading(false);
    }
  };

  const validateNewPassword = (local: Errors) => {
    const issues = passwordIssues(password);
    if (issues.length) local.password = 'La contraseña no cumple los requisitos de abajo.';
    if (confirm !== password) local.confirm = 'Las contraseñas no coinciden.';
  };

  const submitCredentials = () => {
    const local: Errors = {};
    if (!isValidEmail(email)) local.email = 'Ingresá un e-mail válido.';
    if (mode === 'signIn' && !password) local.password = 'Ingresá tu contraseña.';
    if (mode === 'signUp') validateNewPassword(local);
    setErrors(local);
    if (Object.keys(local).length) return;

    void run(async () => {
      if (mode === 'signIn') {
        await auth.signIn(email.trim(), password);
        return;
      }
      const { needsConfirmation } = await auth.signUp(email.trim(), password);
      if (needsConfirmation) {
        cooldown.start();
        go('verify', { tone: 'info', text: 'Te enviamos un código de 6 dígitos. Revisá también la carpeta de spam.' });
      }
    });
  };

  const submitVerify = () => {
    if (code.length < 6) return setErrors({ code: 'Ingresá el código completo.' });
    setErrors({});
    void run(() => auth.verifyEmailCode(email.trim(), code, 'signup'));
  };

  const submitForgot = () => {
    if (!isValidEmail(email)) return setErrors({ email: 'Ingresá un e-mail válido.' });
    setErrors({});
    void run(async () => {
      await auth.requestPasswordReset(email.trim());
      cooldown.start();
      setPassword('');
      setConfirm('');
      go('reset', { tone: 'info', text: 'Si existe una cuenta con ese e-mail, te llegará un código en unos segundos.' });
    });
  };

  const submitReset = () => {
    const local: Errors = {};
    if (code.length < 6) local.code = 'Ingresá el código completo.';
    validateNewPassword(local);
    setErrors(local);
    if (Object.keys(local).length) return;
    void run(async () => {
      await auth.verifyEmailCode(email.trim(), code, 'recovery');
      await auth.updatePassword(password);
    });
  };

  const resend = (kind: 'signup' | 'recovery') =>
    void run(async () => {
      if (kind === 'signup') await auth.resendSignupCode(email.trim());
      else await auth.requestPasswordReset(email.trim());
      cooldown.start();
      setBanner({ tone: 'success', text: 'Te enviamos un código nuevo.' });
    });

  const resendLabel = cooldown.remaining > 0 ? `Reenviar en ${cooldown.remaining} s` : 'Reenviar código';

  if (step === 'verify') {
    return (
      <Screen>
        <Header icon="mail" title="Confirmá tu e-mail">
          Escribí el código que enviamos a <Text style={s.strong}>{email.trim()}</Text>
        </Header>
        <Card style={s.card}>
          {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
          <Field label="Código de verificación" error={errors.code}>
            <CodeField value={code} onChangeText={setCode} error={Boolean(errors.code)} />
          </Field>
          <Button label="Confirmar y entrar" icon="check" onPress={submitVerify} loading={loading} />
        </Card>
        <View style={s.footer}>
          <TextLink label={resendLabel} onPress={() => resend('signup')} disabled={cooldown.remaining > 0 || loading} />
          <TextLink label="Usar otro e-mail" muted onPress={() => go('credentials')} />
        </View>
      </Screen>
    );
  }

  if (step === 'forgot') {
    return (
      <Screen>
        <Header icon="key" title="Recuperar contraseña">
          Te enviamos un código para que elijas una contraseña nueva.
        </Header>
        <Card style={s.card}>
          {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
          <Field label="E-mail" error={errors.email}>
            <EmailField value={email} onChangeText={setEmail} error={Boolean(errors.email)} />
          </Field>
          <Button label="Enviar código" icon="send" onPress={submitForgot} loading={loading} />
        </Card>
        <View style={s.footer}>
          <TextLink label="Volver a ingresar" muted onPress={() => go('credentials')} />
        </View>
      </Screen>
    );
  }

  if (step === 'reset') {
    return (
      <Screen>
        <Header icon="key" title="Nueva contraseña">
          Ingresá el código que enviamos a <Text style={s.strong}>{email.trim()}</Text> y elegí tu nueva contraseña.
        </Header>
        <Card style={s.card}>
          {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}
          <Field label="Código" error={errors.code}>
            <CodeField value={code} onChangeText={setCode} error={Boolean(errors.code)} />
          </Field>
          <Field label="Nueva contraseña" error={errors.password}>
            <PasswordField value={password} onChangeText={setPassword} placeholder="Nueva contraseña" isNew error={Boolean(errors.password)} />
          </Field>
          <Field label="Repetir contraseña" error={errors.confirm}>
            <PasswordField value={confirm} onChangeText={setConfirm} placeholder="Repetí la contraseña" isNew error={Boolean(errors.confirm)} onSubmitEditing={submitReset} />
          </Field>
          <PasswordChecklist password={password} confirm={confirm} />
          <Button label="Guardar y entrar" icon="check" onPress={submitReset} loading={loading} />
        </Card>
        <View style={s.footer}>
          <TextLink label={resendLabel} onPress={() => resend('recovery')} disabled={cooldown.remaining > 0 || loading} />
          <TextLink label="Volver a ingresar" muted onPress={() => go('credentials')} />
        </View>
      </Screen>
    );
  }

  const isSignUp = mode === 'signUp';
  return (
    <Screen>
      <Header icon="brand" title="Cuentas Claras">
        Registrá, compará y encontrá dónde ahorrar.
      </Header>
      <Card style={s.card}>
        <View style={s.segmentGap}>
          <SegmentedControl
            value={mode}
            onChange={(m) => {
              setMode(m);
              setErrors({});
              setBanner(null);
              setConfirm('');
            }}
            options={[
              { value: 'signIn', label: 'Ingresar' },
              { value: 'signUp', label: 'Crear cuenta' },
            ]}
          />
        </View>

        {banner ? <Banner tone={banner.tone}>{banner.text}</Banner> : null}

        <Field label="E-mail" error={errors.email}>
          <EmailField value={email} onChangeText={setEmail} error={Boolean(errors.email)} />
        </Field>

        <Field label="Contraseña" error={errors.password}>
          <PasswordField
            value={password}
            onChangeText={setPassword}
            placeholder={isSignUp ? 'Creá una contraseña' : 'Tu contraseña'}
            isNew={isSignUp}
            error={Boolean(errors.password)}
            onSubmitEditing={isSignUp ? undefined : submitCredentials}
          />
        </Field>

        {isSignUp ? (
          <>
            <Field label="Repetir contraseña" error={errors.confirm}>
              <PasswordField
                value={confirm}
                onChangeText={setConfirm}
                placeholder="Repetí la contraseña"
                isNew
                error={Boolean(errors.confirm)}
                onSubmitEditing={submitCredentials}
              />
            </Field>
            <PasswordChecklist password={password} confirm={confirm} />
          </>
        ) : (
          <View style={s.rowEnd}>
            <TextLink
              label="¿Olvidaste tu contraseña?"
              onPress={() => {
                setPassword('');
                go('forgot');
              }}
            />
          </View>
        )}

        <Button
          label={isSignUp ? 'Crear cuenta' : 'Ingresar'}
          icon={isSignUp ? 'user-plus' : 'log-in'}
          onPress={submitCredentials}
          loading={loading}
        />
      </Card>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Primer ingreso: crear un hogar o unirse con código de invitación
// ---------------------------------------------------------------------------
export function HouseholdSetupScreen() {
  const s = useStyles();
  const { repositories } = useContainer();
  const { reloadHouseholds } = useSession();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!value.trim()) {
      setError(mode === 'create' ? 'Poné un nombre para tu hogar.' : 'Ingresá el código de invitación.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (mode === 'create') await repositories.households.create(value.trim());
      else await repositories.households.joinWithInviteCode(value.trim());
      await reloadHouseholds();
    } catch (e) {
      const msg = (e as Error).message ?? '';
      setError(/invalid invite code/i.test(msg) ? 'Ese código de invitación no existe. Revisalo con quien te lo pasó.' : 'No se pudo guardar. Probá de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Header icon="users" title="Tu hogar">
        Los gastos se comparten entre todos los miembros del hogar, en tiempo real.
      </Header>
      <Card style={s.card}>
        <View style={s.segmentGap}>
          <SegmentedControl
            value={mode}
            onChange={(m) => {
              setMode(m);
              setValue('');
              setError(null);
            }}
            options={[
              { value: 'create', label: 'Crear hogar' },
              { value: 'join', label: 'Tengo un código' },
            ]}
          />
        </View>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label={mode === 'create' ? 'Nombre del hogar' : 'Código de invitación'}>
          <TextField
            icon={mode === 'create' ? 'home' : 'hash'}
            value={value}
            onChangeText={setValue}
            placeholder={mode === 'create' ? 'Ej.: Casa' : 'Ej.: A1B2C3D4'}
            autoCapitalize={mode === 'join' ? 'characters' : 'sentences'}
            returnKeyType="done"
            onSubmitEditing={submit}
          />
        </Field>
        <Button label="Continuar" icon="arrow-right" onPress={submit} loading={loading} />
      </Card>
    </Screen>
  );
}
