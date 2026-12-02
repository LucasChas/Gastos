export interface AuthUser {
  id: string;
  email: string | null;
}

/** Motivos de error de autenticación, independientes del proveedor. */
export type AuthFailureCode =
  | 'invalid_credentials'
  | 'wrong_current_password'
  | 'email_not_confirmed'
  | 'user_already_exists'
  | 'weak_password'
  | 'same_password'
  | 'invalid_code'
  | 'rate_limited'
  | 'invalid_email'
  | 'network'
  | 'email_send_failed'
  | 'server_error'
  | 'unknown';

/** Error de autenticación con mensaje listo para mostrar al usuario. */
export class AuthFailure extends Error {
  constructor(
    readonly code: AuthFailureCode,
    message: string,
  ) {
    super(message);
    this.name = 'AuthFailure';
  }
}

export interface SignUpResult {
  /** true si el proveedor exige confirmar el e-mail con el código enviado. */
  needsConfirmation: boolean;
}

export interface AuthService {
  getUser(): Promise<AuthUser | null>;
  onChange(listener: (user: AuthUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<SignUpResult>;
  /** Confirma el e-mail (alta) o valida el código de recuperación; deja la sesión iniciada. */
  verifyEmailCode(email: string, code: string, purpose: 'signup' | 'recovery'): Promise<void>;
  resendSignupCode(email: string): Promise<void>;
  /** Envía un código para restablecer la contraseña. */
  requestPasswordReset(email: string): Promise<void>;
  /** Cambia la contraseña del usuario con sesión iniciada. */
  updatePassword(newPassword: string): Promise<void>;
  /** Cambio desde Ajustes: verifica la contraseña actual antes de cambiarla. */
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /**
   * Borra la cuenta. El hogar queda para los demás miembros; si era el único,
   * se borra con todos sus datos. No se puede deshacer.
   */
  deleteAccount(): Promise<void>;
  signOut(): Promise<void>;
}

/** Reglas mínimas de contraseña, compartidas por el formulario y los tests. */
export const PASSWORD_MIN_LENGTH = 8;

export function passwordIssues(password: string): string[] {
  const issues: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) issues.push(`Al menos ${PASSWORD_MIN_LENGTH} caracteres`);
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) issues.push('Letras y números');
  return issues;
}

export const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
