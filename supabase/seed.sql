-- =============================================================================
-- Datos ficticios para DESARROLLO LOCAL (Release 2.5).
--
-- Se cargan solos con `npm run db:reset` (y la primera vez con `npm run db:start`).
-- NUNCA se aplican a producción: `supabase db push` no ejecuta este archivo.
--
-- Hogar "Casa de prueba" con dos cuentas (contraseña de ambas: Prueba1234):
--   vos@cuentasclaras.test   ·  mama@cuentasclaras.test
-- 18 meses hasta el mes actual, ~40 gastos por mes, inflación simulada ~3 % mensual,
-- gastos fijos (luz EPEC, agua, Starlink, Personal, colegio), consumos con tarjeta
-- Naranja, pendientes y vencidos en el mes actual, y algunos gastos eliminados.
-- Las fechas son relativas a hoy, así que los datos siempre están "al día".
-- =============================================================================

do $seed$
declare
  v_vos   uuid := 'a0000000-0000-0000-0000-000000000001';
  v_mama  uuid := 'a0000000-0000-0000-0000-000000000002';
  v_house uuid := 'b0000000-0000-0000-0000-000000000001';

  -- Medios de pago
  pm_transf  uuid := 'c0000000-0000-0000-0000-000000000001';
  pm_naranja uuid := 'c0000000-0000-0000-0000-000000000002';
  pm_debito  uuid := 'c0000000-0000-0000-0000-000000000003';
  pm_efect   uuid := 'c0000000-0000-0000-0000-000000000004';
  pm_mp      uuid := 'c0000000-0000-0000-0000-000000000005';

  -- Categorías base (migración 20261201000100) y propias del hogar
  c_luz      uuid := '10000000-0000-0000-0000-000000000011';
  c_agua     uuid := '10000000-0000-0000-0000-000000000012';
  c_internet uuid := '10000000-0000-0000-0000-000000000014';
  c_super    uuid := '10000000-0000-0000-0000-000000000002';
  c_hogar    uuid := '10000000-0000-0000-0000-000000000005';
  c_varios   uuid := '10000000-0000-0000-0000-000000000006';
  c_impuest  uuid := '10000000-0000-0000-0000-000000000004';
  c_celular  uuid := 'd0000000-0000-0000-0000-000000000001';
  c_colegio  uuid := 'd0000000-0000-0000-0000-000000000002';
  c_farmacia uuid := 'd0000000-0000-0000-0000-000000000003';
  c_nafta    uuid := 'd0000000-0000-0000-0000-000000000004';
  c_verdu    uuid := 'd0000000-0000-0000-0000-000000000005';
  c_salidas  uuid := 'd0000000-0000-0000-0000-000000000006';

  v_months   int := 18;
  v_first    date := (date_trunc('month', current_date) - interval '17 months')::date;
  v_period   date;
  v_m        int;
  v_infl     numeric;
  v_is_cur   boolean;
  v_last_day int;
  v_n        int;
  v_i        int;
  v_day      int;
  v_date     date;
  v_amount   numeric;
  v_paid     boolean;
  v_pm       uuid;
  v_due      date;
  v_tpl      record;
  v_item     record;
