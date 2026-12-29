// 고객 상세 > 판매내역 "이용 패턴·재등록 제안" 계산(조회 전용 — 저장·수정 없음).
// 사용 횟수 = 이용권에 기록된 사용 횟수(예약 기록 + 직접 조정, 양도로 넘긴 횟수 제외 — 환불 안내의 자동 계산과 같은 기준).
//   예전 시스템에서 쓰던 계약을 옮겨 적으며 사용 횟수를 직접 입력한 경우(예약 기록 없음)도 이용한 것으로 센다(2026-12-30 대표 요청).
// - 예약 기록 레슨 금액 = 통계분석 "세션 매출"의 1회 단가(판매가 ÷ 총 횟수, 반올림) — 완료(done)만. 노쇼는 금액·횟수에서 뺀다.
// - 직접 입력분(기록 없는 사용) = (이용권 사용 횟수 − 양도로 넘긴 횟수 − 예약 기록[완료+노쇼]) × 그 이용권 1회 단가. 날짜가 없어 월별 그래프·최근 3개월에는 못 넣는다.
//   보관된 이용권은 직접 입력분을 세지 않는다(예약 기록은 세션 매출처럼 포함).
// - 결제금액 = 회계관리 기준(보관 안 된 이용권의 처음 결제 + 취소 안 된 잔금, 미수금 제외).
// - 날짜는 한국 날짜(YYYY-MM-DD). 이용 기간 시작 = 첫 완료 레슨일과 '직접 입력분이 있는 이용권'의 시작일 중 빠른 날(없으면 첫 결제일).
//   끝 = 남은 이용권이 있으면 오늘, 다 썼으면 마지막 완료 레슨일(기록이 없으면 오늘).
// - 월 평균 = 사용 횟수 ÷ 이용 개월(쉰 기간 포함, 1개월 = 30.4375일). 최근 3개월 = 오늘부터 90일의 완료 레슨 ÷ 3.
// - 데이터 부족 = 이용 기간 2개월 미만 또는 사용 6회 미만 → 예측을 보여주지 않는다.
// - 비교 집단 = 위와 같은 방식으로 계산한 이용 기간이 365일 이상인 다른 회원. 월 평균끼리 비교(직접 입력분은 날짜가 없어 "같은 날수째" 누적 비교는 하지 않음). 이름은 내보내지 않는다.
import { paidTotalOf } from "@/lib/accounting";
import { autoUsedSessions } from "@/lib/refund";
import type { Product } from "@/lib/types";

export const DAYS_PER_MONTH = 30.4375;
export const MIN_SPAN_MONTHS = 2;
export const MIN_LESSONS = 6;
export const COHORT_MIN_DAYS = 365;
export const SMALL_SAMPLE = 5;

export type Lesson = { customerId: string; productId?: string | null; date: string; status: string; unitPrice?: number };

const dayNum = (s: string) => Math.round(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 86400000);
const fromDayNum = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);
export const daysInclusive = (a: string, b: string) => dayNum(b) - dayNum(a) + 1;
export const addDaysStr = (s: string, n: number) => fromDayNum(dayNum(s) + n);
// 이용권 결제일(createdAt, 절대 시각) → 한국 날짜
export const kstDate = (ms: number) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
const r1 = (n: number) => Math.round(n * 10) / 10;
const unitOf = (p: Product) => (p.type === "session" && p.totalSessions ? Math.round(Number(p.price || 0) / p.totalSessions) : 0);
const isUse = (st: string) => st === "done" || st === "noshow";

// 이용권 하나의 직접 입력분(예약 기록 없는 사용 횟수)
export function manualOf(p: Product, lessons: Lesson[], transferredOut: number): { recorded: number; manual: number; used: number } {
  if (p.type !== "session" || p.archivedAt) return { recorded: 0, manual: 0, used: 0 };
  const recorded = lessons.filter((l) => l.productId === p.id && isUse(l.status)).length;
  const a = autoUsedSessions({ productUsed: p.usedSessions || 0, lessonCount: recorded, transferredOut });
  return { recorded, manual: a.adjusted, used: a.auto };
}
// 이용권 시작(구매)일: 직접 고른 시작일과 입력한 날 중 빠른 날(예전 계약을 나중에 옮겨 적은 경우 시작일이 더 빠르다)
export const passStart = (p: Product): string | null => {
  const c = p.createdAt ? kstDate(p.createdAt) : null;
  const s = p.startDate || null;
  return c && s ? (s < c ? s : c) : (s || c);
};

export type MemberSummary = {
  start: string | null; end: string | null; startBasis: "lesson" | "pass" | "payment" | null; endBasis: "today" | "lastLesson" | null;
  spanDays: number; spanMonths: number;
  doneCount: number; noshowCount: number; recordedAmount: number;      // 예약 기록(완료) — 세션 매출과 같은 숫자
  manualCount: number; manualAmount: number;                            // 직접 입력분(날짜 없음)
  usedCount: number; lessonAmount: number;                              // 합계 = 기록 + 직접 입력
  totalPaid: number; avgUnit: number | null;
  monthlyLessons: number | null; monthlyAmount: number | null;          // 전체 기간(쉰 기간 포함)
  activeMonths: number; monthlyLessonsActive: number | null;            // 레슨 있던 달만(직접 입력분이 없을 때만)
  recentLessons: number; monthlyLessonsRecent: number; monthlyAmountRecent: number; // 최근 90일(기록만)
  insufficient: boolean;
};

