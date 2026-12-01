import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { AuthService, AuthUser } from '../../application/ports/AuthService';

const toAuthUser = (u: User | null | undefined): AuthUser | null => (u ? { id: u.id, email: u.email ?? null } : null);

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
    if (error) throw error;
  }

  async signUp(email: string, password: string) {
    const { error } = await this.db.auth.signUp({ email, password });
    if (error) throw error;
  }

  async signOut() {
    await this.db.auth.signOut();
  }
}