begin
  perform setseed(0.42);

  -- ---------------------------------------------------------------- usuarios
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
         extensions.crypt('Prueba1234', extensions.gen_salt('bf')), now(),
         '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
  from (values (v_vos, 'vos@cuentasclaras.test'), (v_mama, 'mama@cuentasclaras.test')) as u(id, email);

  insert into auth.identities (user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  select u.id, u.id::text, 'email', jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
  from auth.users u where u.id in (v_vos, v_mama);

  -- ------------------------------------------------------------------- hogar
  insert into public.households (id, name, currency, invite_code, created_by)
  values (v_house, 'Casa de prueba', 'ARS', 'PRUEBA01', v_vos);

  insert into public.household_members (household_id, user_id, role, display_name, joined_at) values
    (v_house, v_vos,  'owner',  'Lucas (prueba)', now() - interval '18 months'),
    (v_house, v_mama, 'member', 'Mamá (prueba)',  now() - interval '18 months');

  insert into public.payment_methods (id, household_id, name, type, issuer, closing_day, due_day) values
    (pm_transf,  v_house, 'Transferencia',  'bank_transfer',  null,       null, null),
    (pm_naranja, v_house, 'Tarjeta Naranja','credit_card',    'Naranja X', 28,  10),
    (pm_debito,  v_house, 'Débito',         'debit',          null,       null, null),
    (pm_efect,   v_house, 'Efectivo',       'cash',           null,       null, null),
    (pm_mp,      v_house, 'Mercado Pago',   'digital_wallet', null,       null, null);

  insert into public.categories (id, household_id, parent_id, slug, name, kind, icon, color, sort_order) values
    (c_celular,  v_house, '10000000-0000-0000-0000-000000000001', 'celular',   'Celular',   'fixed',    'smartphone',   '#257DE0', 15),
    (c_colegio,  v_house, null,                                   'colegio',   'Colegio',   'fixed',    'book-open',    '#7C3AED', 70),
    (c_farmacia, v_house, c_varios,                               'farmacia',  'Farmacia',  'variable', 'heart',        '#008A17', 61),
    (c_nafta,    v_house, c_varios,                               'nafta',     'Nafta',     'variable', 'truck',        '#008A17', 62),
    (c_verdu,    v_house, c_super,                                'verduleria','Verdulería','variable', 'shopping-bag', '#F47230', 21),
    (c_salidas,  v_house, c_varios,                               'salidas',   'Salidas',   'variable', 'coffee',       '#008A17', 63);

  -- ------------------------------------------------------------ gastos fijos
  create temporary table seed_tpl (id uuid, concept text, category uuid, base numeric, due_day int, spread numeric) on commit drop;
  insert into seed_tpl values
    ('e0000000-0000-0000-0000-000000000001', 'Luz EPEC',           c_luz,      38000, 15, 0.35),
    ('e0000000-0000-0000-0000-000000000002', 'Agua',               c_agua,     14000, 20, 0.15),
    ('e0000000-0000-0000-0000-000000000003', 'Internet Starlink',  c_internet, 52000,  5, 0.10),
    ('e0000000-0000-0000-0000-000000000004', 'Personal (celular)', c_celular,  18000, 12, 0.10),
    ('e0000000-0000-0000-0000-000000000005', 'Colegio',            c_colegio, 120000, 10, 0.00);

  insert into public.recurring_templates (id, household_id, concept, category_id, estimated_amount, use_last_amount, due_day, start_period)
  select id, v_house, concept, category, base, true, due_day, v_first from seed_tpl;

  -- Consumos variables: concepto, categoría, monto base, peso (cuántos por mes), medio preferido
  create temporary table seed_items (concept text, category uuid, base numeric, per_month int, pm text) on commit drop;
  insert into seed_items values
    ('Supermercado Día',       c_super,     38000, 5, 'naranja'),
    ('Carrefour',              c_super,     52000, 2, 'naranja'),
    ('Almacén del barrio',     c_super,      9000, 6, 'efectivo'),
    ('Verdulería',             c_verdu,      7500, 6, 'efectivo'),
    ('Carnicería',             c_super,     21000, 3, 'debito'),
    ('Farmacia',               c_farmacia,  15000, 2, 'naranja'),
    ('Nafta YPF',              c_nafta,     35000, 3, 'naranja'),
    ('Pedido delivery',        c_salidas,   18000, 2, 'mp'),
    ('Cena afuera',            c_salidas,   42000, 1, 'naranja'),
    ('Ferretería',             c_hogar,     12000, 1, 'efectivo'),
    ('Limpieza y bazar',       c_hogar,     16000, 1, 'naranja'),
    ('Regalo cumpleaños',      c_varios,    25000, 1, 'mp'),
    ('Rentas Córdoba',         c_impuest,   28000, 1, 'transf');

  for v_m in 0 .. v_months - 1 loop
    v_period   := (v_first + make_interval(months => v_m))::date;
    v_infl     := power(1.03::numeric, v_m::numeric);
    v_is_cur   := v_period = date_trunc('month', current_date)::date;
    v_last_day := extract(day from (v_period + interval '1 month - 1 day'))::int;

    -- Fijos: pasados pagados por transferencia; el mes actual, pendientes salvo los que ya vencieron hace rato.
    for v_tpl in select * from seed_tpl loop
      v_due    := v_period + (least(v_tpl.due_day, v_last_day) - 1);
      v_amount := round((v_tpl.base * v_infl * (1 + (random() - 0.5) * v_tpl.spread))::numeric, 2);
      v_paid   := not v_is_cur or v_due < current_date - 3;
      insert into public.expenses (
        household_id, concept, category_id, payment_method_id, recurring_template_id, amount, expense_date,
        period, due_date, status, paid_at, source_type, external_reference_id, is_estimated, created_by
      ) values (
        v_house, v_tpl.concept, v_tpl.category, case when v_paid then pm_transf end, v_tpl.id, v_amount,
        v_period, v_period, v_due, case when v_paid then 'paid' else 'pending' end::public.expense_status,
        case when v_paid then (v_due - 2)::timestamptz end, 'recurring',
        'tpl:' || v_tpl.id || ':' || to_char(v_period, 'YYYY-MM'),
        v_is_cur and not v_paid, case when v_m % 2 = 0 then v_vos else v_mama end
      );
    end loop;

    -- Variables: ~35 por mes; en el mes actual sólo hasta hoy.
    for v_item in select * from seed_items loop
      v_n := greatest(0, v_item.per_month + floor(random() * 3)::int - 1);
      for v_i in 1 .. v_n loop
        v_day := 1 + floor(random() * (case when v_is_cur then extract(day from current_date)::int else v_last_day end))::int;
        v_date := v_period + (v_day - 1);
        v_amount := round((v_item.base * v_infl * (0.6 + random() * 0.8))::numeric, 2);
        v_pm := case v_item.pm when 'naranja' then pm_naranja when 'efectivo' then pm_efect when 'debito' then pm_debito
                               when 'mp' then pm_mp else pm_transf end;
        -- Con Naranja vence el 10 del mes siguiente; queda pendiente hasta entonces.
        v_due := case when v_pm = pm_naranja then (v_period + interval '1 month 9 days')::date end;
        v_paid := v_due is null or v_due < current_date;
        insert into public.expenses (
          household_id, concept, category_id, payment_method_id, amount, expense_date, period, due_date,
          status, paid_at, source_type, notes, created_by
        ) values (
          v_house, v_item.concept, v_item.category, v_pm, v_amount, v_date, v_period, v_due,
          case when v_paid then 'paid' else 'pending' end::public.expense_status,
          case when v_paid then coalesce(v_due, v_date)::timestamptz end, 'manual',
          case when random() < 0.1 then 'Compra grande del mes' end,
          case when random() < 0.5 then v_vos else v_mama end
        );
      end loop;
    end loop;
  end loop;

  -- Algunos eliminados por "Mamá", para probar la papelera y la restauración.
  perform set_config('request.jwt.claims', json_build_object('sub', v_mama, 'role', 'authenticated')::text, true);
  update public.expenses set deleted_at = now() - interval '3 days'
  where id in (
    select id from public.expenses
    where household_id = v_house and source_type = 'manual' and period >= v_first + interval '15 months'
    order by id limit 3
  );
  perform set_config('request.jwt.claims', '', true);
end
$seed$;
