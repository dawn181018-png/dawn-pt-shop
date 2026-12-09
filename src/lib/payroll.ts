// 페이롤(급여 요약) 계산 — 이미 있는 데이터를 모아서 보여 주기만 한다(조회 전용).
// 매출·세션 차감·잔여 횟수·결제 계산과 데이터는 바꾸지 않는다.
//
// 기준(대표와 정한 규칙, 2026-12-09):
// - 레슨 수: "완료" 처리된 PT 레슨만 센다(기타 일정 제외). 통계분석 "세션 매출"과 같은 기준.
// - 레슨 1개 금액: 통계분석 세션 매출이 쓰는 1회 단가(이용권 판매가 ÷ 총 횟수, 서비스 포함) 그대로 — 화면이 이미 계산해 둔 값을 받는다.
//   NO SHOW·서비스 횟수·수동조정·양도·미수금·삭제(보관)된 이용권 처리도 세션 매출 규칙 그대로다.
// - 월 경계: 레슨 날짜(한국 날짜 'YYYY-MM-DD')의 앞 7글자로 나눈다 — 시간대 변환이 없어 자정 전후로 달이 바뀌지 않는다.
// - 급여 = 레슨 금액 합계 × 수업료 비율(%). 비율은 담당자별 "적용 시작월" 이력에서 그 달에 맞는 것을 고른다.
// - 담당자: 대리 정산과 같은 판단(담당자 지정 → 처리자 기록 → 서명 위치). 대리 기능을 쓰기 전 레슨은 대표(나).
//   대리 기록이 있지만 누가 진행했는지 확실하지 않은 레슨은 추측하지 않고 "확인 필요"로 따로 모은다.

import { classifyLesson, type StatusLogActor } from "@/lib/delegateSettlement";
import { OWNER_KEY, trainerKeyOf } from "@/lib/trainers";
import type { Reservation } from "@/lib/types";

export const CHECK_KEY = "check"; // 담당 확인 필요
export const DEFAULT_OWNER_RATE = 100; // 대표(나) 기본 비율

export type PayrollRate = { trainerKey: string; ratePct: number; effectiveMonth: string; createdAt: string };

