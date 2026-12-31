-- [보안 2단계] 직원 정보와 연차 기록을 잠근다.
-- 반드시 005 실행 → 새 코드 배포 확인 → 재고 앱·텔레그램의 접근 방식 확인 후에 실행할 것.
-- 문제가 생기면 006_rollback.sql 을 실행하면 이전 상태로 돌아간다.
begin;

-- 직원 정보: 등록된 직원만 조회, 추가·수정·삭제는 부국장과 국장만
drop policy if exists "employees read users" on public.pharmacy_users;
create policy "employees read users" on public.pharmacy_users
  for select to authenticated using ((select public.my_employee_id()) is not null);

drop policy if exists "admins insert users" on public.pharmacy_users;
create policy "admins insert users" on public.pharmacy_users
  for insert to authenticated with check ((select public.my_position()) in ('부국장', '국장'));

drop policy if exists "admins update users" on public.pharmacy_users;
create policy "admins update users" on public.pharmacy_users
  for update to authenticated
  using ((select public.my_position()) in ('부국장', '국장'))
  with check ((select public.my_position()) in ('부국장', '국장'));

drop policy if exists "admins delete users" on public.pharmacy_users;
create policy "admins delete users" on public.pharmacy_users
  for delete to authenticated using ((select public.my_position()) in ('부국장', '국장'));

-- 연차 기록: 등록된 직원만 조회
drop policy if exists "employees read schedules" on public.pharmacy_schedules;
create policy "employees read schedules" on public.pharmacy_schedules
  for select to authenticated using ((select public.my_employee_id()) is not null);

-- 신청은 본인 것만, 승인대기 상태로만 (국장은 바로 승인 상태로 등록)
drop policy if exists "own insert schedules" on public.pharmacy_schedules;
create policy "own insert schedules" on public.pharmacy_schedules
  for insert to authenticated with check (
    user_id::text = (select public.my_employee_id())
    and (status = 'pending' or (select public.my_position()) = '국장')
  );

-- 승인·반려는 승인 권한이 있는 직급만
drop policy if exists "approvers update schedules" on public.pharmacy_schedules;
create policy "approvers update schedules" on public.pharmacy_schedules
  for update to authenticated
  using (public.can_approve_leave(user_id::text))
  with check (public.can_approve_leave(user_id::text));

-- 취소는 본인 것만
drop policy if exists "own delete schedules" on public.pharmacy_schedules;
create policy "own delete schedules" on public.pharmacy_schedules
  for delete to authenticated using (user_id::text = (select public.my_employee_id()));

alter table public.pharmacy_users enable row level security;
alter table public.pharmacy_schedules enable row level security;

-- 뷰는 기본적으로 위 규칙을 건너뛰므로, 조회하는 사람의 권한을 따르게 한다
alter view public.user_leave_status set (security_invoker = true);

commit;
