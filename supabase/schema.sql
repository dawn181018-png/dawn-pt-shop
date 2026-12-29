-- PT 회원관리 시스템 DB 스키마
-- Supabase 대시보드 > SQL Editor 에서 전체를 붙여넣고 Run 하세요.

create extension if not exists "pgcrypto";

-- ---------- customers ----------
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  name text not null,
  phone text,
  birthdate date,
  email text,
  memo text,
  is_dormant boolean not null default false,
  created_at timestamptz not null default now()
);

-- 이미 customers 테이블이 있는 기존 DB에서는 위 create table이 스킵되므로 컬럼을 추가한다. (idempotent)
alter table customers add column if not exists is_dormant boolean not null default false;

-- ---------- catalog_items (이용권 템플릿) ----------
create table if not exists catalog_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  name text not null,
  sessions int not null default 10,
  months int not null default 1,
  price numeric not null default 0,
  session_duration int not null default 50,
  created_at timestamptz not null default now()
);

-- ---------- products (고객이 실제 구매한 이용권) ----------
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  customer_id uuid not null references customers(id) on delete cascade,
  name text not null,
  type text not null check (type in ('session', 'period')),
  total_sessions int not null default 0,
  used_sessions int not null default 0,
  start_date date not null default current_date,
  end_date date,
  session_duration int not null default 50,
  list_price numeric not null default 0,
  price numeric not null default 0,
  paid_amount numeric not null default 0,
  payment_method text not null default 'card' check (payment_method in ('card', 'cash', 'transfer')),
  created_at timestamptz not null default now()
);

-- ---------- reservations (예약/출결) ----------
create table if not exists reservations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  customer_id uuid not null references customers(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  series_id uuid,
  date date not null,
  time text not null,
  duration int not null default 50,
  memo text,
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'noshow', 'cancelled')),
  created_at timestamptz not null default now()
);

-- ---------- payroll_settings (트레이너별 급여 설정, 1인 1행) ----------
create table if not exists payroll_settings (
  owner_id uuid primary key references auth.users(id) default auth.uid(),
  base_salary numeric not null default 300000,
  commission_rate numeric not null default 10,
  deduction_rate numeric not null default 3.3
);

