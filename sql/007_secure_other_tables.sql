-- [보안 3단계] 나머지 테이블을 등록된 직원만 쓰도록 잠근다. (005, 006 실행 후)
-- 데이터는 지우지 않는다. 문제가 생기면 007_rollback.sql 로 되돌린다.
-- 주의: stockout_schema.sql, 003_med_notes.sql 을 다시 실행하면 이 파일도 다시 실행할 것.
begin;

-- 게시판: 등록된 직원만 조회, 글은 본인 이름으로만 작성
drop policy if exists "employees read board" on public.pharmacy_board;
create policy "employees read board" on public.pharmacy_board
  for select to authenticated using ((select public.my_employee_id()) is not null);
drop policy if exists "own insert board" on public.pharmacy_board;
create policy "own insert board" on public.pharmacy_board
  for insert to authenticated with check (author_id::text = (select public.my_employee_id()));
alter table public.pharmacy_board enable row level security;

-- 거래처 연락처: 등록된 직원만
drop policy if exists "employees all contacts" on public.pharmacy_contacts;
create policy "employees all contacts" on public.pharmacy_contacts
  for all to authenticated
  using ((select public.my_employee_id()) is not null)
  with check ((select public.my_employee_id()) is not null);
alter table public.pharmacy_contacts enable row level security;

-- 약품 SOP, 품절약: "로그인한 모든 계정"에서 "등록된 직원"으로 축소
alter policy "authenticated read/write med notes" on public.pharmacy_med_notes
  using ((select public.my_employee_id()) is not null) with check ((select public.my_employee_id()) is not null);
alter policy "authenticated read/write medicines" on public.pharmacy_medicines
  using ((select public.my_employee_id()) is not null) with check ((select public.my_employee_id()) is not null);
alter policy "authenticated read/write medicine logs" on public.pharmacy_medicine_logs
  using ((select public.my_employee_id()) is not null) with check ((select public.my_employee_id()) is not null);

-- 사용하지 않는 재고 앱, 텔레그램, 출퇴근 테이블: 앱에서의 접근을 모두 차단
-- (Supabase 대시보드에서는 계속 볼 수 있음)
alter table public.attendance_logs enable row level security;
drop policy if exists "authenticated_all" on public.check_logs;
drop policy if exists "authenticated_all" on public.deliveries;
drop policy if exists "authenticated_all" on public.items;
drop policy if exists "authenticated_all" on public.lot_locations;
drop policy if exists "authenticated_all" on public.lots;
drop policy if exists "authenticated_all" on public.stock_adjustments;
drop policy if exists "authenticated_all" on public.telegram_users;

-- 재고 앱 뷰도 위 규칙을 따르게 한다
alter view public.v_fifo_violations set (security_invoker = true);
alter view public.v_inspection_candidates set (security_invoker = true);
alter view public.v_order_suggestions set (security_invoker = true);

commit;
