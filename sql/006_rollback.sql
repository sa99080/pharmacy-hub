-- 006_enable_rls.sql 을 되돌린다. 앱이 멈췄을 때만 실행할 것 (DB가 다시 누구에게나 열린다).
begin;
alter table public.pharmacy_users disable row level security;
alter table public.pharmacy_schedules disable row level security;
alter view public.user_leave_status set (security_invoker = false);
commit;
