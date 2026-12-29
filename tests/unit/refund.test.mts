// 환불·다운그레이드 정산 계산 시험(가짜 숫자만). 기준: 정상 단가 100,000원, 위약금 10%, PT 30회 1,500,000원.
// 위약금 = 실제로 받은 금액 × % (원 단위 버림), 반환금 = 받은 금액 − 사용분(또는 새 상품 금액) − 위약금.
import {
  computeSettlement, contractChecks, validUntil, refundStatus, isValidRefundToken, holderDiffers, maskAccount, accountLast4,
  onlyDigits, isValidAccountNumber, autoUsedSessions, statusLabelOf, CONTRACT_NORMAL_UNIT_PRICE, CONTRACT_PENALTY_PCT, contractRefundClauses, buildSnapshot, settlementRows, guideMessage,
} from "@/lib/refund";
import { CONTRACT_SECTIONS } from "@/lib/contract";
import { encryptAccount, decryptAccount, MissingRefundKeyError } from "@/lib/refundCrypto";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

show("계약서에서 읽은 정상 단가 100,000원", CONTRACT_NORMAL_UNIT_PRICE === 100000, String(CONTRACT_NORMAL_UNIT_PRICE));
show("계약서에서 읽은 위약금 10%", CONTRACT_PENALTY_PCT === 10, String(CONTRACT_PENALTY_PCT));
const clauses = contractRefundClauses();
show("고객 화면 조항 = 계약서 원문 1·2·3조 그대로", clauses.length === 3 && clauses.every((c) => CONTRACT_SECTIONS.some((s) => s.title === c.title && s.body === c.body)), clauses.map((c) => c.title).join(" / "));

const base = { salePrice: 1500000, totalSessions: 30, normalUnitPrice: 100000, penaltyPct: 10 };
const R = (received: number, used: number, extra: Partial<Parameters<typeof computeSettlement>[0]> = {}) =>
  computeSettlement({ kind: "refund", received, usedSessions: used, ...base, ...extra });

// 환불 ①~⑥(보고서 손계산 표)
let r = R(1500000, 0);
show("① 사용 0회 → 1,350,000", r.refundAmount === 1350000 && r.penalty === 150000 && r.blockers.length === 0, String(r.refundAmount));
r = R(1500000, 10);
show("② 10회 사용 → 350,000", r.refundAmount === 350000 && r.usageDeduction === 1000000 && r.blockers.length === 0, String(r.refundAmount));
r = R(1500000, 10, { penaltyPct: 0 });
show("③ 위약금 0% → 500,000 (계약서 기준과 다름 표시)", r.refundAmount === 500000 && r.penalty === 0 && r.warnings.some((w) => w.includes("계약서 기준")), String(r.refundAmount));
r = R(1500000, 14);
show("④ 14회 → −50,000 발행 불가", r.refundAmount === -50000 && r.blockers.length > 0, r.blockers.join());
r = R(1500000, 16);
show("⑤ 사용분 > 결제금액 → 발행 불가", r.refundAmount < 0 && r.blockers.some((b) => b.includes("사용분 공제")), r.blockers.join());
r = R(1000000, 5);
show("⑥ 미수금(100만 받음) 5회 → 400,000 + 미수금 경고", r.refundAmount === 400000 && r.penalty === 100000 && r.unpaid === 500000 && r.warnings.some((w) => w.includes("미수금")), String(r.refundAmount));

// 원 단위 버림(고객 유리)
r = R(1234567, 0, { salePrice: 1234567 });
show("위약금 원 단위 버림 123,456.7 → 123,456", r.penalty === 123456 && r.refundAmount === 1111111, `${r.penalty}/${r.refundAmount}`);
r = R(1500000, 0, { penaltyPct: 7.5 });
show("위약금 7.5% 112,500", r.penalty === 112500, String(r.penalty));
show("반환금 정확히 0원 → 발행 불가", R(1500000, 15, { penaltyPct: 0 }).blockers.some((b) => b.includes("0원")));
show("사용 횟수가 총 횟수보다 많으면 막음", R(1500000, 31).blockers.some((b) => b.includes("총 횟수")));
show("받은 금액 0원 → 막음", R(0, 0, { salePrice: 1500000 }).blockers.length > 0);
show("위약금 % 이상값(120) 막음", R(1500000, 0, { penaltyPct: 120 }).blockers.length > 0);
show("사용 횟수 비어 있음(NaN) 막음", R(1500000, NaN).blockers.length > 0);

