-- 007_secure_other_tables.sql 을 되돌린다. 앱이 멈췄을 때만 실행할 것.
begin;
alter table public.pharmacy_board disable row level security;
alter table public.pharmacy_contacts disable row level security;
alter table public.attendance_logs disable row level security;

alter policy "authenticated read/write med notes" on public.pharmacy_med_notes using (true) with check (true);
alter policy "authenticated read/write medicines" on public.pharmacy_medicines using (true) with check (true);
alter policy "authenticated read/write medicine logs" on public.pharmacy_medicine_logs using (true) with check (true);

do $$
declare t text;
begin
  foreach t in array array['check_logs', 'deliveries', 'items', 'lot_locations', 'lots', 'stock_adjustments', 'telegram_users'] loop
    execute format('drop policy if exists "authenticated_all" on public.%I', t);
    execute format('create policy "authenticated_all" on public.%I for all to authenticated using (true)', t);
  end loop;
end
$$;

alter view public.v_fifo_violations set (security_invoker = false);
alter view public.v_inspection_candidates set (security_invoker = false);
alter view public.v_order_suggestions set (security_invoker = false);
commit;
