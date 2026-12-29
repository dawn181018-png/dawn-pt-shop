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

-- 취소: 고객이 아직 제출하지 않은 안내서만. 링크는 즉시 "취소됨"이 된다(행은 그대로, 기록만 추가).
-- (2026-12-29) 서명 후 취소 규칙으로 맞춤 — 이 파일을 다시 실행해도 예전 규칙으로 돌아가지 않게.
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
