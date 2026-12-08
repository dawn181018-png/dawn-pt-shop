// 휴대폰 매출 리포트(회계·통계분석) 화면용 보조 계산. 금액 자체는 lib/accounting의 공용 함수
// (buildPaymentRows/summarizePayments)가 만든 결제 줄을 그대로 쓰고, 여기서는 기간 나누기·묶어 보기·표시만 한다.
// - 기간: 일간(하루) / 주간(월~일) / 월간(1일~말일) — 회계관리 PC 화면과 같은 구간.
// - 결제수단별: 결제 줄(판매 + 잔금)의 받은 금액(paid)을 결제수단별로 더한다. 합계는 summarizePayments 합계와 같다.
// - 세션 매출: 완료(done) 레슨의 1회 단가 합계 — 통계분석·페이롤의 세션 매출과 같은 규칙.
import { addDays } from "@/lib/formatUtils";
import type { PaymentRow } from "@/lib/accounting";

export type ReportPeriod = "day" | "week" | "month";
export type DateRange = { start: string; end: string };

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (s: string) => ({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)), d: Number(s.slice(8, 10)) });
// 날짜 문자열의 요일(0=일). 시간대와 상관없이 달력 날짜 그대로 계산.
export const weekdayOf = (s: string): number => { const { y, m, d } = ymd(s); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
export const mondayOfDate = (s: string): string => { const w = weekdayOf(s); return addDays(s, w === 0 ? -6 : 1 - w); };
const shiftYM = (y: number, m: number, delta: number) => { const t = y * 12 + (m - 1) + delta; return { y: Math.floor(t / 12), m: ((t % 12) + 12) % 12 + 1 }; };
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function periodRange(period: ReportPeriod, date: string): DateRange {
  if (period === "day") return { start: date, end: date };
  if (period === "week") { const s = mondayOfDate(date); return { start: s, end: addDays(s, 6) }; }
  const { y, m } = ymd(date);
  return { start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
}

// 기간 이동: 일간 ±1일, 주간 ±7일, 월간 ±1달(그 달 1일).
export function shiftPeriod(period: ReportPeriod, date: string, delta: number): string {
  if (period === "day") return addDays(date, delta);
  if (period === "week") return addDays(date, delta * 7);
  const { y, m } = ymd(date); const n = shiftYM(y, m, delta);
  return `${n.y}-${pad(n.m)}-01`;
}

// 선택한 기간을 끝으로 한 최근 n개 기간(오래된 것 → 최신).
export function recentPeriods(period: ReportPeriod, date: string, n: number): { date: string; range: DateRange }[] {
  return Array.from({ length: n }, (_, i) => { const d = shiftPeriod(period, date, i - (n - 1)); return { date: d, range: periodRange(period, d) }; });
}

export const samePeriod = (period: ReportPeriod, a: string, b: string): boolean => periodRange(period, a).start === periodRange(period, b).start;

const WD = ["일", "월", "화", "수", "목", "금", "토"];
// 위쪽 제목: "12월 8일 화요일" / "12월 2주차 · 12.7(월)~12.13(일)" / "2026년 12월"
export function periodTitle(period: ReportPeriod, date: string): { main: string; sub: string } {
  const r = periodRange(period, date);
  if (period === "day") { const { m, d } = ymd(date); return { main: `${m}월 ${d}일 ${WD[weekdayOf(date)]}요일`, sub: "" }; }
  if (period === "week") {
    // 주차: 그 주 목요일이 속한 달 기준(달력 관례)
    const thu = addDays(r.start, 3); const t = ymd(thu);
    const firstMon = mondayOfDate(`${t.y}-${pad(t.m)}-04`);
    const no = Math.round((Date.UTC(ymd(r.start).y, ymd(r.start).m - 1, ymd(r.start).d) - Date.UTC(ymd(firstMon).y, ymd(firstMon).m - 1, ymd(firstMon).d)) / 604800000) + 1;
    const s = ymd(r.start), e = ymd(r.end);
    return { main: `${t.m}월 ${no}주차`, sub: `${s.m}.${s.d}(월)~${e.m}.${e.d}(일)` };
  }
  const { y, m } = ymd(date);
  return { main: `${y}년 ${m}월`, sub: "" };
}

// 막대 아래 이름: 일간 "12/8", 주간 "12/7~", 월간 "12월"
export function barLabel(period: ReportPeriod, date: string): string {
  const r = periodRange(period, date); const s = ymd(r.start);
  if (period === "day") return `${s.m}/${s.d}`;
  if (period === "week") return `${s.m}/${s.d}~`;
  return `${s.m}월`;
}

// 막대 위 짧은 금액: 0 → "없음", 1억 이상 "1.2억", 1천만 이상 "1.6천만", 1만 이상 "649만", 그 아래는 원 단위.
export function shortWon(n: number): string {
  if (!n) return "없음";
  const sign = n < 0 ? "-" : ""; const a = Math.abs(n);
  const one = (x: number) => (Math.round(x * 10) / 10).toString();
  if (a >= 100000000) return `${sign}${one(a / 100000000)}억`;
  if (a >= 10000000) return `${sign}${one(a / 10000000)}천만`;
  if (a >= 10000) return `${sign}${Math.round(a / 10000)}만`;
  return `${sign}${a.toLocaleString("ko-KR")}원`;
}

export type MethodLine = { method: "card" | "cash" | "transfer"; amount: number; count: number; pct: number };
// 결제수단별 받은 금액(판매 + 잔금). 건수 = 돈이 들어온 줄 수(잔금 줄 포함). pct = 합계 대비 %(소수 1자리).
export function methodBreakdown(rows: PaymentRow[]): MethodLine[] {
  const total = rows.reduce((s, r) => s + r.paid, 0);
  return (["card", "cash", "transfer"] as const).map((method) => {
    const list = rows.filter((r) => r.paymentMethod === method);
    const amount = list.reduce((s, r) => s + r.paid, 0);
    return { method, amount, count: list.length, pct: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0 };
  });
}

// 세션 매출(레슨 완료 기준): 완료 레슨 1회 단가 합계, 완료 수, 노쇼 수.
export function sessionTotals(
  reservations: { date: string; status: string; unitPrice?: number }[],
  range: DateRange,
): { revenue: number; done: number; noshow: number } {
  let revenue = 0, done = 0, noshow = 0;
  for (const r of reservations) {
    if (r.date < range.start || r.date > range.end) continue;
    if (r.status === "done") { done++; revenue += r.unitPrice || 0; }
    else if (r.status === "noshow") noshow++;
  }
  return { revenue, done, noshow };
}

// 비교: (지금 − 기준) 과 % (기준 0이면 % 없음)
export function diffOf(now: number, base: number): { diff: number; pct: number | null } {
  return { diff: now - base, pct: base > 0 ? Math.round(((now - base) / base) * 1000) / 10 : null };
}
