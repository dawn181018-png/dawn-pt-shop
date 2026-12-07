// 자동 갱신 계산 시험(가짜 데이터): 다시 받을 날짜 범위, 범위 안만 바꿔 끼우기, 같은 내용이면 그대로 두기.
import * as S from "@/lib/dataSync";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

const w = S.syncWindow("2026-12-07");
show("오늘만: 전달 1일 ~ 다음 달 말일", w.from === "2026-11-01" && w.to === "2027-01-31", JSON.stringify(w));
const w2 = S.syncWindow("2026-12-07", ["2026-09-15", null, "bad"]);
show("지난달을 보고 있으면 그 전달부터", w2.from === "2026-08-01" && w2.to === "2027-01-31", JSON.stringify(w2));
const w3 = S.syncWindow("2026-01-20", ["2026-02-03"]);
show("연도 경계·2월 말일", w3.from === "2025-12-01" && w3.to === "2026-03-31", JSON.stringify(w3));
show("윤년 2월 말일", S.syncWindow("2028-01-10").to === "2028-02-29");

const R = (id: string, date: string, status = "scheduled", createdAt = `2026-10-0${id.length}T00:00:00Z`) =>
  ({ id, customerId: "c", productId: "p", seriesId: null, date, time: "10:00", duration: 50, status, type: "pt", createdAt }) as any;
const cur = [R("a", "2026-10-15"), R("b", "2026-11-20"), R("c", "2026-12-07"), R("d", "2027-03-01")];
const fetched = [R("b", "2026-11-20", "done"), R("e", "2026-12-24")]; // c는 다른 기기에서 삭제됨, b는 완료, e는 새로 추가
const m = S.mergeReservationsInWindow(cur, fetched, "2026-11-01", "2027-01-31");
show("범위 밖 예약은 그대로(a, d)", m.some((r) => r.id === "a") && m.some((r) => r.id === "d"));
show("범위 안: 다른 기기의 완료가 반영(b=done)", m.find((r) => r.id === "b")!.status === "done");
show("범위 안: 다른 기기에서 지운 예약은 빠짐(c)", !m.some((r) => r.id === "c"));
show("범위 안: 새 예약 추가(e)", m.some((r) => r.id === "e"));
show("개수 4(a,b,d,e)", m.length === 4, m.map((r) => r.id).join());
show("원래 목록은 바꾸지 않음", cur.length === 4 && cur[1].status === "scheduled");
show("같은 내용 판별", S.sameData([R("a", "2026-10-15")], [R("a", "2026-10-15")]) && !S.sameData([R("a", "2026-10-15")], [R("a", "2026-10-16")]));
show("시각 표시", S.syncTimeLabel(new Date(2026, 11, 7, 9, 5)) === "09:05");

// 화면 연결 확인(파일 내용): 실시간 신호·창 복귀·45초 갱신·새로고침 버튼이 붙어 있고, 대리 화면은 실시간 구독을 하지 않는다.
const ptm = readFileSync(fileURLToPath(new URL("../../src/components/PTMemberManager.tsx", import.meta.url)), "utf8");
show("실시간 신호 구독(관리자 화면만)", /isDelegate \? \(\) => \{\} : db\.subscribeDataChanges/.test(ptm));
show("창 복귀(visibilitychange·focus) 때 다시 불러오기", ptm.includes('addEventListener("visibilitychange", onBack)') && ptm.includes('addEventListener("focus", onBack)'));
show("화면이 보일 때만 45초마다 가볍게", /setInterval\(\(\) => \{ if \(document\.visibilityState === "visible"\) sync\("light"\); \}, 45000\)/.test(ptm));
show("맨 위 새로고침 버튼", ptm.includes('className={`ptm-sync-btn'));
show("입력·서명 중이면 자동 갱신 미룸", ptm.includes("userIsEditing()"));

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