export function summarizeMember(args: { lessons: Lesson[]; products: Product[]; collected: Record<string, number>; today: string; hasRemaining: boolean; transferredOut?: Record<string, number> }): MemberSummary {
  const done = args.lessons.filter((l) => l.status === "done").sort((a, b) => (a.date < b.date ? -1 : 1));
  const noshowCount = args.lessons.filter((l) => l.status === "noshow").length;
  const recordedAmount = done.reduce((s, l) => s + (Number(l.unitPrice) || 0), 0);
  let manualCount = 0, manualAmount = 0;
  const usedStarts: string[] = [];
  args.products.forEach((p) => {
    const m = manualOf(p, args.lessons, args.transferredOut?.[p.id] || 0);
    manualCount += m.manual; manualAmount += m.manual * unitOf(p);
    const st = passStart(p);
    if (m.manual > 0 && st) usedStarts.push(st); // 날짜 없는 사용분이 있는 이용권만 시작일로 기간을 넓힌다(보통 회원은 첫 레슨부터)
  });
  const usedCount = done.length + manualCount;
  const lessonAmount = recordedAmount + manualAmount;
  const totalPaid = args.products.filter((p) => !p.archivedAt).reduce((s, p) => s + paidTotalOf(p, args.collected), 0);
  const payDates = args.products.filter((p) => p.createdAt).map((p) => kstDate(p.createdAt as number)).sort();
  usedStarts.sort();
  const firstLesson = done[0]?.date ?? null;
  const firstPass = usedStarts[0] ?? null;
  const start = firstLesson && firstPass ? (firstPass < firstLesson ? firstPass : firstLesson) : (firstLesson ?? firstPass ?? payDates[0] ?? null);
  const startBasis = !start ? null : start === firstLesson ? "lesson" : start === firstPass ? "pass" : "payment";
  const last = done[done.length - 1]?.date ?? null;
  const end = start ? (args.hasRemaining || !last ? args.today : last) : null;
  const endBasis = start ? (args.hasRemaining || !last ? "today" : "lastLesson") : null;
  const spanDays = start && end ? Math.max(1, daysInclusive(start, end)) : 0;
  const spanMonths = spanDays / DAYS_PER_MONTH;
  const months = new Set(done.map((l) => l.date.slice(0, 7)));
  const recentFrom = addDaysStr(args.today, -89);
  const recentLessons = done.filter((l) => l.date >= recentFrom && l.date <= args.today);
  const recentAmount = recentLessons.reduce((s, l) => s + (Number(l.unitPrice) || 0), 0);
  const monthlyLessons = spanDays > 0 ? usedCount / Math.max(1, spanMonths) : null;
  return {
    start, end, startBasis, endBasis, spanDays, spanMonths,
    doneCount: done.length, noshowCount, recordedAmount, manualCount, manualAmount, usedCount, lessonAmount,
    totalPaid, avgUnit: usedCount ? lessonAmount / usedCount : null,
    monthlyLessons, monthlyAmount: monthlyLessons !== null ? lessonAmount / Math.max(1, spanMonths) : null,
    activeMonths: months.size, monthlyLessonsActive: months.size && !manualCount ? done.length / months.size : null,
    recentLessons: recentLessons.length, monthlyLessonsRecent: recentLessons.length / 3, monthlyAmountRecent: recentAmount / 3,
    insufficient: spanMonths < MIN_SPAN_MONTHS || usedCount < MIN_LESSONS,
  };
}

export type PassRow = {
  id: string; name: string; purchaseDate: string | null; totalSessions: number; type: string; received: number; unit: number | null;
  doneCount: number; manualCount: number; firstUse: string | null; lastUse: string | null; usedMonths: number | null; monthlyAvg: number | null;
  firstMonthCount: number; isTransfer: boolean;
};

