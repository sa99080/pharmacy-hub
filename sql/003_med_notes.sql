-- 자주 안 쓰는 약(1년에 한두 번) 사용법/보관법 등을 적어두는 SOP 메모 테이블
-- Supabase SQL Editor에서 실행하세요. (재실행해도 안전)

create table if not exists pharmacy_med_notes (
  id          bigint generated always as identity primary key,
  name        text not null,
  content     text not null,
  updated_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 같은 약으로 중복 항목이 쌓이지 않도록 이름은 유일하게
create unique index if not exists pharmacy_med_notes_name_uidx
  on pharmacy_med_notes (lower(name));

create or replace function set_updated_at_pharmacy_med_notes()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists pharmacy_med_notes_set_updated_at on pharmacy_med_notes;
create trigger pharmacy_med_notes_set_updated_at
  before update on pharmacy_med_notes
  for each row execute function set_updated_at_pharmacy_med_notes();

alter table pharmacy_med_notes enable row level security;

drop policy if exists "authenticated read/write med notes" on pharmacy_med_notes;
create policy "authenticated read/write med notes"
  on pharmacy_med_notes for all
  to authenticated
  using (true) with check (true);

notify pgrst, 'reload schema';