-- ---------- renewal_forecasts (재등록/신규 예정 - 예상 매출 파이프라인) ----------
-- customer_id가 없으면(null) 아직 고객으로 등록되지 않은 신규 예정 고객이며, prospect_name에 이름을 직접 적어둔다.
create table if not exists renewal_forecasts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  customer_id uuid references customers(id) on delete cascade,
  prospect_name text,
  target_month text not null, -- 'YYYY-MM'
  expected_sessions int,
  expected_amount numeric not null default 0,
  note text,
  status text not null default 'pending' check (status in ('pending', 'done', 'missed')),
  actual_amount numeric,
  actual_product_id uuid references products(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 이미 renewal_forecasts 테이블이 있는 기존 DB에서는 위 create table이 스킵되므로,
-- customer_id를 nullable로 바꾸고 prospect_name 컬럼을 추가한다. 재실행해도 안전하다(idempotent).
alter table renewal_forecasts alter column customer_id drop not null;
alter table renewal_forecasts add column if not exists prospect_name text;

-- 이미 reservations 테이블이 있는 기존 DB에서는 위 create table이 스킵되므로, 고객/상품과 연결되지 않는
-- "기타 일정"(개인 미팅, 외부 일정 등)을 지원하기 위해 type 컬럼을 추가하고 customer_id를 nullable로 바꾼다.
-- 재실행해도 안전하다(idempotent).
alter table reservations add column if not exists type text not null default 'pt' check (type in ('pt', 'misc'));
alter table reservations alter column customer_id drop not null;

-- ---------- 인덱스 ----------
create index if not exists idx_customers_owner on customers(owner_id);
create index if not exists idx_catalog_items_owner on catalog_items(owner_id);
create index if not exists idx_products_owner on products(owner_id);
create index if not exists idx_products_customer on products(customer_id);
create index if not exists idx_reservations_owner on reservations(owner_id);
create index if not exists idx_reservations_customer on reservations(customer_id);
create index if not exists idx_reservations_product on reservations(product_id);
create index if not exists idx_reservations_date on reservations(date);
create index if not exists idx_renewal_forecasts_owner on renewal_forecasts(owner_id);
create index if not exists idx_renewal_forecasts_customer on renewal_forecasts(customer_id);
create index if not exists idx_renewal_forecasts_month on renewal_forecasts(target_month);

-- ---------- RLS 활성화 ----------
alter table customers enable row level security;
alter table catalog_items enable row level security;
alter table products enable row level security;
alter table reservations enable row level security;
alter table payroll_settings enable row level security;
alter table renewal_forecasts enable row level security;

-- ---------- RLS 정책: 본인(owner_id) 데이터만 CRUD 가능 ----------
drop policy if exists "customers_owner_all" on customers;
create policy "customers_owner_all" on customers
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "catalog_items_owner_all" on catalog_items;
create policy "catalog_items_owner_all" on catalog_items
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "products_owner_all" on products;
create policy "products_owner_all" on products
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "reservations_owner_all" on reservations;
create policy "reservations_owner_all" on reservations
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "payroll_settings_owner_all" on payroll_settings;
create policy "payroll_settings_owner_all" on payroll_settings
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "renewal_forecasts_owner_all" on renewal_forecasts;
create policy "renewal_forecasts_owner_all" on renewal_forecasts
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------- 테이블 권한(GRANT) ----------
-- SQL Editor로 직접 만든 테이블은 대시보드 UI로 만들 때와 달리 anon/authenticated 역할에
-- 기본 권한이 자동으로 부여되지 않는다. RLS는 GRANT가 있어야 평가되므로 반드시 필요하다.
-- 이 앱은 로그인한 사용자만 사용하므로 authenticated 역할에만 부여한다.
grant usage on schema public to authenticated;
grant select, insert, update on public.customers to authenticated;
-- 고객은 앱 계정으로 완전 삭제할 수 없다(2026-10-13) — 지우면 이용권·예약까지 함께 사라지므로 "보관"만 쓴다.
revoke delete on public.customers from anon, authenticated;
grant select, insert, update, delete on public.catalog_items to authenticated;
grant select, insert, update on public.products to authenticated;
-- 이용권은 앱 계정으로 완전 삭제할 수 없다(2026-10-13) — 지울 땐 판매내역의 "삭제(복구 가능)" = delete_product 함수만 쓴다.
revoke delete on public.products from anon, authenticated;
grant select, insert, update, delete on public.reservations to authenticated;
grant select, insert, update, delete on public.payroll_settings to authenticated;
grant select, insert, update, delete on public.renewal_forecasts to authenticated;

-- ---------- 세션 사용횟수 원자적 증감 ----------
-- 클라이언트에서 "현재값 읽기 -> +1/-1 계산 -> 저장" 방식은, 같은 상품의 예약 여러 건을
-- 짧은 시간 안에 연달아 완료 처리하면 경쟁 상태(race condition)로 차감이 누락될 수 있다.
-- DB에서 한 번의 UPDATE로 원자적으로 증감시켜 이 문제를 없앤다.
create or replace function adjust_used_sessions(p_product_id uuid, p_delta int)
returns setof products
language sql
as $$
  update products
  set used_sessions = greatest(0, least(total_sessions, used_sessions + p_delta))
  where id = p_product_id
  returning *;
$$;

grant execute on function adjust_used_sessions(uuid, int) to authenticated;

-- ---------- 출석 서명 (signature) ----------
-- 예약을 "출석(완료)" 처리할 때 받는 터치 서명 이미지를 저장할 컬럼과 Storage 버킷.
-- 기존 테이블/데이터는 전혀 건드리지 않는다: nullable 컬럼 추가(no default)만 하므로
-- 기존 행은 signature_url = NULL이 되고, 그 외에는 아무 영향이 없다. 재실행해도 안전하다(idempotent).
alter table reservations add column if not exists signature_url text;

-- 서명 이미지 버킷 (private). URL이 아니라 스토리지 경로를 signature_url에 저장하고,
-- 조회 시점마다 signed URL을 새로 발급한다.
insert into storage.buckets (id, name, public)
values ('signatures', 'signatures', false)
on conflict (id) do nothing;

-- 트레이너(owner)별 폴더(첫 경로 세그먼트 = auth.uid())에만 접근 가능하도록 제한.
-- drop policy if exists + create policy 조합은 "이 정책들"에 대해서만 이미 존재하면 재생성하는
-- 것으로, signatures 버킷 전용 정책만 다루며 다른 테이블/버킷의 기존 정책은 건드리지 않는다.
drop policy if exists "signatures_owner_select" on storage.objects;
create policy "signatures_owner_select" on storage.objects for select to authenticated
  using (bucket_id = 'signatures' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "signatures_owner_insert" on storage.objects;
create policy "signatures_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'signatures' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "signatures_owner_update" on storage.objects;
create policy "signatures_owner_update" on storage.objects for update to authenticated
  using (bucket_id = 'signatures' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "signatures_owner_delete" on storage.objects;
create policy "signatures_owner_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'signatures' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- 운동일지 (workout note) ----------
-- 출석(완료) 서명 직전에 남기는 "오늘 운동 내용" 메모. 기존 테이블/데이터는 전혀 건드리지 않는다:
-- nullable 컬럼 추가(no default)만 하므로 기존 행은 workout_note = NULL이 되고, 그 외에는 아무 영향이 없다.
-- 재실행해도 안전하다(idempotent).
alter table reservations add column if not exists workout_note text;

-- ---------- customers.gender (상품판매 화면의 신규 고객 등록 폼용) ----------
-- nullable 컬럼 추가만 하므로 기존 행은 gender = NULL이 되고 그 외에는 아무 영향이 없다. 재실행해도 안전하다(idempotent).
alter table customers add column if not exists gender text check (gender in ('male', 'female'));

-- ---------- 상품판매 계약서 서명 (contract_signatures) ----------
-- "상품판매" 화면에서 PT 상품을 신규/재등록 판매하며 함께 받는 계약서 서명 1건당 1행.
-- 새 테이블만 추가하며 기존 테이블(customers/products/reservations)은 전혀 건드리지 않는다.
create table if not exists contract_signatures (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  customer_id uuid not null references customers(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  is_new_customer boolean not null default false,
  signature_url text not null,
  contract_version text not null default 'v1',
  signed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_contract_signatures_owner on contract_signatures(owner_id);
create index if not exists idx_contract_signatures_customer on contract_signatures(customer_id);
create index if not exists idx_contract_signatures_product on contract_signatures(product_id);

alter table contract_signatures enable row level security;

drop policy if exists "contract_signatures_owner_all" on contract_signatures;
create policy "contract_signatures_owner_all" on contract_signatures
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

grant select, insert, update, delete on public.contract_signatures to authenticated;

-- ---------- catalog_items 카테고리 (이용권 관리 화면 카테고리 탭용) ----------
-- 기존 테이블/데이터는 전혀 건드리지 않는다: not null default 컬럼 추가라 기존 행도 즉시
-- 'daily_pt' / 'month'로 백필되고, 그 외에는 아무 영향이 없다. 재실행해도 안전하다(idempotent).
alter table catalog_items add column if not exists category text not null default 'daily_pt'
  check (category in ('daily_pt', 'premium', 'membership', 'locker'));
alter table catalog_items add column if not exists period_unit text not null default 'month'
  check (period_unit in ('month', 'day'));

-- 데이터 마이그레이션: 기존 "PT n회" 이용권은 위 컬럼 추가 시 이미 기본값 'daily_pt'로 채워지므로
-- 그대로 두고, "Premium Conditioning" 이용권만 'premium'으로 재분류한다.
-- ※ 이미 운영 DB에 한 번 적용된 일회성 데이터 변경이다. 이 파일을 처음부터 다시 실행하면 그사이 손으로 바꾼
--   카테고리를 다시 덮어쓸 수 있으므로 주석으로 막아 둔다(새 DB를 처음 만들 때만 필요하면 주석을 풀어 실행).
-- update catalog_items set category = 'premium' where name ilike 'premium%' and category = 'daily_pt';

-- ---------- 회원용 마이페이지 (customers <-> auth.users 연결) ----------
-- 회원이 매직링크(OTP)로 로그인했을 때, 어떤 auth 계정이 어떤 customers 행 본인인지 연결하는 컬럼.
-- nullable 컬럼 추가(no default)만 하므로 기존 행은 auth_user_id = NULL이 되고, 그 외에는 아무 영향이
-- 없다. 재실행해도 안전하다(idempotent). 트레이너 계정은 이 컬럼과 무관하다(항상 NULL).
alter table customers add column if not exists auth_user_id uuid references auth.users(id);

-- 한 auth 계정이 여러 customers 행에 동시에 연결되는 것을 방지 (NULL은 여러 개 허용되므로 기존 행엔 영향 없음).
create unique index if not exists idx_customers_auth_user_id on customers(auth_user_id) where auth_user_id is not null;

-- 회원 본인 데이터 조회용 RLS: 기존 "owner_id = auth.uid()" 정책(트레이너용)은 그대로 두고,
-- customers.auth_user_id로 본인이 연결된 회원 계정에 한해 SELECT만 추가로 허용한다.
-- 같은 테이블에 여러 permissive 정책이 있으면 OR로 결합되므로 트레이너용 정책과 서로 간섭하지 않고,
-- insert/update/delete는 이 정책들에 없으므로 회원 계정은 읽기만 가능하다.
-- ※ 2026-09-29부터 이 3개 정책은 사용하지 않는다 — 파일 맨 아래 "회원 계정의 직접 조회 권한 제거"에서
--   다시 삭제된다(트레이너 메모 노출 차단). 마이페이지는 서버에서 필요한 컬럼만 읽는다.
drop policy if exists "customers_member_select_own" on customers;
create policy "customers_member_select_own" on customers
  for select to authenticated
  using (auth_user_id = auth.uid());

drop policy if exists "products_member_select_own" on products;
create policy "products_member_select_own" on products
  for select to authenticated
  using (exists (
    select 1 from customers c where c.id = products.customer_id and c.auth_user_id = auth.uid()
  ));

drop policy if exists "reservations_member_select_own" on reservations;
create policy "reservations_member_select_own" on reservations
  for select to authenticated
  using (exists (
    select 1 from customers c where c.id = reservations.customer_id and c.auth_user_id = auth.uid()
  ));

-- ---------- service_role(관리자 클라이언트, createAdminClient) 테이블 권한 ----------
-- service_role은 RLS는 우회하지만, 테이블 단위 권한(GRANT)은 RLS와 별개라 이것도 명시적으로
-- 필요하다. authenticated에게 준 것과 동일한 권한을 service_role에도 부여한다. 이미 있어도
-- GRANT는 재실행해도 안전하다(에러 없이 그대로 재적용됨).
grant usage on schema public to service_role;
grant select, insert, update, delete on public.customers to service_role;
grant select, insert, update, delete on public.catalog_items to service_role;
grant select, insert, update, delete on public.products to service_role;
grant select, insert, update, delete on public.reservations to service_role;
grant select, insert, update, delete on public.payroll_settings to service_role;
grant select, insert, update, delete on public.renewal_forecasts to service_role;
grant select, insert, update, delete on public.contract_signatures to service_role;
grant execute on function adjust_used_sessions(uuid, int) to service_role;

-- ---------- 이용권 양도(pass_transfers) ----------
-- 한 이용권의 잔여 횟수를 여러 고객에게 나눠서 넘기는 기능의 이력 테이블.
-- source_product_id/recipient_product_id로 "이 이용권에서 양도된 내역"과
-- "이 이용권이 양도로 받은 것"을 둘 다 조회할 수 있어 products 테이블 자체는 건드리지 않는다.
create table if not exists pass_transfers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  source_product_id uuid not null references products(id) on delete cascade,
  source_customer_id uuid not null references customers(id) on delete cascade,
  recipient_customer_id uuid not null references customers(id) on delete cascade,
  recipient_product_id uuid not null references products(id) on delete cascade,
  sessions_transferred int not null check (sessions_transferred > 0),
  amount numeric not null default 0,
  payment_method text not null default 'card' check (payment_method in ('card', 'cash', 'transfer')),
  created_at timestamptz not null default now()
);
alter table pass_transfers enable row level security;
drop policy if exists "pass_transfers_owner_all" on pass_transfers;
create policy "pass_transfers_owner_all" on pass_transfers
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on pass_transfers to authenticated;
grant select, insert, update, delete on pass_transfers to service_role;

-- 원본 이용권의 잔여 횟수 검증, 수령인별 고객/이용권 생성, 이력 기록, 원본 차감을
-- 하나의 트랜잭션으로 처리한다(중간에 실패하면 전부 롤백). p_recipients는
-- [{customer_id, new_customer_name, new_customer_phone, sessions, amount, payment_method}, ...] 배열.
create or replace function transfer_pass(p_source_product_id uuid, p_recipients jsonb)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_product products%rowtype;
  v_remaining int;
  v_total_requested int := 0;
  v_recipient jsonb;
  v_customer_id uuid;
  v_new_product products%rowtype;
  v_results jsonb := '[]'::jsonb;
begin
  select * into v_product from products
    where id = p_source_product_id and owner_id = v_owner
    for update;
  if not found then raise exception '이용권을 찾을 수 없습니다'; end if;
  if v_product.type <> 'session' then raise exception '횟수제 이용권만 양도할 수 있습니다'; end if;

  v_remaining := v_product.total_sessions - v_product.used_sessions;
  select coalesce(sum((r->>'sessions')::int), 0) into v_total_requested
    from jsonb_array_elements(p_recipients) r;

  if v_total_requested <= 0 then raise exception '양도할 횟수를 입력해주세요'; end if;
  if v_total_requested > v_remaining then
    raise exception '배분한 횟수(%)가 잔여 횟수(%)를 초과합니다', v_total_requested, v_remaining;
  end if;

  for v_recipient in select * from jsonb_array_elements(p_recipients) loop
    if (v_recipient->>'sessions')::int <= 0 then raise exception '양도 횟수는 1 이상이어야 합니다'; end if;

    if (v_recipient->>'customer_id') is not null then
      v_customer_id := (v_recipient->>'customer_id')::uuid;
      perform 1 from customers where id = v_customer_id and owner_id = v_owner;
      if not found then raise exception '수령인 고객을 찾을 수 없습니다'; end if;
    else
      insert into customers (owner_id, name, phone)
        values (v_owner, v_recipient->>'new_customer_name', v_recipient->>'new_customer_phone')
        returning id into v_customer_id;
    end if;

    insert into products (owner_id, customer_id, name, type, total_sessions, used_sessions,
      start_date, end_date, session_duration, list_price, price, paid_amount, payment_method)
    values (v_owner, v_customer_id, v_product.name, 'session', (v_recipient->>'sessions')::int, 0,
      current_date, null, v_product.session_duration,
      coalesce((v_recipient->>'amount')::numeric, 0), coalesce((v_recipient->>'amount')::numeric, 0),
      coalesce((v_recipient->>'amount')::numeric, 0), coalesce(v_recipient->>'payment_method', 'card'))
    returning * into v_new_product;

    insert into pass_transfers (owner_id, source_product_id, source_customer_id, recipient_customer_id,
      recipient_product_id, sessions_transferred, amount, payment_method)
    values (v_owner, p_source_product_id, v_product.customer_id, v_customer_id, v_new_product.id,
      (v_recipient->>'sessions')::int, coalesce((v_recipient->>'amount')::numeric, 0), coalesce(v_recipient->>'payment_method', 'card'));

    v_results := v_results || jsonb_build_object('product', to_jsonb(v_new_product), 'customerId', v_customer_id);
  end loop;

  update products set used_sessions = used_sessions + v_total_requested where id = p_source_product_id;

  return jsonb_build_object('recipients', v_results, 'totalTransferred', v_total_requested);
end;
$$;
grant execute on function transfer_pass(uuid, jsonb) to authenticated;
grant execute on function transfer_pass(uuid, jsonb) to service_role;

-- ---------- 예약 상태 변경/삭제 + 세션 차감을 한 번에 (원자적 처리) ----------
-- (2026-09-29 운영 DB에 SQL Editor로 적용됨)
-- 예전엔 "예약 상태 저장"과 "세션 차감(adjust_used_sessions)"을 앱이 두 번 따로 요청해서, 통신이 중간에
-- 끊기면 예약만 완료되고 차감은 빠지는 반쪽 저장이 생길 수 있었다. 두 작업을 한 트랜잭션으로 묶어
-- 둘 다 되거나 둘 다 안 되게 한다. 차감 규칙은 앱과 동일하다: 완료/노쇼로 "새로" 바뀌면 +1, 완료/노쇼에서
-- 다른 상태로 바뀌면 -1, 사용횟수는 0~총횟수 범위로 제한, 횟수권(session)만 차감.
-- for update로 예약 행을 잠가, 같은 예약을 동시에 두 번 처리해도(더블탭/여러 기기) 중복 차감되지 않는다.
-- 새 함수만 추가하며 기존 테이블/데이터는 건드리지 않는다. 재실행해도 안전하다(create or replace).
-- 앱은 이 함수가 없으면(PGRST202) 예전 방식(두 번 요청)으로 자동으로 되돌아간다.
create or replace function set_reservation_status(
  p_reservation_id uuid, p_status text, p_product_id uuid, p_extra jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_res reservations%rowtype;
  v_delta int := 0;
  v_product products%rowtype;
  v_has_product boolean := false;
begin
  select * into v_res from reservations
    where id = p_reservation_id and owner_id = v_owner
    for update;
  if not found then raise exception '예약을 찾을 수 없습니다'; end if;

  if p_status in ('done', 'noshow') and v_res.status not in ('done', 'noshow') then v_delta := 1;
  elsif v_res.status in ('done', 'noshow') and p_status not in ('done', 'noshow') then v_delta := -1;
  end if;

  update reservations set
    status = p_status,
    product_id = p_product_id,
    signature_url = case when p_extra ? 'signature_url' then p_extra->>'signature_url' else signature_url end,
    workout_note = case when p_extra ? 'workout_note' then p_extra->>'workout_note' else workout_note end
  where id = p_reservation_id
  returning * into v_res;

  if v_delta <> 0 and p_product_id is not null then
    update products
      set used_sessions = greatest(0, least(total_sessions, used_sessions + v_delta))
      where id = p_product_id and owner_id = v_owner and type = 'session'
      returning * into v_product;
    v_has_product := found;
  end if;

  return jsonb_build_object(
    'reservation', to_jsonb(v_res),
    'product', case when v_has_product then to_jsonb(v_product) else null end
  );
end;
$$;
grant execute on function set_reservation_status(uuid, text, uuid, jsonb) to authenticated;
grant execute on function set_reservation_status(uuid, text, uuid, jsonb) to service_role;

create or replace function delete_reservation(p_reservation_id uuid)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_res reservations%rowtype;
  v_product products%rowtype;
  v_has_product boolean := false;
begin
  select * into v_res from reservations
    where id = p_reservation_id and owner_id = v_owner
    for update;
  if not found then raise exception '예약을 찾을 수 없습니다'; end if;

  delete from reservations where id = p_reservation_id;

  if v_res.status in ('done', 'noshow') and v_res.product_id is not null then
    update products
      set used_sessions = greatest(0, least(total_sessions, used_sessions - 1))
      where id = v_res.product_id and owner_id = v_owner and type = 'session'
      returning * into v_product;
    v_has_product := found;
  end if;

  return jsonb_build_object('product', case when v_has_product then to_jsonb(v_product) else null end);
end;
$$;
grant execute on function delete_reservation(uuid) to authenticated;
grant execute on function delete_reservation(uuid) to service_role;

-- ---------- 회원 계정의 직접 조회 권한 제거 (트레이너 메모 노출 차단) ----------
-- (2026-09-29 운영 DB에 SQL Editor로 적용됨)
-- 위쪽 "회원용 마이페이지" 섹션에서 만든 *_member_select_own 정책은 회원이 앱을 거치지 않고 API로
-- customers.memo / reservations.memo 같은 트레이너 전용 컬럼까지 읽을 수 있게 했다. 마이페이지는 이제
-- 서버(service_role)에서 로그인한 본인 데이터의 필요한 컬럼만 골라 읽으므로 이 정책들이 필요 없다.
-- 파일 전체를 처음부터 다시 실행해도 최종 상태가 같도록, 위에서 만든 정책을 여기서 제거한다.
-- 트레이너용 *_owner_all 정책과 데이터는 건드리지 않는다.
drop policy if exists "customers_member_select_own" on customers;
drop policy if exists "products_member_select_own" on products;
drop policy if exists "reservations_member_select_own" on reservations;

-- ---------- 매출 계획 상태 관리: 실패 / 다음달로 미루기(연기) ----------
-- 예상했던 재등록이 불발되면 항목을 지우지 않고 status로 남긴다: 'missed' = 실패(기존 값 재사용),
-- 'postponed' = 다음달로 연기(새로 허용). '달성'은 앱이 실제 등록금액으로 자동 판정하므로 저장하지 않는다.
-- 기존 행은 전부 'pending'이라 제약조건을 바꿔도 영향이 없고, carried_from_id는 nullable 컬럼 추가라
-- 기존 행은 NULL로 남는다. 이용권/예약/결제 테이블은 전혀 건드리지 않는다. 재실행해도 안전하다.
-- status 체크 제약조건은 이름이 환경마다 다를 수 있어, status를 검사하는 체크 제약조건을 찾아 교체한다.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.renewal_forecasts'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table renewal_forecasts drop constraint %I', c.conname);
  end loop;
end $$;
alter table renewal_forecasts add constraint renewal_forecasts_status_check
  check (status in ('pending', 'done', 'missed', 'postponed'));

-- 다음달로 미뤄서 새로 만들어진 항목이 "어느 항목에서 이월됐는지" 가리킨다(원본이 지워지면 NULL).
alter table renewal_forecasts add column if not exists carried_from_id uuid references renewal_forecasts(id) on delete set null;

-- 다음달로 미루기: 같은 고객/예상세션/예상금액/메모로 다음달 'pending' 항목을 만들고 원본은 'postponed'로
-- 바꾸는 것을 한 트랜잭션으로 처리한다(중간에 끊겨도 반쪽 저장이 없음). 다음달에 이미 그 고객의 계획이
-- 있으면 덮어쓰거나 중복 생성하지 않고 에러로 알린다.
create or replace function postpone_forecast(p_forecast_id uuid)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_f renewal_forecasts%rowtype;
  v_next text;
  v_new renewal_forecasts%rowtype;
begin
  select * into v_f from renewal_forecasts
    where id = p_forecast_id and owner_id = v_owner
    for update;
  if not found then raise exception '매출 계획 항목을 찾을 수 없습니다'; end if;
  if v_f.status <> 'pending' then raise exception '대기중인 항목만 다음달로 미룰 수 있습니다'; end if;

  v_next := to_char(to_date(v_f.target_month || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM');
  if v_f.customer_id is not null and exists (
    select 1 from renewal_forecasts
      where owner_id = v_owner and customer_id = v_f.customer_id and target_month = v_next
  ) then
    raise exception '다음달에 이미 이 고객의 계획이 있어요. 다음달 화면에서 수정해주세요';
  end if;

  insert into renewal_forecasts (owner_id, customer_id, prospect_name, target_month, expected_sessions,
    expected_amount, note, status, carried_from_id)
  values (v_owner, v_f.customer_id, v_f.prospect_name, v_next, v_f.expected_sessions,
    v_f.expected_amount, v_f.note, 'pending', v_f.id)
  returning * into v_new;

  update renewal_forecasts set status = 'postponed' where id = v_f.id returning * into v_f;

  return jsonb_build_object('original', to_jsonb(v_f), 'created', to_jsonb(v_new));
end;
$$;
grant execute on function postpone_forecast(uuid) to authenticated;
grant execute on function postpone_forecast(uuid) to service_role;

-- ---------- 고객 링크 서명: 서명 대기 판매(pending_sales) ----------
-- 상품판매에서 "링크 복사"를 누르면 이용권을 바로 만들지 않고 여기에 "서명 대기"로 저장한 뒤, 고객이 링크
-- (/sign/<token>)에서 서명하는 순간 confirm_pending_sale이 고객/이용권/계약서 서명 기록을 한 번에 만든다.
-- 그 전까지는 products에 아무것도 없으므로 횟수/매출/통계/매출계획 어디에도 잡히지 않는다.
-- 새 테이블만 추가하며 기존 테이블/데이터는 건드리지 않는다. 재실행해도 안전하다.
create table if not exists pending_sales (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  customer_id uuid references customers(id) on delete cascade, -- 기존 고객 재등록이면 연결
  new_customer jsonb,            -- 신규 고객이면 {name, gender, phone, birthdate} (고객 행은 서명 시점에 생성)
  product jsonb not null,        -- 판매 입력값 스냅샷 {name, type, totalSessions, startDate, endDate, sessionDuration, listPrice, price, paidAmount, paymentMethod}
  contract_version text not null default 'v1',
  -- 링크 토큰: gen_random_uuid() 두 개(각 122비트 랜덤)를 이은 64자 16진수 — 추측 불가능
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  expires_at timestamptz not null default now() + interval '7 days',
  status text not null default 'pending' check (status in ('pending', 'signed', 'cancelled')),
  signed_at timestamptz,
  result_customer_id uuid references customers(id) on delete set null,
  result_product_id uuid references products(id) on delete set null,
  signature_url text,
  created_at timestamptz not null default now(),
  check (customer_id is not null or new_customer is not null)
);
create index if not exists idx_pending_sales_owner on pending_sales(owner_id);
create index if not exists idx_pending_sales_customer on pending_sales(customer_id);

-- 트레이너 본인 것만 조회/생성/수정 가능. anon(로그인 안 한 고객)에게는 어떤 권한도 주지 않는다 —
-- 고객 링크 화면은 서버(service_role)가 토큰을 검증한 뒤 그 한 건만 골라 읽는다.
alter table pending_sales enable row level security;
drop policy if exists "pending_sales_owner_all" on pending_sales;
create policy "pending_sales_owner_all" on pending_sales
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on pending_sales to authenticated;
grant select, insert, update, delete on pending_sales to service_role;

-- 서명 전 금액/횟수 수정 또는 만료된 링크 재발급: 새 토큰 + 새 만료일로 바꿔 옛 링크를 즉시 무효화한다.
-- (p_product를 주면 판매 입력값도 함께 교체) 대기 상태일 때만 가능하다.
create or replace function reissue_pending_sale(p_id uuid, p_product jsonb default null)
returns pending_sales
language plpgsql
security invoker
as $$
declare
  v_row pending_sales%rowtype;
begin
  update pending_sales set
    token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    expires_at = now() + interval '7 days',
    product = coalesce(p_product, product)
  where id = p_id and owner_id = auth.uid() and status = 'pending'
  returning * into v_row;
  if not found then raise exception '서명 대기 중인 건이 아니에요(이미 서명됐거나 취소됨)'; end if;
  return v_row;
end;
$$;
grant execute on function reissue_pending_sale(uuid, jsonb) to authenticated;
grant execute on function reissue_pending_sale(uuid, jsonb) to service_role;

-- 고객 서명 확정: 토큰 검증(대기 상태 + 만료 전) → (신규면) 고객 생성 → 이용권 생성 → 계약서 서명 기록 →
-- 서명완료 표시를 한 트랜잭션으로 처리한다. 하나라도 실패하면 전부 롤백되어 반쪽 저장이 없다.
-- for update로 행을 잠가, 같은 링크로 동시에 두 번 서명하거나 서명과 취소가 겹쳐도 한쪽만 인정된다.
-- 로그인 없는 고객 요청을 받는 서버(service_role)만 호출할 수 있다 — anon/authenticated 실행 권한은 회수한다.
create or replace function confirm_pending_sale(p_token text, p_signature_url text)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_ps pending_sales%rowtype;
  v_customer_id uuid;
  v_product products%rowtype;
  v_p jsonb;
begin
  select * into v_ps from pending_sales where token = p_token for update;
  if not found then raise exception 'invalid_token'; end if;
  if v_ps.status <> 'pending' then raise exception 'not_pending'; end if;
  if v_ps.expires_at < now() then raise exception 'expired'; end if;

  if v_ps.customer_id is not null then
    -- 다른 트레이너의 고객 id가 섞여 들어와도 그 고객에게 이용권이 생기지 않도록 소유자를 다시 확인한다.
    perform 1 from customers where id = v_ps.customer_id and owner_id = v_ps.owner_id;
    if not found then raise exception 'invalid_customer'; end if;
    v_customer_id := v_ps.customer_id;
  else
    insert into customers (owner_id, name, gender, phone, birthdate)
    values (
      v_ps.owner_id,
      v_ps.new_customer->>'name',
      nullif(v_ps.new_customer->>'gender', ''),
      v_ps.new_customer->>'phone',
      nullif(v_ps.new_customer->>'birthdate', '')::date
    )
    returning id into v_customer_id;
  end if;

  v_p := v_ps.product;
  insert into products (owner_id, customer_id, name, type, total_sessions, used_sessions, start_date, end_date,
    session_duration, list_price, price, paid_amount, payment_method)
  values (
    v_ps.owner_id, v_customer_id, v_p->>'name', v_p->>'type',
    coalesce((v_p->>'totalSessions')::int, 0), 0,
    coalesce(nullif(v_p->>'startDate', '')::date, current_date),
    nullif(v_p->>'endDate', '')::date,
    coalesce((v_p->>'sessionDuration')::int, 50),
    coalesce((v_p->>'listPrice')::numeric, 0),
    coalesce((v_p->>'price')::numeric, 0),
    coalesce((v_p->>'paidAmount')::numeric, 0),
    coalesce(v_p->>'paymentMethod', 'card')
  )
  returning * into v_product;

  insert into contract_signatures (owner_id, customer_id, product_id, is_new_customer, signature_url, contract_version, signed_at)
  values (v_ps.owner_id, v_customer_id, v_product.id, v_ps.customer_id is null, p_signature_url, v_ps.contract_version, now());

  update pending_sales set
    status = 'signed', signed_at = now(), signature_url = p_signature_url,
    result_customer_id = v_customer_id, result_product_id = v_product.id
  where id = v_ps.id;

  return jsonb_build_object('customerId', v_customer_id, 'productId', v_product.id, 'signedAt', now());
end;
$$;
revoke execute on function confirm_pending_sale(text, text) from public, anon, authenticated;
grant execute on function confirm_pending_sale(text, text) to service_role;

-- ---------- 대리 레슨 권한 (lesson_delegations) ----------
-- 다른 트레이너가 지정된 고객의 레슨만 대신 진행할 수 있게 하는 기능. 대리 트레이너 계정(app_metadata.role =
-- 'delegate')에게는 어떤 테이블도 직접 열지 않는다 — 기존 owner_id = auth.uid() 정책만 있으므로 직접 조회하면
-- 빈 결과다. 대신 아래 proxy_* 함수(security definer)만 쓸 수 있고, 함수마다 "이 계정에 연결된 + 해제되지 않은 +
-- 오늘(한국 날짜)이 기간 안인 + 그 고객이 지정 대상인" 지정이 있는지 매번 확인한다. 해제/기간 종료 즉시 막힌다.
-- 새 테이블/컬럼/함수만 추가하며 기존 데이터와 기존 함수는 건드리지 않는다. 재실행해도 안전하다.
create table if not exists lesson_delegations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  delegate_name text not null,
  delegate_email text not null,
  customer_ids uuid[] not null check (cardinality(customer_ids) > 0),
  starts_on date not null,
  ends_on date not null,
  revoked_at timestamptz,
  delegate_user_id uuid references auth.users(id), -- "로그인 링크 복사" 시 서버가 대리 계정과 연결
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists idx_lesson_delegations_owner on lesson_delegations(owner_id);
create index if not exists idx_lesson_delegations_delegate on lesson_delegations(delegate_user_id);

alter table lesson_delegations enable row level security;
drop policy if exists "lesson_delegations_owner_all" on lesson_delegations;
create policy "lesson_delegations_owner_all" on lesson_delegations
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on lesson_delegations to authenticated;
grant select, insert, update, delete on lesson_delegations to service_role;

-- 대리로 진행한 예약/완료 기록: 어느 지정(누가)으로 처리했는지. 기존 행은 NULL로 남는다(nullable 컬럼 추가만).
alter table reservations add column if not exists delegation_id uuid references lesson_delegations(id) on delete set null;
alter table reservations add column if not exists delegate_name text;

create or replace function kst_today() returns date
language sql stable
as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- 현재 로그인한 대리 트레이너가 "지금" 이 고객을 맡고 있는 유효한 지정 1건(없으면 모든 필드가 NULL).
create or replace function proxy_delegation_for(p_customer_id uuid) returns lesson_delegations
language sql stable security definer set search_path = public
as $$
  select * from lesson_delegations
  where delegate_user_id = auth.uid() and revoked_at is null
    and kst_today() between starts_on and ends_on
    and p_customer_id = any(customer_ids)
  order by created_at desc
  limit 1
$$;

-- 대리 화면 데이터: 지정 고객(이름, 가린 연락처), 그 고객들의 이용권 잔여(금액 없음), 예약/운동일지, 그리고
-- 빈 시간 확인용 "다른 예약"(날짜/시간/길이만 — 이름/고객 정보 없음). 유효한 지정이 없으면 고객/예약은 비어 있다.
create or replace function proxy_context() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_customer_ids uuid[];
  v_owner_ids uuid[];
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select coalesce(array_agg(distinct c), '{}'), coalesce(array_agg(distinct d.owner_id), '{}')
    into v_customer_ids, v_owner_ids
  from lesson_delegations d, unnest(d.customer_ids) c
  where d.delegate_user_id = v_uid and d.revoked_at is null and kst_today() between d.starts_on and d.ends_on;

  return jsonb_build_object(
    'today', kst_today(),
    'delegations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', d.delegate_name, 'startsOn', d.starts_on, 'endsOn', d.ends_on,
        'active', d.revoked_at is null and kst_today() between d.starts_on and d.ends_on,
        'revoked', d.revoked_at is not null
      ) order by d.starts_on), '[]'::jsonb)
      from lesson_delegations d where d.delegate_user_id = v_uid
    ),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'phoneMasked', case
          when coalesce(c.phone, '') = '' then null
          when c.phone ~ '^[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}$' then split_part(c.phone, '-', 1) || '-****-' || split_part(c.phone, '-', 3)
          else left(c.phone, 3) || '****'
        end
      ) order by c.name), '[]'::jsonb)
      from customers c where c.id = any(v_customer_ids)
    ),
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'customerId', p.customer_id, 'name', p.name, 'type', p.type,
        'totalSessions', p.total_sessions, 'usedSessions', p.used_sessions,
        'startDate', p.start_date, 'endDate', p.end_date, 'createdAt', p.created_at
      ) order by p.created_at), '[]'::jsonb)
      from products p where p.customer_id = any(v_customer_ids)
    ),
    'reservations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'customerId', r.customer_id, 'productId', r.product_id, 'seriesId', r.series_id,
        'date', r.date, 'time', r.time, 'duration', r.duration, 'status', r.status,
        'workoutNote', r.workout_note, 'signed', r.signature_url is not null, 'delegateName', r.delegate_name
      ) order by r.date, r.time), '[]'::jsonb)
      from reservations r where r.type = 'pt' and r.customer_id = any(v_customer_ids)
    ),
    'busy', (
      select coalesce(jsonb_agg(jsonb_build_object('date', r.date, 'time', r.time, 'duration', r.duration) order by r.date, r.time), '[]'::jsonb)
      from reservations r
      where r.owner_id = any(v_owner_ids) and r.status <> 'cancelled'
        and not coalesce(r.type = 'pt' and r.customer_id = any(v_customer_ids), false)
        and r.date between kst_today() - 14 and kst_today() + 120
    )
  );