// 이용권별 한 줄 요약(최신순). 1회 단가는 세션 매출과 같은 판매가 ÷ 총 횟수(반올림).
export function passRows(args: { products: Product[]; lessons: Lesson[]; collected: Record<string, number>; transferIds: Set<string>; transferredOut?: Record<string, number> }): PassRow[] {
  return args.products.filter((p) => !p.archivedAt)
    .map((p) => ({ p, start: passStart(p) }))
    .sort((a, b) => (b.start || "").localeCompare(a.start || "") || (b.p.createdAt || 0) - (a.p.createdAt || 0))
    .map(({ p, start: purchaseDate }) => {
      const done = args.lessons.filter((l) => l.productId === p.id && l.status === "done").map((l) => l.date).sort();
      const manual = manualOf(p, args.lessons, args.transferredOut?.[p.id] || 0).manual;
      const firstUse = done[0] ?? null, lastUse = done[done.length - 1] ?? null;
      const usedMonths = firstUse && lastUse ? Math.max(1, daysInclusive(firstUse, lastUse) / DAYS_PER_MONTH) : null;
      return {
        id: p.id, name: p.name, purchaseDate, totalSessions: p.totalSessions, type: p.type,
        received: paidTotalOf(p, args.collected), unit: p.type === "session" && p.totalSessions ? unitOf(p) : null,
        doneCount: done.length, manualCount: manual, firstUse, lastUse, usedMonths,
        monthlyAvg: usedMonths && !manual ? done.length / usedMonths : null,
        firstMonthCount: purchaseDate ? done.filter((d) => d.slice(0, 7) === purchaseDate.slice(0, 7)).length : 0,
        isTransfer: args.transferIds.has(p.id),
      };
    });
}

// 최근 12개월(이번 달 포함) 월별 완료 레슨 수(예약 기록만 — 직접 입력분은 날짜가 없다)
export function monthlyBars(lessons: Lesson[], today: string): { key: string; label: string; count: number }[] {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return Array.from({ length: 12 }, (_, i) => {
    const t = (y * 12 + (m - 1)) - (11 - i);
    const key = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
    return { key, label: `${(t % 12) + 1}월`, count: lessons.filter((l) => l.status === "done" && l.date.startsWith(key)).length };
  });
}

export type Forecast = { basis: "recent" | "all"; monthlyLessons: number; lessons12: number; amount12: number };
export function forecasts(s: MemberSummary): Forecast[] {
  if (s.insufficient || s.avgUnit === null || s.monthlyLessons === null) return [];
  return ([["recent", s.monthlyLessonsRecent], ["all", s.monthlyLessons]] as const).map(([basis, ml]) => ({
    basis, monthlyLessons: ml, lessons12: Math.round(ml * 12), amount12: Math.round(ml * 12 * (s.avgUnit as number)),
  }));
}

export type Cohort = { count: number; avgMonthlyLessons: number | null; avgMonthlyAmount: number | null; small: boolean };

// 비교 집단: 다른 회원들의 요약(이름 없이)에서 이용 기간 365일 이상만 골라 월 평균을 평균 낸다.
export function cohortStats(others: MemberSummary[]): Cohort {
  const ms = others.filter((s) => s.spanDays - 1 >= COHORT_MIN_DAYS && s.monthlyLessons !== null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    count: ms.length,
    avgMonthlyLessons: avg(ms.map((s) => s.monthlyLessons as number)),
    avgMonthlyAmount: avg(ms.map((s) => s.monthlyAmount as number)),
    small: ms.length < SMALL_SAMPLE,
  };
}

// 페이스 한 줄: 이 회원 월 평균 vs 1년 이상 회원 월 평균
export function paceLine(s: MemberSummary, c: Cohort): string | null {
  if (s.monthlyLessons === null || c.avgMonthlyLessons === null || !c.count) return null;
  const diff = s.monthlyLessons - c.avgMonthlyLessons;
  if (Math.abs(diff) < 0.05) return "1년 이상 회원 평균과 비슷하게 이용 중";
  return `1년 이상 회원 평균보다 월 ${r1(Math.abs(diff))}회 ${diff > 0 ? "많이" : "적게"} 이용 중`;
}

export type Plan = { months: 6 | 12; sessions: number; validityDays: number; burnDays: number | null; expiryRisk: boolean };
// 재등록 제안: 월 평균 × 개월 수(반올림). 유효기간 = 횟수 × 계약서 1회당 일수. 소진 일수 = 횟수 ÷ 월 평균 × 30.4375.
export function renewalPlan(monthlyLessons: number, months: 6 | 12, validDaysPerSession: number): Plan {
  const sessions = Math.max(0, Math.round(monthlyLessons * months));
  const validityDays = sessions * validDaysPerSession;
  const burnDays = monthlyLessons > 0 ? Math.round((sessions / monthlyLessons) * DAYS_PER_MONTH) : null;
  return { months, sessions, validityDays, burnDays, expiryRisk: burnDays !== null && sessions > 0 && validityDays < burnDays };
}

// 시뮬레이션(저장 안 함): 회당 단가를 직접 넣거나, 현재 평균 단가에서 할인율(%)을 적용
export function simulatePrice(args: { sessions: number; months: number; avgUnit: number; unitInput?: number | null; discountPct?: number | null }) {
  const unit = args.unitInput && args.unitInput > 0 ? args.unitInput
    : args.discountPct !== null && args.discountPct !== undefined && args.discountPct >= 0 && args.discountPct < 100 ? args.avgUnit * (1 - args.discountPct / 100) : args.avgUnit;
  const total = Math.round(args.sessions * unit);
  const base = Math.round(args.sessions * args.avgUnit);
  return { unit: Math.round(unit), total, monthly: Math.round(total / args.months), base, baseMonthly: Math.round(base / args.months), saving: base - total };
}
