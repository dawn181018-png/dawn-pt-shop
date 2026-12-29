-- 자동 점검: 핵심 기능 회귀 시험(시험용 빈 DB 전용 — 운영 DB에는 절대 실행하지 않는다).
-- 빈 DB에 00_mock_supabase.sql → supabase/schema.sql(전체 구조)을 설치한 뒤 이 파일을 실행한다(tests/db/run.sh).
-- 모든 확인은 실패하면 바로 오류로 멈추고(psql ON_ERROR_STOP), 통과하면 "PASS ..."를 남긴다.
-- 새 기능을 만들 때마다 그 기능의 시험을 여기에 더한다(docs/CHECKLIST.md 참고).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset format unaligned
\pset tuples_only on

-- ---------- 시험 도우미 ----------
create or replace function public.t_login(uid text, approle text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'app_metadata', json_build_object('role', approle))::text, false);
$$;
create or replace function public.t_ok(cond boolean, label text) returns text language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', label; end if;
  return 'PASS ' || label;
end $$;
create or replace function public.t_err(sql text, needle text, label text) returns text language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if position(needle in sqlerrm) > 0 then return 'PASS ' || label; end if;
    raise exception 'FAIL: % (다른 오류: %)', label, sqlerrm;
  end;
  raise exception 'FAIL: % (막혀야 하는데 통과됨)', label;
end $$;
grant execute on function public.t_login(text, text), public.t_ok(boolean, text), public.t_err(text, text, text) to authenticated, anon;

-- ---------- 시험 데이터(가짜) ----------
-- A = 관리자, B = 다른 관리자, M = 회원(c1에 연결), D = 대리 트레이너 장재혁, E = 대리 트레이너 박코치
insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-00000000000a','a@test'),('00000000-0000-0000-0000-00000000000b','b@test'),
 ('00000000-0000-0000-0000-0000000000aa','m@test'),('00000000-0000-0000-0000-0000000000dd','d@test'),
 ('00000000-0000-0000-0000-0000000000ee','e@test');
insert into customers(id, owner_id, name, auth_user_id) values
 ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','회원1','00000000-0000-0000-0000-0000000000aa'),
 ('c0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','회원2',null),
 ('c0000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','가족',null);
insert into products(id, owner_id, customer_id, name, type, total_sessions, used_sessions, price, paid_amount, created_at) values
 ('a0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000001','PT 10회','session',10,0,1000000,1000000,'2026-01-01 00:00+09'),
 ('a0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000002','PT 10회(먼저)','session',10,9,1000000,1000000,'2026-02-01 00:00+09'),
 ('a0000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000002','PT 10회(나중·중복)','session',10,0,1000000,1000000,'2026-02-02 00:00+09'),
 ('a0000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000003','PT 10회(가족)','session',10,4,2000000,1000000,'2026-03-01 00:00+09');
insert into lesson_delegations(id, owner_id, delegate_name, delegate_email, customer_ids, starts_on, ends_on, delegate_user_id) values
 ('d0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','장재혁','jang@test.com',
   array['c0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000003']::uuid[],'2020-01-01',null,'00000000-0000-0000-0000-0000000000dd'),
 ('d0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','박코치','park@test.com',
   array['c0000000-0000-0000-0000-000000000003']::uuid[],'2020-01-01',null,'00000000-0000-0000-0000-0000000000ee');

\echo '== 1. 관리자 완료·노쇼·되돌리기 차감'
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into reservations(id, owner_id, customer_id, product_id, date, time, duration, status, type) values
 ('b0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001', current_date + 1,'10:00',50,'scheduled','pt');
set role authenticated;
select (set_reservation_status('b0000000-0000-0000-0000-000000000001','done','a0000000-0000-0000-0000-000000000001','{}'::jsonb)) is not null;
reset role;
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000001') = 1, '완료 → 1회 차감');
set role authenticated;
select (set_reservation_status('b0000000-0000-0000-0000-000000000001','scheduled','a0000000-0000-0000-0000-000000000001','{}'::jsonb)) is not null;
reset role;
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000001') = 0, '완료 되돌리기 → 1회 복구');
set role authenticated;
select (set_reservation_status('b0000000-0000-0000-0000-000000000001','noshow','a0000000-0000-0000-0000-000000000001','{}'::jsonb)) is not null;
reset role;
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000001') = 1, '노쇼 → 1회 차감');
select t_ok((select actor_role from reservation_status_logs where reservation_id = 'b0000000-0000-0000-0000-000000000001' order by changed_at desc limit 1) = 'owner', '처리자 기록: 관리자');

\echo '== 2. 먼저 등록한 이용권부터 차감(대리 완료)'
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into reservations(id, owner_id, customer_id, product_id, date, time, duration, status, type) values
 ('b0000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000003', current_date + 1,'10:00',50,'scheduled','pt'),
 ('b0000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000003', current_date + 2,'10:00',50,'scheduled','pt');
set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select (proxy_set_reservation_status('b0000000-0000-0000-0000-000000000021','done','x/delegated/1.png',null)) is not null;
select (proxy_set_reservation_status('b0000000-0000-0000-0000-000000000022','done','x/delegated/2.png',null)) is not null;
reset role;
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000002') = 10, '나중 이용권에 묶인 레슨도 먼저 이용권에서 차감(9→10)');
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000003') = 1, '먼저 이용권을 다 쓰면 다음 이용권(0→1)');
select t_ok((select actor_role from reservation_status_logs where reservation_id = 'b0000000-0000-0000-0000-000000000021' order by changed_at desc limit 1) = 'delegate', '처리자 기록: 대리');

\echo '== 3. 반복 예약이 남은 횟수를 다 잡은 고객: 마지막 회차 취소하고 등록'
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into reservation_series(id, owner_id, customer_id, weekdays, time, duration, skip_holidays)
 values ('e0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000003', array[0,1,2,3,4,5,6], '10:00', 50, false);
