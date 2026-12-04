/**
 * En desarrollo, el Supabase local (`npx supabase start`) responde en
 * 127.0.0.1, que desde el celular con Expo Go apunta al propio celular.
 * Si la URL es local y conocemos el host del servidor de Expo (la IP de la PC
 * en la red, ej. "192.168.1.134:8081"), se usa esa IP con el puerto de Supabase.
 *
 * Nunca afecta a producción: el APK usa la URL de Supabase en la nube.
 */
export function resolveSupabaseUrl(url: string, devServerHostUri: string | null | undefined): string {
  const match = /^(https?:\/\/)(127\.0\.0\.1|localhost)(:\d+)?(\/.*)?$/i.exec(url.trim());
  if (!match || !devServerHostUri) return url;
  const host = devServerHostUri.split(':')[0];
  if (!host || host === '127.0.0.1' || host === 'localhost') return url;
  const [, scheme, , port = '', path = ''] = match;
  return `${scheme}${host}${port}${path}`;
}