end;
$$;

-- 예약 등록: 지정 고객 + 그 고객의 소진되지 않은 이용권 + 대리 기간 안의 날짜만 허용(관리자 화면과 같은 규칙:
-- 소진된 이용권으로는 예약 불가). 여러 날짜면 같은 반복 묶음(series_id)으로 만든다.
create or replace function proxy_add_reservations(
  p_customer_id uuid, p_product_id uuid, p_dates date[], p_time text, p_duration int
) returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_d lesson_delegations%rowtype;
  v_p products%rowtype;
  v_series uuid;
  v_date date;
  v_count int := 0;
begin
  v_d := proxy_delegation_for(p_customer_id);
  if v_d.id is null then raise exception 'not_delegated'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_dates is null or cardinality(p_dates) < 1 or cardinality(p_dates) > 26 then raise exception '예약 날짜가 올바르지 않아요'; end if;

  select * into v_p from products where id = p_product_id and customer_id = p_customer_id and owner_id = v_d.owner_id;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  if (v_p.type = 'session' and v_p.total_sessions - v_p.used_sessions <= 0)
     or (v_p.type = 'period' and v_p.end_date is not null and v_p.end_date < kst_today()) then
    raise exception '소진된 이용권으로는 예약할 수 없어요';
  end if;

  if cardinality(p_dates) > 1 then v_series := gen_random_uuid(); end if;
  foreach v_date in array p_dates loop
    if v_date < v_d.starts_on or v_date > v_d.ends_on then raise exception '대리 기간 밖의 날짜는 예약할 수 없어요'; end if;
    insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type, delegation_id, delegate_name)
    values (v_d.owner_id, p_customer_id, p_product_id, v_series, v_date, p_time, p_duration, '', 'scheduled', 'pt', v_d.id, v_d.delegate_name);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- 상태 변경(완료/노쇼/취소/예약됨) + 세션 차감을 한 트랜잭션으로. 관리자 화면과 같은 규칙: 완료/노쇼로 새로 바뀌면 +1,
-- 되돌리면 -1, 사용횟수 0~총횟수 제한, 차감할 이용권이 소진됐으면 그 고객의 가장 먼저 등록한 유효 이용권으로 자동
-- 전환하고 그것도 없으면 거절. 처리한 대리 트레이너를 기록한다.
create or replace function proxy_set_reservation_status(
  p_reservation_id uuid, p_status text, p_signature_url text default null, p_workout_note text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
  v_delta int := 0;
  v_target uuid;
  v_alt uuid;
  v_p products%rowtype;
begin
  if p_status not in ('scheduled', 'done', 'noshow', 'cancelled') then raise exception '잘못된 상태예요'; end if;
  select * into v_r from reservations where id = p_reservation_id for update;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;

  if p_status in ('done', 'noshow') and v_r.status not in ('done', 'noshow') then v_delta := 1;
  elsif v_r.status in ('done', 'noshow') and p_status not in ('done', 'noshow') then v_delta := -1;
  end if;

  v_target := v_r.product_id;
  if v_delta = 1 and v_target is not null then
    select * into v_p from products where id = v_target;
    if found and v_p.type = 'session' and v_p.total_sessions - v_p.used_sessions <= 0 then
      select id into v_alt from products
        where customer_id = v_r.customer_id and owner_id = v_r.owner_id and type = 'session'
          and total_sessions - used_sessions > 0
        order by created_at asc limit 1;
      if v_alt is null then raise exception '차감할 수 있는 이용권이 없습니다. 담당 트레이너에게 재등록을 요청해주세요'; end if;
      v_target := v_alt;
    end if;
  end if;

  update reservations set
    status = p_status,
    product_id = v_target,
    signature_url = coalesce(p_signature_url, signature_url),
    workout_note = case when p_workout_note is null then workout_note else nullif(btrim(p_workout_note), '') end,
    delegation_id = v_d.id,
    delegate_name = v_d.delegate_name
  where id = v_r.id;

  if v_delta <> 0 and v_target is not null then
    update products set used_sessions = greatest(0, least(total_sessions, used_sessions + v_delta))
      where id = v_target and owner_id = v_r.owner_id and type = 'session';
  end if;

  return jsonb_build_object('switched', v_target is distinct from v_r.product_id, 'delta', v_delta);
end;
$$;

-- 예약 시간 변경(예약됨 상태만, 대리 기간 안의 날짜로만)
create or replace function proxy_move_reservation(p_reservation_id uuid, p_date date, p_time text, p_duration int)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
begin
  select * into v_r from reservations where id = p_reservation_id for update;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;
  if v_r.status <> 'scheduled' then raise exception '예약됨 상태의 예약만 시간을 바꿀 수 있어요'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_date < v_d.starts_on or p_date > v_d.ends_on then raise exception '대리 기간 밖의 날짜로는 옮길 수 없어요'; end if;
  update reservations set date = p_date, time = p_time, duration = p_duration,
    delegation_id = v_d.id, delegate_name = v_d.delegate_name
  where id = v_r.id;
end;
$$;

-- 운동일지 작성/수정(상태/차감과 무관하게 메모만)
create or replace function proxy_save_workout_note(p_reservation_id uuid, p_note text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
begin
  select * into v_r from reservations where id = p_reservation_id for update;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;
  update reservations set workout_note = nullif(btrim(coalesce(p_note, '')), '') where id = v_r.id;
end;
$$;

-- 서명 이미지 업로드 전 확인용: 이 예약을 지금 대리로 처리할 수 있으면 원래 트레이너(owner)의 id를 돌려준다
-- (서버가 그 트레이너의 서명 폴더에 대신 올린다).
create or replace function proxy_reservation_owner(p_reservation_id uuid)
returns uuid
language plpgsql stable security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
begin
  select * into v_r from reservations where id = p_reservation_id;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;
  return v_r.owner_id;
end;
$$;

-- 로그인 안 한 사용자(anon)는 대리 함수를 아예 호출할 수 없다. 로그인 계정이라도 유효한 지정이 없으면 거절/빈 결과.
revoke execute on function proxy_delegation_for(uuid) from public, anon;
revoke execute on function proxy_context() from public, anon;
revoke execute on function proxy_add_reservations(uuid, uuid, date[], text, int) from public, anon;
revoke execute on function proxy_set_reservation_status(uuid, text, text, text) from public, anon;
revoke execute on function proxy_move_reservation(uuid, date, text, int) from public, anon;
revoke execute on function proxy_save_workout_note(uuid, text) from public, anon;
revoke execute on function proxy_reservation_owner(uuid) from public, anon;
grant execute on function proxy_delegation_for(uuid) to authenticated;
grant execute on function proxy_context() to authenticated;
grant execute on function proxy_add_reservations(uuid, uuid, date[], text, int) to authenticated;
grant execute on function proxy_set_reservation_status(uuid, text, text, text) to authenticated;
grant execute on function proxy_move_reservation(uuid, date, text, int) to authenticated;
grant execute on function proxy_save_workout_note(uuid, text) to authenticated;
grant execute on function proxy_reservation_owner(uuid) to authenticated;

-- ---------- 대리 레슨: "세션 다 쓸 때까지" 기간 옵션 ----------
-- 종료일(ends_on)을 비워두면 날짜 제한 없이, 그 고객의 잔여 세션(횟수권 잔여 > 0 또는 만료 전 기간권)이 남아 있는
-- 동안만 대리 권한이 유효하다. 마지막 세션이 완료되는 순간 그 고객에 대한 대리 권한도 끝난다. 고객마다 따로 판단한다.
-- 기존 지정 건은 모두 종료일이 있어 동작이 그대로다(nullable로만 바꾸며 데이터는 건드리지 않는다).
alter table lesson_delegations alter column ends_on drop not null;

create or replace function proxy_customer_has_sessions(p_customer_id uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from products p
    where p.customer_id = p_customer_id
      and ((p.type = 'session' and p.total_sessions - p.used_sessions > 0)
        or (p.type = 'period' and (p.end_date is null or p.end_date >= kst_today())))
  )
$$;

-- 지정 1건이 "오늘, 이 고객에 대해" 유효한지(해제 안 됨 + 시작일 지남 + 종료일 전 또는 종료일 없음이면 세션 남음)
create or replace function proxy_delegation_valid_for(d lesson_delegations, p_customer_id uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select d.revoked_at is null
    and kst_today() >= d.starts_on
    and p_customer_id = any(d.customer_ids)
    and (case when d.ends_on is null then proxy_customer_has_sessions(p_customer_id) else kst_today() <= d.ends_on end)
$$;

create or replace function proxy_delegation_for(p_customer_id uuid) returns lesson_delegations
language sql stable security definer set search_path = public
as $$
  select * from lesson_delegations d
  where d.delegate_user_id = auth.uid() and proxy_delegation_valid_for(d, p_customer_id)
  order by d.created_at desc
  limit 1
$$;

create or replace function proxy_context() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_customer_ids uuid[];
  v_owner_ids uuid[];
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select coalesce(array_agg(distinct c), '{}'), coalesce(array_agg(distinct d.owner_id), '{}')
    into v_customer_ids, v_owner_ids
  from lesson_delegations d, unnest(d.customer_ids) c
  where d.delegate_user_id = v_uid and proxy_delegation_valid_for(d, c);

  return jsonb_build_object(
    'today', kst_today(),
    'delegations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', d.delegate_name, 'startsOn', d.starts_on, 'endsOn', d.ends_on,
        'active', exists (select 1 from unnest(d.customer_ids) c where proxy_delegation_valid_for(d, c)),
        'revoked', d.revoked_at is not null
      ) order by d.starts_on), '[]'::jsonb)
      from lesson_delegations d where d.delegate_user_id = v_uid
    ),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'phoneMasked', case
          when coalesce(c.phone, '') = '' then null
          when c.phone ~ '^[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}$' then split_part(c.phone, '-', 1) || '-****-' || split_part(c.phone, '-', 3)
          else left(c.phone, 3) || '****'
        end
      ) order by c.name), '[]'::jsonb)
      from customers c where c.id = any(v_customer_ids)
    ),
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'customerId', p.customer_id, 'name', p.name, 'type', p.type,
        'totalSessions', p.total_sessions, 'usedSessions', p.used_sessions,
        'startDate', p.start_date, 'endDate', p.end_date, 'createdAt', p.created_at
      ) order by p.created_at), '[]'::jsonb)
      from products p where p.customer_id = any(v_customer_ids)
    ),
    'reservations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'customerId', r.customer_id, 'productId', r.product_id, 'seriesId', r.series_id,
        'date', r.date, 'time', r.time, 'duration', r.duration, 'status', r.status,
        'workoutNote', r.workout_note, 'signed', r.signature_url is not null, 'delegateName', r.delegate_name
      ) order by r.date, r.time), '[]'::jsonb)
      from reservations r where r.type = 'pt' and r.customer_id = any(v_customer_ids)
    ),
    'busy', (
      select coalesce(jsonb_agg(jsonb_build_object('date', r.date, 'time', r.time, 'duration', r.duration) order by r.date, r.time), '[]'::jsonb)
      from reservations r
      where r.owner_id = any(v_owner_ids) and r.status <> 'cancelled'
        and not coalesce(r.type = 'pt' and r.customer_id = any(v_customer_ids), false)
        and r.date between kst_today() - 14 and kst_today() + 120
    )
  );
end;
$$;

create or replace function proxy_add_reservations(
  p_customer_id uuid, p_product_id uuid, p_dates date[], p_time text, p_duration int
) returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_d lesson_delegations%rowtype;
  v_p products%rowtype;
  v_series uuid;
  v_date date;
  v_count int := 0;
begin
  v_d := proxy_delegation_for(p_customer_id);
  if v_d.id is null then raise exception 'not_delegated'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_dates is null or cardinality(p_dates) < 1 or cardinality(p_dates) > 26 then raise exception '예약 날짜가 올바르지 않아요'; end if;

  select * into v_p from products where id = p_product_id and customer_id = p_customer_id and owner_id = v_d.owner_id;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  if (v_p.type = 'session' and v_p.total_sessions - v_p.used_sessions <= 0)
     or (v_p.type = 'period' and v_p.end_date is not null and v_p.end_date < kst_today()) then
    raise exception '소진된 이용권으로는 예약할 수 없어요';
  end if;

  if cardinality(p_dates) > 1 then v_series := gen_random_uuid(); end if;
  foreach v_date in array p_dates loop
    if v_date < v_d.starts_on or (v_d.ends_on is not null and v_date > v_d.ends_on) then
      raise exception '대리 기간 밖의 날짜는 예약할 수 없어요';
    end if;
    insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type, delegation_id, delegate_name)
    values (v_d.owner_id, p_customer_id, p_product_id, v_series, v_date, p_time, p_duration, '', 'scheduled', 'pt', v_d.id, v_d.delegate_name);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function proxy_move_reservation(p_reservation_id uuid, p_date date, p_time text, p_duration int)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
begin
  select * into v_r from reservations where id = p_reservation_id for update;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;
  if v_r.status <> 'scheduled' then raise exception '예약됨 상태의 예약만 시간을 바꿀 수 있어요'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_date < v_d.starts_on or (v_d.ends_on is not null and p_date > v_d.ends_on) then
    raise exception '대리 기간 밖의 날짜로는 옮길 수 없어요';
  end if;
  update reservations set date = p_date, time = p_time, duration = p_duration,
    delegation_id = v_d.id, delegate_name = v_d.delegate_name
  where id = v_r.id;
end;
$$;

-- 아래 두 함수는 다른 proxy_* 함수 안에서만 쓰는 내부 확인용이라 누구도 직접 호출할 수 없게 한다
-- (security definer 함수 안에서는 함수 소유자 권한으로 실행되므로 그대로 동작한다).
revoke execute on function proxy_customer_has_sessions(uuid) from public, anon, authenticated;
revoke execute on function proxy_delegation_valid_for(lesson_delegations, uuid) from public, anon, authenticated;