insert into reservations(owner_id, customer_id, product_id, series_id, date, time, duration, status, type, trainer_email)
 select '00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000004','e0000000-0000-0000-0000-000000000001', current_date + g, '10:00', 50, 'scheduled', 'pt', 'owner'
 from generate_series(3, 8) g;
select t_ok(customer_unbooked_sessions('00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000003') = 0, '준비: 더 잡을 수 있는 예약 0회');
set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_err($$select proxy_add_reservations('c0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000004', array[current_date + 1], '15:00', 50)$$, '남은 횟수보다 많이', '대리: 남은 횟수 초과 예약은 막힘');
reset role;
select id as last_id from reservations where series_id = 'e0000000-0000-0000-0000-000000000001' and status = 'scheduled' order by date desc limit 1 \gset
set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_ok((proxy_add_lesson_replacing_last('c0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000004', current_date + 1, '15:00', 50, :'last_id')) ? 'createdId',
  '대리: 대표 담당 반복의 마지막 회차 취소하고 등록(2026-11-11 오류 재발 방지)');
reset role;
select t_ok((select status from reservations where id = :'last_id') = 'cancelled', '마지막 회차는 취소됨');
select t_ok((select count(*) from reservations where customer_id = 'c0000000-0000-0000-0000-000000000003' and status = 'scheduled') = 6, '예약 수는 남은 횟수(6) 그대로');
select t_ok((select trainer_email from reservations where customer_id = 'c0000000-0000-0000-0000-000000000003' and date = current_date + 1) = 'jang@test.com', '대리가 만든 레슨은 대리 본인 담당');
select id as last2 from reservations where series_id = 'e0000000-0000-0000-0000-000000000001' and status = 'scheduled' order by date desc limit 1 \gset
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_ok((add_lesson_replacing_last('c0000000-0000-0000-0000-000000000003','a0000000-0000-0000-0000-000000000004', current_date + 1, '18:00', 50, '', :'last2')) ? 'created', '관리자: 마지막 회차 취소하고 등록');
reset role;

\echo '== 4. 담당자와 대리 트레이너 권한'
select id as own_lesson from reservations where series_id = 'e0000000-0000-0000-0000-000000000001' and status = 'scheduled' order by date limit 1 \gset
select id as park_lesson from reservations where series_id = 'e0000000-0000-0000-0000-000000000001' and status = 'scheduled' order by date limit 1 offset 1 \gset
select t_login('00000000-0000-0000-0000-00000000000a', '');
update reservations set trainer_email = 'park@test.com' where id = :'park_lesson';
select t_err($$update reservations set trainer_email = 'nobody@x.com' where id = '$$ || :'own_lesson' || $$'$$, '목록에 없어요', '관리자: 없는 트레이너는 담당자로 못 정함');
set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_err($$select proxy_set_reservation_status('$$ || :'park_lesson' || $$','done',null,null)$$, 'not_your_lesson', '대리: 다른 강사 담당 레슨 완료 막힘');
select t_err($$select proxy_move_reservation('$$ || :'park_lesson' || $$', current_date + 20, '09:00', 50)$$, 'not_your_lesson', '대리: 다른 강사 담당 레슨 이동 막힘');
select (proxy_set_reservation_status(:'own_lesson','done','x/delegated/3.png',null)) is not null;
reset role;
select t_ok((select trainer_email from reservations where id = :'own_lesson') = 'jang@test.com', '대리: 대표 담당 레슨 완료 가능 → 담당자가 대리로 기록');
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000004') = 5, '대리 완료도 1회 차감(4→5)');

\echo '== 5. 미수금 결제(잔금)'
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_err($$select collect_unpaid_payment('a0000000-0000-0000-0000-000000000004', 1000001, current_date, 'card', gen_random_uuid())$$, '남은 미수금', '남은 미수금보다 많이 못 받음');
select t_err($$select collect_unpaid_payment('a0000000-0000-0000-0000-000000000004', 0, current_date, 'card', gen_random_uuid())$$, '0원보다', '0원 못 받음');
select (collect_unpaid_payment('a0000000-0000-0000-0000-000000000004', 400000, current_date, 'card', 'f0000000-0000-0000-0000-000000000001'))->>'id' as col1 \gset
select t_ok((collect_unpaid_payment('a0000000-0000-0000-0000-000000000004', 400000, current_date, 'card', 'f0000000-0000-0000-0000-000000000001'))->>'id' = :'col1', '같은 요청 두 번 → 기록 1건');
select t_ok((select count(*) from payment_collections) = 1, '잔금 기록 1건');
select t_err($$update products set paid_amount = 2000000 where id = 'a0000000-0000-0000-0000-000000000004'$$, '미수금 결제', '처음 결제 + 잔금이 판매가를 넘게 못 고침');
select (cancel_payment_collection(:'col1', '시험 취소')) is not null;
select t_ok((select cancelled_at is not null from payment_collections where id = :'col1'), '결제 취소: 기록은 남고 취소 표시');
reset role;

\echo '== 6. 판매 건 삭제(보관)'
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_err($$select delete_product('a0000000-0000-0000-0000-000000000004', '환불')$$, '사용된', '사용된 판매 건은 삭제 막힘');
reset role;

\echo '== 8. 판매 확정(상품판매·고객 상세 "상품(이용권) 추가"가 같이 쓰는 저장 경로)'
-- 관리자가 서명 대기 건을 만들고(현장 서명이면 바로) 서버가 confirm_pending_sale로 확정 → 이용권 + 계약서 서명 기록이 함께 생긴다.
select count(*) as prod0 from products \gset
select count(*) as sig0 from contract_signatures \gset
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into pending_sales(id, owner_id, customer_id, product, contract_version)
 values ('f1000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000001',
  '{"name":"PT 20회","type":"session","totalSessions":20,"startDate":"2026-11-11","endDate":"","sessionDuration":50,"listPrice":1500000,"price":1400000,"paidAmount":1000000,"paymentMethod":"card"}'::jsonb, 'v1');
