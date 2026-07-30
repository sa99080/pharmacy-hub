-- 품절약(도매처 공급 불안정 약) 재고관리 페이지용 테이블
-- Supabase SQL Editor에서 전체 선택 후 실행하세요. (재실행해도 안전하게 만들었습니다)

create table if not exists pharmacy_medicines (
  id                bigint generated always as identity primary key,
  name              text not null,
  quantity          integer not null default 0,
  active            boolean not null default true,
  last_checked_at   timestamptz not null default now(),
  memo              text,
  updated_by        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- 이름은 활성/비활성 통틀어 유일 (삭제 후 재등록 시 같은 행을 재활성화하기 위함)
create unique index if not exists pharmacy_medicines_name_uidx
  on pharmacy_medicines (lower(name));

create table if not exists pharmacy_medicine_logs (
  id                 bigint generated always as identity primary key,
  medicine_id        bigint not null references pharmacy_medicines(id) on delete cascade,
  action             text not null check (action in ('등록', '입고', '사용', '수량설정', '삭제', '확인')),
  delta              integer,
  previous_quantity  integer,
  new_quantity       integer,
  actor              text,
  created_at         timestamptz not null default now()
);

create index if not exists pharmacy_medicine_logs_medicine_id_idx
  on pharmacy_medicine_logs (medicine_id, created_at desc);

create or replace function set_updated_at_pharmacy_medicines()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists pharmacy_medicines_set_updated_at on pharmacy_medicines;
create trigger pharmacy_medicines_set_updated_at
  before update on pharmacy_medicines
  for each row execute function set_updated_at_pharmacy_medicines();

-- RLS: pharmacy_contacts 등 기존 테이블과 동일한 정책을 쓰는 게 가장 안전합니다.
-- 아래는 "로그인한 사용자는 자유롭게 읽고 쓴다"는 가장 단순한 기본값이니,
-- 기존 테이블 정책과 다르면 맞춰서 조정하세요.
alter table pharmacy_medicines enable row level security;
alter table pharmacy_medicine_logs enable row level security;

drop policy if exists "authenticated read/write medicines" on pharmacy_medicines;
create policy "authenticated read/write medicines"
  on pharmacy_medicines for all
  to authenticated
  using (true) with check (true);

drop policy if exists "authenticated read/write medicine logs" on pharmacy_medicine_logs;
create policy "authenticated read/write medicine logs"
  on pharmacy_medicine_logs for all
  to authenticated
  using (true) with check (true);

-- PostgREST가 새 테이블을 바로 인식하도록 스키마 캐시 갱신
notify pgrst, 'reload schema';
