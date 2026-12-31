-- 퇴사 처리: 퇴사일 다음 날부터 로그인과 데이터 접근을 막고, 기록은 그대로 남긴다. (005~007 실행 후)
-- 새 코드를 배포하기 전에 실행할 것. 실행만으로는 기존 직원에게 달라지는 점이 없다.
-- 주의: 005 를 다시 실행하면 아래 함수가 예전 내용으로 돌아가므로 이 파일도 다시 실행할 것.
begin;

alter table public.pharmacy_users add column if not exists resigned_at date;

-- 로그인: 퇴사자는 제외 (퇴사자와 이름이 같은 새 직원도 로그인 가능)
create or replace function public.login_email(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then min(email::text) end
  from public.pharmacy_users
  where name = trim(p_name)
    and (resigned_at is null or resigned_at >= (now() at time zone 'Asia/Seoul')::date)
$$;

-- 보안 규칙이 쓰는 함수: 퇴사자는 등록된 직원으로 보지 않는다
create or replace function public.my_employee_id()
returns text language sql stable security definer set search_path = '' as $$
  select id::text from public.pharmacy_users
  where auth_id::text = auth.uid()::text
    and (resigned_at is null or resigned_at >= (now() at time zone 'Asia/Seoul')::date)
  limit 1
$$;

create or replace function public.my_position()
returns text language sql stable security definer set search_path = '' as $$
  select "position"::text from public.pharmacy_users
  where auth_id::text = auth.uid()::text
    and (resigned_at is null or resigned_at >= (now() at time zone 'Asia/Seoul')::date)
  limit 1
$$;

-- 공개 달력: 퇴사일 이후로 잡혀 있던 일정은 표시하지 않는다
create or replace function public.public_leave_calendar()
returns table (id text, type text, start_date text, end_date text, name text, "position" text)
language sql stable security definer set search_path = '' as $$
  select s.id::text, s.type::text, s.start_date::text, s.end_date::text, u.name::text, u."position"::text
  from public.pharmacy_schedules s
  left join public.pharmacy_users u on u.id = s.user_id
  where s.status = 'approved'
    and (u.resigned_at is null or s.start_date::date <= u.resigned_at)
$$;

commit;
notify pgrst, 'reload schema';
