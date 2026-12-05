-- =============================================================================
-- Release 1 — Uso diario completo
--  * Quién eliminó cada gasto (deleted_by), registrado por la base, no por la app.
--  * Miembros del hogar con nombre visible; cada uno edita el suyo.
--  * Regenerar el código de invitación (cualquier miembro).
--  * Borrar la propia cuenta: el hogar queda para los demás miembros; si era el
--    único, se borra el hogar con todos sus datos.
-- Todo es aditivo: la versión anterior de la app sigue funcionando.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Gastos eliminados: quién y cuándo
-- -----------------------------------------------------------------------------
alter table public.expenses
  add column if not exists deleted_by uuid references auth.users (id) on delete set null;

-- El "eliminado por" lo pone la base con el usuario autenticado: no se puede falsear
-- desde la app. Al restaurar (deleted_at vuelve a null) se limpia.
create or replace function public.expenses_track_deletion()
returns trigger
language plpgsql
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    new.deleted_by := auth.uid();
  elsif new.deleted_at is null then
    new.deleted_by := null;
  else
    new.deleted_by := old.deleted_by;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_expenses_track_deletion on public.expenses;
create trigger trg_expenses_track_deletion
  before update on public.expenses
  for each row execute function public.expenses_track_deletion();

create index if not exists idx_expenses_household_deleted
  on public.expenses (household_id, deleted_at desc)
  where deleted_at is not null;

-- -----------------------------------------------------------------------------
-- Miembros con nombre visible
-- -----------------------------------------------------------------------------
-- Nombre: el que eligió el miembro o, si no puso ninguno, la parte del e-mail
-- antes de la @. El e-mail completo no se expone a los demás miembros.
create or replace function public.household_members_view(p_household_id uuid)
returns table (user_id uuid, display_name text, role public.household_role, joined_at timestamptz, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.user_id,
    coalesce(nullif(trim(m.display_name), ''), split_part(u.email, '@', 1), 'Miembro') as display_name,
    m.role,
    m.joined_at,
    m.user_id = auth.uid() as is_me
  from public.household_members m
  left join auth.users u on u.id = m.user_id
  where m.household_id = p_household_id
    and public.is_household_member(p_household_id)
  order by m.joined_at;
$$;

create or replace function public.set_my_display_name(p_household_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 40 then
    raise exception 'invalid name';
  end if;
  update public.household_members
     set display_name = trim(p_name)
   where household_id = p_household_id
     and user_id = auth.uid();
  if not found then
    raise exception 'forbidden';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Código de invitación nuevo (cualquier miembro)
-- -----------------------------------------------------------------------------
create or replace function public.regenerate_invite_code(p_household_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not public.is_household_member(p_household_id) then
    raise exception 'forbidden';
  end if;
  loop
    -- pgcrypto vive en el esquema "extensions" en Supabase.
    v_code := upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8));
    begin
      update public.households set invite_code = v_code where id = p_household_id;
      exit;
    exception when unique_violation then
      -- choque improbable con otro hogar: probar otro código
    end;
  end loop;
  return v_code;
end;
$$;

-- -----------------------------------------------------------------------------
-- Borrar la propia cuenta
-- -----------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_household record;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  for v_household in
    select m.household_id, m.role,
           (select count(*) from public.household_members x where x.household_id = m.household_id) as members
    from public.household_members m
    where m.user_id = v_uid
  loop
    if v_household.members = 1 then
      -- Único miembro: se borra el hogar y, en cascada, gastos, plantillas,
      -- medios de pago, categorías propias e historial de importaciones.
      delete from public.households where id = v_household.household_id;
    elsif v_household.role = 'owner' then
      -- Pasa a ser dueño el miembro más antiguo que queda.
      select user_id into v_next
      from public.household_members
      where household_id = v_household.household_id and user_id <> v_uid
      order by joined_at
      limit 1;
      update public.household_members set role = 'owner'
       where household_id = v_household.household_id and user_id = v_next;
    end if;
  end loop;

  -- Borra el usuario: su membresía cae en cascada; en gastos y plantillas que
  -- cargó, created_by / deleted_by quedan en null ("un ex miembro").
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.household_members_view(uuid) from public, anon;
revoke all on function public.set_my_display_name(uuid, text) from public, anon;
revoke all on function public.regenerate_invite_code(uuid) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.household_members_view(uuid) to authenticated;
grant execute on function public.set_my_display_name(uuid, text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