-- ---------- 잔여 횟수 기준 반복예약: 반복 규칙(reservation_series) ----------
-- 회차는 지금처럼 reservations에 한 줄씩 미리 만들고(series_id = 이 표의 id), 이 표에는 "어떤 규칙으로 만들었는지"만
-- 저장한다 — 재등록으로 잔여가 늘었을 때 같은 규칙(요일/시간/공휴일 처리)으로 이어서 연장하기 위해서다.
-- 기존 반복예약(series_id만 있고 이 표에 규칙이 없는 것)은 그대로 두며 연장 대상이 아니다.
-- 새 테이블만 추가하고 기존 테이블/데이터는 건드리지 않는다. 재실행해도 안전하다.
create table if not exists reservation_series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  customer_id uuid not null references customers(id) on delete cascade,
  weekdays int[] not null check (cardinality(weekdays) > 0), -- 0=일 ~ 6=토
  time text not null,          -- 'HH:MM'
  duration int not null default 50,
  skip_holidays boolean not null default true, -- 공휴일 회차를 건너뛰고 다음 요일로 이어갈지
  created_at timestamptz not null default now()
);
create index if not exists idx_reservation_series_owner on reservation_series(owner_id);
create index if not exists idx_reservation_series_customer on reservation_series(customer_id);

alter table reservation_series enable row level security;
drop policy if exists "reservation_series_owner_all" on reservation_series;
create policy "reservation_series_owner_all" on reservation_series
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on reservation_series to authenticated;
grant select, insert, update, delete on reservation_series to service_role;

-- ---------- 고객/이용권 "보관"(삭제 대신) ----------
-- 휴지통 버튼이 행을 지우면 고객의 예약·서명·운동일지·양도 이력까지 연쇄 삭제돼 되돌릴 수 없었다. 이제 앱은
-- 지우지 않고 archived_at에 보관 시각만 적어 목록에서 숨긴다(복원하면 NULL로 되돌림). 기존 행은 NULL(=보관 안 함).
-- nullable 컬럼 추가만 하므로 기존 데이터는 바뀌지 않는다. 재실행해도 안전하다.
alter table customers add column if not exists archived_at timestamptz;
alter table products add column if not exists archived_at timestamptz;

-- ---------- 여러 건 예약 처리 + 세션 차감을 한 번에 (원자적 처리) ----------
-- 아래 세 작업은 예전엔 "예약 저장"과 "이용권별 차감/복구"를 앱이 여러 번 나눠 요청해서, 중간에 통신이 끊기면
-- 일부만 반영될 수 있었다. 각각 한 트랜잭션으로 묶는다(차감 규칙은 앱과 동일: 완료/노쇼 1건당 1회, 0~총횟수 제한,
-- 횟수권만). 새 함수만 추가하며 기존 테이블/데이터는 건드리지 않는다. 앱은 이 함수가 없으면 예전 방식으로 동작한다.

-- 지난 시간을 출석/결석으로 바로 등록: 예약 행들을 done/noshow로 만들고 그 수만큼 차감. 잔여보다 많으면 거절.
create or replace function register_used_reservations(
  p_customer_id uuid, p_product_id uuid, p_status text, p_rows jsonb
) returns jsonb
language plpgsql
security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_p products%rowtype;
  v_count int := jsonb_array_length(p_rows);
  v_series uuid;
  v_r jsonb;
  v_created jsonb := '[]'::jsonb;
  v_row reservations%rowtype;
begin
  if p_status not in ('done', 'noshow') then raise exception '잘못된 상태예요'; end if;
  if v_count < 1 then raise exception '등록할 예약이 없어요'; end if;
  select * into v_p from products where id = p_product_id and owner_id = v_owner and customer_id = p_customer_id for update;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  if v_p.type = 'session' and v_p.total_sessions - v_p.used_sessions < v_count then
    raise exception '남은 횟수(%회)보다 많이 출석/결석으로 등록할 수 없어요', v_p.total_sessions - v_p.used_sessions;
  end if;
  if v_count > 1 then v_series := gen_random_uuid(); end if;
  for v_r in select * from jsonb_array_elements(p_rows) loop
    insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type)
    values (v_owner, p_customer_id, p_product_id, v_series, (v_r->>'date')::date, v_r->>'time',
      coalesce((v_r->>'duration')::int, 50), coalesce(v_r->>'memo', ''), p_status, 'pt')
    returning * into v_row;
    v_created := v_created || to_jsonb(v_row);
  end loop;
  if v_p.type = 'session' then
    update products set used_sessions = greatest(0, least(total_sessions, used_sessions + v_count))
      where id = p_product_id returning * into v_p;
  end if;
  return jsonb_build_object('reservations', v_created, 'product', to_jsonb(v_p));
end;
$$;
grant execute on function register_used_reservations(uuid, uuid, text, jsonb) to authenticated;
grant execute on function register_used_reservations(uuid, uuid, text, jsonb) to service_role;

-- 반복 예약 "이 날짜 이후 전체" 취소(p_delete=false) 또는 삭제(p_delete=true): 그중 완료/노쇼였던 건만큼 이용권별로 복구.
create or replace function close_series_from(p_series_id uuid, p_from date, p_delete boolean)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_affected int;
  v_products jsonb := '[]'::jsonb;
  v_fix record;
  v_p products%rowtype;
begin
  -- 대상 행을 먼저 잠근다(동시에 다른 처리와 겹치지 않게)
  perform 1 from reservations where series_id = p_series_id and owner_id = v_owner and date >= p_from for update;

  for v_fix in
    select product_id, count(*)::int as n from reservations
    where series_id = p_series_id and owner_id = v_owner and date >= p_from
      and status in ('done', 'noshow') and product_id is not null
    group by product_id
  loop
    update products set used_sessions = greatest(0, least(total_sessions, used_sessions - v_fix.n))
      where id = v_fix.product_id and owner_id = v_owner and type = 'session'
      returning * into v_p;
    if found then v_products := v_products || to_jsonb(v_p); end if;
  end loop;

  if p_delete then
    delete from reservations where series_id = p_series_id and owner_id = v_owner and date >= p_from;
  else
    update reservations set status = 'cancelled'
      where series_id = p_series_id and owner_id = v_owner and date >= p_from and status <> 'cancelled';
  end if;
  get diagnostics v_affected = row_count;
  return jsonb_build_object('affected', v_affected, 'products', v_products);
end;
$$;
grant execute on function close_series_from(uuid, date, boolean) to authenticated;
grant execute on function close_series_from(uuid, date, boolean) to service_role;

-- ---------- 대리 레슨 함수가 "보관된" 고객/이용권을 쓰지 않게 ----------
-- 보관(archived_at)한 이용권은 잔여·매출 계산과 예약 선택에서 빠지므로, 대리 트레이너 화면에서도 보이지 않고
-- 예약/자동 전환 대상이 되지 않게 한다. 보관된 고객도 대리 화면에 나오지 않는다. (함수 교체만, 데이터 변경 없음)
create or replace function proxy_context() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_customer_ids uuid[];
  v_owner_ids uuid[];
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select coalesce(array_agg(distinct c), '{}'), coalesce(array_agg(distinct d.owner_id), '{}')
    into v_customer_ids, v_owner_ids
  from lesson_delegations d, unnest(d.customer_ids) c
  where d.delegate_user_id = v_uid and proxy_delegation_valid_for(d, c)
    and exists (select 1 from customers x where x.id = c and x.archived_at is null);

  return jsonb_build_object(
    'today', kst_today(),
    'delegations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', d.delegate_name, 'startsOn', d.starts_on, 'endsOn', d.ends_on,
        'active', exists (select 1 from unnest(d.customer_ids) c where proxy_delegation_valid_for(d, c)),
        'revoked', d.revoked_at is not null
      ) order by d.starts_on), '[]'::jsonb)
      from lesson_delegations d where d.delegate_user_id = v_uid
    ),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'phoneMasked', case
          when coalesce(c.phone, '') = '' then null
          when c.phone ~ '^[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}$' then split_part(c.phone, '-', 1) || '-****-' || split_part(c.phone, '-', 3)
          else left(c.phone, 3) || '****'
        end
      ) order by c.name), '[]'::jsonb)
      from customers c where c.id = any(v_customer_ids)
    ),
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'customerId', p.customer_id, 'name', p.name, 'type', p.type,
        'totalSessions', p.total_sessions, 'usedSessions', p.used_sessions,
        'startDate', p.start_date, 'endDate', p.end_date, 'createdAt', p.created_at
      ) order by p.created_at), '[]'::jsonb)
      from products p where p.customer_id = any(v_customer_ids) and p.archived_at is null
    ),
    'reservations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'customerId', r.customer_id, 'productId', r.product_id, 'seriesId', r.series_id,
        'date', r.date, 'time', r.time, 'duration', r.duration, 'status', r.status,
        'workoutNote', r.workout_note, 'signed', r.signature_url is not null, 'delegateName', r.delegate_name
      ) order by r.date, r.time), '[]'::jsonb)
      from reservations r where r.type = 'pt' and r.customer_id = any(v_customer_ids)
    ),
    'busy', (
      select coalesce(jsonb_agg(jsonb_build_object('date', r.date, 'time', r.time, 'duration', r.duration) order by r.date, r.time), '[]'::jsonb)
      from reservations r
      where r.owner_id = any(v_owner_ids) and r.status <> 'cancelled'
        and not coalesce(r.type = 'pt' and r.customer_id = any(v_customer_ids), false)
        and r.date between kst_today() - 14 and kst_today() + 120
    )
  );
end;
$$;

create or replace function proxy_add_reservations(
  p_customer_id uuid, p_product_id uuid, p_dates date[], p_time text, p_duration int
) returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_d lesson_delegations%rowtype;
  v_p products%rowtype;
  v_series uuid;
  v_date date;
  v_count int := 0;
begin
  v_d := proxy_delegation_for(p_customer_id);
  if v_d.id is null then raise exception 'not_delegated'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_dates is null or cardinality(p_dates) < 1 or cardinality(p_dates) > 26 then raise exception '예약 날짜가 올바르지 않아요'; end if;

  select * into v_p from products
    where id = p_product_id and customer_id = p_customer_id and owner_id = v_d.owner_id and archived_at is null;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  if (v_p.type = 'session' and v_p.total_sessions - v_p.used_sessions <= 0)
     or (v_p.type = 'period' and v_p.end_date is not null and v_p.end_date < kst_today()) then
    raise exception '소진된 이용권으로는 예약할 수 없어요';
  end if;

  if cardinality(p_dates) > 1 then v_series := gen_random_uuid(); end if;
  foreach v_date in array p_dates loop
    if v_date < v_d.starts_on or (v_d.ends_on is not null and v_date > v_d.ends_on) then
      raise exception '대리 기간 밖의 날짜는 예약할 수 없어요';
    end if;
    insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type, delegation_id, delegate_name)
    values (v_d.owner_id, p_customer_id, p_product_id, v_series, v_date, p_time, p_duration, '', 'scheduled', 'pt', v_d.id, v_d.delegate_name);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function proxy_set_reservation_status(
  p_reservation_id uuid, p_status text, p_signature_url text default null, p_workout_note text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
  v_delta int := 0;
  v_target uuid;
  v_alt uuid;
  v_p products%rowtype;
begin
  if p_status not in ('scheduled', 'done', 'noshow', 'cancelled') then raise exception '잘못된 상태예요'; end if;
  select * into v_r from reservations where id = p_reservation_id for update;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;

  if p_status in ('done', 'noshow') and v_r.status not in ('done', 'noshow') then v_delta := 1;
  elsif v_r.status in ('done', 'noshow') and p_status not in ('done', 'noshow') then v_delta := -1;
  end if;

  v_target := v_r.product_id;
  if v_delta = 1 and v_target is not null then
    select * into v_p from products where id = v_target;
    -- 묶인 이용권이 소진됐거나 보관됐으면 그 고객의 가장 먼저 등록한 유효(보관 안 됨) 횟수권으로 전환
    if found and v_p.type = 'session' and (v_p.total_sessions - v_p.used_sessions <= 0 or v_p.archived_at is not null) then
      select id into v_alt from products
        where customer_id = v_r.customer_id and owner_id = v_r.owner_id and type = 'session'
          and archived_at is null and total_sessions - used_sessions > 0
        order by created_at asc limit 1;
      if v_alt is null then raise exception '차감할 수 있는 이용권이 없습니다. 담당 트레이너에게 재등록을 요청해주세요'; end if;
      v_target := v_alt;
    end if;
  end if;

  update reservations set
    status = p_status,
    product_id = v_target,
    signature_url = coalesce(p_signature_url, signature_url),
    workout_note = case when p_workout_note is null then workout_note else nullif(btrim(p_workout_note), '') end,
    delegation_id = v_d.id,
    delegate_name = v_d.delegate_name
  where id = v_r.id;

  if v_delta <> 0 and v_target is not null then
    update products set used_sessions = greatest(0, least(total_sessions, used_sessions + v_delta))
      where id = v_target and owner_id = v_r.owner_id and type = 'session';
  end if;

  return jsonb_build_object('switched', v_target is distinct from v_r.product_id, 'delta', v_delta);
end;
$$;

-- 앱(PostgREST)이 새 함수를 바로 인식하도록 스키마 캐시 새로고침
notify pgrst, 'reload schema';

-- ---------- 회계관리 결제 건 수정 + 수정 이력 (2026-10-12) ----------
-- 실행용 파일: supabase/apply-2026-10-12-payment-edits.sql (아래와 동일)
-- 1) 수정 이력 표: 추가만 가능(수정/삭제 권한 없음). 관리자(트레이너) 본인 것만 조회 가능.
create table if not exists payment_edit_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  product_id uuid references products(id) on delete set null,
  customer_name text not null default '',
  product_name text not null default '',
  changes jsonb not null,            -- [{ "field": "paid_amount" | "paid_date" | "payment_method", "from": ..., "to": ... }]
  reason text,
  signed_contract boolean not null default false,  -- 서명된 계약서가 있는 건이었는지
  edited_by uuid not null default auth.uid(),
  edited_at timestamptz not null default now()
);
create index if not exists idx_payment_edit_logs_owner on payment_edit_logs(owner_id, product_id);
alter table payment_edit_logs enable row level security;
drop policy if exists "payment_edit_logs_owner_select" on payment_edit_logs;
create policy "payment_edit_logs_owner_select" on payment_edit_logs for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
revoke all on payment_edit_logs from anon, authenticated;
grant select on payment_edit_logs to authenticated;
grant select, insert on payment_edit_logs to service_role;

-- 2) 결제 건 수정: 이용권의 결제금액·결제일·결제수단만 바꾸고, 같은 트랜잭션에서 이력을 남긴다.
--    횟수·잔여·판매가·서명·계약서·고객·예약은 건드리지 않는다. 관리자(트레이너) 계정 + 본인 이용권만 가능.
create or replace function edit_product_payment(
  p_product_id uuid, p_paid_amount numeric, p_paid_date date, p_payment_method text, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_p products%rowtype;
  v_old_date date;
  v_changes jsonb := '[]'::jsonb;
  v_signed boolean;
  v_customer text;
  v_log payment_edit_logs%rowtype;
begin
  if v_uid is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  select * into v_p from products where id = p_product_id and owner_id = v_uid for update;
  if not found then raise exception '결제 건을 찾을 수 없어요'; end if;
  if p_paid_amount is null or p_paid_amount < 0 then raise exception '결제금액이 올바르지 않아요'; end if;
  if p_paid_amount > v_p.price and p_paid_amount <> v_p.paid_amount then
    raise exception '결제금액은 판매가(%원)보다 클 수 없어요', v_p.price;
  end if;
  if p_payment_method is null or p_payment_method not in ('card', 'cash', 'transfer') then raise exception '결제수단이 올바르지 않아요'; end if;
  if p_paid_date is null then raise exception '결제일이 올바르지 않아요'; end if;

  v_old_date := (v_p.created_at at time zone 'Asia/Seoul')::date;
  if p_paid_amount <> v_p.paid_amount then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'paid_amount', 'from', v_p.paid_amount, 'to', p_paid_amount));
  end if;
  if p_paid_date <> v_old_date then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'paid_date', 'from', v_old_date, 'to', p_paid_date));
  end if;
  if p_payment_method <> v_p.payment_method then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'payment_method', 'from', v_p.payment_method, 'to', p_payment_method));
  end if;
  if jsonb_array_length(v_changes) = 0 then raise exception '바뀐 내용이 없어요'; end if;

  select exists (select 1 from contract_signatures where product_id = v_p.id) into v_signed;
  select name into v_customer from customers where id = v_p.customer_id;

  update products set
    paid_amount = p_paid_amount,
    payment_method = p_payment_method,
    created_at = case when p_paid_date <> v_old_date then (p_paid_date::timestamp at time zone 'Asia/Seoul') else created_at end
  where id = v_p.id
  returning * into v_p;

  insert into payment_edit_logs (owner_id, product_id, customer_name, product_name, changes, reason, signed_contract, edited_by)
  values (v_uid, v_p.id, coalesce(v_customer, ''), v_p.name, v_changes, nullif(btrim(coalesce(p_reason, '')), ''), v_signed, v_uid)
  returning * into v_log;

  return jsonb_build_object('product', to_jsonb(v_p), 'log', to_jsonb(v_log));
end;
$$;
revoke execute on function edit_product_payment(uuid, numeric, date, text, text) from public, anon;
grant execute on function edit_product_payment(uuid, numeric, date, text, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------- 판매내역 상품 삭제(복구 가능) + 삭제·복구 이력 (2026-10-12) ----------
-- 실행용 파일: supabase/apply-2026-10-12-product-delete.sql (아래와 동일)

-- 1) 이용권에 삭제 정보 칸 추가
alter table products add column if not exists deleted_at timestamptz;
alter table products add column if not exists deleted_by uuid;
alter table products add column if not exists delete_reason text;