// 다운그레이드 ⑦~⑩ (30회 → 20회, 10회 사용)
const D = (used: number, newTotal: number, newUnit: number, pct = 10) =>
  computeSettlement({ kind: "downgrade", received: 1500000, usedSessions: used, ...base, penaltyPct: pct, newTotalSessions: newTotal, newUnitPrice: newUnit });
let d = D(10, 20, 60000);
show("⑦ 20회×60,000 → 150,000, 남는 10회", d.refundAmount === 150000 && d.newProductTotal === 1200000 && d.remainingAfter === 10 && d.blockers.length === 0, String(d.refundAmount));
show("⑦ 새 단가가 정상 단가보다 낮으면 경고", d.warnings.some((w) => w.includes("정상 단가")));
d = D(10, 20, 70000);
show("⑧ 20회×70,000 → −50,000 발행 불가", d.refundAmount === -50000 && d.blockers.length > 0, d.blockers.join());
d = D(10, 20, 60000, 0);
show("⑨ 위약금 0% → 300,000", d.refundAmount === 300000 && d.blockers.length === 0, String(d.refundAmount));
d = D(25, 20, 60000);
show("⑩ 25회 사용 > 새 20회 → 발행 불가", d.blockers.some((b) => b.includes("25회") && b.includes("20회")), d.blockers.join());
show("새 총 횟수 ≥ 지금 총 횟수 막음", D(10, 30, 40000).blockers.some((b) => b.includes("적어야")));
show("새 단가 = 정상 단가면 경고 없음", !D(0, 10, 100000).warnings.some((w) => w.includes("정상 단가")));

// 계약서 조항 확인
show("유효기간 = 시작일 + 30회×4일", validUntil({ type: "session", startDate: "2026-01-01", totalSessions: 30 }) === "2026-05-01");
show("기간제는 끝나는 날", validUntil({ type: "period", startDate: "2026-01-01", endDate: "2026-03-31", totalSessions: 0 }) === "2026-03-31");
let c = contractChecks({ kind: "refund", isTransferredIn: true, transferredOutSessions: 0, validUntil: "2026-12-31", today: "2026-12-27" });
show("양도받은 이용권 → 예외 사유 필요", c.length === 1 && c[0].type === "transferred");
c = contractChecks({ kind: "downgrade", isTransferredIn: true, transferredOutSessions: 0, validUntil: null, today: "2026-12-27" });
show("양도받은 이용권 다운그레이드도 막음", c.some((x) => x.type === "transferred"));
c = contractChecks({ kind: "refund", isTransferredIn: false, transferredOutSessions: 0, validUntil: "2026-12-26", today: "2026-12-27" });
show("유효기간 지남 → 예외 사유 필요", c.length === 1 && c[0].type === "expired");
c = contractChecks({ kind: "refund", isTransferredIn: false, transferredOutSessions: 0, validUntil: "2026-12-27", today: "2026-12-27" });
show("유효기간 마지막 날은 통과", c.length === 0);
c = contractChecks({ kind: "refund", isTransferredIn: false, transferredOutSessions: 3, validUntil: null, today: "2026-12-27" });
show("일부 양도한 이용권 경고", c.length === 1 && c[0].type === "transferred_out");

// 상태
const now = Date.parse("2026-12-27T00:00:00Z");
show("상태: 서명 후 취소하면 취소됨", refundStatus({ submitted: true, cancelled: true, expiresAt: "2026-01-01", now }) === "cancelled");
show("상태: 제출(취소 없음)은 만료일 지나도 제출", refundStatus({ submitted: true, cancelled: false, expiresAt: "2026-01-01", now }) === "submitted");
show("표시: 서명 후 취소됨", statusLabelOf("cancelled", true) === "서명 후 취소됨" && statusLabelOf("cancelled", false) === "취소됨");
show("상태: 취소", refundStatus({ submitted: false, cancelled: true, expiresAt: "2027-01-01", now }) === "cancelled");
show("상태: 만료", refundStatus({ submitted: false, cancelled: false, expiresAt: "2026-12-26T00:00:00Z", now }) === "expired");
show("상태: 발행됨", refundStatus({ submitted: false, cancelled: false, expiresAt: "2027-01-03T00:00:00Z", now }) === "issued");

