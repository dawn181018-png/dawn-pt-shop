-- 2026-12-09 페이롤 "수업료 비율" 이력 표 — 새 표 하나를 추가만 하는 변경 파일.
-- 기존 표·데이터·함수는 한 줄도 바꾸거나 지우지 않는다(급여 설정 표 payroll_settings도 그대로 둔다).
-- 담당자(대표 = 'owner', 대리 트레이너 = 이메일 소문자)별로 "몇 %를 몇 월부터" 적용할지 한 줄씩 쌓는다.
-- 비율을 바꾸면 새 줄이 추가될 뿐 예전 줄은 남으므로, 지난 달 급여는 그 당시 비율로 그대로 보인다.
-- 같은 담당자·같은 시작월에 여러 줄이 있으면 가장 나중에 저장한 줄을 쓴다(화면 계산).
-- 대표(관리자) 계정만 보고 추가할 수 있다. 회원(member)·대리 트레이너(delegate) 계정은 조회도 추가도 못 하고,
-- 누구도 고치거나 지울 수 없다. Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create table if not exists payroll_rates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  trainer_key text not null check (trainer_key = 'owner' or (trainer_key = lower(trainer_key) and trainer_key like '%_@_%')),
  rate_pct numeric not null check (rate_pct >= 0 and rate_pct <= 100),
  effective_month text not null check (effective_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), -- 'YYYY-MM' (한국 날짜 기준 그 달부터)
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_payroll_rates_owner on payroll_rates(owner_id, trainer_key, effective_month, created_at);

alter table payroll_rates enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'payroll_rates' and policyname = 'payroll_rates_owner_select') then
    create policy "payroll_rates_owner_select" on payroll_rates for select
      using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'payroll_rates' and policyname = 'payroll_rates_owner_insert') then
    create policy "payroll_rates_owner_insert" on payroll_rates for insert
      with check (owner_id = auth.uid() and created_by = auth.uid()
                  and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
end $$;
-- 추가(insert)와 조회(select)만 — 고치기(update)·지우기(delete) 권한은 아무에게도 주지 않는다.
revoke all on payroll_rates from anon, authenticated;
grant select, insert on payroll_rates to authenticated;
grant select on payroll_rates to service_role;

notify pgrst, 'reload schema';
