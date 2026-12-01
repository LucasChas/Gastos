-- =============================================================================
-- Gastos del Hogar — Esquema inicial (MVP)
-- PostgreSQL / Supabase
--
-- Principios:
--  * Multi-hogar: todo dato pertenece a un `household`; los usuarios acceden
--    vía `household_members` y Row Level Security.
--  * Origen de datos desacoplado: `expenses.source_type` + `external_reference_id`
--    permiten que adaptadores automáticos (scraping, API bancaria, PDF) hagan
--    upsert idempotente sin duplicar gastos.
--  * `period` (primer día del mes) es la unidad de agregación para las
--    comparativas intermensuales; puede diferir de `expense_date`
--    (ej. resumen de tarjeta con vencimiento el mes siguiente).
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Tipos enumerados
-- -----------------------------------------------------------------------------
create type public.expense_status as enum ('pending', 'paid');

create type public.payment_method_type as enum (
  'cash', 'debit', 'credit_card', 'bank_transfer', 'digital_wallet', 'other'
);

-- Orígenes de ingesta. Agregar un valor nuevo = `alter type ... add value`.
create type public.expense_source_type as enum (
  'manual',        -- ManualExpenseAdapter
  'recurring',     -- generado desde una plantilla recurrente
  'web_scraping',  -- WebScrapingAdapter (portal de la distribuidora, etc.)
  'api_bank',      -- ApiBankAdapter (open banking / API de emisor)
  'pdf_parser',    -- PdfParserAdapter (resúmenes en PDF)
  'email_parser'   -- reservado: lectura de facturas por e-mail
);

create type public.category_kind as enum ('fixed', 'variable');

create type public.household_role as enum ('owner', 'member');

create type public.ingestion_run_status as enum ('running', 'succeeded', 'partial', 'failed');

-- -----------------------------------------------------------------------------
-- Utilidades
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- households
-- -----------------------------------------------------------------------------
create table public.households (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 80),
  currency     char(3) not null default 'ARS',
  invite_code  text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger trg_households_updated_at
  before update on public.households
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- household_members (uso compartido del hogar)
-- -----------------------------------------------------------------------------
create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         public.household_role not null default 'member',
  display_name text,
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index idx_household_members_user on public.household_members (user_id);

-- Helper para RLS. SECURITY DEFINER evita recursión de políticas.
create or replace function public.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id
      and m.user_id = auth.uid()
  );
$$;

-- -----------------------------------------------------------------------------
-- categories
--   household_id NULL  => categoría base del sistema (visible para todos).
--   parent_id          => jerarquía (Servicios > Luz / Agua / Gas / Internet).
-- -----------------------------------------------------------------------------
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete cascade,
  parent_id    uuid references public.categories (id) on delete restrict,
  slug         text not null,
  name         text not null,
  kind         public.category_kind not null default 'variable',
  icon         text,
  color        text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort_order   int not null default 0,
  is_archived  boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Slug único por hogar (y único entre las categorías del sistema).
