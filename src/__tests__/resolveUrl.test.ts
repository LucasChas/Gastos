import { describe, expect, it } from 'vitest';
import { resolveSupabaseUrl } from '../infrastructure/supabase/resolveUrl';

describe('URL de Supabase en desarrollo', () => {
  it('reemplaza 127.0.0.1 / localhost por la IP de la PC que sirve Expo', () => {
    expect(resolveSupabaseUrl('http://127.0.0.1:54321', '192.168.1.134:8081')).toBe('http://192.168.1.134:54321');
    expect(resolveSupabaseUrl('http://localhost:54321/', '192.168.1.134:8081')).toBe('http://192.168.1.134:54321/');
  });
  it('no toca la URL de producción ni funciona sin host conocido', () => {
    expect(resolveSupabaseUrl('https://abc.supabase.co', '192.168.1.134:8081')).toBe('https://abc.supabase.co');
    expect(resolveSupabaseUrl('http://127.0.0.1:54321', undefined)).toBe('http://127.0.0.1:54321');
    expect(resolveSupabaseUrl('http://127.0.0.1:54321', 'localhost:8081')).toBe('http://127.0.0.1:54321');
  });
});
