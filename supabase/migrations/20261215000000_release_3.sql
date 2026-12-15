-- =============================================================================
-- Release 3 — Presupuestos (3.1) y exportar (3.3). Sólo agrega: dos tablas, una
-- función y un depósito privado. No modifica ni borra datos existentes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 3.1 Presupuestos. Una fila por cambio: el presupuesto vigente de un mes es la
-- fila con el `valid_from` más reciente que no lo supera. category_id null = total
-- del mes. amount null = "sin presupuesto desde ese mes".
-- -----------------------------------------------------------------------------
create table if not exists public.budgets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  category_id   uuid references public.categories (id) on delete cascade,
  amount        numeric(14, 2) check (amount is null or amount > 0),
  -- Primer día del mes desde el que rige.
  valid_from    date not null check (extract(day from valid_from) = 1),
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index if not exists uq_budgets_key on public.budgets (
  household_id, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid), valid_from
);

-- La categoría tiene que ser del hogar o una de las base.
create or replace function public.budgets_check_category()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and (c.household_id is null or c.household_id = new.household_id)
  ) then
    raise exception 'La categoría no pertenece al hogar';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_budgets_category on public.budgets;
create trigger trg_budgets_category
  before insert or update on public.budgets
  for each row execute function public.budgets_check_category();

alter table public.budgets enable row level security;

-- P6 A: todos los miembros del hogar ven y cambian los presupuestos.
drop policy if exists "household budgets read" on public.budgets;
create policy "household budgets read" on public.budgets
  for select to authenticated using (public.is_household_member(household_id));
drop policy if exists "household budgets insert" on public.budgets;
create policy "household budgets insert" on public.budgets
  for insert to authenticated with check (public.is_household_member(household_id));
drop policy if exists "household budgets update" on public.budgets;
create policy "household budgets update" on public.budgets
  for update to authenticated
  using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));
drop policy if exists "household budgets delete" on public.budgets;
create policy "household budgets delete" on public.budgets
  for delete to authenticated using (public.is_household_member(household_id));

grant select, insert, update, delete on public.budgets to authenticated;

-- -----------------------------------------------------------------------------
-- Avisos ya dados: cada aviso (80 % o 100 %) sale una sola vez por mes y por
-- presupuesto, aunque carguen gastos dos personas a la vez.
-- -----------------------------------------------------------------------------
create table if not exists public.budget_alerts (
  household_id  uuid not null references public.households (id) on delete cascade,
  -- '' = total del mes; si no, el id de la categoría.
  budget_key    text not null,
  period        date not null,
  threshold     smallint not null check (threshold in (80, 100)),
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  primary key (household_id, budget_key, period, threshold)
);

alter table public.budget_alerts enable row level security;

drop policy if exists "household alerts read" on public.budget_alerts;
create policy "household alerts read" on public.budget_alerts
  for select to authenticated using (public.is_household_member(household_id));

grant select on public.budget_alerts to authenticated;

-- Reserva un aviso: true sólo para el primero que lo pide (el que notifica).
create or replace function public.claim_budget_alert(
  p_household_id uuid, p_budget_key text, p_period date, p_threshold smallint
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows int;
begin
  if not public.is_household_member(p_household_id) then
    raise exception 'No sos miembro de este hogar';
  end if;
  insert into public.budget_alerts (household_id, budget_key, period, threshold, created_by)
  values (p_household_id, p_budget_key, date_trunc('month', p_period)::date, p_threshold, auth.uid())
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.claim_budget_alert(uuid, text, date, smallint) from public, anon;
grant execute on function public.claim_budget_alert(uuid, text, date, smallint) to authenticated;

-- -----------------------------------------------------------------------------
-- 3.3 Exportar: depósito privado "exports" (5 MB, Excel y CSV). La app borra los
-- archivos de más de una hora cada vez que exporta.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'exports', 'exports', false, 5242880,
  array['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv']
)
on conflict (id) do nothing;

-- Misma regla que los comprobantes: la primera carpeta es el hogar del usuario.
drop policy if exists "exports read" on storage.objects;
create policy "exports read" on storage.objects
  for select to authenticated using (bucket_id = 'exports' and public.can_access_receipt(name));

drop policy if exists "exports upload" on storage.objects;
create policy "exports upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'exports' and public.can_access_receipt(name));

drop policy if exists "exports delete" on storage.objects;
create policy "exports delete" on storage.objects
  for delete to authenticated using (bucket_id = 'exports' and public.can_access_receipt(name));