reset role;
select token as sale_token from pending_sales where id = 'f1000000-0000-0000-0000-000000000001' \gset
select (confirm_pending_sale(:'sale_token', 'a/contracts/test.png'))->>'productId' as sold_pid \gset
select t_ok((select count(*) from products) = :prod0 + 1, '판매 확정 → 이용권 1개 생김');
select t_ok((select count(*) from contract_signatures where product_id = :'sold_pid') = 1, '판매 확정 → 계약서 서명 기록이 같은 이용권에 연결');
select t_ok((select status from pending_sales where id = 'f1000000-0000-0000-0000-000000000001') = 'signed', '서명 대기 건은 "서명 완료"로 바뀜');
select t_ok((select total_sessions = 20 and used_sessions = 0 and price = 1400000 and paid_amount = 1000000 and customer_id = 'c0000000-0000-0000-0000-000000000001'
             from products where id = :'sold_pid'), '입력한 그대로 저장(20회·사용 0·판매가 1,400,000·결제 1,000,000·그 고객)');
select t_ok((select price - paid_amount from products where id = :'sold_pid') = 400000, '미수금 400,000원은 기존 규칙대로(판매가 − 결제금액)');
select t_err($$select confirm_pending_sale('$$ || :'sale_token' || $$', 'x.png')$$, 'not_pending', '같은 판매를 두 번 확정할 수 없음');
-- 중간에 닫기(취소): 서명 대기 건만 취소되고 이용권·서명 기록은 생기지 않는다
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into pending_sales(id, owner_id, customer_id, product) values ('f1000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000001','{"name":"PT 10회","type":"session","totalSessions":10,"price":500000,"paidAmount":500000,"paymentMethod":"card"}'::jsonb);
update pending_sales set status = 'cancelled' where id = 'f1000000-0000-0000-0000-000000000002';
reset role;
select t_ok((select count(*) from products) = :prod0 + 1 and (select count(*) from contract_signatures) = :sig0 + 1, '취소한 판매는 이용권·서명 기록을 만들지 않음');
set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_ok((select count(*) from pending_sales) = 0, '대리: 판매 대기 건 조회 0건');
reset role;

\echo '== 9. 수동조정·이용권 양도(기존 기능 그대로)'
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (adjust_used_sessions(:'sold_pid', 1)) is not null;
reset role;
select t_ok((select used_sessions from products where id = :'sold_pid') = 1, '수동조정 +1');
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (adjust_used_sessions(:'sold_pid', -1)) is not null;
select (transfer_pass(:'sold_pid', '[{"customer_id":"c0000000-0000-0000-0000-000000000002","sessions":5,"amount":0,"payment_method":"cash"}]'::jsonb)) is not null;
reset role;
select t_ok((select used_sessions from products where id = :'sold_pid') = 5, '수동조정 −1 뒤 양도 5회 → 원래 이용권 사용 5');
select t_ok((select count(*) from pass_transfers where source_product_id = :'sold_pid') = 1
            and (select total_sessions from products p join pass_transfers t on t.recipient_product_id = p.id where t.source_product_id = :'sold_pid') = 5,
  '양도 기록 1건 + 받는 사람에게 5회 이용권');

\echo '== 7. 계정별 접근 권한'
set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000aa', 'member');
select t_ok((select count(*) from reservations) = 0, '회원: 예약 표 직접 조회 0건');
select t_ok((select count(*) from payment_collections) = 0, '회원: 잔금 기록 0건');
select t_ok((select count(*) from reservation_status_logs) = 0, '회원: 처리자 기록 0건');
select t_ok((select count(*) from delegate_settlements) = 0, '회원: 정산 기록 0건');
-- 이용 패턴 카드(대표 전용) 서버 차단 확인: 회원은 본인 것 외 이용권·고객을 못 본다
select t_ok((select count(*) from products p where not exists (select 1 from customers c where c.id = p.customer_id and c.auth_user_id = auth.uid())) = 0, '회원: 남의 이용권 0건');
select t_ok((select count(*) from customers where auth_user_id is distinct from auth.uid()) = 0, '회원: 다른 고객 0건');
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_ok((select count(*) from reservations) = 0, '대리: 예약 표 직접 조회 0건');
select t_ok((select count(*) from payment_collections) = 0, '대리: 잔금 기록 0건');
select t_ok((select count(*) from products) = 0, '대리: 판매 건 직접 조회 0건');
select t_ok((select count(*) from customers) = 0, '대리: 고객 표 직접 조회 0건');
select t_err($$select collect_unpaid_payment('a0000000-0000-0000-0000-000000000004', 1000, current_date, 'card', gen_random_uuid())$$, 'not_allowed', '대리: 잔금 받기 막힘');
select t_login('00000000-0000-0000-0000-00000000000b', '');
select t_ok((select count(*) from reservations) = 0, '다른 관리자: 남의 예약 0건');
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_err($$delete from reservation_status_logs$$, 'permission denied', '관리자도 처리자 기록 삭제 불가');
select t_err($$update delegate_settlements set total_amount = 1$$, 'permission denied', '관리자도 정산 기록 수정 불가');
reset role;
set role anon;
select t_err($$select * from payment_collections$$, 'permission denied', '비로그인: 잔금 기록 조회 막힘');
reset role;

\echo '== 10. 예약 취소 내역 기록(2026-11-17) — 경로마다 1건, 완료·노쇼·시간 변경은 기록 안 함, 실패하면 취소도 안 됨'
reset role;
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into customers(id, owner_id, name) values ('c0000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','취소시험');
insert into products(id, owner_id, customer_id, name, type, total_sessions, used_sessions, price, paid_amount, created_at) values
 ('a0000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','PT 10회(취소시험)','session',10,0,1000000,1000000,'2026-04-01 00:00+09');
