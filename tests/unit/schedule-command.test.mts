// 스케줄 명령 입력창 해석 시험(가짜 이름·가짜 예약). 해석기는 "의도"만 만들고 저장하지 않는다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as C from "@/lib/scheduleCommand";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const names = ["홍길동", "김철수", "이영희", "김철", "시험회원1"];
const T = "2026-12-08"; // 화요일
const P = (s: string) => C.parseCommand(s, T, names);
const D = (x: C.Slot | null) => (x ? x.dates.map((d) => d.date) : null);
const H = (x: C.Slot | null) => (x ? x.times.map((t) => t.time) : null);

// 한국 시간: 기기가 UTC여도 한국 날짜로
show("한국 시간 날짜(UTC 16:30 = 다음날 01:30)", eq(C.kstNow(new Date("2026-12-07T16:30:00Z")), { date: "2026-12-08", minutes: 90 }));
show("한국 시간 날짜(UTC 14:59 = 23:59)", C.kstNow(new Date("2026-12-07T14:59:00Z")).date === "2026-12-07");

let p = P("오늘 12시 홍길동 님 스케줄을 목요일 저녁 7시로 변경해줘");
show("예시1 변경", p.action === "move" && eq(p.exactNames, ["홍길동"]) && eq(D(p.source), ["2026-12-08"]) && eq(H(p.source), ["12:00"]) && eq(D(p.target), ["2026-12-10"]) && eq(H(p.target), ["19:00"]));
p = P("내일 오후 3시 김철수 님 예약 취소해줘");
show("예시2 취소", p.action === "cancel" && eq(p.exactNames, ["김철수"]) && eq(D(p.source), ["2026-12-09"]) && eq(H(p.source), ["15:00"]) && p.target === null);
p = P("12월 10일 오전 7시 이영희 님 예약을 12월 11일 오후 2시로 옮겨줘");
show("예시3 옮기기", p.action === "move" && eq(D(p.source), ["2026-12-10"]) && eq(H(p.source), ["07:00"]) && eq(D(p.target), ["2026-12-11"]) && eq(H(p.target), ["14:00"]));
p = P("김철수 오늘 7시 예약을 내일 7시로 옮겨줘");
show("7시 → 07:00/19:00 두 후보", eq(H(p.source), ["07:00", "19:00"]) && eq(H(p.target), ["07:00", "19:00"]));
show("긴 이름 우선(김철수 ≠ 김철)", eq(p.exactNames, ["김철수"]));
p = P("화요일 10시 홍길동 취소해줘");
show("오늘과 같은 요일 → 오늘/다음 주", eq(D(p.source), ["2026-12-08", "2026-12-15"]));
show("이번 주/다음 주 요일", eq(D(P("이번 주 목요일 9시 홍길동 취소").source), ["2026-12-10"]) && eq(D(P("다음 주 월요일 9시 홍길동 취소").source), ["2026-12-14"]));
show("모레·12/10 표기", eq(D(P("모레 9시 홍길동 취소").source), ["2026-12-10"]) && eq(D(P("12/10 9시 홍길동 취소").source), ["2026-12-10"]));
show("19시·19:30·7시 30분·9시 반·정오", eq(H(P("오늘 19시 홍길동 취소").source), ["19:00"]) && eq(H(P("오늘 19:30 홍길동 취소").source), ["19:30"])
  && eq(H(P("오늘 오후 7시 30분 홍길동 취소").source), ["19:30"]) && eq(H(P("오늘 아침 9시 반 홍길동 취소").source), ["09:30"]) && eq(H(P("오늘 정오 홍길동 취소").source), ["12:00"]));
show("연말 넘김: 12월에 '1월 5일'은 내년", eq(D(P("1월 5일 9시 홍길동 취소").source), ["2027-01-05"]));
show("없는 날짜(2월 30일)는 날짜 없음", D(P("2월 30일 9시 홍길동 취소").source)?.length === 0);
p = P("오늘 12시 박영수 님 예약 취소해줘");
show("없는 회원: 정확한 이름 없음", p.nameText === "박영수" && p.exactNames.length === 0);
p = P("오늘 12시 홍길둥 님 예약 취소해줘");
show("비슷한 이름은 후보로만", p.exactNames.length === 0 && eq(p.similarNames, ["홍길동"]));
show("반복 전체 변경은 미지원", !!P("홍길동 님 매주 목요일로 바꿔줘").unsupported);
show("삭제는 미지원(취소만)", !!P("홍길동 예약 삭제해줘").unsupported && P("홍길동 예약 삭제해줘").action === null);
p = P("12/10 19:30 홍길동 님 예약 오늘 9시 반으로 변경");
show("목적어 없이 '…로 변경'", eq(D(p.source), ["2026-12-10"]) && eq(D(p.target), ["2026-12-08"]) && eq(H(p.target), ["09:30", "21:30"]));
p = P("오늘 12시 홍길동 예약을 3시로 옮겨줘");
show("옮길 날짜 없으면 원래 날짜", eq(D(p.target), ["2026-12-08"]) && p.targetDateFromSource);

