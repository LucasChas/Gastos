-- Consulta de próximos vencimientos (avisos y tarjeta "Próximos vencimientos").
create index if not exists idx_expenses_pending_due
  on public.expenses (household_id, due_date)
  where status = 'pending' and deleted_at is null and due_date is not null;
