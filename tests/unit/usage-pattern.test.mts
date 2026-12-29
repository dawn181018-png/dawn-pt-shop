// 이용 패턴·재등록 제안 계산 시험(가짜 회원 3건 + 비교 집단). 손으로 계산한 값과 비교한다.
import { summarizeMember, passRows, monthlyBars, forecasts, cohortStats, paceLine, renewalPlan, simulatePrice, DAYS_PER_MONTH, type Lesson } from "@/lib/usagePattern";
import { SESSION_VALID_DAYS } from "@/lib/refund";
import { sessionTotals } from "@/lib/salesReport";
import type { Product } from "@/lib/types";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };
const near = (a: number | null, b: number, eps = 0.01) => a !== null && Math.abs(a - b) < eps;
const T = "2026-12-29";
const prod = (id: string, customerId: string, total: number, price: number, paid: number, created: string, used = 0, extra: Partial<Product> = {}): Product =>
  ({ id, customerId, name: `PT ${total}회`, type: "session", totalSessions: total, usedSessions: used, price, paidAmount: paid, paymentMethod: "card", startDate: created, createdAt: Date.parse(`${created}T03:00:00Z`), ...extra } as unknown as Product);
// 날짜 a부터 every일마다 n회 완료 레슨
const series = (customerId: string, productId: string, unit: number, from: string, n: number, every: number): Lesson[] => {
  const out: Lesson[] = []; let d = Date.parse(`${from}T00:00:00Z`);
  for (let i = 0; i < n; i++) { out.push({ customerId, productId, date: new Date(d).toISOString().slice(0, 10), status: "done", unitPrice: unit }); d += every * 864e5; }
  return out;
};

show("계약서에서 읽은 1회당 유효기간 4일", SESSION_VALID_DAYS === 4, String(SESSION_VALID_DAYS));

// 건 1: 2026-07-01부터 매주 1.5회꼴 — 30회권(150만, 1회 5만) 사용 중, 레슨 30회(4일 간격), 남은 이용권 있음
const p1 = prod("p1", "c1", 30, 1500000, 1500000, "2026-06-28", 30);
const p1b = prod("p1b", "c1", 30, 1500000, 1000000, "2026-11-10", 0);
const L1 = series("c1", "p1", 50000, "2026-07-01", 30, 4); // 7/1 ~ 11/26
const s1 = summarizeMember({ lessons: L1, products: [p1, p1b], collected: { p1b: 200000 }, today: T, hasRemaining: true });
const span1 = (Date.UTC(2026, 11, 29) - Date.UTC(2026, 6, 1)) / 864e5 + 1; // 182일
show("건1 이용 기간 = 7/1~오늘 182일", s1.spanDays === 182 && s1.startBasis === "lesson" && s1.endBasis === "today", String(s1.spanDays));
show("건1 월 평균 레슨 = 30 ÷ (182/30.4375) = 5.017", near(s1.monthlyLessons, 30 / (span1 / DAYS_PER_MONTH)), String(s1.monthlyLessons));
show("건1 월 평균 금액 = 1,500,000 ÷ 5.98개월 = 250,858", near(s1.monthlyAmount, 1500000 / (span1 / DAYS_PER_MONTH), 1), String(Math.round(s1.monthlyAmount!)));
show("건1 총 결제 = 150만 + 100만 + 잔금 20만 = 270만", s1.totalPaid === 2700000);
show("건1 평균 1회 단가 50,000", s1.avgUnit === 50000);
// 최근 90일: 10/1~12/29 → 레슨 날짜 중 10/1 이후: 7/1+4k ≥ 10/1(92일) → k≥23 → 23..29 = 7회
show("건1 최근 3개월 = 7회 ÷ 3", s1.recentLessons === 7 && near(s1.monthlyLessonsRecent, 7 / 3), String(s1.recentLessons));
const f1 = forecasts(s1);
show("건1 12개월 예측(최근) = 2.33×12 = 28회, 140만", f1[0].lessons12 === 28 && f1[0].amount12 === 1400000, JSON.stringify(f1[0]));
show("건1 12개월 예측(전체) = 5.017×12 = 60회, 3,010,295원", f1[1].lessons12 === 60 && f1[1].amount12 === Math.round(30 / (span1 / DAYS_PER_MONTH) * 12 * 50000), JSON.stringify(f1[1]));
const pr1 = passRows({ products: [p1, p1b], lessons: L1, collected: { p1b: 200000 }, transferIds: new Set() });
show("건1 이용권 최신순 + 받은 금액", pr1[0].id === "p1b" && pr1[0].received === 1200000 && pr1[1].received === 1500000);
show("건1 이용권 1회 단가 50,000, 구매 첫 달(6월) 사용 0회, 7월 시작", pr1[1].unit === 50000 && pr1[1].firstMonthCount === 0 && pr1[1].doneCount === 30);
const bars = monthlyBars(L1, T);
show("건1 월별 막대 12개, 7월 8회(1,5,9,…,29)", bars.length === 12 && bars.find((b) => b.key === "2026-07")!.count === 8 && bars[11].key === "2026-12", bars.map((b) => b.count).join(","));
show("건1 월별 합계 = 30회", bars.reduce((s, b) => s + b.count, 0) === 30);
// 세션 매출과 일치: 같은 기간(2026-08) 레슨 금액 합계 = salesReport 세션 매출
const aug = L1.filter((l) => l.date.startsWith("2026-08"));
const sr = sessionTotals(L1.map((l) => ({ date: l.date, status: l.status, unitPrice: l.unitPrice })), { start: "2026-08-01", end: "2026-08-31" });
show("8월 레슨 금액 = 통계분석 세션 매출", aug.reduce((s, l) => s + (l.unitPrice || 0), 0) === sr.revenue, `${sr.revenue}`);

