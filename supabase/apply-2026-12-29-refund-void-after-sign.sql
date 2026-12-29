-- 환불·다운그레이드 정산 안내서: 고객이 서명·제출까지 한 안내도 대표가 "취소"할 수 있게 (2026-12-29)
-- 바뀌는 것: 취소 함수(cancel_refund_request) 하나만 다시 만든다. 표·열·기존 기록은 건드리지 않는다(지우거나 고치는 명령 없음).
-- - 서명 전 안내: 지금처럼 사유 없이도 취소 가능
-- - 서명·제출된 안내: 사유를 꼭 적어야 취소 가능. 고객이 입력한 계좌·서명은 그대로 기록으로 남고 "취소" 기록만 추가된다.
-- - 취소된 안내가 있는 이용권은 새 안내를 다시 발행할 수 있다(발행 함수는 이미 취소된 안내를 빼고 확인함 — 바꾸지 않음).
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

notify pgrst, 'reload schema';