create unique index uq_categories_household_slug
  on public.categories (coalesce(household_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);
create index idx_categories_parent on public.categories (parent_id);

create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- payment_methods
-- -----------------------------------------------------------------------------
create table public.payment_methods (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null,                         -- "Tarjeta Naranja", "Débito Galicia"
  type         public.payment_method_type not null,
  issuer       text,                                  -- emisor / banco
  last_four    char(4) check (last_four ~ '^[0-9]{4}$'),
  closing_day  smallint check (closing_day between 1 and 31), -- cierre de tarjeta
  due_day      smallint check (due_day between 1 and 31),     -- vencimiento
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (household_id, name)
);

create trigger trg_payment_methods_updated_at
  before update on public.payment_methods
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- recurring_templates (gastos fijos mensuales)
-- -----------------------------------------------------------------------------
create table public.recurring_templates (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households (id) on delete cascade,
  concept           text not null,                       -- "Luz - Edenor"
  category_id       uuid not null references public.categories (id),
  payment_method_id uuid references public.payment_methods (id) on delete set null,
  estimated_amount  numeric(14, 2) not null default 0 check (estimated_amount >= 0),
  -- Si true, el estimado se recalcula con el último monto real registrado.
  use_last_amount   boolean not null default true,
  due_day           smallint check (due_day between 1 and 31),
  start_period      date not null default date_trunc('month', now())::date,
  end_period        date,
  is_active         boolean not null default true,
  notes             text,
  -- Preparado para automatizar la obtención del monto real del servicio.
  preferred_source  public.expense_source_type not null default 'manual',
  source_config     jsonb not null default '{}'::jsonb, -- nro. de cliente, etc. (sin secretos)
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (extract(day from start_period) = 1),
  check (end_period is null or (extract(day from end_period) = 1 and end_period >= start_period)),
  unique (household_id, concept)
);

create index idx_recurring_templates_household on public.recurring_templates (household_id) where is_active;

create trigger trg_recurring_templates_updated_at
  before update on public.recurring_templates
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- ingestion_runs (bitácora de adaptadores automáticos)
-- -----------------------------------------------------------------------------
create table public.ingestion_runs (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  source_type    public.expense_source_type not null,
  adapter_id     text not null,                 -- ej. 'pdf.naranja', 'scraping.edenor'
  status         public.ingestion_run_status not null default 'running',
  period         date,
  items_found    int not null default 0,
  items_created  int not null default 0,
  items_updated  int not null default 0,
  items_skipped  int not null default 0,
  error_message  text,
  triggered_by   uuid references auth.users (id) on delete set null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz
);

create index idx_ingestion_runs_household on public.ingestion_runs (household_id, started_at desc);

-- -----------------------------------------------------------------------------
-- expenses
-- -----------------------------------------------------------------------------
create table public.expenses (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households (id) on delete cascade,
  concept               text not null check (char_length(concept) between 1 and 120),
  category_id           uuid not null references public.categories (id),
  payment_method_id     uuid references public.payment_methods (id) on delete set null,
  recurring_template_id uuid references public.recurring_templates (id) on delete set null,
  amount                numeric(14, 2) not null check (amount >= 0),
  currency              char(3) not null default 'ARS',
  expense_date          date not null,
  period                date not null,           -- 1er día del mes al que imputa
  due_date              date,
  status                public.expense_status not null default 'pending',
  paid_at               timestamptz,
  notes                 text,
  -- Trazabilidad del origen (Patrón Adapter)
  source_type           public.expense_source_type not null default 'manual',
  external_reference_id text,                    -- id de factura / comprobante / transacción
  ingestion_run_id      uuid references public.ingestion_runs (id) on delete set null,
  raw_payload           jsonb,                   -- dato crudo del adaptador (auditoría)
  is_estimated          boolean not null default false, -- pre-cargado desde plantilla
  created_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,
  check (extract(day from period) = 1),
  check ((status = 'paid') = (paid_at is not null))
);

-- Idempotencia de adaptadores automáticos: un comprobante externo = un gasto.
-- Restricción total (no parcial) a propósito: NULLs no colisionan (carga manual)
-- y un gasto borrado (soft delete) NO se vuelve a importar.
alter table public.expenses
  add constraint uq_expenses_external_ref unique (household_id, source_type, external_reference_id);

-- Idempotencia de plantillas: una instancia por plantilla y mes.
alter table public.expenses
  add constraint uq_expenses_template_period unique (recurring_template_id, period);

create index idx_expenses_household_period on public.expenses (household_id, period) where deleted_at is null;
create index idx_expenses_category on public.expenses (category_id);

create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- Normaliza period y paid_at antes de escribir.
create or replace function public.expenses_normalize()
returns trigger
language plpgsql
as $$
begin
  if new.period is null then
    new.period := date_trunc('month', new.expense_date)::date;
  else
    new.period := date_trunc('month', new.period)::date;
  end if;

  if new.status = 'paid' and new.paid_at is null then
    new.paid_at := now();
  elsif new.status = 'pending' then
    new.paid_at := null;
  end if;
  return new;
end;
$$;

create trigger trg_expenses_normalize
  before insert or update on public.expenses
  for each row execute function public.expenses_normalize();

-- -----------------------------------------------------------------------------
-- Vista agregada: totales por hogar / mes / categoría
-- -----------------------------------------------------------------------------
create or replace view public.v_monthly_category_totals
with (security_invoker = true) as
select
  e.household_id,
  e.period,
  e.category_id,
  coalesce(c.parent_id, c.id)                                  as root_category_id,
  sum(e.amount)                                                as total_amount,
  sum(e.amount) filter (where e.status = 'paid')               as paid_amount,
  sum(e.amount) filter (where e.status = 'pending')            as pending_amount,
  count(*)                                                     as expense_count
from public.expenses e
join public.categories c on c.id = e.category_id
where e.deleted_at is null
group by e.household_id, e.period, e.category_id, coalesce(c.parent_id, c.id);

-- -----------------------------------------------------------------------------
-- RPC: crear hogar (el creador queda como owner) y unirse con código
-- -----------------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_currency char(3) default 'ARS')
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household public.households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.households (name, currency, created_by)
  values (p_name, p_currency, auth.uid())
  returning * into v_household;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, auth.uid(), 'owner');

  -- Medios de pago por defecto
  insert into public.payment_methods (household_id, name, type) values
    (v_household.id, 'Efectivo', 'cash'),
    (v_household.id, 'Débito', 'debit');

  return v_household;