-- 2) 삭제·복구 이력 (추가만 가능 — 수정/삭제 권한 없음, 관리자 본인 것만 조회)
create table if not exists product_delete_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  product_id uuid references products(id) on delete set null,
  action text not null check (action in ('delete', 'restore')),
  customer_name text not null default '',
  product_name text not null default '',
  price numeric not null default 0,
  paid_amount numeric not null default 0,
  reason text,
  acted_by uuid not null default auth.uid(),
  acted_at timestamptz not null default now()
);
create index if not exists idx_product_delete_logs_owner on product_delete_logs(owner_id, product_id);
alter table product_delete_logs enable row level security;
drop policy if exists "product_delete_logs_owner_select" on product_delete_logs;
create policy "product_delete_logs_owner_select" on product_delete_logs for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
revoke all on product_delete_logs from anon, authenticated;
grant select on product_delete_logs to authenticated;
grant select, insert on product_delete_logs to service_role;

-- 3) 삭제: 관리자(트레이너) 본인 이용권만. 사용된 이용권(사용 횟수 > 0 또는 완료·노쇼 레슨 연결)과
--    양도 관련 이용권은 화면을 거치지 않아도 여기서 막는다. 예약·서명·다른 이용권은 건드리지 않는다.
create or replace function delete_product(p_product_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_p products%rowtype;
  v_used int;
  v_customer text;
begin
  if v_uid is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception '삭제 사유를 골라주세요'; end if;
  select * into v_p from products where id = p_product_id and owner_id = v_uid for update;
  if not found then raise exception '상품을 찾을 수 없어요'; end if;
  if v_p.archived_at is not null then raise exception '이미 삭제된 상품이에요'; end if;
  select greatest(v_p.used_sessions, count(*)::int) into v_used
    from reservations where product_id = v_p.id and status in ('done', 'noshow');
  if v_used > 0 then
    raise exception '이미 %회 사용된 상품이라 삭제할 수 없습니다. 금액이나 정보 수정이 필요하면 수정 기능을 이용해주세요', v_used;
  end if;
  if exists (select 1 from pass_transfers where source_product_id = v_p.id or recipient_product_id = v_p.id) then
    raise exception '양도와 연결된 상품은 삭제할 수 없어요';
  end if;
  select name into v_customer from customers where id = v_p.customer_id;

  update products set archived_at = now(), deleted_at = now(), deleted_by = v_uid, delete_reason = btrim(p_reason)
    where id = v_p.id returning * into v_p;
  insert into product_delete_logs (owner_id, product_id, action, customer_name, product_name, price, paid_amount, reason, acted_by)
    values (v_uid, v_p.id, 'delete', coalesce(v_customer, ''), v_p.name, v_p.price, v_p.paid_amount, btrim(p_reason), v_uid);
  return to_jsonb(v_p);
end;
$$;
revoke execute on function delete_product(uuid, text) from public, anon;
grant execute on function delete_product(uuid, text) to authenticated;

-- 4) 복구: 삭제(또는 예전 "보관")된 이용권을 다시 집계에 포함시킨다.
create or replace function restore_product(p_product_id uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_p products%rowtype;
  v_customer text;
begin
  if v_uid is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  select * into v_p from products where id = p_product_id and owner_id = v_uid for update;
  if not found then raise exception '상품을 찾을 수 없어요'; end if;
  if v_p.archived_at is null then raise exception '삭제된 상품이 아니에요'; end if;
  select name into v_customer from customers where id = v_p.customer_id;

  update products set archived_at = null, deleted_at = null, deleted_by = null, delete_reason = null
    where id = v_p.id returning * into v_p;
  insert into product_delete_logs (owner_id, product_id, action, customer_name, product_name, price, paid_amount, reason, acted_by)
    values (v_uid, v_p.id, 'restore', coalesce(v_customer, ''), v_p.name, v_p.price, v_p.paid_amount, nullif(btrim(coalesce(p_reason, '')), ''), v_uid);
  return to_jsonb(v_p);
end;
$$;
revoke execute on function restore_product(uuid, text) from public, anon;
grant execute on function restore_product(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------- 대리 화면용 proxy_context: 신규 여부 + 1회 레슨 시간 추가 (2026-10-13) ----------
-- 실행용 파일: supabase/apply-2026-10-13-proxy-context.sql (아래와 동일)
create or replace function proxy_context() returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_customer_ids uuid[];
  v_owner_ids uuid[];
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select coalesce(array_agg(distinct c), '{}'), coalesce(array_agg(distinct d.owner_id), '{}')
    into v_customer_ids, v_owner_ids
  from lesson_delegations d, unnest(d.customer_ids) c
  where d.delegate_user_id = v_uid and proxy_delegation_valid_for(d, c)
    and exists (select 1 from customers x where x.id = c and x.archived_at is null);

  return jsonb_build_object(
    'today', kst_today(),
    'delegations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', d.delegate_name, 'startsOn', d.starts_on, 'endsOn', d.ends_on,
        'active', exists (select 1 from unnest(d.customer_ids) c where proxy_delegation_valid_for(d, c)),
        'revoked', d.revoked_at is not null
      ) order by d.starts_on), '[]'::jsonb)
      from lesson_delegations d where d.delegate_user_id = v_uid
    ),
    'customers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        -- 신규 고객 표시용: 이 고객이 이용권을 한 번도 산 적 없는지(보관·삭제된 이용권 포함). 금액은 보내지 않는다.
        'isNew', not exists (select 1 from products px where px.customer_id = c.id),
        'phoneMasked', case
          when coalesce(c.phone, '') = '' then null
          when c.phone ~ '^[0-9]{2,3}-[0-9]{3,4}-[0-9]{4}$' then split_part(c.phone, '-', 1) || '-****-' || split_part(c.phone, '-', 3)
          else left(c.phone, 3) || '****'
        end
      ) order by c.name), '[]'::jsonb)
      from customers c where c.id = any(v_customer_ids)
    ),
    'products', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'customerId', p.customer_id, 'name', p.name, 'type', p.type,
        'totalSessions', p.total_sessions, 'usedSessions', p.used_sessions,
        'startDate', p.start_date, 'endDate', p.end_date, 'createdAt', p.created_at,
        'sessionDuration', p.session_duration
      ) order by p.created_at), '[]'::jsonb)
      from products p where p.customer_id = any(v_customer_ids) and p.archived_at is null
    ),
    'reservations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'customerId', r.customer_id, 'productId', r.product_id, 'seriesId', r.series_id,
        'date', r.date, 'time', r.time, 'duration', r.duration, 'status', r.status,
        'workoutNote', r.workout_note, 'signed', r.signature_url is not null, 'delegateName', r.delegate_name
      ) order by r.date, r.time), '[]'::jsonb)
      from reservations r where r.type = 'pt' and r.customer_id = any(v_customer_ids)
    ),
    'busy', (
      select coalesce(jsonb_agg(jsonb_build_object('date', r.date, 'time', r.time, 'duration', r.duration) order by r.date, r.time), '[]'::jsonb)
      from reservations r
      where r.owner_id = any(v_owner_ids) and r.status <> 'cancelled'
        and not coalesce(r.type = 'pt' and r.customer_id = any(v_customer_ids), false)
        and r.date between kst_today() - 14 and kst_today() + 120
    )
  );
end;
$$;

-- ---------- 이용권 메모 칸 (2026-10-15) ----------
alter table products add column if not exists memo text;

-- ---------- 꽉 찬 반복예약에 추가 레슨 등록 (2026-10-19) ----------
-- 실행용 파일: supabase/apply-2026-10-19-add-lesson-replacing-last.sql (아래와 동일)
alter table reservations add column if not exists cancel_reason text;
alter table reservations add column if not exists replaced_by uuid references reservations(id) on delete set null;

-- 2) 고객이 더 잡을 수 있는 예약 수 = 횟수권(삭제 안 된 것) 잔여 합계 − 이미 잡힌 예약됨 수 (화면의 unbookedSessions와 같은 식)
create or replace function customer_unbooked_sessions(p_owner uuid, p_customer uuid) returns int
language sql stable set search_path = public
as $$
  select (
    coalesce((select sum(greatest(0, p.total_sessions - p.used_sessions)) from products p
      where p.owner_id = p_owner and p.customer_id = p_customer and p.type = 'session' and p.archived_at is null), 0)
    - (select count(*) from reservations r
      where r.owner_id = p_owner and r.customer_id = p_customer and r.type = 'pt' and r.status = 'scheduled' and r.product_id is not null)
  )::int
$$;
revoke execute on function customer_unbooked_sessions(uuid, uuid) from public, anon;
grant execute on function customer_unbooked_sessions(uuid, uuid) to authenticated, service_role;

-- 3) 관리자: 반복 묶음의 마지막 회차를 취소하고 추가 레슨을 등록 — 한 함수(한 트랜잭션) 안에서 처리해, 새 예약 저장이
--    실패하면 취소도 되지 않는다. 취소 대상은 같은 고객의, 반복 묶음 안의, 앞으로 올(한국 시간 기준) "예약됨" 회차 중
--    그 묶음의 가장 마지막 회차만 허용한다(완료·노쇼·지난 회차·단발 예약은 불가). 회차는 지우지 않고 취소 상태로 남긴다.
--    세션 차감은 없다(완료 처리 때만 차감).
create or replace function add_lesson_replacing_last(
  p_customer_id uuid, p_product_id uuid, p_date date, p_time text, p_duration int, p_memo text, p_replace_id uuid
) returns jsonb
language plpgsql security invoker
as $$
declare
  v_owner uuid := auth.uid();
  v_b reservations%rowtype;
  v_new reservations%rowtype;
begin
  if v_owner is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  perform 1 from products where id = p_product_id and customer_id = p_customer_id and owner_id = v_owner and archived_at is null;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  select * into v_b from reservations where id = p_replace_id and owner_id = v_owner and customer_id = p_customer_id for update;
  if not found then raise exception '취소할 회차를 찾을 수 없어요'; end if;
  if v_b.status <> 'scheduled' or v_b.type <> 'pt' or v_b.series_id is null
     or (v_b.date + v_b.time::time) <= (now() at time zone 'Asia/Seoul')
     or exists (select 1 from reservations x where x.series_id = v_b.series_id and x.owner_id = v_owner and x.status = 'scheduled'
                and (x.date, x.time) > (v_b.date, v_b.time)) then
    raise exception '반복 예약의 마지막 앞으로의 회차만 취소할 수 있어요';
  end if;
  insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type)
  values (v_owner, p_customer_id, p_product_id, null, p_date, p_time, coalesce(p_duration, 50), coalesce(p_memo, ''), 'scheduled', 'pt')
  returning * into v_new;
  update reservations set status = 'cancelled', cancel_reason = '추가 레슨 등록으로 취소됨', replaced_by = v_new.id
    where id = v_b.id returning * into v_b;
  return jsonb_build_object('created', to_jsonb(v_new), 'cancelled', to_jsonb(v_b));
end;
$$;
revoke execute on function add_lesson_replacing_last(uuid, uuid, date, text, int, text, uuid) from public, anon;
grant execute on function add_lesson_replacing_last(uuid, uuid, date, text, int, text, uuid) to authenticated;

-- 4) 대리 트레이너: 같은 처리를 지정 고객·대리 기간 안에서만(DB가 매번 확인). 새 예약에는 대리 진행 기록을 남긴다.
create or replace function proxy_add_lesson_replacing_last(
  p_customer_id uuid, p_product_id uuid, p_date date, p_time text, p_duration int, p_replace_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_d lesson_delegations%rowtype;
  v_b reservations%rowtype;
  v_new reservations%rowtype;
begin
  v_d := proxy_delegation_for(p_customer_id);
  if v_d.id is null then raise exception 'not_delegated'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_date < v_d.starts_on or (v_d.ends_on is not null and p_date > v_d.ends_on) then raise exception '대리 기간 밖의 날짜는 예약할 수 없어요'; end if;
  perform 1 from products where id = p_product_id and customer_id = p_customer_id and owner_id = v_d.owner_id and archived_at is null;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  select * into v_b from reservations where id = p_replace_id and owner_id = v_d.owner_id and customer_id = p_customer_id for update;
  if not found then raise exception '취소할 회차를 찾을 수 없어요'; end if;
  if v_b.status <> 'scheduled' or v_b.type <> 'pt' or v_b.series_id is null
     or (v_b.date + v_b.time::time) <= (now() at time zone 'Asia/Seoul')
     or exists (select 1 from reservations x where x.series_id = v_b.series_id and x.owner_id = v_d.owner_id and x.status = 'scheduled'
                and (x.date, x.time) > (v_b.date, v_b.time)) then
    raise exception '반복 예약의 마지막 앞으로의 회차만 취소할 수 있어요';
  end if;
  insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type, delegation_id, delegate_name)
  values (v_d.owner_id, p_customer_id, p_product_id, null, p_date, p_time, p_duration, '', 'scheduled', 'pt', v_d.id, v_d.delegate_name)
  returning * into v_new;
  update reservations set status = 'cancelled', cancel_reason = '추가 레슨 등록으로 취소됨', replaced_by = v_new.id
    where id = v_b.id returning * into v_b;
  return jsonb_build_object('createdId', v_new.id, 'cancelledId', v_b.id);
end;
$$;
revoke execute on function proxy_add_lesson_replacing_last(uuid, uuid, date, text, int, uuid) from public, anon;
grant execute on function proxy_add_lesson_replacing_last(uuid, uuid, date, text, int, uuid) to authenticated;

-- 5) 대리 예약 함수에도 같은 "남은 횟수 안에서만" 검사를 넣는다(화면을 거치지 않아도 막히게)
create or replace function proxy_add_reservations(
  p_customer_id uuid, p_product_id uuid, p_dates date[], p_time text, p_duration int
) returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_d lesson_delegations%rowtype;
  v_p products%rowtype;
  v_series uuid;
  v_date date;
  v_count int := 0;
begin
  v_d := proxy_delegation_for(p_customer_id);
  if v_d.id is null then raise exception 'not_delegated'; end if;
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then raise exception '시간 형식이 올바르지 않아요'; end if;
  if p_duration is null or p_duration < 10 or p_duration > 240 then raise exception '레슨 시간이 올바르지 않아요'; end if;
  if p_dates is null or cardinality(p_dates) < 1 or cardinality(p_dates) > 26 then raise exception '예약 날짜가 올바르지 않아요'; end if;

  select * into v_p from products
    where id = p_product_id and customer_id = p_customer_id and owner_id = v_d.owner_id and archived_at is null;
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  if (v_p.type = 'session' and v_p.total_sessions - v_p.used_sessions <= 0)
     or (v_p.type = 'period' and v_p.end_date is not null and v_p.end_date < kst_today()) then
    raise exception '소진된 이용권으로는 예약할 수 없어요';
  end if;
  -- 남은 횟수 안에서만 예약(관리자 화면과 같은 규칙): 고객의 횟수권 잔여 합계 − 이미 잡힌 예약됨 수
  if v_p.type = 'session' and cardinality(p_dates) > customer_unbooked_sessions(v_d.owner_id, p_customer_id) then
    raise exception '남은 횟수보다 많이 예약할 수 없어요 (더 잡을 수 있는 예약 %회)', greatest(0, customer_unbooked_sessions(v_d.owner_id, p_customer_id));
  end if;

  if cardinality(p_dates) > 1 then v_series := gen_random_uuid(); end if;
  foreach v_date in array p_dates loop
    if v_date < v_d.starts_on or (v_d.ends_on is not null and v_date > v_d.ends_on) then
      raise exception '대리 기간 밖의 날짜는 예약할 수 없어요';
    end if;
    insert into reservations (owner_id, customer_id, product_id, series_id, date, time, duration, memo, status, type, delegation_id, delegate_name)
    values (v_d.owner_id, p_customer_id, p_product_id, v_series, v_date, p_time, p_duration, '', 'scheduled', 'pt', v_d.id, v_d.delegate_name);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

notify pgrst, 'reload schema';

-- ---------- 결제 영수증 첨부 (2026-10-20) ----------
-- 실행용 파일: supabase/apply-2026-10-20-payment-receipts.sql (아래와 동일)
create table if not exists payment_receipts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  product_id uuid references products(id) on delete set null,
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_payment_receipts_owner on payment_receipts(owner_id, product_id);
alter table payment_receipts enable row level security;
drop policy if exists "payment_receipts_owner_all" on payment_receipts;
create policy "payment_receipts_owner_all" on payment_receipts for all
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'))
  with check (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
revoke all on payment_receipts from anon;
grant select, insert, delete on payment_receipts to authenticated;
grant select, insert, delete on payment_receipts to service_role;
notify pgrst, 'reload schema';

-- ---------- 미수금 결제(잔금) 기록 (2026-11-04) ----------
-- 실행용 파일: supabase/apply-2026-11-04-payment-collections.sql (아래와 동일)
-- 2026-11-04 미수금 결제(잔금) 기록 — 추가만 하는 마이그레이션. 기존 표의 데이터는 한 줄도 바꾸거나 지우지 않는다.
-- 지금까지는 판매 건(products)에 결제금액이 숫자 하나로만 있어서, 나중에 받은 잔금도 "판매한 달" 매출에 더해졌다.
-- 이제 잔금은 이 표에 한 번 받을 때마다 한 줄씩(받은 날짜·금액·결제수단) 쌓고, 매출은 받은 날짜에 잡는다.
--   - products.paid_amount는 "판매할 때 처음 받은 금액"으로 그대로 둔다(옮기거나 고치지 않음) → 지난 달 숫자 불변.
--   - 남은 미수금 = 판매가 − 처음 결제금액 − (취소되지 않은 잔금 합계). 따로 저장하지 않고 계산한다.
--   - 잘못 받은 잔금은 지우지 않고 "결제 취소"(취소 시각·사유 기록)로 매출에서만 뺀다.
-- 관리자(트레이너) 계정만 쓸 수 있다. 회원(member)·대리 트레이너(delegate) 계정은 조회도 입력도 못 한다.
-- 쓰기는 아래 함수로만 가능하다(표에 직접 insert/update/delete 권한을 주지 않는다).
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

-- 1) 잔금 기록 표
create table if not exists payment_collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  -- 판매 건은 앱에서 완전히 지울 수 없지만(보관만), 혹시라도 지우려 하면 돈 기록이 딸려 사라지지 않게 막는다.
  product_id uuid not null references products(id) on delete restrict,
  amount numeric not null check (amount > 0),
  paid_date date not null,                      -- 매출로 잡히는 날짜(한국 날짜)
  payment_method text not null check (payment_method in ('card', 'cash', 'transfer')),
  request_id uuid not null,                     -- 같은 요청이 두 번 와도(연속 클릭·재전송) 한 번만 기록하기 위한 값
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,                     -- 값이 있으면 취소된 잔금(매출·미수금 계산에서 뺀다)
  cancelled_by uuid,
  cancel_reason text
);
create unique index if not exists uq_payment_collections_request on payment_collections(owner_id, request_id);
create index if not exists idx_payment_collections_owner on payment_collections(owner_id, product_id);
alter table payment_collections enable row level security;
drop policy if exists "payment_collections_owner_select" on payment_collections;
create policy "payment_collections_owner_select" on payment_collections for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
revoke all on payment_collections from anon, authenticated;
grant select on payment_collections to authenticated;
grant select on payment_collections to service_role;

