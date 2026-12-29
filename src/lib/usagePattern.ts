// 고객 상세 > 판매내역 "이용 패턴·재등록 제안" 계산(조회 전용 — 저장·수정 없음).
// 금액·횟수는 이미 있는 기준을 그대로 쓴다:
// - 레슨 금액 = 통계분석 "세션 매출"의 1회 단가(이용권 판매가 ÷ 총 횟수, 서비스 포함, 원 단위 반올림). 화면이 이미 계산한 값(unitPrice)을 받는다.
//   완료(done) 레슨만 금액·횟수에 넣는다. 노쇼는 따로 센다(세션 매출에 안 들어감). 보관된 이용권의 레슨도 세션 매출처럼 그대로 포함.
// - 결제금액 = 회계관리 기준(보관 안 된 이용권의 처음 결제 + 취소 안 된 잔금, 미수금 제외).
// - 날짜는 예약에 저장된 한국 날짜(YYYY-MM-DD) 그대로 쓴다 → 자정 전후 레슨이 다른 달로 밀리지 않는다.
// 기준(2026-12-29 대표 승인):
// - 이용 기간 시작 = 첫 완료 레슨일(없으면 첫 결제일). 끝 = 남은 이용권이 있으면 오늘, 다 썼으면 마지막 완료 레슨일.
// - 월 평균(전체) = 완료 레슨 ÷ 이용 개월(공백 포함, 1개월 = 30.4375일). 공백 제외(레슨 있던 달만)는 참고용.
// - 최근 3개월 = 오늘부터 거꾸로 90일의 완료 레슨 ÷ 3.
// - 데이터 부족 = 이용 기간 2개월 미만 또는 완료 레슨 6회 미만 → 예측을 보여주지 않는다.
// - 비교 집단 = 첫~마지막 완료 레슨이 365일 이상인 다른 회원. 같은 경과 일수까지의 누적으로 비교. 이름은 내보내지 않는다(합계만).
import { paidTotalOf } from "@/lib/accounting";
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

export type MemberSummary = {
  start: string | null; end: string | null; startBasis: "lesson" | "payment" | null; endBasis: "today" | "lastLesson" | null;
  spanDays: number; spanMonths: number;
  doneCount: number; noshowCount: number; lessonAmount: number; totalPaid: number; avgUnit: number | null;
  monthlyLessons: number | null; monthlyAmount: number | null;          // 전체 기간(공백 포함)
  activeMonths: number; monthlyLessonsActive: number | null;            // 공백 제외(참고)
  recentLessons: number; monthlyLessonsRecent: number; monthlyAmountRecent: number; // 최근 90일
  insufficient: boolean;
};

export function summarizeMember(args: { lessons: Lesson[]; products: Product[]; collected: Record<string, number>; today: string; hasRemaining: boolean }): MemberSummary {
  const done = args.lessons.filter((l) => l.status === "done").sort((a, b) => (a.date < b.date ? -1 : 1));
  const noshowCount = args.lessons.filter((l) => l.status === "noshow").length;
  const lessonAmount = done.reduce((s, l) => s + (Number(l.unitPrice) || 0), 0);
  const totalPaid = args.products.filter((p) => !p.archivedAt).reduce((s, p) => s + paidTotalOf(p, args.collected), 0);
  const payDates = args.products.filter((p) => p.createdAt).map((p) => kstDate(p.createdAt as number)).sort();
  const start = done[0]?.date ?? payDates[0] ?? null;
  const startBasis = done[0] ? "lesson" : payDates[0] ? "payment" : null;
  const last = done[done.length - 1]?.date ?? null;
  const end = start ? (args.hasRemaining || !last ? args.today : last) : null;
  const endBasis = start ? (args.hasRemaining || !last ? "today" : "lastLesson") : null;
  const spanDays = start && end ? Math.max(1, daysInclusive(start, end)) : 0;
  const spanMonths = spanDays / DAYS_PER_MONTH;
  const avgUnit = done.length ? lessonAmount / done.length : null;
  const months = new Set(done.map((l) => l.date.slice(0, 7)));
  const recentFrom = addDaysStr(args.today, -89);
  const recentLessons = done.filter((l) => l.date >= recentFrom && l.date <= args.today);
  const recentAmount = recentLessons.reduce((s, l) => s + (Number(l.unitPrice) || 0), 0);
  const monthlyLessons = spanMonths > 0 ? done.length / Math.max(1, spanMonths) : null;
  return {
    start, end, startBasis, endBasis, spanDays, spanMonths,
    doneCount: done.length, noshowCount, lessonAmount, totalPaid, avgUnit,
    monthlyLessons, monthlyAmount: monthlyLessons !== null ? lessonAmount / Math.max(1, spanMonths) : null,
    activeMonths: months.size, monthlyLessonsActive: months.size ? done.length / months.size : null,
    recentLessons: recentLessons.length, monthlyLessonsRecent: recentLessons.length / 3, monthlyAmountRecent: recentAmount / 3,
    insufficient: spanMonths < MIN_SPAN_MONTHS || done.length < MIN_LESSONS,
  };
}

