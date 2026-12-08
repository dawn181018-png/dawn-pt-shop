// 휴대폰 매출 리포트 보조 계산 시험(가짜 데이터): 기간 나누기·이동, 주차 이름, 짧은 금액, 결제수단별 합계가
// 공용 합계(summarizePayments)와 같은지, 레슨 매출 규칙이 통계분석과 같은지.
import * as R from "@/lib/salesReport";
import { buildPaymentRows, summarizePayments, firstPurchaseMap } from "@/lib/accounting";
import type { Product, Customer, PaymentCollection } from "@/lib/types";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

show("일간 구간", eq(R.periodRange("day", "2026-12-08"), { start: "2026-12-08", end: "2026-12-08" }));
show("주간 구간(월~일)", eq(R.periodRange("week", "2026-12-08"), { start: "2026-12-07", end: "2026-12-13" }));
show("주간 구간: 일요일은 앞 주", eq(R.periodRange("week", "2026-12-13"), { start: "2026-12-07", end: "2026-12-13" }));
show("월간 구간(2월 말일)", eq(R.periodRange("month", "2028-02-10"), { start: "2028-02-01", end: "2028-02-29" }));
show("월간 이동: 1월 → 전달 12월", R.shiftPeriod("month", "2027-01-15", -1) === "2026-12-01");
show("주간 이동 +1", R.shiftPeriod("week", "2026-12-08", 1) === "2026-12-15");
const rp = R.recentPeriods("month", "2026-12-08", 6);
show("최근 6달(7월~12월)", rp.length === 6 && rp[0].range.start === "2026-07-01" && rp[5].range.start === "2026-12-01");
show("주차 이름(12/7 주 = 12월 2주차)", eq(R.periodTitle("week", "2026-12-08"), { main: "12월 2주차", sub: "12.7(월)~12.13(일)" }));
show("주차 이름(7/13 주 = 7월 3주차)", R.periodTitle("week", "2026-07-15").main === "7월 3주차");
show("주차 이름: 달 걸친 주는 목요일이 있는 달", R.periodTitle("week", "2026-11-30").main === "12월 1주차" && R.periodTitle("week", "2026-12-29").main === "12월 5주차");
show("일간 제목", R.periodTitle("day", "2026-12-08").main === "12월 8일 화요일");
show("짧은 금액", R.shortWon(0) === "없음" && R.shortWon(15930000) === "1.6천만" && R.shortWon(6490000) === "649만" && R.shortWon(120000000) === "1.2억" && R.shortWon(8000) === "8,000원");
show("같은 기간 판단", R.samePeriod("week", "2026-12-07", "2026-12-13") && !R.samePeriod("week", "2026-12-13", "2026-12-14"));

// 결제수단별 합계 = 공용 합계(잔금 포함)
const at = (d: string) => new Date(`${d}T12:00:00+09:00`).getTime();
const P = (id: string, cust: string, d: string, paid: number, price: number, method: "card" | "cash" | "transfer"): Product => ({
  id, customerId: cust, name: "PT", type: "session", totalSessions: 10, usedSessions: 0, startDate: d, sessionDuration: 50,
  listPrice: price, price, paidAmount: paid, paymentMethod: method, createdAt: at(d),
});
const products = [P("a", "c1", "2026-12-01", 1000000, 1000000, "card"), P("b", "c2", "2026-12-03", 500000, 800000, "cash"), P("c", "c1", "2026-12-20", 700000, 700000, "transfer"), P("d", "c3", "2026-11-30", 300000, 300000, "card")];
const customers = [{ id: "c1", name: "가" }, { id: "c2", name: "나" }, { id: "c3", name: "다" }] as unknown as Customer[];
const collections = [{ id: "k1", productId: "b", amount: 200000, paidDate: "2026-12-10", paymentMethod: "transfer", createdAt: "2026-12-10T03:00:00Z", cancelledAt: null }] as unknown as PaymentCollection[];
const rows = buildPaymentRows(products, customers, R.periodRange("month", "2026-12-08"), new Set(), firstPurchaseMap(products), collections);
const sum = summarizePayments(rows);
const mb = R.methodBreakdown(rows);
show("결제수단별 합 = 월 합계", mb.reduce((s, m) => s + m.amount, 0) === sum.totalAmount, `${sum.totalAmount}`);
show("결제수단별 금액", mb[0].amount === 1000000 && mb[1].amount === 500000 && mb[2].amount === 900000);
show("계좌이체 건수에 잔금 줄 포함", mb[2].count === 2);
show("비율 합 ≈ 100", Math.abs(mb.reduce((s, m) => s + m.pct, 0) - 100) < 0.2);
show("빈 기간은 0%", R.methodBreakdown([]).every((m) => m.amount === 0 && m.pct === 0));

const res = [{ date: "2026-12-01", status: "done", unitPrice: 50000 }, { date: "2026-12-02", status: "noshow", unitPrice: 50000 }, { date: "2026-12-03", status: "scheduled", unitPrice: 50000 }, { date: "2026-11-30", status: "done", unitPrice: 50000 }];
show("레슨 매출: 완료만 단가 합", eq(R.sessionTotals(res, R.periodRange("month", "2026-12-01")), { revenue: 50000, done: 1, noshow: 1 }));
show("비교: 기준 0이면 % 없음", eq(R.diffOf(100, 0), { diff: 100, pct: null }) && eq(R.diffOf(110, 100), { diff: 10, pct: 10 }));

if (fail) { console.log(`\n실패 ${fail}건`); process.exit(1); }
console.log("\n매출 리포트 계산 시험 통과");