// 2026-12-08 사장님 휴대폰에서 옮길 시간을 못 읽던 문장: "…로" 뒤에 "스케줄 변경"이 붙은 경우
p = P("오늘 2시 홍길동 님 목요일 저녁 7시로 스케줄 변경 해 줘");
show("'…7시로 스케줄 변경' → 옮길 곳 읽음", p.action === "move" && eq(D(p.source), ["2026-12-08"]) && eq(H(p.source), ["02:00", "14:00"]) && eq(D(p.target), ["2026-12-10"]) && eq(H(p.target), ["19:00"]));
p = P("목요일 저녁 7시로 오늘 2시 홍길동 예약 옮겨줘");
show("옮길 곳이 앞에 와도", eq(D(p.source), ["2026-12-08"]) && eq(D(p.target), ["2026-12-10"]) && eq(H(p.target), ["19:00"]));
p = P("홍길동 오늘 2시 예약 내일 3시로 바꿔줘");
show("목적어 표시 없이 '내일 3시로'", eq(D(p.target), ["2026-12-09"]) && eq(H(p.target), ["03:00", "15:00"]));
p = P("오늘 2시 홍길동 예약 목요일로 옮겨줘");
show("날짜만 말하면 시간은 그대로", eq(D(p.target), ["2026-12-10"]) && p.targetTimeFromSource);
p = P("오늘 2시 홍길동 님 예약을 3시 반으로 미뤄줘");
show("'3시 반으로' = 같은 날", eq(D(p.target), ["2026-12-08"]) && eq(H(p.target), ["03:30", "15:30"]));

// 예약 찾기·겹침·과거
const R = (id: string, cid: string, date: string, time: string, status = "scheduled", duration = 50): C.ResLite => ({ id, customerId: cid, date, time, duration, status, type: "pt", seriesId: null });
const list = [R("a", "c1", "2026-12-08", "12:00:00"), R("b", "c2", "2026-12-10", "19:00"), R("c", "c3", "2026-12-10", "19:30", "cancelled"), R("d", "c1", "2026-12-20", "10:00")];
show("이름+날짜+시간으로 한 건", eq(C.matchReservations(list, ["c1"], ["2026-12-08"], ["12:00"]).map((r) => r.id), ["a"]));
show("가까운 날짜 후보", eq(C.nearbyReservations(list, ["c1"], "2026-12-09").map((r) => r.id), ["a", "d"]));
show("겹침 수(취소·자기 자신 제외)", C.overlapCount(list, "a", "2026-12-10", "19:00", 40) === 1);
show("끝 시간 = 시작 + 기존 길이", C.endTime("19:00", 40) === "19:40" && C.endTime("23:30", 50) === "00:20");
show("과거 판단(한국 시간)", C.isPast("2026-12-08", "09:00", { date: "2026-12-08", minutes: 685 }) && !C.isPast("2026-12-08", "12:00", { date: "2026-12-08", minutes: 685 }));

// 화면 연결 규칙(파일 내용 검사): 대표 화면에서만, 저장은 기존 함수로만
const root = fileURLToPath(new URL("../../", import.meta.url));
const ptm = readFileSync(root + "src/components/PTMemberManager.tsx", "utf8");
const box = readFileSync(root + "src/components/ScheduleCommandBox.tsx", "utf8");
show("입력창은 대표 화면(대리 아님)에서만", /view === "schedule" && !isDelegate && loaded && \(\s*<ScheduleCommandBox/.test(ptm));
show("변경 = 기존 예약 옮기기 함수", /onMove=\{\(id, date, time\) => moveReservation\(id, date, time, \{ skipTrainerCheck: true \}\)\}/.test(ptm));
show("취소 = 기존 예약 상태 바꾸기(취소 내역 남김)", /onCancel=\{\(id\) => setReservationStatus\(id, "cancelled"\)\}/.test(ptm));
show("입력창 파일은 직접 저장하지 않음", !/@\/lib\/db|supabase/.test(box));

if (fail) { console.log(`\n실패 ${fail}건`); process.exit(1); }
console.log("\n스케줄 명령 해석 시험 통과");