-- 2) 결제 수정 이력에 "어느 잔금을 고쳤는지" 칸 추가(비어 있으면 예전처럼 판매 건 자체의 수정)
alter table payment_edit_logs add column if not exists collection_id uuid references payment_collections(id) on delete set null;

-- 공용: 이 판매 건에서 취소되지 않은 잔금 합계(자기 자신 p_except는 빼고)
create or replace function product_collected_amount(p_product_id uuid, p_except uuid default null) returns numeric
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(amount), 0) from payment_collections
  where product_id = p_product_id and cancelled_at is null and (p_except is null or id <> p_except);
$$;
revoke execute on function product_collected_amount(uuid, uuid) from public, anon, authenticated;

-- 3) 잔금 받기: 판매 건을 잠근 상태에서 남은 미수금을 다시 계산해 검사하고 한 줄 기록한다(한 트랜잭션).
--    같은 request_id가 이미 있으면 새로 만들지 않고 그 기록을 그대로 돌려준다(중복 기록 방지).
create or replace function collect_unpaid_payment(
  p_product_id uuid, p_amount numeric, p_paid_date date, p_payment_method text, p_request_id uuid
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_p products%rowtype;
  v_existing payment_collections%rowtype;
  v_remaining numeric;
  v_row payment_collections%rowtype;
begin
  if v_uid is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  if p_request_id is null then raise exception '요청 값이 올바르지 않아요'; end if;
  select * into v_p from products where id = p_product_id and owner_id = v_uid for update;
  if not found then raise exception '판매 건을 찾을 수 없어요'; end if;

  -- 판매 건을 잠근 뒤에 확인하므로, 같은 요청이 동시에 두 번 와도 두 번째는 여기서 첫 번째 기록을 돌려받는다.
  select * into v_existing from payment_collections where owner_id = v_uid and request_id = p_request_id;
  if found then return to_jsonb(v_existing); end if;

  if v_p.archived_at is not null then raise exception '삭제된 판매 건이에요. 복구한 뒤에 결제를 받을 수 있어요'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '결제금액은 0원보다 커야 해요'; end if;
  if p_payment_method is null or p_payment_method not in ('card', 'cash', 'transfer') then raise exception '결제수단이 올바르지 않아요'; end if;
  if p_paid_date is null then raise exception '결제일이 올바르지 않아요'; end if;
  if p_paid_date < (v_p.created_at at time zone 'Asia/Seoul')::date then raise exception '결제일은 판매일보다 앞설 수 없어요'; end if;

  v_remaining := v_p.price - v_p.paid_amount - product_collected_amount(v_p.id);
  if v_remaining <= 0 then raise exception '남은 미수금이 없어요'; end if;
  if p_amount > v_remaining then raise exception '결제금액이 남은 미수금(%원)보다 많아요', v_remaining; end if;

  insert into payment_collections (owner_id, product_id, amount, paid_date, payment_method, request_id, created_by)
  values (v_uid, v_p.id, p_amount, p_paid_date, p_payment_method, p_request_id, v_uid)
  returning * into v_row;
  return to_jsonb(v_row);
end;
$$;
revoke execute on function collect_unpaid_payment(uuid, numeric, date, text, uuid) from public, anon;
grant execute on function collect_unpaid_payment(uuid, numeric, date, text, uuid) to authenticated;

-- 4) 잔금 결제 취소: 기록은 남기고 취소 표시만 한다 → 매출에서 빠지고 그만큼 미수금이 다시 생긴다.
create or replace function cancel_payment_collection(p_collection_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c payment_collections%rowtype;
begin
  if v_uid is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception '취소 사유를 적어주세요'; end if;
  select * into v_c from payment_collections where id = p_collection_id and owner_id = v_uid;
  if not found then raise exception '결제 기록을 찾을 수 없어요'; end if;
  perform 1 from products where id = v_c.product_id for update; -- 같은 판매 건의 받기/수정과 순서대로 처리
  select * into v_c from payment_collections where id = p_collection_id for update;
  if v_c.cancelled_at is not null then raise exception '이미 취소된 결제예요'; end if;

  update payment_collections set cancelled_at = now(), cancelled_by = v_uid, cancel_reason = btrim(p_reason)
    where id = v_c.id returning * into v_c;
  return to_jsonb(v_c);
end;
$$;
revoke execute on function cancel_payment_collection(uuid, text) from public, anon;
grant execute on function cancel_payment_collection(uuid, text) to authenticated;

-- 5) 잔금 결제 수정(금액·결제일·결제수단): 회계관리 결제 수정과 같은 규칙으로 전/후 값을 payment_edit_logs에 남긴다.
create or replace function edit_payment_collection(
  p_collection_id uuid, p_amount numeric, p_paid_date date, p_payment_method text, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_c payment_collections%rowtype;
  v_p products%rowtype;
  v_limit numeric;
  v_changes jsonb := '[]'::jsonb;
  v_signed boolean;
  v_customer text;
  v_log payment_edit_logs%rowtype;
begin
  if v_uid is null or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  select * into v_c from payment_collections where id = p_collection_id and owner_id = v_uid;
  if not found then raise exception '결제 기록을 찾을 수 없어요'; end if;
  select * into v_p from products where id = v_c.product_id for update;
  select * into v_c from payment_collections where id = p_collection_id for update;
  if v_c.cancelled_at is not null then raise exception '취소된 결제는 고칠 수 없어요'; end if;
  if v_p.archived_at is not null then raise exception '삭제된 판매 건이에요. 복구한 뒤에 고칠 수 있어요'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '결제금액은 0원보다 커야 해요'; end if;
  if p_payment_method is null or p_payment_method not in ('card', 'cash', 'transfer') then raise exception '결제수단이 올바르지 않아요'; end if;
  if p_paid_date is null then raise exception '결제일이 올바르지 않아요'; end if;
  if p_paid_date < (v_p.created_at at time zone 'Asia/Seoul')::date then raise exception '결제일은 판매일보다 앞설 수 없어요'; end if;
  v_limit := v_p.price - v_p.paid_amount - product_collected_amount(v_p.id, v_c.id);
  if p_amount > v_limit then raise exception '결제금액이 남은 미수금(%원)보다 많아요', v_limit; end if;

  if p_amount <> v_c.amount then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'paid_amount', 'from', v_c.amount, 'to', p_amount));
  end if;
  if p_paid_date <> v_c.paid_date then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'paid_date', 'from', v_c.paid_date, 'to', p_paid_date));
  end if;
  if p_payment_method <> v_c.payment_method then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object('field', 'payment_method', 'from', v_c.payment_method, 'to', p_payment_method));
  end if;
  if jsonb_array_length(v_changes) = 0 then raise exception '바뀐 내용이 없어요'; end if;

  select exists (select 1 from contract_signatures where product_id = v_p.id) into v_signed;
  select name into v_customer from customers where id = v_p.customer_id;

  update payment_collections set amount = p_amount, paid_date = p_paid_date, payment_method = p_payment_method
    where id = v_c.id returning * into v_c;
  insert into payment_edit_logs (owner_id, product_id, collection_id, customer_name, product_name, changes, reason, signed_contract, edited_by)
  values (v_uid, v_p.id, v_c.id, coalesce(v_customer, ''), v_p.name, v_changes, nullif(btrim(coalesce(p_reason, '')), ''), v_signed, v_uid)
  returning * into v_log;

  return jsonb_build_object('collection', to_jsonb(v_c), 'log', to_jsonb(v_log));
end;
$$;
revoke execute on function edit_payment_collection(uuid, numeric, date, text, text) from public, anon;
grant execute on function edit_payment_collection(uuid, numeric, date, text, text) to authenticated;

-- 6) 안전장치: 잔금 기록이 있는 판매 건은 판매가·처음 결제금액·판매일을 바꿀 때 "처음 결제 + 잔금 ≤ 판매가",
--    "잔금 결제일 ≥ 판매일"이 깨지지 않게 막는다(판매 건 수정창·회계관리 결제 수정 어디서 바꾸든 같다).
--    잔금 기록이 없는 판매 건(= 지금 있는 모든 판매 건)은 예전과 똑같이 동작한다.
create or replace function guard_product_collections() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_collected numeric;
begin
  if new.price is not distinct from old.price and new.paid_amount is not distinct from old.paid_amount
     and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  v_collected := product_collected_amount(new.id);
  if v_collected = 0 then return new; end if;
  if new.paid_amount + v_collected > new.price then
    raise exception '이 판매 건은 미수금 결제 %원이 이미 들어와 있어서, 처음 결제금액 + 미수금 결제가 판매가(%원)를 넘을 수 없어요', v_collected, new.price;
  end if;
  if exists (select 1 from payment_collections where product_id = new.id and cancelled_at is null
             and paid_date < (new.created_at at time zone 'Asia/Seoul')::date) then
    raise exception '미수금 결제일보다 늦은 날짜로 판매일을 옮길 수 없어요';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_guard_product_collections on products;
create trigger trg_guard_product_collections before update on products
  for each row execute function guard_product_collections();

notify pgrst, 'reload schema';

-- ---------- 대리 레슨 월 정산 기록 (2026-11-05) ----------
-- 실행용 파일: supabase/apply-2026-11-05-delegate-settlements.sql (아래와 동일)
-- 2026-11-05 대리 레슨 월 정산 기록 — 새 표 하나만 추가하는 마이그레이션. 기존 표·데이터·함수는 건드리지 않는다.
-- 정산 화면에서 "정산 확정 / 확정 해제 / 지급 완료 / 지급 취소"를 누를 때마다 한 줄씩 쌓는다(추가만, 고치거나 지울 수 없음).
-- 확정 줄에는 그 순간의 레슨 목록·금액 입력값·조정·합계를 통째로(snapshot) 저장한다 → 나중에 예약이나 단가가 바뀌어도
-- 확정된 숫자는 그대로다. 지금 상태는 같은 달·같은 트레이너의 가장 마지막 줄로 판단한다.
-- 이 표는 기존 페이롤(급여)·회계관리·매출 계획 계산에 쓰이지 않는다(별도 정산 기록).
-- 관리자(트레이너) 계정만 보고 쓸 수 있다. 회원(member)·대리 트레이너(delegate) 계정은 조회도 입력도 못 한다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create table if not exists delegate_settlements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),   -- 'YYYY-MM' (한국 날짜 기준 그 달)
  delegate_email text not null,                                       -- 대리 트레이너 구분(지정이 여러 건이어도 이메일로 묶음)
  delegate_name text not null,
  action text not null check (action in ('confirm', 'unconfirm', 'paid', 'unpaid')),
  lesson_count int not null default 0 check (lesson_count >= 0),      -- 정산 대상 횟수(확정 줄)
  total_amount bigint not null default 0,                             -- 합계(원, 확정 줄)
  snapshot jsonb,                                                     -- 확정 줄: 레슨 목록·계산 근거·조정 전체
  paid_on date,                                                       -- 지급 완료 줄: 지급일
  memo text,                                                          -- 확정 해제 사유, 지급 메모 등
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_delegate_settlements_owner on delegate_settlements(owner_id, month, delegate_email, created_at);

alter table delegate_settlements enable row level security;
drop policy if exists "delegate_settlements_owner_select" on delegate_settlements;
create policy "delegate_settlements_owner_select" on delegate_settlements for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
drop policy if exists "delegate_settlements_owner_insert" on delegate_settlements;
create policy "delegate_settlements_owner_insert" on delegate_settlements for insert
  with check (owner_id = auth.uid() and created_by = auth.uid()
              and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
-- 추가(insert)와 조회(select)만 — 고치기(update)·지우기(delete) 권한은 아무에게도 주지 않는다.
revoke all on delegate_settlements from anon, authenticated;
grant select, insert on delegate_settlements to authenticated;
grant select on delegate_settlements to service_role;

notify pgrst, 'reload schema';

-- ---------- 레슨 처리자 기록 (2026-11-05) ----------
-- 실행용 파일: supabase/apply-2026-11-05-reservation-status-logs.sql (아래와 동일)
-- 2026-11-05 레슨 "누가 처리했는지" 기록 — 새 표 하나 + 예약 표에 기록용 트리거를 추가하는 마이그레이션.
-- 기존 표의 데이터는 한 줄도 바꾸거나 지우지 않고, 기존 함수(세션 차감·예약 처리 등)도 바꾸지 않는다.
-- 예약의 상태가 바뀔 때마다(완료/노쇼/취소/예약됨으로 되돌림) 또는 처음부터 완료·노쇼로 등록될 때, 그 순간 로그인해 있던
-- 계정이 관리자인지 대리 트레이너인지를 한 줄 남긴다. 이 기록으로 "대리가 예약만 잡고 관리자가 완료"와 "대리가 직접 완료"를
-- 정확히 구분한다(서명 유무와 관계없이). 이 기능을 적용한 뒤에 바뀐 레슨부터 기록된다 — 지난 레슨은 기록이 없다.
-- 안전장치: 기록을 남기다 문제가 생겨도 레슨 처리 자체는 그대로 진행된다(기록만 건너뛰고 경고만 남김).
-- 관리자 계정만 볼 수 있다. 회원(member)·대리 트레이너(delegate) 계정은 조회 못 하고, 누구도 직접 쓰거나 고치거나 지울 수 없다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create table if not exists reservation_status_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,                     -- 예약의 주인(관리자)
  reservation_id uuid not null,               -- 예약을 나중에 지워도 기록은 남도록 연결(FK)은 걸지 않는다
  customer_id uuid,
  reservation_date date,
  old_status text,                            -- 처음 등록이면 null
  new_status text not null,
  actor_id uuid,                              -- 처리한 계정(없으면 서버/관리 도구에서 직접 바꾼 것)
  actor_role text not null check (actor_role in ('owner', 'delegate', 'member', 'system')),
  delegation_id uuid,                         -- 대리 트레이너가 처리했으면 그 대리 지정
  actor_name text,                            -- 대리 트레이너 이름(기록 당시)
  changed_at timestamptz not null default now()
);
create index if not exists idx_reservation_status_logs_owner on reservation_status_logs(owner_id, reservation_id, changed_at);

alter table reservation_status_logs enable row level security;
drop policy if exists "reservation_status_logs_owner_select" on reservation_status_logs;
create policy "reservation_status_logs_owner_select" on reservation_status_logs for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
-- 조회만 — 쓰기는 아래 트리거만 한다(앱 계정에는 insert/update/delete 권한이 없다).
revoke all on reservation_status_logs from anon, authenticated;
grant select on reservation_status_logs to authenticated;
grant select on reservation_status_logs to service_role;

create or replace function log_reservation_status() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_actor_role text;
  v_delegation uuid;
  v_name text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  if tg_op = 'INSERT' and new.status = 'scheduled' then return new; end if; -- 그냥 예약만 잡은 건 기록하지 않는다
  begin
    if v_uid is null then v_actor_role := 'system';
    elsif v_role = 'delegate' then
      v_actor_role := 'delegate';
      v_delegation := new.delegation_id; -- 대리 함수는 처리할 때 같은 줄에 자기 지정을 함께 적는다
      select delegate_name into v_name from lesson_delegations where id = v_delegation;
    elsif v_role = 'member' then v_actor_role := 'member';
    else v_actor_role := 'owner';
    end if;
    insert into reservation_status_logs (owner_id, reservation_id, customer_id, reservation_date, old_status, new_status,
      actor_id, actor_role, delegation_id, actor_name)
    values (new.owner_id, new.id, new.customer_id, new.date, case when tg_op = 'UPDATE' then old.status end, new.status,
      v_uid, v_actor_role, v_delegation, v_name);
  exception when others then
    raise warning 'reservation_status_logs 기록 실패(레슨 처리는 계속): %', sqlerrm;
  end;
  return new;
end;
$$;
revoke execute on function log_reservation_status() from public, anon, authenticated;

drop trigger if exists trg_log_reservation_status on reservations;
create trigger trg_log_reservation_status after insert or update of status on reservations
  for each row execute function log_reservation_status();

notify pgrst, 'reload schema';