insert into reservation_series(id, owner_id, customer_id, weekdays, time, duration, skip_holidays)
 values ('e0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004', array[0,1,2,3,4,5,6], '11:00', 50, false);
insert into reservations(id, owner_id, customer_id, product_id, series_id, date, time, duration, status, type, trainer_email) values
 ('b1000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005',null, current_date + 1,'09:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005','e0000000-0000-0000-0000-000000000002', current_date + 2,'11:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005','e0000000-0000-0000-0000-000000000002', current_date + 3,'11:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005','e0000000-0000-0000-0000-000000000002', current_date + 4,'11:00',50,'scheduled','pt','jang@test.com'),
 ('b1000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005','e0000000-0000-0000-0000-000000000002', current_date + 5,'11:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005',null, current_date + 1,'12:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005',null, current_date - 1,'08:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005',null, current_date - 2,'08:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005',null, current_date + 6,'08:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005',null, current_date + 7,'08:00',50,'scheduled','pt','owner'),
 ('b1000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000003',null, current_date + 1,'13:00',50,'scheduled','pt','owner');
select t_ok((select count(*) from reservation_cancel_logs where reservation_id::text like 'b1%') = 0, '준비: 새 예약 등록만으로는 기록 없음');
select t_ok((select count(*) from reservation_cancel_logs where cancel_kind = 'pushed') = 2, '밀려서 취소(3번 시험의 대리·관리자 두 경로) → 2건');
select t_ok((select actor_role = 'delegate' and actor_name = '장재혁' and trainer_name = '대표' and from_series
  from reservation_cancel_logs where cancel_kind = 'pushed' order by cancelled_at limit 1), '밀려서 취소: 대리 이름·담당(대표)·반복 여부 기록');
select count(*) as products_before from products \gset

