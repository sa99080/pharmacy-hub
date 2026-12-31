-- 총 연차에 근속 가산 적용 (근로기준법 제60조 4항, 1월 1일 기준)
-- 입사 다음 해부터 15개, 근속 3년째부터 2년마다 1개 가산, 최대 25개
-- 입사한 해는 기존과 같이 근속 개월 수
-- app/leave/page.tsx 의 getTotalLeave 와 같은 공식이므로 바꿀 때 함께 수정할 것
do $do$
declare
  opts text[];
begin
  -- create or replace view 는 뷰 옵션(security_invoker 등)을 초기화하므로 보관 후 복원
  select reloptions into opts
  from pg_class where oid = 'public.user_leave_status'::regclass;

  execute $view$
    create or replace view public.user_leave_status as
    select id,
      name,
      "position",
      hire_date,
      auth_id,
      case
        when extract(year from current_date) > extract(year from hire_date) then
          least(25::numeric, 15::numeric + floor((extract(year from current_date) - extract(year from hire_date) - 1) / 2))
        else floor(
          extract(year from age(current_date::timestamptz, hire_date::timestamptz)) * 12::numeric
          + extract(month from age(current_date::timestamptz, hire_date::timestamptz)))
      end as total_allowed_leave
    from public.pharmacy_users
  $view$;

  if opts is not null then
    execute 'alter view public.user_leave_status set (' || array_to_string(opts, ', ') || ')';
  end if;
end
$do$;

-- 결과 확인
select name, hire_date, total_allowed_leave
from public.user_leave_status
order by hire_date;