// 건 2: 데이터 부족(시작 3주, 레슨 4회)
const L2 = series("c2", "p2", 60000, "2026-12-08", 4, 5);
const s2 = summarizeMember({ lessons: L2, products: [prod("p2", "c2", 10, 600000, 600000, "2026-12-05", 4)], collected: {}, today: T, hasRemaining: true });
show("건2 데이터 부족 → 예측 없음", s2.insufficient && forecasts(s2).length === 0 && s2.doneCount === 4);

// 건 3: 공백 긴 회원, 다 쓴 상태 — 2026-01-05~03-30 레슨 12회(주1회), 9~10월 12회, 이용권 모두 소진 → 끝 = 마지막 레슨일
const L3 = [...series("c3", "p3", 70000, "2026-01-05", 12, 7), ...series("c3", "p4", 70000, "2026-09-01", 12, 5)];
const s3 = summarizeMember({ lessons: L3, products: [prod("p3", "c3", 12, 840000, 840000, "2026-01-02", 12), prod("p4", "c3", 12, 840000, 840000, "2026-08-30", 12)], collected: {}, today: T, hasRemaining: false });
const last3 = L3.map((l) => l.date).sort().pop()!; // 9/1+55 = 10/26
const span3 = (Date.parse(`${last3}T00:00:00Z`) - Date.UTC(2026, 0, 5)) / 864e5 + 1;
show("건3 끝 = 마지막 레슨일(소진)", s3.end === last3 && s3.endBasis === "lastLesson", `${s3.end}`);
show("건3 월 평균(공백 포함) = 24 ÷ (295/30.4375) = 2.48", near(s3.monthlyLessons, 24 / (span3 / DAYS_PER_MONTH)), `${s3.monthlyLessons}`);
show("건3 공백 제외(레슨 있던 달 1,2,3,9,10 = 5개월) = 4.8", s3.activeMonths === 5 && near(s3.monthlyLessonsActive, 24 / 5), `${s3.activeMonths}`);
show("건3 최근 90일 레슨 0회(10/26 이후 없음)… 실제 레슨 수", s3.recentLessons === L3.filter((l) => l.date >= "2026-10-01").length);