// 한국 시간 기준 이번 달 'YYYY-MM'
export function kstMonth(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}`;
}
export function shiftYm(ym: string, delta: number): string {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + delta;
  const ny = y + Math.floor(m / 12), nm = ((m % 12) + 12) % 12 + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

// 그 달에 적용되는 비율: 시작월이 그 달 이전(같은 달 포함)인 기록 중 시작월이 가장 늦은 것, 같으면 나중에 저장한 것.
// 기록이 없으면 대표는 기본 100%, 대리 트레이너·확인 필요는 null(미설정).
export function rateFor(rates: PayrollRate[], trainerKey: string, month: string): number | null {
  let best: PayrollRate | null = null;
  for (const r of rates) {
    if (r.trainerKey !== trainerKey || r.effectiveMonth > month) continue;
    if (!best || r.effectiveMonth > best.effectiveMonth || (r.effectiveMonth === best.effectiveMonth && r.createdAt >= best.createdAt)) best = r;
  }
  if (best) return Number(best.ratePct);
  return trainerKey === OWNER_KEY ? DEFAULT_OWNER_RATE : null;
}

type LessonInput = Pick<Reservation, "id" | "customerId" | "date" | "status" | "type" | "trainerEmail" | "delegationId" | "delegateName" | "signatureUrl"> & { unitPrice?: number };

// 페이롤에서 쓰는 담당자 키: 'owner' / 대리 트레이너 이메일 / 'check'(확인 필요)
export function payrollTrainerKey(
  r: LessonInput,
  ctx: { delegationEmailById: Map<string, string>; firstDay: string | null; log?: StatusLogActor | null },
): string {
  const key = trainerKeyOf(r, ctx.delegationEmailById);
  const h = classifyLesson(r, ctx.firstDay, ctx.log);
  if (key === OWNER_KEY) return h.kind === "delegate" ? CHECK_KEY : OWNER_KEY; // 처리자 기록만 대리인데 담당 표시가 없는 경우는 추측하지 않음
  if (h.kind === "owner") return OWNER_KEY; // 대리 기록이 있어도 관리자가 진행한 것으로 확인된 레슨
  if (h.kind === "check") return CHECK_KEY;
  return key;
}

export type PayLesson = { id: string; customerId: string; month: string; trainerKey: string; amount: number };

// 완료된 PT 레슨만 페이롤 대상(금액 = 세션 매출의 1회 단가)
export function toPayLessons(
  reservations: LessonInput[],
  ctx: { delegationEmailById: Map<string, string>; firstDay: string | null; logs?: Map<string, StatusLogActor> },
): PayLesson[] {
  return reservations
    .filter((r) => r.status === "done" && r.type !== "misc" && !!r.customerId)
    .map((r) => ({
      id: r.id, customerId: r.customerId as string, month: r.date.slice(0, 7),
      trainerKey: payrollTrainerKey(r, { delegationEmailById: ctx.delegationEmailById, firstDay: ctx.firstDay, log: ctx.logs?.get(r.id) }),
      amount: Number(r.unitPrice) || 0,
    }));
}

export type CustomerPay = { customerId: string; count: number; amount: number; pay: number };
export type MonthPayroll = {
  month: string;
  lessonCount: number;
  memberCount: number;
  amount: number; // 레슨 금액 합계(비율 적용 전)
  pay: number; // 급여(비율 적용 후, 원 단위 반올림)
  customers: CustomerPay[]; // 레슨 수 많은 순
  byTrainer: { trainerKey: string; count: number; amount: number; rate: number | null; pay: number }[];
  unrated: string[]; // 비율이 설정되지 않아 0원으로 계산된 담당자
};

// filter: "all" 이면 전체, 아니면 그 담당자 키('owner' / 이메일 / 'check')만
export function monthPayroll(lessons: PayLesson[], month: string, filter: string, rates: PayrollRate[]): MonthPayroll {
  const list = lessons.filter((l) => l.month === month && (filter === "all" || l.trainerKey === filter));
  const trainers = new Map<string, { count: number; amount: number }>();
  const customers = new Map<string, { count: number; amount: number; payRaw: number }>();
  let payRaw = 0;
  for (const l of list) {
    const rate = rateFor(rates, l.trainerKey, month);
    const p = (l.amount * (rate ?? 0)) / 100;
    payRaw += p;
    const t = trainers.get(l.trainerKey) || { count: 0, amount: 0 };
    t.count++; t.amount += l.amount; trainers.set(l.trainerKey, t);
    const c = customers.get(l.customerId) || { count: 0, amount: 0, payRaw: 0 };
    c.count++; c.amount += l.amount; c.payRaw += p; customers.set(l.customerId, c);
  }
  const byTrainer = [...trainers.entries()].map(([trainerKey, t]) => {
    const rate = rateFor(rates, trainerKey, month);
    return { trainerKey, count: t.count, amount: t.amount, rate, pay: Math.round((t.amount * (rate ?? 0)) / 100) };
  });
  return {
    month,
    lessonCount: list.length,
    memberCount: customers.size,
    amount: list.reduce((s, l) => s + l.amount, 0),
    pay: Math.round(payRaw),
    customers: [...customers.entries()]
      .map(([customerId, c]) => ({ customerId, count: c.count, amount: c.amount, pay: Math.round(c.payRaw) }))
      .sort((a, b) => b.count - a.count || b.pay - a.pay),
    byTrainer,
    unrated: byTrainer.filter((t) => t.rate === null).map((t) => t.trainerKey),
  };
}

// 전달 대비: 차이와 비율(전달이 0이면 비율 없음)
export function diffWith(cur: number, prev: number): { diff: number; pct: number | null } {
  return { diff: cur - prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null };
}
