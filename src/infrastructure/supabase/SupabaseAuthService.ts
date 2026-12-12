import { isAuthError, type SupabaseClient, type User } from '@supabase/supabase-js';
import { AuthFailure, type AuthFailureCode, type AuthService, type AuthUser } from '../../application/ports/AuthService';
import { removeFilesOfHouseholdsLeftEmpty } from './SupabaseAttachmentRepository';

const toAuthUser = (u: User | null | undefined): AuthUser | null => (u ? { id: u.id, email: u.email ?? null } : null);

const MESSAGES: Record<AuthFailureCode, string> = {
  invalid_credentials: 'E-mail o contraseña incorrectos.',
  wrong_current_password: 'La contraseña actual no es correcta.',
  email_not_confirmed: 'Todavía no confirmaste tu e-mail. Ingresá el código que te enviamos.',
  user_already_exists: 'Ya existe una cuenta con ese e-mail. Probá ingresar o recuperar la contraseña.',
  weak_password: 'La contraseña es muy débil. Usá al menos 8 caracteres con letras y números.',
  same_password: 'La nueva contraseña tiene que ser distinta de la anterior.',
  invalid_code: 'El código es incorrecto o venció. Pedí uno nuevo.',
  rate_limited: 'Hiciste muchos intentos seguidos. Esperá unos minutos y volvé a probar.',
  invalid_email: 'Ese e-mail no es válido.',
  network: 'No hay conexión con el servidor. Revisá tu internet.',
  email_send_failed:
    'No pudimos enviar el mail. Probá de nuevo en unos minutos; si sigue pasando, hay que revisar la configuración de correo (SMTP) del proyecto en Supabase.',
  server_error: 'El servidor tuvo un problema. Probá de nuevo en unos minutos.',
  unknown: 'Algo salió mal. Probá de nuevo en un momento.',
};

/**
 * Traduce los errores de Supabase Auth a motivos propios con mensaje en español.
 * `sendsEmail`: la operación envía un mail (alta, reenvío, recuperación); un
 * error del servidor ahí casi siempre es el envío (SMTP mal configurado).
 */
function toFailure(error: unknown, sendsEmail = false): AuthFailure {
  if (!isAuthError(error)) {
    const msg = String((error as Error)?.message ?? '');
    const code: AuthFailureCode = /network|fetch|failed to fetch/i.test(msg) ? 'network' : 'unknown';
    return new AuthFailure(code, MESSAGES[code]);
  }
  const byCode: Partial<Record<string, AuthFailureCode>> = {
    invalid_credentials: 'invalid_credentials',
    email_not_confirmed: 'email_not_confirmed',
    user_already_exists: 'user_already_exists',
    email_exists: 'user_already_exists',
    weak_password: 'weak_password',
    same_password: 'same_password',
    otp_expired: 'invalid_code',
    over_email_send_rate_limit: 'rate_limited',
    over_request_rate_limit: 'rate_limited',
    email_address_invalid: 'invalid_email',
    validation_failed: 'invalid_email',
  };
  let code = (error.code && byCode[error.code]) || undefined;
  if (!code && error.status === 429) code = 'rate_limited';
  if (!code && /token has expired|invalid/i.test(error.message) && /otp|token/i.test(error.message)) code = 'invalid_code';
  // supabase-js usa AuthRetryableFetchError tanto para "sin red" (status 0)
  // como para errores 5xx del servidor: hay que distinguirlos.
  const status = typeof error.status === 'number' ? error.status : 0;
  if (!code && status >= 500) code = sendsEmail ? 'email_send_failed' : 'server_error';
  if (!code && error.name === 'AuthRetryableFetchError') code = 'network';
  return new AuthFailure(code ?? 'unknown', MESSAGES[code ?? 'unknown']);
}

export class SupabaseAuthService implements AuthService {
  constructor(private readonly db: SupabaseClient) {}

  async getUser() {
    const { data } = await this.db.auth.getSession();
    return toAuthUser(data.session?.user);
  }

  onChange(listener: (user: AuthUser | null) => void) {
    const { data } = this.db.auth.onAuthStateChange((_event, session) => listener(toAuthUser(session?.user)));
    return () => data.subscription.unsubscribe();
  }

  async signIn(email: string, password: string) {
    const { error } = await this.db.auth.signInWithPassword({ email, password });
    if (error) throw toFailure(error);
  }

  async signUp(email: string, password: string) {
    const { data, error } = await this.db.auth.signUp({ email, password });
    if (error) throw toFailure(error, true);
    // Con confirmación activa, Supabase no revela si el e-mail ya existe: devuelve
    // un usuario sin identidades. Lo tratamos como "ya existe".
    if (data.user && data.user.identities?.length === 0) {
      throw new AuthFailure('user_already_exists', MESSAGES.user_already_exists);
    }
    return { needsConfirmation: !data.session };
  }

  async verifyEmailCode(email: string, code: string, purpose: 'signup' | 'recovery') {
    const { error } = await this.db.auth.verifyOtp({ email, token: code.trim(), type: purpose });
    if (error) throw toFailure(error);
  }

  async resendSignupCode(email: string) {
    const { error } = await this.db.auth.resend({ type: 'signup', email });
    if (error) throw toFailure(error, true);
  }

  async requestPasswordReset(email: string) {
    const { error } = await this.db.auth.resetPasswordForEmail(email);
    if (error) throw toFailure(error, true);
  }

  async updatePassword(newPassword: string) {
    const { error } = await this.db.auth.updateUser({ password: newPassword });
    if (error) throw toFailure(error);
  }

  async changePassword(currentPassword: string, newPassword: string) {
    const { data } = await this.db.auth.getSession();
    const email = data.session?.user.email;
    if (!email) throw new AuthFailure('unknown', MESSAGES.unknown);
    // Verifica la contraseña actual volviendo a iniciar sesión (no cambia la sesión de otro usuario).
    const check = await this.db.auth.signInWithPassword({ email, password: currentPassword });
    if (check.error) {
      const failure = toFailure(check.error);
      if (failure.code === 'invalid_credentials') throw new AuthFailure('wrong_current_password', MESSAGES.wrong_current_password);
      throw failure;
    }
    const { error } = await this.db.auth.updateUser({ password: newPassword });
    if (error) throw toFailure(error);
  }

  async deleteAccount() {
    const { data: session } = await this.db.auth.getSession();
    const userId = session.session?.user.id;
    // Si era el único miembro, primero se borran los comprobantes del depósito.
    if (userId) await removeFilesOfHouseholdsLeftEmpty(this.db, userId).catch(() => undefined);
    const { error } = await this.db.rpc('delete_my_account');
    if (error) {
      throw new AuthFailure(
        'server_error',
        'No se pudo borrar la cuenta. Probá de nuevo en unos minutos; no se borró nada.',
      );
    }
    // El usuario ya no existe en el servidor: se cierra sólo la sesión local.
    await this.db.auth.signOut({ scope: 'local' });
  }

  async signOut() {
    await this.db.auth.signOut();
  }
}