export type PassRow = {
  id: string; name: string; purchaseDate: string | null; totalSessions: number; type: string; received: number; unit: number | null;
  doneCount: number; firstUse: string | null; lastUse: string | null; usedMonths: number | null; monthlyAvg: number | null;
  firstMonthCount: number; isTransfer: boolean;
};

// 이용권별 한 줄 요약(최신순). 1회 단가는 세션 매출과 같은 판매가 ÷ 총 횟수(반올림).
export function passRows(args: { products: Product[]; lessons: Lesson[]; collected: Record<string, number>; transferIds: Set<string> }): PassRow[] {
  return args.products.filter((p) => !p.archivedAt)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((p) => {
      const done = args.lessons.filter((l) => l.productId === p.id && l.status === "done").map((l) => l.date).sort();
      const purchaseDate = p.createdAt ? kstDate(p.createdAt) : null;
      const firstUse = done[0] ?? null, lastUse = done[done.length - 1] ?? null;
      const usedMonths = firstUse && lastUse ? Math.max(1, daysInclusive(firstUse, lastUse) / DAYS_PER_MONTH) : null;
      return {
        id: p.id, name: p.name, purchaseDate, totalSessions: p.totalSessions, type: p.type,
        received: paidTotalOf(p, args.collected),
        unit: p.type === "session" && p.totalSessions ? Math.round(p.price / p.totalSessions) : null,
        doneCount: done.length, firstUse, lastUse, usedMonths,
        monthlyAvg: usedMonths ? done.length / usedMonths : null,
        firstMonthCount: purchaseDate ? done.filter((d) => d.slice(0, 7) === purchaseDate.slice(0, 7)).length : 0,
        isTransfer: args.transferIds.has(p.id),
      };
    });
}

// 최근 12개월(이번 달 포함) 월별 완료 레슨 수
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

export type Cohort = {
  count: number;            // 비교 집단 인원(이 회원 제외)
  atDays: number;           // 같은 경과 일수
  atCount: number;          // 그 일수까지 이용한(=이용 기간이 그 이상인) 인원
  avgLessonsAt: number | null; avgAmountAt: number | null;
  avgLessons12: number | null; avgAmount12: number | null; // 첫 365일 합계 평균
  small: boolean;
};

// 비교 집단: 다른 회원들의 완료 레슨만으로(이름 없이) 첫 레슨부터 같은 일수까지 누적 평균을 낸다.
export function cohortStats(args: { lessons: Lesson[]; excludeCustomerId: string; atDays: number }): Cohort {
  const byC = new Map<string, Lesson[]>();
  args.lessons.forEach((l) => {
    if (l.status !== "done" || !l.customerId || l.customerId === args.excludeCustomerId) return;
    const arr = byC.get(l.customerId); if (arr) arr.push(l); else byC.set(l.customerId, [l]);
  });
  const members: { first: string; span: number; list: Lesson[] }[] = [];
  byC.forEach((list) => {
    const dates = list.map((l) => l.date).sort();
    const span = daysInclusive(dates[0], dates[dates.length - 1]);
    if (span - 1 >= COHORT_MIN_DAYS) members.push({ first: dates[0], span, list });
  });
  const within = (m: { first: string; list: Lesson[] }, days: number) => {
    const until = addDaysStr(m.first, days - 1);
    const ls = m.list.filter((l) => l.date <= until);
    return { n: ls.length, amt: ls.reduce((s, l) => s + (Number(l.unitPrice) || 0), 0) };
  };
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const atMembers = members.filter((m) => m.span >= args.atDays);
  const at = atMembers.map((m) => within(m, args.atDays));
  const y1 = members.map((m) => within(m, COHORT_MIN_DAYS));
  return {
    count: members.length, atDays: args.atDays, atCount: atMembers.length,
    avgLessonsAt: avg(at.map((x) => x.n)), avgAmountAt: avg(at.map((x) => x.amt)),
    avgLessons12: avg(y1.map((x) => x.n)), avgAmount12: avg(y1.map((x) => x.amt)),
    small: members.length < SMALL_SAMPLE,
  };
}

// 같은 시점 기준 페이스 한 줄
export function paceLine(s: MemberSummary, c: Cohort): string | null {
  if (!s.spanDays || c.avgLessonsAt === null || !c.atCount) return null;
  const months = Math.max(1, s.spanDays / DAYS_PER_MONTH);
  const diff = s.doneCount / months - c.avgLessonsAt / months;
  if (Math.abs(diff) < 0.05) return "같은 시점 기준 평균과 비슷하게 이용 중";
  return `같은 시점 기준 평균보다 월 ${r1(Math.abs(diff))}회 ${diff > 0 ? "많이" : "적게"} 이용 중`;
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
