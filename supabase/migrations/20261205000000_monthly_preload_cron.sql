-- =============================================================================
-- Release 2.4 — Pre-carga de gastos fijos desde el servidor, el día 1 a las 6:00
-- (hora de Argentina = 09:00 UTC). Sólo agrega: una función y una tarea pg_cron.
-- La app sigue pre-cargando al abrir el mes; ambas son idempotentes (no duplican).
-- =============================================================================

create extension if not exists pg_cron with schema pg_catalog;

-- Recorre todos los hogares. No se expone a la API: sólo la ejecuta pg_cron.
create or replace function public.generate_recurring_expenses_all(p_period date default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period date := date_trunc(
    'month',
    coalesce(p_period, (now() at time zone 'America/Argentina/Buenos_Aires')::date)
  )::date;
  v_total int := 0;
  v_household uuid;
begin
  -- generate_recurring_expenses acepta el rol service_role (tareas del servidor).
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  for v_household in select id from public.households loop
    v_total := v_total + coalesce(public.generate_recurring_expenses(v_household, v_period), 0);
  end loop;

  return v_total;
end;
$$;

revoke all on function public.generate_recurring_expenses_all(date) from public, anon, authenticated;

-- Día 1 de cada mes, 09:00 UTC (06:00 en Argentina). Re-aplicar no duplica la tarea.
select cron.schedule(
  'cuentas-claras-precarga-mensual',
  '0 9 1 * *',
  $$select public.generate_recurring_expenses_all()$$
);
