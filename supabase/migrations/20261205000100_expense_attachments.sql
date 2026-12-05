-- =============================================================================
-- Release 2.1 — Comprobantes (foto o PDF) adjuntos a los gastos.
-- Sólo agrega: una tabla, un depósito privado de Storage y sus permisos.
--
-- Decisiones: todo el hogar ve los comprobantes (D1); hasta 10 MB por archivo (D2);
-- si se elimina el gasto (borrado lógico) el comprobante queda y vuelve al restaurarlo (D3).
-- Ruta de cada archivo en el depósito: <household_id>/<expense_id>/<uuid>.<ext>
-- =============================================================================

create table if not exists public.expense_attachments (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  expense_id    uuid not null references public.expenses (id) on delete cascade,
  storage_path  text not null unique,
  file_name     text not null check (char_length(file_name) between 1 and 200),
  mime_type     text not null,
  size_bytes    int not null check (size_bytes between 1 and 10485760),
  uploaded_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  -- La ruta empieza por el hogar y el gasto: los permisos de Storage dependen de eso.
  check (storage_path like household_id::text || '/' || expense_id::text || '/%')
);

create index if not exists idx_expense_attachments_expense on public.expense_attachments (expense_id);

-- El gasto tiene que ser del mismo hogar que el comprobante.
create or replace function public.expense_attachments_check_household()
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

drop trigger if exists trg_expense_attachments_household on public.expense_attachments;
create trigger trg_expense_attachments_household
  before insert or update on public.expense_attachments
  for each row execute function public.expense_attachments_check_household();

alter table public.expense_attachments enable row level security;

drop policy if exists "household attachments read" on public.expense_attachments;
create policy "household attachments read" on public.expense_attachments
  for select to authenticated using (public.is_household_member(household_id));

drop policy if exists "household attachments insert" on public.expense_attachments;
create policy "household attachments insert" on public.expense_attachments
  for insert to authenticated with check (public.is_household_member(household_id));

drop policy if exists "household attachments delete" on public.expense_attachments;
create policy "household attachments delete" on public.expense_attachments
  for delete to authenticated using (public.is_household_member(household_id));

grant select, insert, delete on public.expense_attachments to authenticated;

-- -----------------------------------------------------------------------------
-- Depósito privado "receipts": 10 MB, sólo fotos y PDF.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts', 'receipts', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
on conflict (id) do nothing;

-- Miembro del hogar dueño de la carpeta (primer segmento de la ruta). Compara texto:
-- una ruta mal formada no rompe la consulta, simplemente no da permiso.
create or replace function public.can_access_receipt(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id::text = (storage.foldername(p_object_name))[1]
      and m.user_id = auth.uid()
  );
$$;

grant execute on function public.can_access_receipt(text) to authenticated;

drop policy if exists "receipts read" on storage.objects;
create policy "receipts read" on storage.objects
  for select to authenticated using (bucket_id = 'receipts' and public.can_access_receipt(name));

drop policy if exists "receipts upload" on storage.objects;
create policy "receipts upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'receipts' and public.can_access_receipt(name));

drop policy if exists "receipts delete" on storage.objects;
create policy "receipts delete" on storage.objects
  for delete to authenticated using (bucket_id = 'receipts' and public.can_access_receipt(name));
