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
