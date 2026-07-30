-- 이미 stockout_schema.sql을 실행하셨다면, 메모 기능 추가를 위해 이것만 실행하세요.
alter table pharmacy_medicines add column if not exists memo text;
