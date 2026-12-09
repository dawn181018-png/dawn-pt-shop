// 페이롤(급여 요약) 계산 시험(가짜 데이터): 손계산과 같은지, 비율 이력(지난달 그대로), 담당자 구분(추측 안 함),
// 한국 시간 월 경계, 전달 대비, 완료 레슨만 세는지.
import * as P from "@/lib/payroll";
import type { Reservation } from "@/lib/types";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

let n = 0;
const R = (cust: string, date: string, unit: number, extra: Partial<Reservation> = {}) => ({
  id: `r${++n}`, customerId: cust, productId: "p", seriesId: null, date, time: "10:00", duration: 50, status: "done" as const, type: "pt" as const,
  unitPrice: unit, trainerEmail: null, delegationId: null, delegateName: null, signatureUrl: null, ...extra,
});
const res = [
  // 11월: 건1 3회 × 50,000 / 건2 2회 × 60,000
  R("c1", "2026-11-03", 50000), R("c1", "2026-11-10", 50000), R("c1", "2026-11-30", 50000),
  R("c2", "2026-11-05", 60000), R("c2", "2026-11-20", 60000),
  // 12월: 건1 4회, 건2 1회, 건3 2회 × 45,000 (12/1 00시대 레슨도 12월)
  R("c1", "2026-12-01", 50000, { time: "00:10" }), R("c1", "2026-12-02", 50000), R("c1", "2026-12-09", 50000), R("c1", "2026-12-16", 50000),
  R("c2", "2026-12-03", 60000),
  R("c3", "2026-12-04", 45000), R("c3", "2026-12-11", 45000),
  // 세지 않아야 하는 것: 노쇼·취소·예약됨·기타 일정
  R("c2", "2026-12-05", 60000, { status: "noshow" }), R("c2", "2026-12-06", 60000, { status: "cancelled" }),
  R("c3", "2026-12-20", 45000, { status: "scheduled" }), R("c3", "2026-12-07", 0, { type: "misc" }),
  // 대리 트레이너(담당자 지정) 1회, 대리 기록만 있고 관리자 서명 완료(확인 필요) 1회
  R("c3", "2026-12-12", 45000, { trainerEmail: "d@test", delegateName: "장코치" }),
  R("c2", "2026-12-13", 60000, { delegationId: "dg1", delegateName: "장코치", signatureUrl: "owner/sig.png" }),
];
const ctx = { delegationEmailById: new Map([["dg1", "d@test"]]), firstDay: "2026-10-01" };
const lessons = P.toPayLessons(res, ctx);

const dec = P.monthPayroll(lessons, "2026-12", "owner", []);
// 손계산(대표, 100%): 건1 4×50,000=200,000 / 건2 1×60,000=60,000 / 건3 2×45,000=90,000 → 350,000
show("손계산: 대표 12월 레슨 7회", dec.lessonCount === 7, String(dec.lessonCount));
show("손계산: 대표 12월 회원 3명", dec.memberCount === 3);
show("손계산: 대표 12월 급여 350,000원(100%)", dec.pay === 350000, String(dec.pay));
show("고객별: 레슨 많은 순(건1 4회 → 건3 2회 → 건2 1회)", dec.customers.map((c) => `${c.customerId}:${c.count}:${c.pay}`).join(",") === "c1:4:200000,c3:2:90000,c2:1:60000");
show("자정 직후 레슨도 그 날짜의 달(12/1 00:10 → 12월)", lessons.some((l) => l.month === "2026-12" && l.id === "r6"));

const all = P.monthPayroll(lessons, "2026-12", "all", []);
show("전체: 대리·확인 필요 포함 9회", all.lessonCount === 9);
show("전체: 레슨 금액 합계 = 세션 매출(완료 단가 합) 455,000", all.amount === 455000, String(all.amount));
show("전체: 비율 없는 대리·확인 필요는 0원 + 미설정 표시", all.pay === 350000 && all.unrated.sort().join() === "check,d@test");
show("대리 트레이너(담당자 지정)는 그 트레이너로", P.monthPayroll(lessons, "2026-12", "d@test", []).lessonCount === 1);
show("대리 기록 + 관리자 서명 완료는 추측 안 하고 확인 필요", P.monthPayroll(lessons, "2026-12", P.CHECK_KEY, []).lessonCount === 1);
show("대리 기능 전 레슨은 대표", P.payrollTrainerKey(R("c1", "2026-09-01", 1), ctx) === "owner");

// 비율 이력: 11월 100%, 12월부터 80% → 11월 급여 그대로, 12월만 바뀜
const rates: P.PayrollRate[] = [
  { trainerKey: "owner", ratePct: 80, effectiveMonth: "2026-12", createdAt: "2026-12-09T01:00:00Z" },
  { trainerKey: "d@test", ratePct: 40, effectiveMonth: "2026-11", createdAt: "2026-11-01T01:00:00Z" },
];
const nov100 = P.monthPayroll(lessons, "2026-11", "owner", []);
const nov = P.monthPayroll(lessons, "2026-11", "owner", rates);
show("비율 바꿔도 지난달(11월) 급여 그대로 270,000원", nov.pay === 270000 && nov100.pay === nov.pay, String(nov.pay));
show("바꾼 달(12월)부터 80% → 280,000원", P.monthPayroll(lessons, "2026-12", "owner", rates).pay === 280000);
show("다음 달도 마지막 비율 유지", P.rateFor(rates, "owner", "2027-03") === 80);
show("대리 40%: 45,000 × 40% = 18,000원", P.monthPayroll(lessons, "2026-12", "d@test", rates).pay === 18000);
show("같은 시작월이면 나중에 저장한 비율", P.rateFor([...rates, { trainerKey: "owner", ratePct: 90, effectiveMonth: "2026-12", createdAt: "2026-12-09T02:00:00Z" }], "owner", "2026-12") === 90);
show("기본 비율: 대표 100%, 대리 미설정", P.rateFor([], "owner", "2026-12") === 100 && P.rateFor([], "d@test", "2026-12") === null);

show("빈 달", P.monthPayroll(lessons, "2026-08", "all", []).lessonCount === 0);
show("전달 대비 +2개(+40%)", JSON.stringify(P.diffWith(7, 5)) === JSON.stringify({ diff: 2, pct: 40 }));
show("전달 0이면 비율 없음", P.diffWith(3, 0).pct === null);
show("월 이동", P.shiftYm("2026-01", -1) === "2025-12" && P.shiftYm("2026-12", 1) === "2027-01");
show("한국 시간 이번 달(UTC 12/31 16시 = 한국 1/1)", P.kstMonth(new Date("2026-12-31T16:00:00Z")) === "2027-01" && P.kstMonth(new Date("2026-12-31T14:00:00Z")) === "2026-12");

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
console.log("\n페이롤 계산 시험 통과");