// 링크·계좌
show("토큰 64자리 16진수만", isValidRefundToken("a".repeat(64)) && !isValidRefundToken("A".repeat(64)) && !isValidRefundToken("a".repeat(63)));
show("계좌번호 숫자만 남김", onlyDigits("110-123-456789") === "110123456789");
show("계좌번호 8~16자리", isValidAccountNumber("12345678") && !isValidAccountNumber("1234567") && !isValidAccountNumber("1".repeat(17)));
show("뒤 4자리 가림 표시", maskAccount(accountLast4("110123456789")) === "****6789");
show("예금주 띄어쓰기 무시", !holderDiffers("시험 회원", "시험회원") && holderDiffers("다른사람", "시험회원"));

// 스냅샷·표·안내 문자
const snap = buildSnapshot({ kind: "refund", shopName: "센터", customerName: "시험회원1", productName: "PT 30회", productType: "session", totalSessions: 30, salePrice: 1500000, usedAuto: 9, usedEditReason: " 노쇼 1회 추가 ", validUntil: "2026-05-01", result: R(1500000, 10), issuedAtLocal: "x" });
show("스냅샷: 사용 횟수 수정 표시와 사유", snap.usedEdited && snap.usedEditReason === "노쇼 1회 추가" && snap.refundAmount === 350000 && snap.clauses.length === 3);
const snap2 = buildSnapshot({ kind: "refund", shopName: "센터", customerName: "a", productName: "b", productType: "session", totalSessions: 30, salePrice: 1500000, usedAuto: 10, usedEditReason: "무시", validUntil: null, result: R(1500000, 10), issuedAtLocal: "x" });
show("스냅샷: 자동값 그대로면 수정 아님", !snap2.usedEdited && snap2.usedEditReason === null);
const rows = settlementRows(snap);
show("표 마지막 줄 = 최종 반환금 350,000원", rows[rows.length - 1][0] === "최종 반환금" && rows[rows.length - 1][1] === "350,000원", rows.map((x) => x.join(":")).join(" | "));
const msg = guideMessage({ kind: "refund", customerName: "시험회원1", productName: "PT 30회", refundAmount: 350000, url: "https://x/refund/" + "a".repeat(64), expiresAtLocal: "2027.01.03 10:00" });
show("안내 문자에 금액·링크 포함", msg.includes("350,000원") && msg.includes("/refund/"));

// 계좌번호 암호화
delete process.env.REFUND_ACCOUNT_KEY;
let threw = false;
try { encryptAccount("110123456789"); } catch (e) { threw = e instanceof MissingRefundKeyError; }
show("열쇠가 없으면 암호화 거부(평문 저장 금지)", threw);
process.env.REFUND_ACCOUNT_KEY = "test-only-key-0123456789abcdef";
const enc = encryptAccount("110123456789");
show("암호문에 계좌번호가 그대로 없음", enc.startsWith("v1:") && !enc.includes("110123456789"));
show("같은 번호도 매번 다른 암호문", enc !== encryptAccount("110123456789"));
show("복호화하면 원래 번호", decryptAccount(enc) === "110123456789");
process.env.REFUND_ACCOUNT_KEY = "another-key-0123456789abcdef";
let bad = false;
try { decryptAccount(enc); } catch { bad = true; }
show("다른 열쇠로는 풀 수 없음", bad);
const parts = enc.split(":");
parts[3] = Buffer.from("tampered").toString("base64");
process.env.REFUND_ACCOUNT_KEY = "test-only-key-0123456789abcdef";
let tamper = false;
try { decryptAccount(parts.join(":")); } catch { tamper = true; }
show("암호문이 바뀌면 거부", tamper);

// 사용 횟수 자동 계산: 이용권 사용 횟수 − 양도로 넘긴 횟수(레슨 기록보다 작아지지 않음)
let a = autoUsedSessions({ productUsed: 12, lessonCount: 12, transferredOut: 0 });
show("자동: 레슨 12회 = 사용 12회", a.auto === 12 && a.adjusted === 0);
a = autoUsedSessions({ productUsed: 10, lessonCount: 3, transferredOut: 0 });
show("자동: 앱 쓰기 전 사용·직접 조정 포함 10회(레슨 3 + 조정 7)", a.auto === 10 && a.lessons === 3 && a.adjusted === 7);
a = autoUsedSessions({ productUsed: 15, lessonCount: 10, transferredOut: 5 });
show("자동: 양도로 넘긴 5회는 빼고 10회", a.auto === 10 && a.adjusted === 0);
a = autoUsedSessions({ productUsed: 2, lessonCount: 4, transferredOut: 0 });
show("자동: 레슨 기록보다 작아지지 않음", a.auto === 4);

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
