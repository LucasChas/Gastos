// Edge Function: pre-carga los gastos fijos del mes para todos los hogares.
// Programarla el día 1 de cada mes (ver README → "Pre-carga mensual automática").
// La app además la hace on-demand al abrir el mes, así que es un "nice to have" idempotente.
import { createClient } from 'jsr:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Primer día del mes en hora de Argentina.
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
  const period = `${ymd.slice(0, 7)}-01`;

  const { data: households, error } = await supabase.from('households').select('id');
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const results: Record<string, number | string> = {};
  for (const { id } of households ?? []) {
    const { data, error: rpcError } = await supabase.rpc('generate_recurring_expenses', {
      p_household_id: id,
      p_period: period,
    });
    results[id] = rpcError ? `error: ${rpcError.message}` : (data as number);
  }

  return Response.json({ period, households: results });
});