set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (cancel_reservation_logged('b1000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000005','감기')) is not null;
select (cancel_reservation_logged('b1000000-0000-0000-0000-000000000006','a0000000-0000-0000-0000-000000000005',null)) is not null;
reset role;
select t_ok((select count(*) from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000001') = 1, '한 건 취소 → 기록 1건');
select t_ok((select cancel_kind = 'single' and memo = '감기' and actor_role = 'owner' and trainer_name = '대표' and customer_name = '취소시험'
  and product_name = 'PT 10회(취소시험)' and old_status = 'scheduled' and not from_series and reservation_time = '09:00'
  from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000001'), '한 건 취소: 회원·이용권·시간·담당·사유 기록');
select t_ok((select memo is null from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000006'), '사유를 비워도 취소되고 기록됨');
select t_ok((select status from reservations where id = 'b1000000-0000-0000-0000-000000000001') = 'cancelled', '취소 결과는 기존과 같음(상태=취소, 줄은 남음)');

set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (close_series_from_logged('e0000000-0000-0000-0000-000000000002', current_date + 3, false, '휴가')) is not null;
reset role;
select t_ok((select count(*) from reservation_cancel_logs where series_id = 'e0000000-0000-0000-0000-000000000002' and cancel_kind = 'series') = 3, '반복 이후 전체 취소 → 취소된 3건 각각 기록');
select t_ok((select bool_and(from_series and memo = '휴가') from reservation_cancel_logs where series_id = 'e0000000-0000-0000-0000-000000000002'), '반복 취소: 반복 여부·사유 기록');
select t_ok((select trainer_name from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000004') = '장재혁', '담당 강사(대리) 이름 기록');
select t_ok((select status from reservations where id = 'b1000000-0000-0000-0000-000000000002') = 'scheduled', '반복 취소 시작일 앞 회차는 그대로');

set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (set_reservation_status('b1000000-0000-0000-0000-000000000008','done','a0000000-0000-0000-0000-000000000005','{}'::jsonb)) is not null;
select (set_reservation_status('b1000000-0000-0000-0000-000000000009','noshow','a0000000-0000-0000-0000-000000000005','{}'::jsonb)) is not null;
update reservations set date = current_date + 8, time = '10:00' where id = 'b1000000-0000-0000-0000-000000000010';
reset role;
select t_ok((select count(*) from reservation_cancel_logs where reservation_id in ('b1000000-0000-0000-0000-000000000008','b1000000-0000-0000-0000-000000000009','b1000000-0000-0000-0000-000000000010')) = 0, '완료·노쇼·시간 변경은 취소 기록 안 함');
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000005') = 2, '취소는 차감과 무관(완료·노쇼만 2회 차감)');

set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (delete_reservation('b1000000-0000-0000-0000-000000000008')) is not null;
select (close_series_from_logged('e0000000-0000-0000-0000-000000000002', current_date + 2, true, null)) is not null;
reset role;
select t_ok((select cancel_kind = 'delete' and old_status = 'done' from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000008'), '완료 레슨 삭제 → "예약 삭제" 1건(취소 전 상태=완료)');
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000005') = 1, '완료 레슨 삭제는 기존처럼 1회 복구');
select t_ok((select count(*) from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000002') = 1
  and (select cancel_kind from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000002') = 'delete', '반복 이후 전체 삭제: 예약됨 회차 1건 기록');
select t_ok((select count(*) from reservation_cancel_logs where series_id = 'e0000000-0000-0000-0000-000000000002') = 4, '이미 취소된 회차를 지울 때는 다시 기록 안 함');
select t_ok((select count(*) from reservations where series_id = 'e0000000-0000-0000-0000-000000000002') = 0, '반복 삭제 결과는 기존과 같음(줄이 지워짐)');

set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select (proxy_set_reservation_status('b1000000-0000-0000-0000-000000000011','cancelled',null,null)) is not null;
select t_ok((select count(*) from reservation_cancel_logs) = 0, '대리: 취소 내역 조회 0건');
reset role;
select t_ok((select cancel_kind = 'single' and actor_role = 'delegate' and actor_name = '장재혁' from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000011'), '대리 트레이너 취소도 기록(이름 포함)');

set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select set_config('app.cancel_kind', 'bogus', false); -- 기록 저장이 실패하는 상황을 일부러 만든다
select t_err($$update reservations set status = 'cancelled' where id = 'b1000000-0000-0000-0000-000000000012'$$, 'cancel_kind', '기록 저장 실패 → 취소도 오류');
select set_config('app.cancel_kind', '', false);
reset role;
select t_ok((select status from reservations where id = 'b1000000-0000-0000-0000-000000000012') = 'scheduled', '기록 실패 시 예약은 그대로(취소 안 됨)');
select t_ok((select count(*) from reservation_cancel_logs where reservation_id = 'b1000000-0000-0000-0000-000000000012') = 0, '기록 실패 시 반쪽 기록 없음');
select t_ok((select count(*) from products) = :products_before, '취소·삭제로 이용권 줄 수는 변하지 않음');

set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_ok((select count(*) from reservation_cancel_logs) >= 10, '관리자: 취소 내역 조회 가능');
select t_err($$insert into reservation_cancel_logs(owner_id, reservation_id, cancel_kind, actor_role) values ('00000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'other', 'owner')$$, 'permission denied', '관리자도 기록 직접 추가 불가');
select t_err($$update reservation_cancel_logs set memo = 'x'$$, 'permission denied', '관리자도 기록 수정 불가');
select t_err($$delete from reservation_cancel_logs$$, 'permission denied', '관리자도 기록 삭제 불가');
select t_login('00000000-0000-0000-0000-0000000000aa', 'member');
select t_ok((select count(*) from reservation_cancel_logs) = 0, '회원: 취소 내역 조회 0건');
select t_login('00000000-0000-0000-0000-00000000000b', '');
select t_ok((select count(*) from reservation_cancel_logs) = 0, '다른 관리자: 남의 취소 내역 0건');
reset role;
set role anon;
select t_err($$select * from reservation_cancel_logs$$, 'permission denied', '비로그인: 취소 내역 조회 막힘');
reset role;

\echo '== 11. 서명 시트 관리자 서명 입력(2026-11-23) — 완료·빈 서명에만, 대표만, 덮어쓰기 불가, 기록은 추가만'
reset role;
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into reservations(id, owner_id, customer_id, product_id, date, time, duration, status, type, trainer_email, signature_url) values
 ('b2000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005', current_date - 5,'09:00',50,'done','pt','owner', null),
 ('b2000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005', current_date - 4,'09:00',50,'done','pt','owner', '00000000-0000-0000-0000-00000000000a/b2-own.png'),
 ('b2000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005', current_date - 3,'09:00',50,'noshow','pt','owner', null),
 ('b2000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000004','a0000000-0000-0000-0000-000000000005', current_date + 3,'09:00',50,'scheduled','pt','owner', null),
 ('b2000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000003', current_date - 2,'09:00',50,'done','pt','owner', null);
select used_sessions as used_before from products where id = 'a0000000-0000-0000-0000-000000000005' \gset
select count(*) as products_before2 from products \gset
select count(*) as contract_before from contract_signatures \gset
select count(*) as cancel_before from reservation_cancel_logs \gset

set role authenticated;
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000dd/admin/x.png', 'paste')$$, 'not_allowed', '대리 트레이너: 서명 넣기 서버에서 막힘');
select t_ok((select count(*) from signature_admin_entries) = 0, '대리: 관리자 서명 기록 조회 0건');
select t_login('00000000-0000-0000-0000-0000000000aa', 'member');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000aa/admin/x.png', 'file')$$, 'not_allowed', '회원: 서명 넣기 서버에서 막힘');
select t_login('00000000-0000-0000-0000-00000000000b', '');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b/admin/x.png', 'file')$$, 'not_found', '다른 관리자: 남의 회차에 못 넣음');
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a/admin/x.png', 'paste')$$, 'not_done', 'NO SHOW 회차에는 못 넣음');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a/admin/x.png', 'paste')$$, 'not_done', '예정 회차에는 못 넣음');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a/admin/x.png', 'paste')$$, 'already_signed', '고객이 서명한 회차는 덮어쓰기 막힘');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b/admin/x.png', 'paste')$$, 'bad_path', '다른 계정 폴더의 그림은 거절');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a/x.png', 'paste')$$, 'bad_path', '관리자 입력 전용 폴더가 아니면 거절');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a/admin/x.png', 'camera')$$, 'bad_method', '넣은 방식은 붙여넣기/파일만');
select (admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a/admin/b2-1-1.png', 'paste')) is not null;
select t_ok((select signature_url from reservations where id = 'b2000000-0000-0000-0000-000000000001') = '00000000-0000-0000-0000-00000000000a/admin/b2-1-1.png', '완료·빈 서명 회차에 관리자 서명 저장');
select t_ok((select count(*) = 1 and bool_and(action = 'add' and method = 'paste' and actor_id = '00000000-0000-0000-0000-00000000000a') from signature_admin_entries where reservation_id = 'b2000000-0000-0000-0000-000000000001'), '기록: 관리자 입력·넣은 계정·방식(붙여넣기)·시각');
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a/admin/b2-1-2.png', 'file')$$, 'already_signed', '관리자 서명 위에도 덮어쓰기 막힘(지우고 다시 넣기)');
select t_err($$select admin_remove_signature('b2000000-0000-0000-0000-000000000002')$$, 'not_admin_signature', '고객이 직접 한 서명은 지울 수 없음');
select t_err($$update signature_admin_entries set method = 'file'$$, 'permission denied', '관리자도 기록 수정 불가');
select t_err($$delete from signature_admin_entries$$, 'permission denied', '관리자도 기록 삭제 불가');
select t_err($$insert into signature_admin_entries(owner_id, reservation_id, action, signature_path, actor_id) values ('00000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'add', 'x', '00000000-0000-0000-0000-00000000000a')$$, 'permission denied', '관리자도 기록 직접 추가 불가');
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_err($$select admin_remove_signature('b2000000-0000-0000-0000-000000000001')$$, 'not_allowed', '대리 트레이너: 관리자 서명 지우기 막힘');
select t_login('00000000-0000-0000-0000-00000000000a', '');
select (admin_remove_signature('b2000000-0000-0000-0000-000000000001')) is not null;
select t_ok((select signature_url is null from reservations where id = 'b2000000-0000-0000-0000-000000000001'), '관리자 입력 서명 지우기 → 서명 칸만 비움');
select t_ok((select count(*) = 2 and bool_or(action = 'remove' and method is null and signature_path like '%b2-1-1.png') from signature_admin_entries where reservation_id = 'b2000000-0000-0000-0000-000000000001'), '지워도 "넣었다가 지웠다" 기록이 남음');
select t_err($$select admin_remove_signature('b2000000-0000-0000-0000-000000000001')$$, 'not_admin_signature', '이미 지운 뒤 다시 지우기 막힘');
select (admin_attach_signature('b2000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a/admin/b2-1-3.png', 'file')) is not null;
select t_ok((select count(*) from signature_admin_entries where reservation_id = 'b2000000-0000-0000-0000-000000000001') = 3, '지운 뒤 파일로 다시 넣기 가능(기록 3줄)');
select t_ok((select count(*) from signature_admin_entries) = 3, '관리자: 자기 기록 조회 가능');
select t_login('00000000-0000-0000-0000-00000000000b', '');
select t_ok((select count(*) from signature_admin_entries) = 0, '다른 관리자: 남의 기록 0건');
select t_login('00000000-0000-0000-0000-0000000000aa', 'member');
select t_ok((select count(*) from signature_admin_entries) = 0, '회원: 관리자 서명 기록 조회 0건');
reset role;
set role anon;
select t_err($$select admin_attach_signature('b2000000-0000-0000-0000-000000000005', 'x/admin/x.png', 'file')$$, 'permission denied', '비로그인: 함수 실행 막힘');
reset role;
select t_ok((select used_sessions from products where id = 'a0000000-0000-0000-0000-000000000005') = :used_before, '서명 넣기·지우기로 차감·잔여 변화 없음');
select t_ok((select count(*) from products) = :products_before2 and (select count(*) from contract_signatures) = :contract_before, '이용권·계약서 서명 줄 수 그대로');
select t_ok((select status from reservations where id = 'b2000000-0000-0000-0000-000000000001') = 'done', '완료 상태 그대로');
select t_ok((select count(*) from reservation_cancel_logs) = :cancel_before, '서명 변경은 취소 내역에 안 남음');
select t_ok((select signature_url from reservations where id = 'b2000000-0000-0000-0000-000000000002') = '00000000-0000-0000-0000-00000000000a/b2-own.png', '고객 서명은 그대로');

\echo '== 12. 실시간 대상 등록(2026-12-07) — 추가 등록만, 다시 실행 안전, 데이터·권한 그대로'
reset role;
select count(*) as res_before12 from reservations \gset
select count(*) as prod_before12 from products \gset
drop publication if exists supabase_realtime;
create publication supabase_realtime;
\i supabase/apply-2026-12-07-realtime-publication.sql
\i supabase/apply-2026-12-07-realtime-publication.sql
select t_ok((select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
  and tablename in ('reservations', 'products', 'payment_collections', 'customers')) = 4, '예약·이용권·잔금·회원 4개 표가 실시간 대상(두 번 실행해도 한 번만)');
select t_ok((select count(*) from pg_publication_tables where pubname = 'supabase_realtime') = 4, '다른 표(기록·서명 기록 등)는 등록 안 함');
select t_ok((select count(*) from reservations) = :res_before12 and (select count(*) from products) = :prod_before12, '데이터 줄 수 그대로');
select t_ok((select bool_and(relrowsecurity) from pg_class where relname in ('reservations', 'products', 'payment_collections', 'customers') and relnamespace = 'public'::regnamespace), '권한(RLS) 그대로 켜져 있음');
drop publication supabase_realtime;

\echo '== 13. 페이롤 수업료 비율 이력(2026-12-09) — 대표만 조회·추가, 고치기·지우기 불가, 다른 표 그대로'
reset role;
select count(*) as cust_b13 from customers \gset
select count(*) as prod_b13 from products \gset
select count(*) as res_b13 from reservations \gset
select count(*) as coll_b13 from payment_collections \gset
\i supabase/apply-2026-12-09-payroll-rates.sql
\i supabase/apply-2026-12-09-payroll-rates.sql
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
insert into payroll_rates(trainer_key, rate_pct, effective_month) values ('owner', 100, '2026-11'), ('owner', 80, '2026-12'), ('d@test', 40, '2026-11');
select t_ok((select count(*) from payroll_rates) = 3, '대표: 비율 3줄 추가·조회');
select t_err($$insert into payroll_rates(trainer_key, rate_pct, effective_month) values ('owner', 120, '2026-12')$$, 'check', '비율 100% 초과 막힘');
select t_err($$insert into payroll_rates(trainer_key, rate_pct, effective_month) values ('owner', 50, '2026-13')$$, 'check', '잘못된 월 막힘');
select t_err($$insert into payroll_rates(trainer_key, rate_pct, effective_month) values ('D@Test', 50, '2026-12')$$, 'check', '이메일은 소문자만');
select t_err($$update payroll_rates set rate_pct = 1$$, 'permission denied', '대표도 비율 기록 수정 불가');
select t_err($$delete from payroll_rates$$, 'permission denied', '대표도 비율 기록 삭제 불가');
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_ok((select count(*) from payroll_rates) = 0, '대리: 비율 기록 조회 0건');
select t_err($$insert into payroll_rates(owner_id, trainer_key, rate_pct, effective_month) values ('00000000-0000-0000-0000-00000000000a', 'd@test', 100, '2026-12')$$, 'row-level security', '대리: 비율 추가 막힘');
select t_login('00000000-0000-0000-0000-0000000000aa', 'member');
select t_ok((select count(*) from payroll_rates) = 0, '회원: 비율 기록 조회 0건');
select t_err($$insert into payroll_rates(trainer_key, rate_pct, effective_month) values ('owner', 100, '2026-12')$$, 'row-level security', '회원: 비율 추가 막힘');
select t_login('00000000-0000-0000-0000-00000000000b', '');
select t_ok((select count(*) from payroll_rates) = 0, '다른 관리자: 남의 비율 0건');
reset role;
set role anon;
select t_err($$select * from payroll_rates$$, 'permission denied', '비로그인: 비율 기록 조회 막힘');
reset role;
select t_ok((select count(*) from customers) = :cust_b13 and (select count(*) from products) = :prod_b13
  and (select count(*) from reservations) = :res_b13 and (select count(*) from payment_collections) = :coll_b13, '회원·이용권·예약·잔금 줄 수 그대로');

\echo '== 14. 환불·다운그레이드 정산 안내서(2026-12-27) — 대표만 발행·취소·조회, 고객 제출은 서버만, 기록은 추가만, 이용권·결제 그대로'
reset role;
select count(*) as cust_b14 from customers \gset
select count(*) as prod_b14 from products \gset
select count(*) as res_b14 from reservations \gset
select count(*) as coll_b14 from payment_collections \gset
select count(*) as sig_b14 from contract_signatures \gset
select count(*) as ps_b14 from pending_sales \gset
select coalesce(sum(total_sessions), 0) || '/' || coalesce(sum(used_sessions), 0) || '/' || coalesce(sum(price), 0) || '/' || coalesce(sum(paid_amount), 0) as prodsum_b14 from products \gset
\i supabase/apply-2026-12-27-refund-requests.sql
\i supabase/apply-2026-12-27-refund-requests.sql
\i supabase/apply-2026-12-29-refund-void-after-sign.sql
\i supabase/apply-2026-12-29-refund-void-after-sign.sql
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 0}', 7)$$, 'check', '반환금 0원 안내서는 저장 안 됨');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 350000}', 0)$$, '유효기간', '유효기간 0일 막힘');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 350000}', 7, '[{"type":"transferred","reason":" "}]')$$, '사유', '예외는 사유 없으면 막힘');
select (issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 350000}', 7, '[{"type":"expired","reason":"부상 연장 합의"}]')).id as rq1 \gset
select t_ok((select count(*) from refund_requests) = 1 and (select length(token) from refund_requests where id = :'rq1') = 64, '대표: 발행(64자리 토큰)');
select t_ok((select count(*) from refund_request_events where request_id = :'rq1' and action = 'issued') = 1
  and (select reason from refund_request_events where request_id = :'rq1' and action = 'exception_approved') = '부상 연장 합의', '발행·예외 승인 기록 남음');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'downgrade', '{"refundAmount": 100}', 7)$$, '진행 중', '진행 중 안내가 있으면 새 발행 막힘');
select t_err($$update refund_requests set snapshot = '{"refundAmount": 1}'$$, 'permission denied', '대표도 안내서 수정 불가');
select t_err($$delete from refund_request_events$$, 'permission denied', '대표도 기록 삭제 불가');
select t_err($$insert into refund_submissions(owner_id, request_id, bank, account_cipher, account_last4, account_holder, privacy_agreed_at, content_agreed_at, signature_path) values ('00000000-0000-0000-0000-00000000000a', '$$ || :'rq1' || $$', 'b', 'v1:x', '1234', 'h', now(), now(), 'p')$$, 'permission denied', '대표도 고객 제출을 직접 넣을 수 없음');
select t_err($$select submit_refund_request('x', 'b', 'v1:x', '1', 'h', 'p', now(), now(), null, null)$$, 'permission denied', '로그인 사용자는 제출 함수 실행 불가');
select token as tk1 from refund_requests where id = :'rq1' \gset
-- 대리·회원·다른 관리자·비로그인: 조회 0건 / 발행·취소 막힘
select t_login('00000000-0000-0000-0000-0000000000dd', 'delegate');
select t_ok((select count(*) from refund_requests) = 0 and (select count(*) from refund_request_events) = 0 and (select count(*) from refund_submissions) = 0, '대리: 정산 기록 조회 0건');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000002', 'refund', '{"refundAmount": 1}', 7)$$, 'not_allowed', '대리: 발행 막힘');
select t_err($$select cancel_refund_request('$$ || :'rq1' || $$')$$, 'not_allowed', '대리: 취소 막힘');
select t_login('00000000-0000-0000-0000-0000000000aa', 'member');
select t_ok((select count(*) from refund_requests) = 0 and (select count(*) from refund_submissions) = 0, '회원: 정산 기록 조회 0건');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 1}', 7)$$, 'not_allowed', '회원: 발행 막힘');
select t_login('00000000-0000-0000-0000-00000000000b', '');
select t_ok((select count(*) from refund_requests) = 0, '다른 관리자: 남의 안내 0건');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 1}', 7)$$, '찾을 수 없어요', '다른 관리자: 남의 이용권 발행 막힘');
select t_err($$select cancel_refund_request('$$ || :'rq1' || $$')$$, '찾을 수 없어요', '다른 관리자: 남의 안내 취소 막힘');
reset role;
set role anon;
select t_err($$select * from refund_requests$$, 'permission denied', '비로그인: 안내서 조회 막힘');
select t_err($$select * from refund_submissions$$, 'permission denied', '비로그인: 고객 제출(계좌) 조회 막힘');
select t_err($$select submit_refund_request('x', 'b', 'v1:x', '1', 'h', 'p', now(), now(), null, null)$$, 'permission denied', '비로그인: 제출 함수 직접 실행 막힘');
-- 서버(service_role): 잘못된 토큰 / 정상 제출 / 두 번째 제출 막힘
reset role;
set role service_role;
select t_err($$select submit_refund_request('bogus', 'b', 'v1:x', '1234', 'h', 'p', now(), now(), null, null)$$, 'invalid_token', '잘못된 링크 막힘');
select t_ok((submit_refund_request(:'tk1', '국민은행', 'v1:abc', '5678', '회원1', 'a/refunds/x.png', now(), now(), '1.2.3.4', 'test')) ? 'submittedAt', '서버: 고객 제출 저장');
select t_err($$select submit_refund_request('$$ || :'tk1' || $$', 'b', 'v1:x', '1234', 'h', 'p', now(), now(), null, null)$$, 'already_submitted', '이미 제출한 링크 다시 제출 막힘');
reset role;
set role authenticated;
select t_login('00000000-0000-0000-0000-00000000000a', '');
select t_ok((select account_last4 from refund_submissions where request_id = :'rq1') = '5678' and (select count(*) from refund_request_events where request_id = :'rq1' and action = 'submitted') = 1, '대표: 제출 내용·제출 기록 조회');
select t_err($$select issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 1}', 7)$$, '서명된', '서명된 안내가 있으면 새 발행 막힘');
select t_err($$update refund_submissions set bank = 'x'$$, 'permission denied', '대표도 제출 내용 수정 불가');
-- 서명 후 취소(2026-12-29): 사유 없으면 막힘 → 사유 있으면 취소 → 제출 내용은 그대로 남음 → 새 발행 가능
select t_err($$select cancel_refund_request('$$ || :'rq1' || $$')$$, '사유를 적어', '서명된 안내: 사유 없이 취소 막힘');
select t_err($$select cancel_refund_request('$$ || :'rq1' || $$', '   ')$$, '사유를 적어', '서명된 안내: 빈칸 사유 취소 막힘');
select cancel_refund_request(:'rq1', '고객 요청으로 계속 이용');
select t_ok((select count(*) from refund_submissions where request_id = :'rq1') = 1 and (select account_last4 from refund_submissions where request_id = :'rq1') = '5678', '서명 후 취소해도 고객 제출 기록은 그대로');
select t_ok((select (detail->>'afterSubmission')::boolean from refund_request_events where request_id = :'rq1' and action = 'cancelled') and (select reason from refund_request_events where request_id = :'rq1' and action = 'cancelled') = '고객 요청으로 계속 이용', '서명 후 취소 기록(사유·표시)');
select t_err($$select cancel_refund_request('$$ || :'rq1' || $$', '또')$$, '이미 취소', '서명 후 취소 두 번 막힘');
select t_ok((issue_refund_request('a0000000-0000-0000-0000-000000000001', 'refund', '{"refundAmount": 2}', 7)).id is not null, '서명 후 취소한 이용권: 내용 바꿔 새 발행 가능');
-- 취소 → 링크 막힘 → 새 발행 가능
select (issue_refund_request('a0000000-0000-0000-0000-000000000002', 'downgrade', '{"refundAmount": 90000}', 7)).id as rq2 \gset
select cancel_refund_request(:'rq2', '숫자 다시 계산');
select t_err($$select cancel_refund_request('$$ || :'rq2' || $$')$$, '이미 취소', '두 번 취소 막힘');
select token as tk2 from refund_requests where id = :'rq2' \gset
select t_ok((issue_refund_request('a0000000-0000-0000-0000-000000000002', 'downgrade', '{"refundAmount": 80000}', 7)).id is not null, '취소 후 새 링크 발행 가능');
reset role;
set role service_role;
select t_err($$select submit_refund_request('$$ || :'tk2' || $$', 'b', 'v1:x', '1234', 'h', 'p', now(), now(), null, null)$$, 'cancelled', '취소된 링크 제출 막힘');
-- 만료: 시험용으로 만료일이 지난 안내서를 직접 만든다(서버 권한)
insert into refund_requests(owner_id, product_id, customer_id, kind, snapshot, expires_at, created_by, token)
values ('00000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000003', 'refund', '{"refundAmount": 5}', now() - interval '1 day', '00000000-0000-0000-0000-00000000000a', repeat('e', 64));
select t_err($$select submit_refund_request('$$ || repeat('e', 64) || $$', 'b', 'v1:x', '1234', 'h', 'p', now(), now(), null, null)$$, 'expired', '만료된 링크 제출 막힘');
reset role;
select t_ok((select count(*) from customers) = :cust_b14 and (select count(*) from products) = :prod_b14
  and (select count(*) from reservations) = :res_b14 and (select count(*) from payment_collections) = :coll_b14
  and (select count(*) from contract_signatures) = :sig_b14 and (select count(*) from pending_sales) = :ps_b14, '회원·이용권·예약·잔금·계약서·서명대기 줄 수 그대로');
select t_ok((select coalesce(sum(total_sessions), 0) || '/' || coalesce(sum(used_sessions), 0) || '/' || coalesce(sum(price), 0) || '/' || coalesce(sum(paid_amount), 0) from products) = :'prodsum_b14', '이용권 총·사용 횟수·판매가·결제금액 합계 그대로');

\echo '== 모든 DB 시험 통과'
