-- =============================================================================
-- Release 2.2 — Detalle de un gasto (consumos de un resumen de tarjeta).
-- El resumen se carga como UN gasto por lo que se paga; sus consumos quedan acá
-- como detalle, sin sumar aparte. Sólo agrega una tabla y sus permisos.
-- =============================================================================

create table if not exists public.expense_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  expense_id    uuid not null references public.expenses (id) on delete cascade,
  position      int not null default 0,
  item_date     date,
  description   text not null check (char_length(description) between 1 and 200),
  -- En pesos (los consumos en dólares, convertidos con la cotización del resumen).
  amount        numeric(14, 2) not null,
  usd_amount    numeric(14, 2),
  installment   text check (installment is null or char_length(installment) <= 20),
  -- "Titular", "Adicional (Nombre)", "Cargos de la tarjeta"
  group_label   text check (group_label is null or char_length(group_label) <= 80),
  notes         text check (notes is null or char_length(notes) <= 300),
  created_at    timestamptz not null default now()
);

create index if not exists idx_expense_items_expense on public.expense_items (expense_id, position);

-- El gasto tiene que ser del mismo hogar que el detalle.
create or replace function public.expense_items_check_household()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.expenses e where e.id = new.expense_id and e.household_id = new.household_id
  ) then
    raise exception 'El gasto no pertenece al hogar';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_expense_items_household on public.expense_items;
create trigger trg_expense_items_household
  before insert or update on public.expense_items
  for each row execute function public.expense_items_check_household();

alter table public.expense_items enable row level security;

drop policy if exists "household items read" on public.expense_items;
create policy "household items read" on public.expense_items
  for select to authenticated using (public.is_household_member(household_id));

drop policy if exists "household items insert" on public.expense_items;
create policy "household items insert" on public.expense_items
  for insert to authenticated with check (public.is_household_member(household_id));

drop policy if exists "household items delete" on public.expense_items;
create policy "household items delete" on public.expense_items
  for delete to authenticated using (public.is_household_member(household_id));

grant select, insert, delete on public.expense_items to authenticated;
