-- [보안 1단계] 로그인과 공개 달력이 쓰는 함수. 기존 앱 동작에는 영향이 없으므로 먼저 실행한다.
begin;

-- 로그인: 이름이 정확히 일치하는 직원의 이메일만 반환 (동명이인이면 반환하지 않음)
create or replace function public.login_email(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then min(email::text) end
  from public.pharmacy_users where name = trim(p_name)
$$;

-- 공개 달력(/calendar): 승인된 일정의 화면 표시 항목만 반환
create or replace function public.public_leave_calendar()
returns table (id text, type text, start_date text, end_date text, name text, "position" text)
language sql stable security definer set search_path = '' as $$
  select s.id::text, s.type::text, s.start_date::text, s.end_date::text, u.name::text, u."position"::text
  from public.pharmacy_schedules s
  left join public.pharmacy_users u on u.id = s.user_id
  where s.status = 'approved'
$$;

-- 아래 두 함수는 보안 규칙(006)에서 "지금 로그인한 직원"을 확인할 때 사용
create or replace function public.my_employee_id()
returns text language sql stable security definer set search_path = '' as $$
  select id::text from public.pharmacy_users where auth_id::text = auth.uid()::text limit 1
$$;

create or replace function public.my_position()
returns text language sql stable security definer set search_path = '' as $$
  select "position"::text from public.pharmacy_users where auth_id::text = auth.uid()::text limit 1
$$;

-- 대상 직원의 연차를 승인할 수 있는지 (app/admin/page.tsx 의 canApprove 와 같은 기준)
create or replace function public.can_approve_leave(p_user_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pharmacy_users u
    where u.id::text = p_user_id
      and u."position"::text = any (case public.my_position()
        when '조제실장' then array['조제보조']
        when '전산실장' then array['전산보조']
        when '부국장' then array['조제보조', '전산보조', '조제실장', '전산실장', '약사']
        when '국장' then array['조제보조', '전산보조', '조제실장', '전산실장', '약사', '부국장']
        else array[]::text[] end)
  )
$$;

revoke execute on function public.login_email(text), public.public_leave_calendar(),
  public.my_employee_id(), public.my_position(), public.can_approve_leave(text) from public, anon;
grant execute on function public.login_email(text), public.public_leave_calendar() to anon, authenticated;
grant execute on function public.my_employee_id(), public.my_position(), public.can_approve_leave(text) to authenticated;

commit;
notify pgrst, 'reload schema';