end;
$$;

create or replace function public.join_household(p_invite_code text)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household public.households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into v_household from public.households where invite_code = upper(trim(p_invite_code));
  if not found then
    raise exception 'invalid invite code';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, auth.uid(), 'member')
  on conflict do nothing;

  return v_household;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC: pre-cargar gastos recurrentes de un mes (idempotente)
--   Monto = último monto real (si use_last_amount) o estimated_amount.
-- -----------------------------------------------------------------------------
create or replace function public.generate_recurring_expenses(p_household_id uuid, p_period date)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_period  date := date_trunc('month', p_period)::date;
  v_count   int;
begin
  -- Miembros del hogar, o la Edge Function programada (service_role).
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_household_member(p_household_id) then
    raise exception 'forbidden';
  end if;

  insert into public.expenses (
    household_id, concept, category_id, payment_method_id, recurring_template_id,
    amount, currency, expense_date, period, due_date, status, source_type,
    external_reference_id, is_estimated, notes, created_by
  )
  select
    t.household_id,
    t.concept,
    t.category_id,
    t.payment_method_id,
    t.id,
    case
      when t.use_last_amount then coalesce(last_e.amount, t.estimated_amount)
      else t.estimated_amount
    end,
    h.currency,
    v_period,
    v_period,
    case
      when t.due_day is null then null
      else v_period + (least(t.due_day, extract(day from (v_period + interval '1 month - 1 day'))::int) - 1)
    end,
    'pending',
    'recurring',
    'tpl:' || t.id || ':' || to_char(v_period, 'YYYY-MM'),  -- misma clave que RecurringTemplateAdapter
    true,
    t.notes,
    auth.uid()
  from public.recurring_templates t
  join public.households h on h.id = t.household_id
  left join lateral (
    select e.amount
    from public.expenses e
    where e.recurring_template_id = t.id
      and e.period < v_period
      and e.deleted_at is null
      and e.is_estimated = false
    order by e.period desc
    limit 1
  ) last_e on true
  where t.household_id = p_household_id
    and t.is_active
    and t.start_period <= v_period
    and (t.end_period is null or t.end_period >= v_period)
  on conflict do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.households          enable row level security;
alter table public.household_members   enable row level security;
alter table public.categories          enable row level security;
alter table public.payment_methods     enable row level security;
alter table public.recurring_templates enable row level security;
alter table public.expenses            enable row level security;
alter table public.ingestion_runs      enable row level security;

-- households
create policy "members read household" on public.households
  for select to authenticated using (public.is_household_member(id));
create policy "members update household" on public.households
  for update to authenticated using (public.is_household_member(id));

-- household_members
create policy "members read co-members" on public.household_members
  for select to authenticated using (public.is_household_member(household_id));
create policy "user leaves household" on public.household_members
  for delete to authenticated using (user_id = auth.uid());

-- categories: base (NULL) visibles para todos; propias sólo para miembros.
create policy "read categories" on public.categories
  for select to authenticated
  using (household_id is null or public.is_household_member(household_id));
create policy "write own categories" on public.categories
  for all to authenticated
  using (household_id is not null and public.is_household_member(household_id))
  with check (household_id is not null and public.is_household_member(household_id));

-- Tablas 100% del hogar
create policy "household payment_methods" on public.payment_methods
  for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "household recurring_templates" on public.recurring_templates
  for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "household expenses" on public.expenses
  for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "household ingestion_runs" on public.ingestion_runs
  for all to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- -----------------------------------------------------------------------------
-- Realtime (sincronización multi-dispositivo)
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table public.expenses;
alter publication supabase_realtime add table public.recurring_templates;
