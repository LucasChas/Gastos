-- =============================================================================
-- Categorías base del sistema (household_id = NULL), visibles para todos los hogares.
-- Antes estaban sólo en seed.sql; si no se ejecutaba ese paso, la app quedaba
-- sin categorías y no se podía cargar ningún gasto. Ahora son parte del esquema.
-- `icon` es un nombre de ícono Feather. Idempotente.
-- =============================================================================
insert into public.categories (id, household_id, parent_id, slug, name, kind, icon, color, sort_order) values
  ('10000000-0000-0000-0000-000000000001', null, null, 'servicios',        'Servicios',              'fixed',    'zap', '#257DE0', 10),
  ('10000000-0000-0000-0000-000000000002', null, null, 'supermercado',     'Supermercado / Almacén', 'variable', 'shopping-cart', '#F47230', 20),
  ('10000000-0000-0000-0000-000000000003', null, null, 'tarjetas',         'Tarjetas de Crédito',    'variable', 'credit-card', '#00B894', 30),
  ('10000000-0000-0000-0000-000000000004', null, null, 'impuestos',        'Impuestos / Tasas',      'fixed',    'file-text', '#F2A600', 40),
  ('10000000-0000-0000-0000-000000000005', null, null, 'hogar',            'Hogar / Mantenimiento',  'variable', 'tool', '#EE7FAC', 50),
  ('10000000-0000-0000-0000-000000000006', null, null, 'varios',           'Varios',                 'variable', 'package', '#008A17', 60)
on conflict do nothing;

insert into public.categories (id, household_id, parent_id, slug, name, kind, icon, color, sort_order) values
  ('10000000-0000-0000-0000-000000000011', null, '10000000-0000-0000-0000-000000000001', 'luz',      'Luz',      'fixed', 'zap', '#257DE0', 11),
  ('10000000-0000-0000-0000-000000000012', null, '10000000-0000-0000-0000-000000000001', 'agua',     'Agua',     'fixed', 'droplet', '#257DE0', 12),
  ('10000000-0000-0000-0000-000000000013', null, '10000000-0000-0000-0000-000000000001', 'gas',      'Gas',      'fixed', 'wind', '#257DE0', 13),
  ('10000000-0000-0000-0000-000000000014', null, '10000000-0000-0000-0000-000000000001', 'internet', 'Internet', 'fixed', 'wifi', '#257DE0', 14)
on conflict do nothing;