// 건 5: 예전 시스템 계약을 옮겨 적은 회원 — 2025-07-01 시작 50회권(1회 4만, 사용 50 직접 입력, 예약 기록 없음) + 2026-07-01 시작 30회권(1회 5만, 사용 12 = 기록 완료 10 + 노쇼 1 + 직접 1)
const p5a = prod("p5a", "c5", 50, 2000000, 2000000, "2026-12-01", 50, { startDate: "2025-07-01" } as Partial<Product>); // 12월에 옮겨 적음
const p5b = prod("p5b", "c5", 30, 1500000, 1500000, "2026-07-01", 12);
const L5: Lesson[] = [...series("c5", "p5b", 50000, "2026-07-03", 10, 10), { customerId: "c5", productId: "p5b", date: "2026-08-20", status: "noshow", unitPrice: 50000 }];
const s5 = summarizeMember({ lessons: L5, products: [p5a, p5b], collected: {}, today: T, hasRemaining: true });
const span5 = (Date.UTC(2026, 11, 29) - Date.UTC(2025, 6, 1)) / 864e5 + 1; // 547일
show("건5 직접 입력분 = 50 + (12 − 기록 11) = 51회, 금액 50×4만 + 1×5만 = 2,050,000", s5.manualCount === 51 && s5.manualAmount === 2050000, `${s5.manualCount} ${s5.manualAmount}`);
show("건5 사용 합계 = 완료 10 + 직접 51 = 61회, 금액 2,550,000", s5.usedCount === 61 && s5.lessonAmount === 2550000 && s5.recordedAmount === 500000);
show("건5 시작 = 옮겨 적은 이용권 시작일 2025-07-01(입력한 날 아님)", s5.start === "2025-07-01" && s5.startBasis === "pass" && s5.spanDays === span5, `${s5.start} ${s5.spanDays}`);
show("건5 월 평균 = 61 ÷ (547/30.4375) = 3.39회", near(s5.monthlyLessons, 61 / (span5 / DAYS_PER_MONTH)), `${s5.monthlyLessons}`);
show("건5 평균 단가 = 2,550,000 ÷ 61", near(s5.avgUnit, 2550000 / 61, 1));
show("건5 공백 제외 값은 직접 입력분이 있으면 안 보임", s5.monthlyLessonsActive === null);
const pr5 = passRows({ products: [p5a, p5b], lessons: L5, collected: {}, transferIds: new Set() });
show("건5 이용권 순서 = 시작일 최신순(2026-07 → 2025-07), 직접 입력 50 / 1", pr5[0].id === "p5b" && pr5[0].manualCount === 1 && pr5[1].manualCount === 50 && pr5[1].purchaseDate === "2025-07-01");
const s5t = summarizeMember({ lessons: L5, products: [p5a, p5b], collected: {}, today: T, hasRemaining: true, transferredOut: { p5a: 10 } });
show("건5 양도로 10회 넘겼으면 직접 입력분 41회", s5t.manualCount === 41, `${s5t.manualCount}`);
const p5x = { ...p5a, archivedAt: "2026-12-20T00:00:00Z" } as Product;
show("건5 보관된 이용권의 직접 입력분은 안 셈", summarizeMember({ lessons: L5, products: [p5x, p5b], collected: {}, today: T, hasRemaining: true }).manualCount === 1);

// 비교 집단: 이용 기간 1년 이상인 다른 회원만, 월 평균끼리
const co = cohortStats([s1, s2, s3, s5]);
show("비교 집단 = 1년 이상(건5)만 1명", co.count === 1 && near(co.avgMonthlyLessons, s5.monthlyLessons!) && near(co.avgMonthlyAmount, s5.monthlyAmount!, 1), `${co.count}`);
const co2 = cohortStats([s5, s5t]);
show("비교 집단 2명 평균 = 두 월 평균의 평균", near(co2.avgMonthlyLessons, (s5.monthlyLessons! + s5t.monthlyLessons!) / 2));
show("표본 5명 미만 표시", co.small);
show("비교 결과에 이름·회원 id 없음", !JSON.stringify(co).match(/c\d/));
const pace = paceLine(s1, co)!;
const diff = s1.monthlyLessons! - s5.monthlyLessons!;
show("페이스 한 줄", pace.includes(diff > 0 ? "많이" : "적게") && pace.includes(String(Math.round(Math.abs(diff) * 10) / 10)), pace);

// 재등록 제안·유효기간: 월 6회 × 12 = 72회 → 유효 288일 < 소진 365일 → 경고
const pl = renewalPlan(6, 12, SESSION_VALID_DAYS);
show("월 6회 12개월 = 72회, 유효 288일, 소진 365일 → 만료 위험", pl.sessions === 72 && pl.validityDays === 288 && pl.burnDays === 365 && pl.expiryRisk, JSON.stringify(pl));
const pl2 = renewalPlan(8, 6, SESSION_VALID_DAYS);
show("월 8회 6개월 = 48회, 유효 192일 ≥ 소진 183일 → 위험 없음", pl2.sessions === 48 && pl2.validityDays === 192 && !pl2.expiryRisk, JSON.stringify(pl2));
const sim = simulatePrice({ sessions: 72, months: 12, avgUnit: 50000, discountPct: 10 });
show("할인 10%: 72×45,000 = 3,240,000 / 월 270,000, 현재 단가 3,600,000", sim.total === 3240000 && sim.monthly === 270000 && sim.base === 3600000 && sim.saving === 360000, JSON.stringify(sim));
const sim2 = simulatePrice({ sessions: 72, months: 12, avgUnit: 50000, unitInput: 42000 });
show("회당 42,000 입력: 3,024,000 / 월 252,000", sim2.total === 3024000 && sim2.monthly === 252000);

// 깨지지 않기: 레슨·이용권 없는 신규
const s0 = summarizeMember({ lessons: [], products: [], collected: {}, today: T, hasRemaining: false });
show("신규(기록 없음)도 오류 없이 데이터 부족", s0.start === null && s0.insufficient && forecasts(s0).length === 0);
show("비교 집단 없음도 오류 없음", cohortStats([]).count === 0 && paceLine(s1, cohortStats([])) === null);
if (fail) { console.log(`${fail}개 실패`); process.exit(1); }
