// 반복 예약 유지: 회차 취소·삭제 시 끝에 1회 자동 추가할 날짜와 조건
import { nextSeriesDate, shouldAutoAppend, generateSlotDates, unbookedSessions } from "@/lib/recurring";
import type { Product, Reservation } from "@/lib/types";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

// 규칙 있는 반복(월·수): 마지막 2027-01-06(수) 다음 = 2027-01-11(월)
show("규칙 반복: 마지막 수요일 다음 월요일", nextSeriesDate({ slotDates: ["2027-01-04", "2027-01-06"], rule: { weekdays: [1, 3], skipHolidays: false }, holidays: {} }) === "2027-01-11");
// 공휴일 건너뛰기: 다음 월요일이 공휴일이면 수요일
show("규칙 반복: 공휴일 건너뜀", nextSeriesDate({ slotDates: ["2027-01-06"], rule: { weekdays: [1, 3], skipHolidays: true }, holidays: { "2027-01-11": ["가짜 공휴일"] } }) === "2027-01-13");
show("규칙 반복: 공휴일 건너뛰기 꺼짐이면 그대로", nextSeriesDate({ slotDates: ["2027-01-06"], rule: { weekdays: [1, 3], skipHolidays: false }, holidays: { "2027-01-11": ["가짜 공휴일"] } }) === "2027-01-11");
// 예전 방식 반복: 마지막 두 회차 간격
show("예전 매주 반복: +7일", nextSeriesDate({ slotDates: ["2027-01-05", "2027-01-12", "2027-01-19"], holidays: {} }) === "2027-01-26");
show("예전 2주마다 반복: +14일", nextSeriesDate({ slotDates: ["2027-01-05", "2027-01-19"], holidays: {} }) === "2027-02-02");
show("회차 1개뿐이면 +7일", nextSeriesDate({ slotDates: ["2027-01-05"], holidays: {} }) === "2027-01-12");
show("날짜 순서 섞여 있어도 마지막 기준", nextSeriesDate({ slotDates: ["2027-01-19", "2027-01-05", "2027-01-12"], holidays: {} }) === "2027-01-26");
show("회차 없음 → 없음", nextSeriesDate({ slotDates: [], holidays: {} }) === null);

const base = { status: "scheduled", type: "pt", seriesId: "s1", productType: "session", seriesLastDate: "2027-06-01", today: "2026-12-31" };
show("예약됨 회차 취소 → 자동 추가", shouldAutoAppend(base));
show("완료·노쇼·이미 취소된 회차는 추가 안 함", !shouldAutoAppend({ ...base, status: "done" }) && !shouldAutoAppend({ ...base, status: "noshow" }) && !shouldAutoAppend({ ...base, status: "cancelled" }));
show("단발 예약(반복 아님)은 추가 안 함", !shouldAutoAppend({ ...base, seriesId: null }));
show("기간권 반복은 추가 안 함", !shouldAutoAppend({ ...base, productType: "period" }));
show("기타 일정은 추가 안 함", !shouldAutoAppend({ ...base, type: "misc" }));
show("이미 끝난 반복은 추가 안 함", !shouldAutoAppend({ ...base, seriesLastDate: "2026-12-01" }));

// 100회권: 매주 화요일 100회 → 약 2년, 날짜 100개 모두 화요일
const { dates } = generateSlotDates({ startDate: "2027-01-05", weekdays: [2], count: 100, skipHolidays: false, holidays: {} });
show("100회 매주 화요일 = 100개, 마지막 2028-11-28", dates.length === 100 && dates.every((d) => new Date(`${d}T00:00:00`).getDay() === 2) && dates[99] === "2028-11-28", dates[99]);
// 취소 1건 → 잔여는 그대로, 예약됨 99 → 아직 안 잡힌 1회 → 끝에 1회 추가하면 다시 0
const p = { id: "p", customerId: "c", type: "session", totalSessions: 100, usedSessions: 0 } as Product;
const res = dates.map((date, i) => ({ id: `r${i}`, customerId: "c", productId: "p", seriesId: "s", date, time: "10:00", status: i === 10 ? "cancelled" : "scheduled", type: "pt" })) as unknown as Reservation[];
show("취소 1건 뒤 아직 예약 안 된 1회", unbookedSessions("c", [p], res).unbooked === 1);
const next = nextSeriesDate({ slotDates: res.map((r) => r.date), rule: { weekdays: [2], skipHolidays: false }, holidays: {} })!;
const after = [...res, { ...res[0], id: "rx", date: next, status: "scheduled" } as Reservation];
show("끝에 1회 추가 → 아직 예약 안 된 0회, 마지막 2028-12-05", unbookedSessions("c", [p], after).unbooked === 0 && next === "2028-12-05", next);
if (fail) { console.log(`${fail}개 실패`); process.exit(1); }