-- ---------- 예약 담당자(강사) (2026-11-09) ----------
-- 실행용 파일: supabase/apply-2026-11-09-reservation-trainer.sql (아래와 동일)
-- 2026-11-09 예약 "담당자(강사)" — 예약 표에 칸 하나와 검사 장치(트리거) 하나를 추가하는 마이그레이션.
-- 기존 예약 데이터는 한 줄도 바꾸지 않는다(새 칸은 모두 비어 있는 채로 시작). 기존 함수(세션 차감·예약 처리·대리 함수)도 바꾸지 않는다.
--
-- trainer_email 칸의 뜻:
--   비어 있음(null) = 담당자 미지정(지금까지의 모든 예약). 화면에서는 대표로 보여준다(대리 기록이 있으면 예전처럼 "대리 이름").
--   'owner'         = 대표(관리자)가 담당하는 레슨으로 명확히 정함.
--   이메일          = 그 대리 트레이너가 담당(대리 지정의 이메일과 같은 값, 소문자).
--
-- 검사 장치(트리거)가 하는 일:
--   - 대리 트레이너 계정이 예약을 만들면 담당자를 그 트레이너 본인으로 고정한다(다른 강사·대표 이름으로 만들 수 없음).
--   - 대리 트레이너 계정은 담당자가 정해진 다른 사람의 레슨(대표 또는 다른 강사)을 수정·취소·완료·삭제할 수 없고,
--     담당자를 바꿀 수도 없다. 담당자가 비어 있는 예전 레슨은 지금처럼 처리할 수 있다(대표와 정한 규칙 A).
--   - 관리자 계정이 담당자를 정할 때는 'owner' 또는 실제로 지정한 대리 트레이너의 이메일만 받는다.
-- 회원 계정은 원래 예약을 직접 쓰지 못한다(변경 없음).
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

alter table reservations add column if not exists trainer_email text;
create index if not exists idx_reservations_owner_trainer on reservations(owner_id, trainer_email);

create or replace function guard_reservation_trainer() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_uid uuid := auth.uid();
  v_own text;
begin
  if v_role = 'delegate' then
    select lower(btrim(delegate_email)) into v_own from lesson_delegations
      where delegate_user_id = v_uid order by created_at desc limit 1;
    if tg_op = 'INSERT' then
      new.trainer_email := v_own; -- 대리가 만든 예약은 항상 본인 담당
      return new;
    end if;
    if old.trainer_email is not null and old.trainer_email is distinct from v_own then
      raise exception 'not_your_lesson';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    new.trainer_email := old.trainer_email; -- 대리는 담당자를 바꿀 수 없다
    return new;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  -- 관리자(또는 서버): 담당자 값은 비움 / 'owner' / 이 관리자가 지정한 대리 트레이너 이메일만
  if new.trainer_email is not null and new.trainer_email <> 'owner'
     and (tg_op = 'INSERT' or new.trainer_email is distinct from old.trainer_email) then
    new.trainer_email := lower(btrim(new.trainer_email));
    if not exists (select 1 from lesson_delegations d
                   where d.owner_id = new.owner_id and lower(btrim(d.delegate_email)) = new.trainer_email) then
      raise exception '담당자로 고른 트레이너가 대리 지정 목록에 없어요';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function guard_reservation_trainer() from public, anon, authenticated;

drop trigger if exists trg_guard_reservation_trainer on reservations;
create trigger trg_guard_reservation_trainer before insert or update or delete on reservations
  for each row execute function guard_reservation_trainer();

notify pgrst, 'reload schema';

-- ---------- 대리 화면 차감 순서: 먼저 등록한 이용권부터 (2026-11-10) ----------
-- 실행용 파일: supabase/apply-2026-11-10-fifo-deduction.sql (아래와 동일)
-- 2026-11-10 대리 화면 완료/노쇼 차감 순서: "먼저 등록한 이용권부터" — 기존 함수 proxy_set_reservation_status를 같은 내용으로
-- 다시 만들되, 차감할 이용권을 고르는 부분만 바꾼다(관리자 화면과 같은 규칙).
--   예전: 레슨에 묶인 이용권에 잔여가 있으면 그 이용권에서 차감, 소진·보관됐을 때만 먼저 등록한 이용권으로 넘어감.
--   이제: 묶인 이용권이 횟수권이면 그 고객의 잔여 있는 횟수권 중 가장 먼저 등록한 것에서 차감(다 쓰면 다음 이용권).
-- 표·데이터는 바꾸지 않는다(이미 처리된 레슨·사용 횟수·등록 정보 그대로). 앞으로 처리하는 완료/노쇼부터 적용된다.
-- 권한·대리 지정 확인·세션 차감 방식(1회, 총 횟수 안에서)·처리자 기록·담당자 검사는 예전과 같다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create or replace function proxy_set_reservation_status(
  p_reservation_id uuid, p_status text, p_signature_url text default null, p_workout_note text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_r reservations%rowtype;
  v_d lesson_delegations%rowtype;
  v_delta int := 0;
  v_target uuid;
  v_alt uuid;
  v_p products%rowtype;
begin
  if p_status not in ('scheduled', 'done', 'noshow', 'cancelled') then raise exception '잘못된 상태예요'; end if;
  select * into v_r from reservations where id = p_reservation_id for update;
  if not found or v_r.type <> 'pt' or v_r.customer_id is null then raise exception 'not_delegated'; end if;
  v_d := proxy_delegation_for(v_r.customer_id);
  if v_d.id is null or v_d.owner_id <> v_r.owner_id then raise exception 'not_delegated'; end if;

  if p_status in ('done', 'noshow') and v_r.status not in ('done', 'noshow') then v_delta := 1;
  elsif v_r.status in ('done', 'noshow') and p_status not in ('done', 'noshow') then v_delta := -1;
  end if;

  v_target := v_r.product_id;
  if v_delta = 1 and v_target is not null then
    select * into v_p from products where id = v_target;
    -- 먼저 등록한 이용권부터 차감: 묶인 이용권이 횟수권이면, 그 고객의 잔여 있는 유효(보관 안 됨) 횟수권 중
    -- 가장 먼저 등록한 것에서 차감한다(같은 날 등록이면 지금 묶인 이용권 먼저). 기간권 레슨은 그대로 둔다.
    if found and v_p.type = 'session' then
      select id into v_alt from products
        where customer_id = v_r.customer_id and owner_id = v_r.owner_id and type = 'session'
          and archived_at is null and total_sessions - used_sessions > 0
        order by created_at asc, (id = v_r.product_id) desc, id::text asc limit 1;
      if v_alt is null then raise exception '차감할 수 있는 이용권이 없습니다. 담당 트레이너에게 재등록을 요청해주세요'; end if;
      v_target := v_alt;
    end if;
  end if;

  update reservations set
    status = p_status,
    product_id = v_target,
    signature_url = coalesce(p_signature_url, signature_url),
    workout_note = case when p_workout_note is null then workout_note else nullif(btrim(p_workout_note), '') end,
    delegation_id = v_d.id,
    delegate_name = v_d.delegate_name
  where id = v_r.id;

  if v_delta <> 0 and v_target is not null then
    update products set used_sessions = greatest(0, least(total_sessions, used_sessions + v_delta))
      where id = v_target and owner_id = v_r.owner_id and type = 'session';
  end if;

  return jsonb_build_object('switched', v_target is distinct from v_r.product_id, 'delta', v_delta);
end;
$$;

notify pgrst, 'reload schema';

-- ---------- 담당자 검사 장치 바로잡기 (2026-11-11) ----------
-- 실행용 파일: supabase/apply-2026-11-11-trainer-guard-fix.sql (아래와 동일)
-- 2026-11-11 담당자 검사 장치 바로잡기 — 기존 함수 guard_reservation_trainer()만 다시 만든다. 표·데이터는 바꾸지 않는다.
--
-- 문제: 2026-11-09 담당자 기능 이후 관리자가 만든 예약은 기본값 "대표(나)"로 담당자가 'owner'로 저장되는데, 검사 장치가
--       대리 트레이너의 'owner' 레슨 변경을 모두 막았다. 그래서 대리 지정된 고객(예: 가족 공용 세션)에서
--       - 남은 횟수를 반복 예약이 다 잡고 있을 때 "마지막 회차 취소하고 등록"이 오류로 끝나고(마지막 회차가 대표 담당),
--       - 관리자가 잡아 둔 레슨을 대리 트레이너가 완료·노쇼 처리하는 것도 막혔다.
-- 바뀐 규칙(대리 트레이너 계정만 해당, 관리자 계정은 예전과 같음):
--   - 막는 것: 다른 대리 트레이너가 담당자로 정해진 레슨의 변경·취소·완료·삭제(예전과 같음).
--   - 허용: 담당자가 비어 있거나 대표('owner')인 레슨 — 담당자 기능 이전처럼 지정 고객이면 처리할 수 있다.
--   - 대리 트레이너가 그런 레슨을 완료·노쇼로 처리하면 담당자를 그 트레이너로 기록한다(대리 정산에 정확히 잡히도록).
--     그 밖의 변경(이동·취소 등)에서는 담당자를 바꾸지 않는다. 대리 트레이너가 만든 예약은 예전처럼 본인 담당.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create or replace function guard_reservation_trainer() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_uid uuid := auth.uid();
  v_own text;
begin
  if v_role = 'delegate' then
    select lower(btrim(delegate_email)) into v_own from lesson_delegations
      where delegate_user_id = v_uid order by created_at desc limit 1;
    if tg_op = 'INSERT' then
      new.trainer_email := v_own; -- 대리가 만든 예약은 항상 본인 담당
      return new;
    end if;
    -- 다른 대리 트레이너 담당 레슨만 막는다(비어 있음·대표 담당은 지정 고객이면 처리 가능)
    if old.trainer_email is not null and old.trainer_email <> 'owner' and old.trainer_email is distinct from v_own then
      raise exception 'not_your_lesson';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    if new.status in ('done', 'noshow') and old.status not in ('done', 'noshow') and v_own is not null then
      new.trainer_email := v_own; -- 대리가 완료·노쇼 처리한 레슨은 그 트레이너 담당으로 기록
    else
      new.trainer_email := old.trainer_email; -- 그 밖에는 대리가 담당자를 바꿀 수 없다
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  -- 관리자(또는 서버): 담당자 값은 비움 / 'owner' / 이 관리자가 지정한 대리 트레이너 이메일만
  if new.trainer_email is not null and new.trainer_email <> 'owner'
     and (tg_op = 'INSERT' or new.trainer_email is distinct from old.trainer_email) then
    new.trainer_email := lower(btrim(new.trainer_email));
    if not exists (select 1 from lesson_delegations d
                   where d.owner_id = new.owner_id and lower(btrim(d.delegate_email)) = new.trainer_email) then
      raise exception '담당자로 고른 트레이너가 대리 지정 목록에 없어요';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function guard_reservation_trainer() from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ---------- 예약 취소 내역 기록 (2026-11-17) ----------
-- 실행용 파일: supabase/apply-2026-11-17-reservation-cancel-logs.sql (아래와 동일)
-- 2026-11-17 예약 "취소 내역" 기록 — 새 표 하나 + 예약 표에 기록용 트리거 + 기록 방식을 알려 주는 작은 함수 2개를 추가한다.
-- 기존 표의 칸·데이터는 한 줄도 바꾸거나 지우지 않고, 기존 함수(세션 차감·잔여·매출·예약 처리)도 바꾸지 않는다.
-- 무엇을 기록하나:
--   - 예약이 "취소"로 바뀌는 순간(한 건 취소 / 반복 예약 이후 전체 취소 / 꽉 찬 반복에서 밀려서 취소 / 대리 트레이너 취소)
--   - 취소되지 않은 예약이 "삭제"되는 순간(한 건 삭제 / 반복 이후 전체 삭제 / 남은 횟수에 맞춰 정리)
--   완료·노쇼 처리, 시간 변경은 취소가 아니므로 기록하지 않는다. 이미 취소된 예약을 지울 때도 다시 기록하지 않는다.
--   이 파일을 적용한 뒤에 일어난 취소부터 기록된다 — 예전 취소는 기록이 없다(복구하지 않는다).
-- 같은 처리로 묶음: 기록은 취소와 같은 트랜잭션에서 남긴다. 기록을 못 남기면 취소(삭제)도 함께 되돌아가고 화면에 실패 알림이 뜬다.
-- 보기 권한: 관리자 계정만 조회한다. 회원(member)·대리 트레이너(delegate) 계정은 조회 못 하고, 누구도 직접 쓰거나 고치거나 지울 수 없다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create table if not exists reservation_cancel_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,                     -- 예약의 주인(관리자)
  reservation_id uuid not null,               -- 예약을 지워도 기록은 남도록 연결(FK)은 걸지 않는다
  customer_id uuid,
  customer_name text,                         -- 기록 당시 이름(나중에 바뀌거나 보관돼도 그대로)
  product_id uuid,
  product_name text,
  reservation_type text,                      -- pt / misc
  reservation_date date,
  reservation_time text,
  duration int,
  trainer_email text,                         -- 담당자: 비어 있음/'owner' = 대표, 그 밖 = 대리 트레이너 이메일
  trainer_name text,                          -- 기록 당시 담당자 이름(대표 / 대리 트레이너 이름)
  series_id uuid,
  from_series boolean not null default false, -- 반복 예약에서 나온 건인지
  old_status text,                            -- 취소(삭제) 전 상태: scheduled / done / noshow
  cancel_kind text not null check (cancel_kind in ('single', 'series', 'pushed', 'delete', 'other')),
  memo text,                                  -- 취소 사유(선택)
  actor_id uuid,                              -- 취소한 계정(없으면 서버/관리 도구)
  actor_role text not null check (actor_role in ('owner', 'delegate', 'member', 'system')),
  actor_name text,                            -- 대리 트레이너 이름(기록 당시)
  cancelled_at timestamptz not null default now()
);
create index if not exists idx_reservation_cancel_logs_owner on reservation_cancel_logs(owner_id, cancelled_at desc);
create index if not exists idx_reservation_cancel_logs_customer on reservation_cancel_logs(owner_id, customer_id, cancelled_at desc);

alter table reservation_cancel_logs enable row level security;
drop policy if exists "reservation_cancel_logs_owner_select" on reservation_cancel_logs;
create policy "reservation_cancel_logs_owner_select" on reservation_cancel_logs for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
-- 조회만 — 쓰기는 아래 트리거만 한다(앱 계정에는 insert/update/delete 권한이 없다).
revoke all on reservation_cancel_logs from anon, authenticated;
grant select on reservation_cancel_logs to authenticated;
grant select on reservation_cancel_logs to service_role;

-- 예약 표 트리거: 취소·삭제가 일어난 줄마다 한 줄 기록. 실패하면 오류를 그대로 올려 취소 자체를 되돌린다.
-- 취소 방식: 화면이 아래 함수로 알려 준 값(이번 처리 안에서만 유효) → 없으면 "밀려서 취소" 표시(replaced_by) →
--            대리 트레이너면 한 건 취소(대리 화면의 취소는 한 건씩만 된다) → 그 밖은 기타. 삭제는 항상 "예약 삭제".
create or replace function log_reservation_cancel() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_row reservations%rowtype;
  v_kind text := nullif(current_setting('app.cancel_kind', true), '');
  v_memo text := nullif(btrim(coalesce(current_setting('app.cancel_memo', true), '')), '');
  v_actor_role text;
  v_actor_name text;
  v_trainer_name text;
begin
  if tg_op = 'UPDATE' then
    if new.status is distinct from 'cancelled' or old.status = 'cancelled' then return new; end if;
    v_row := new;
    if v_kind is null then
      if new.replaced_by is not null then v_kind := 'pushed';
      elsif v_role = 'delegate' then v_kind := 'single';
      else v_kind := 'other';
      end if;
    end if;
  else -- DELETE
    if old.status = 'cancelled' then return old; end if; -- 이미 취소된 예약은 취소할 때 기록됨(또는 기록 이전 건)
    v_row := old;
    v_kind := 'delete';
  end if;

  if v_uid is null then v_actor_role := 'system';
  elsif v_role = 'delegate' then
    v_actor_role := 'delegate';
    select delegate_name into v_actor_name from lesson_delegations
      where delegate_user_id = v_uid order by created_at desc limit 1;
  elsif v_role = 'member' then v_actor_role := 'member';
  else v_actor_role := 'owner';
  end if;

  if v_row.trainer_email is null or v_row.trainer_email = 'owner' then v_trainer_name := '대표';
  else
    select delegate_name into v_trainer_name from lesson_delegations
      where owner_id = v_row.owner_id and lower(btrim(delegate_email)) = v_row.trainer_email
      order by created_at desc limit 1;
    v_trainer_name := coalesce(v_trainer_name, v_row.trainer_email);
  end if;

  insert into reservation_cancel_logs (owner_id, reservation_id, customer_id, customer_name, product_id, product_name,
    reservation_type, reservation_date, reservation_time, duration, trainer_email, trainer_name, series_id, from_series,
    old_status, cancel_kind, memo, actor_id, actor_role, actor_name)
  values (v_row.owner_id, v_row.id, v_row.customer_id,
    (select name from customers where id = v_row.customer_id),
    v_row.product_id, (select name from products where id = v_row.product_id),
    v_row.type, v_row.date, v_row.time, v_row.duration, v_row.trainer_email, v_trainer_name, v_row.series_id,
    v_row.series_id is not null, old.status,
    v_kind, v_memo, v_uid, v_actor_role, v_actor_name);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke execute on function log_reservation_cancel() from public, anon, authenticated;

drop trigger if exists trg_log_reservation_cancel on reservations;
create trigger trg_log_reservation_cancel after update of status or delete on reservations
  for each row execute function log_reservation_cancel();

-- 화면(관리자)이 취소할 때 "취소 방식·사유"를 함께 알려 주는 함수. 실제 처리는 기존 함수를 그대로 불러서 한다
-- (권한·세션 차감·잔여 규칙이 기존과 완전히 같다). 알려 준 값은 이 처리 안에서만 유효하다.
create or replace function cancel_reservation_logged(p_reservation_id uuid, p_product_id uuid, p_memo text default null)
returns jsonb
language plpgsql
security invoker
as $$
begin
  perform set_config('app.cancel_kind', 'single', true);
  perform set_config('app.cancel_memo', coalesce(p_memo, ''), true);
  return set_reservation_status(p_reservation_id, 'cancelled', p_product_id, '{}'::jsonb);
end;
$$;
revoke execute on function cancel_reservation_logged(uuid, uuid, text) from public, anon;
grant execute on function cancel_reservation_logged(uuid, uuid, text) to authenticated;

