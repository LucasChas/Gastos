import { AuthApiError, AuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { AuthFailure } from '../application/ports/AuthService';
import { SupabaseAuthService } from '../infrastructure/supabase/SupabaseAuthService';

/** Cliente falso: cada método de auth devuelve el error indicado. */
function serviceFailingWith(error: Error) {
  const fail = async () => ({ data: { user: null, session: null }, error });
  const db = {
    auth: { resetPasswordForEmail: fail, signInWithPassword: fail, signUp: fail, resend: fail },
  } as unknown as SupabaseClient;
  return new SupabaseAuthService(db);
}

async function failureOf(p: Promise<unknown>): Promise<AuthFailure> {
  try {
    await p;
  } catch (e) {
    return e as AuthFailure;
  }
  throw new Error('se esperaba un error');
}

describe('errores de autenticación', () => {
  it('500 al enviar el mail de recuperación (SMTP rechazado) NO se muestra como falta de conexión', async () => {
    // Así llega el 535 de Gmail: supabase-js lo envuelve como "retryable" con status 500.
    const f = await failureOf(serviceFailingWith(new AuthRetryableFetchError('Error sending recovery email', 500)).requestPasswordReset('a@b.com'));
    expect(f.code).toBe('email_send_failed');
    expect(f.message).toMatch(/No pudimos enviar el mail/);
  });

  it('sin respuesta del servidor (status 0) sí es falta de conexión', async () => {
    const f = await failureOf(serviceFailingWith(new AuthRetryableFetchError('Failed to fetch', 0)).signIn('a@b.com', 'x'));
    expect(f.code).toBe('network');
  });

  it('500 en el login es un problema del servidor, no del mail', async () => {
    const f = await failureOf(serviceFailingWith(new AuthRetryableFetchError('Internal', 500)).signIn('a@b.com', 'x'));
    expect(f.code).toBe('server_error');
  });

  it('credenciales incorrectas', async () => {
    const f = await failureOf(serviceFailingWith(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials')).signIn('a@b.com', 'x'));
    expect(f.code).toBe('invalid_credentials');
  });
});