create or replace function close_series_from_logged(p_series_id uuid, p_from date, p_delete boolean, p_memo text default null)
returns jsonb
language plpgsql
security invoker
as $$
begin
  perform set_config('app.cancel_kind', 'series', true);
  perform set_config('app.cancel_memo', coalesce(p_memo, ''), true);
  return close_series_from(p_series_id, p_from, p_delete);
end;
$$;
revoke execute on function close_series_from_logged(uuid, date, boolean, text) from public, anon;
grant execute on function close_series_from_logged(uuid, date, boolean, text) to authenticated;

notify pgrst, 'reload schema';

-- ---------- 서명 시트 관리자 서명 입력 (2026-11-23) ----------
-- 실행용 파일: supabase/apply-2026-11-23-admin-signature-entries.sql (아래와 동일)
-- 2026-11-23 서명 시트 "관리자 서명 입력" — 새 표 하나 + 서버 처리 함수 2개를 추가한다.
-- 기존 표의 칸·데이터, 이미 저장된 서명 그림과 기록은 바꾸지 않는다. 세션 차감·잔여·매출·완료 상태도 건드리지 않는다
-- (예약의 "서명 위치" 칸만 채우거나 다시 비운다).
-- 무엇을 하나:
--   - 완료 처리됐지만 서명이 비어 있는 회차에, 관리자(대표)만 서명 그림을 넣을 수 있다(붙여넣기 / 파일).
--   - 넣은 서명은 "관리자 입력"으로 기록(누가·언제·어떤 방식)해서 고객이 직접 한 서명과 구분한다.
--   - 잘못 넣었으면 "관리자 입력" 서명만 지울 수 있고, 지운 사실도 기록으로 남는다. 고객이 직접 한 서명은 못 지운다.
--   - 이미 서명된 회차는 덮어쓰지 못하고, NO SHOW·예정·취소 회차에는 넣지 못한다.
-- 기록은 추가만 된다 — 누구도(관리자 포함) 직접 쓰거나 고치거나 지울 수 없고, 아래 두 함수만 한 줄씩 추가한다.
-- 대리 트레이너·회원 계정은 조회도, 함수 실행도 막힌다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create table if not exists signature_admin_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,                     -- 예약의 주인(관리자)
  reservation_id uuid not null,               -- 예약을 지워도 기록은 남도록 연결(FK)은 걸지 않는다
  customer_id uuid,
  action text not null check (action in ('add', 'remove')),  -- 넣음 / 지움
  signature_path text not null,               -- 넣은(지운) 서명 그림의 보관함 경로
  method text check (method in ('paste', 'file')),           -- 넣은 방식(지움은 비어 있음)
  actor_id uuid not null,                     -- 넣은(지운) 계정
  created_at timestamptz not null default now()
);
create index if not exists idx_signature_admin_entries_owner on signature_admin_entries(owner_id, reservation_id, created_at);

alter table signature_admin_entries enable row level security;
drop policy if exists "signature_admin_entries_owner_select" on signature_admin_entries;
create policy "signature_admin_entries_owner_select" on signature_admin_entries for select
  using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
revoke all on signature_admin_entries from anon, authenticated;
grant select on signature_admin_entries to authenticated;
grant select on signature_admin_entries to service_role;

-- 관리자 서명 넣기: 모든 검사를 서버에서 하고, 서명 칸 채우기와 기록 추가를 한 번에 처리한다(기록 실패 시 함께 취소).
create or replace function admin_attach_signature(p_reservation_id uuid, p_path text, p_method text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_r reservations%rowtype;
begin
  if v_uid is null or v_role in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  if p_method is null or p_method not in ('paste', 'file') then raise exception 'bad_method'; end if;
  if p_path is null or p_path not like v_uid::text || '/admin/%' or position('..' in p_path) > 0 then raise exception 'bad_path'; end if;
  select * into v_r from reservations where id = p_reservation_id and owner_id = v_uid for update;
  if not found then raise exception 'not_found'; end if;
  if v_r.status <> 'done' then raise exception 'not_done'; end if;          -- NO SHOW·예정·취소에는 넣지 않는다
  if v_r.signature_url is not null then raise exception 'already_signed'; end if; -- 이미 서명된 회차는 덮어쓰지 않는다
  update reservations set signature_url = p_path where id = v_r.id returning * into v_r;
  insert into signature_admin_entries (owner_id, reservation_id, customer_id, action, signature_path, method, actor_id)
    values (v_r.owner_id, v_r.id, v_r.customer_id, 'add', p_path, p_method, v_uid);
  return to_jsonb(v_r);
end;
$$;
revoke execute on function admin_attach_signature(uuid, text, text) from public, anon;
grant execute on function admin_attach_signature(uuid, text, text) to authenticated;

-- 관리자 입력 서명 지우기: 지금 서명이 "관리자가 넣은 그 그림"일 때만 비운다. 고객이 직접 한 서명은 거절.
create or replace function admin_remove_signature(p_reservation_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_r reservations%rowtype;
  v_last signature_admin_entries%rowtype;
begin
  if v_uid is null or v_role in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  select * into v_r from reservations where id = p_reservation_id and owner_id = v_uid for update;
  if not found then raise exception 'not_found'; end if;
  select * into v_last from signature_admin_entries
    where reservation_id = v_r.id and owner_id = v_uid order by created_at desc, id desc limit 1;
  if v_r.signature_url is null or v_last.id is null or v_last.action <> 'add' or v_last.signature_path is distinct from v_r.signature_url then
    raise exception 'not_admin_signature';
  end if;
  update reservations set signature_url = null where id = v_r.id returning * into v_r;
  insert into signature_admin_entries (owner_id, reservation_id, customer_id, action, signature_path, method, actor_id)
    values (v_r.owner_id, v_r.id, v_r.customer_id, 'remove', v_last.signature_path, null, v_uid);
  return to_jsonb(v_r);
end;
$$;
revoke execute on function admin_remove_signature(uuid) from public, anon;
grant execute on function admin_remove_signature(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---------- 실시간 반영 대상 등록 (2026-12-07) ----------
-- 실행용 파일: supabase/apply-2026-12-07-realtime-publication.sql (아래와 동일)
-- 2026-12-07 실시간 반영 — 예약·이용권·잔금·회원 표를 Supabase 실시간 대상 목록(supabase_realtime)에 "추가 등록"만 한다.
-- 표 구조·데이터·권한·함수는 바꾸지 않는다. 이미 등록돼 있으면 건너뛰고, 실시간 목록이 없는 DB(시험용 등)에서는 아무것도 안 한다.
-- 화면은 이 알림을 "무언가 바뀌었다"는 신호로만 쓰고, 실제 데이터는 평소처럼 권한(RLS) 검사를 거쳐 다시 불러온다.
-- Supabase 실시간은 RLS를 따르므로, 대리 트레이너·회원 계정은 볼 권한이 없는 예약·이용권 변경 알림을 받지 않는다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'supabase_realtime 실시간 목록이 없어 건너뜀';
    return;
  end if;
  foreach t in array array['reservations', 'products', 'payment_collections', 'customers'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ---------- 페이롤 수업료 비율 이력 (2026-12-09) ----------
-- 실행용 파일: supabase/apply-2026-12-09-payroll-rates.sql (아래와 동일)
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

-- ---------- 환불·다운그레이드 정산 안내서 (2026-12-27) ----------
-- 실행용 파일: supabase/apply-2026-12-27-refund-requests.sql (아래와 동일)
-- 2026-12-27 환불·다운그레이드 "정산 안내서" — 새 표 3개와 새 함수 3개를 추가만 하는 변경 파일.
-- 기존 표·데이터·함수는 한 줄도 바꾸거나 지우지 않는다. 이용권(횟수·상태)·결제·매출에는 아무것도 반영하지 않는다(서류 단계).
--
--   refund_requests        대표가 발행한 정산 안내서. 발행 순간 고객에게 보여줄 내용을 그대로(스냅샷) 저장하고, 링크 토큰·만료일을 가진다.
--   refund_request_events  진행 기록: 발행 / 예외 승인 / 취소 / 고객 제출 — 시각·사유와 함께 쌓기만 한다.
--   refund_submissions     고객 제출: 은행·계좌번호(서버에서 암호화한 값 + 뒤 4자리)·예금주·동의 시각·서명 그림 위치·접속 정보.
--
-- 세 표 모두 "추가만" 가능하다 — 고치기(update)·지우기(delete) 권한은 누구에게도 주지 않는다.
-- 상태(발행됨/서명 완료/취소됨/만료됨)는 행을 바꾸지 않고 쌓인 기록과 만료일로 판단한다.
-- 대표(관리자) 계정만 조회·발행·취소할 수 있다. 회원(member)·대리 트레이너(delegate)·비로그인(anon)은 조회도 못 한다.
-- 고객 제출은 로그인 없는 링크 화면에서 서버(service_role)만 submit_refund_request 함수로 저장한다.
-- Supabase 대시보드 > SQL Editor에 붙여넣고 Run. 다시 실행해도 안전하다.

create table if not exists refund_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  product_id uuid not null references products(id),
  customer_id uuid not null references customers(id),
  kind text not null check (kind in ('refund', 'downgrade')),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and (snapshot->>'refundAmount') ~ '^[0-9]+$' and (snapshot->>'refundAmount')::numeric > 0),
  -- 링크 토큰: gen_random_uuid() 두 개(각 122비트 랜덤)를 이은 64자 16진수 — 추측 불가능(판매 서명 링크와 같은 방식)
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  expires_at timestamptz not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_refund_requests_owner on refund_requests(owner_id, product_id, created_at);

create table if not exists refund_request_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) default auth.uid(),
  request_id uuid not null references refund_requests(id),
  action text not null check (action in ('issued', 'exception_approved', 'cancelled', 'submitted')),
  reason text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_refund_request_events_req on refund_request_events(request_id, created_at);

create table if not exists refund_submissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  request_id uuid not null unique references refund_requests(id), -- 안내서 1건에 제출 1건만
  bank text not null check (length(btrim(bank)) between 1 and 30),
  account_cipher text not null check (account_cipher like 'v1:%'), -- 서버에서 AES-256-GCM으로 암호화한 값(열쇠는 DB 밖)
  account_last4 text not null check (account_last4 ~ '^[0-9]{1,4}$'),
  account_holder text not null check (length(btrim(account_holder)) between 1 and 40),
  privacy_agreed_at timestamptz not null,
  content_agreed_at timestamptz not null,
  signature_path text not null,
  client_ip text,
  user_agent text,
  submitted_at timestamptz not null default now()
);

alter table refund_requests enable row level security;
alter table refund_request_events enable row level security;
alter table refund_submissions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'refund_requests' and policyname = 'refund_requests_owner_select') then
    create policy "refund_requests_owner_select" on refund_requests for select
      using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'refund_requests' and policyname = 'refund_requests_owner_insert') then
    create policy "refund_requests_owner_insert" on refund_requests for insert
      with check (owner_id = auth.uid() and created_by = auth.uid()
                  and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'refund_request_events' and policyname = 'refund_request_events_owner_select') then
    create policy "refund_request_events_owner_select" on refund_request_events for select
      using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'refund_request_events' and policyname = 'refund_request_events_owner_insert') then
    create policy "refund_request_events_owner_insert" on refund_request_events for insert
      with check (owner_id = auth.uid() and action in ('issued', 'exception_approved', 'cancelled')
                  and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'refund_submissions' and policyname = 'refund_submissions_owner_select') then
    create policy "refund_submissions_owner_select" on refund_submissions for select
      using (owner_id = auth.uid() and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('member', 'delegate'));
  end if;
end $$;
-- 권한: 조회·추가만. 고객 제출 표는 대표도 조회만(추가는 서버 함수만).
revoke all on refund_requests, refund_request_events, refund_submissions from anon, authenticated;
grant select, insert on refund_requests, refund_request_events to authenticated;
grant select on refund_submissions to authenticated;
grant select, insert on refund_requests, refund_request_events, refund_submissions to service_role;

-- 발행: 안내서 + "발행" 기록(+ 예외 승인 기록)을 한 번에 만든다. 같은 이용권에 진행 중이거나 이미 서명된 안내서가 있으면 막는다.
-- p_exceptions: [{"type": "transferred" | "expired" | "transferred_out", "reason": "..."}]
create or replace function issue_refund_request(p_product_id uuid, p_kind text, p_snapshot jsonb, p_expires_days int, p_exceptions jsonb default '[]'::jsonb)
returns refund_requests
language plpgsql
security invoker
as $$
declare
  v_product products%rowtype;
  v_req refund_requests%rowtype;
  v_ex jsonb;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  select * into v_product from products where id = p_product_id and owner_id = auth.uid();
  if not found then raise exception '이용권을 찾을 수 없어요'; end if;
  if p_expires_days is null or p_expires_days < 1 or p_expires_days > 30 then raise exception '링크 유효기간이 올바르지 않아요'; end if;
  perform pg_advisory_xact_lock(hashtext('refund:' || p_product_id::text));
  if exists (
    select 1 from refund_requests r
    where r.product_id = p_product_id
      and not exists (select 1 from refund_request_events e where e.request_id = r.id and e.action = 'cancelled')
      and (exists (select 1 from refund_submissions s where s.request_id = r.id) or r.expires_at > now())
  ) then
    raise exception '이 이용권에 진행 중이거나 이미 서명된 정산 안내가 있어요. 진행 중이면 먼저 취소해주세요';
  end if;
  insert into refund_requests (product_id, customer_id, kind, snapshot, expires_at)
  values (p_product_id, v_product.customer_id, p_kind, p_snapshot, now() + make_interval(days => p_expires_days))
  returning * into v_req;
  insert into refund_request_events (request_id, action, detail)
  values (v_req.id, 'issued', jsonb_build_object('kind', p_kind, 'refundAmount', p_snapshot->'refundAmount', 'expiresAt', v_req.expires_at));
  for v_ex in select * from jsonb_array_elements(coalesce(p_exceptions, '[]'::jsonb)) loop
    if length(btrim(coalesce(v_ex->>'reason', ''))) = 0 then raise exception '예외로 진행하려면 사유를 적어주세요'; end if;
    insert into refund_request_events (request_id, action, reason, detail)
    values (v_req.id, 'exception_approved', btrim(v_ex->>'reason'), jsonb_build_object('type', v_ex->>'type'));
  end loop;
  return v_req;
end;
$$;
revoke execute on function issue_refund_request(uuid, text, jsonb, int, jsonb) from public, anon;
grant execute on function issue_refund_request(uuid, text, jsonb, int, jsonb) to authenticated;

-- 취소: 링크는 즉시 "취소됨"이 된다(행은 그대로, 기록만 추가). 고객이 서명·제출한 안내는 사유가 있어야 취소된다(2026-12-29).
create or replace function cancel_refund_request(p_id uuid, p_reason text default null)
returns void
language plpgsql
security invoker
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('member', 'delegate') then raise exception 'not_allowed'; end if;
  perform 1 from refund_requests where id = p_id and owner_id = auth.uid();
  if not found then raise exception '정산 안내를 찾을 수 없어요'; end if;
  perform pg_advisory_xact_lock(hashtext('refund-req:' || p_id::text));
  if exists (select 1 from refund_request_events where request_id = p_id and action = 'cancelled') then raise exception '이미 취소된 안내예요'; end if;
  if exists (select 1 from refund_submissions where request_id = p_id) and length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception '고객이 서명까지 한 안내를 취소하려면 사유를 적어주세요';
  end if;
  insert into refund_request_events (request_id, action, reason, detail)
  values (p_id, 'cancelled', nullif(btrim(coalesce(p_reason, '')), ''),
    case when exists (select 1 from refund_submissions where request_id = p_id) then jsonb_build_object('afterSubmission', true) else null end);
end;
$$;
revoke execute on function cancel_refund_request(uuid, text) from public, anon;
grant execute on function cancel_refund_request(uuid, text) to authenticated;


-- 고객 제출(로그인 없는 링크 화면 → 서버가 service_role로 호출): 토큰 확인 → 취소·만료·이미 제출 여부를 잠금 상태에서 다시 확인 →
-- 제출 1건 + "제출" 기록을 한 번에 저장한다. 하나라도 실패하면 아무것도 남지 않는다.
create or replace function submit_refund_request(p_token text, p_bank text, p_account_cipher text, p_account_last4 text, p_account_holder text,
  p_signature_path text, p_privacy_agreed_at timestamptz, p_content_agreed_at timestamptz, p_client_ip text, p_user_agent text)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_req refund_requests%rowtype;
  v_sub refund_submissions%rowtype;
begin
  select * into v_req from refund_requests where token = p_token;
  if not found then raise exception 'invalid_token'; end if;
  perform pg_advisory_xact_lock(hashtext('refund-req:' || v_req.id::text));
  if exists (select 1 from refund_request_events where request_id = v_req.id and action = 'cancelled') then raise exception 'cancelled'; end if;
  if exists (select 1 from refund_submissions where request_id = v_req.id) then raise exception 'already_submitted'; end if;
  if v_req.expires_at < now() then raise exception 'expired'; end if;
  insert into refund_submissions (owner_id, request_id, bank, account_cipher, account_last4, account_holder, privacy_agreed_at, content_agreed_at,
    signature_path, client_ip, user_agent)
  values (v_req.owner_id, v_req.id, btrim(p_bank), p_account_cipher, p_account_last4, btrim(p_account_holder), p_privacy_agreed_at, p_content_agreed_at,
    p_signature_path, left(p_client_ip, 100), left(p_user_agent, 300))
  returning * into v_sub;
  insert into refund_request_events (owner_id, request_id, action) values (v_req.owner_id, v_req.id, 'submitted');
  return jsonb_build_object('requestId', v_req.id, 'submittedAt', v_sub.submitted_at);
end;
$$;
revoke execute on function submit_refund_request(text, text, text, text, text, text, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function submit_refund_request(text, text, text, text, text, text, timestamptz, timestamptz, text, text) to service_role;

notify pgrst, 'reload schema';
