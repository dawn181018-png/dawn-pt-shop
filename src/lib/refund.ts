// 환불·다운그레이드 "정산 안내서" 계산과 표시 규칙(서류 단계 — 이용권·결제·매출에는 아무것도 반영하지 않는다).
// 계산식(2026-12-27 대표 승인):
//   위약금        = 위약금 기준 금액(= 실제로 받은 금액, A안) × 위약금 % — 원 단위 버림
//   환불 반환금    = 받은 금액 − (사용 횟수 × 정상 단가) − 위약금
//   다운그레이드   = 받은 금액 − (새 총 횟수 × 새 회당 가격) − 위약금, 변경 확정 횟수 = 새 총 횟수(그중 앞으로 이용 = 새 총 횟수 − 사용 횟수)
// 반환금이 0 이하이면 발행할 수 없다. 사용 횟수가 새 총 횟수보다 크면 다운그레이드할 수 없다.
import { CONTRACT_SECTIONS, CONTRACT_VERSION } from "@/lib/contract";

export type RefundKind = "refund" | "downgrade";
export const KIND_LABEL: Record<RefundKind, string> = { refund: "환불", downgrade: "다운그레이드(회차 줄이기)" };

// 계약서 3조의 "정상 단가(1회 100,000원 기준)" — 입력칸 기본값. 계약서 문구에서 직접 읽어 바뀌면 따라간다.
export const CONTRACT_NORMAL_UNIT_PRICE: number = (() => {
  const body = CONTRACT_SECTIONS.find((s) => s.title.includes("환불 규정"))?.body ?? "";
  const m = body.match(/1회\s*([\d,]+)원\s*기준/);
  return m ? Number(m[1].replace(/,/g, "")) : 100000;
})();
// 계약서 3조의 "위약금(계약금의 10%)" — 입력칸 기본값.
export const CONTRACT_PENALTY_PCT: number = (() => {
  const body = CONTRACT_SECTIONS.find((s) => s.title.includes("환불 규정"))?.body ?? "";
  const m = body.match(/위약금\(계약금의\s*(\d+(?:\.\d+)?)%\)/);
  return m ? Number(m[1]) : 10;
})();
// 고객 화면에 그대로 보여줄 계약서 원문(새로 쓰지 않는다): 유효기간·양도·환불 조항
export function contractRefundClauses(): { title: string; body: string }[] {
  return CONTRACT_SECTIONS.filter((s) => /세션 유효기간|계약 양도|환불 규정/.test(s.title)).map((s) => ({ title: s.title, body: s.body }));
}
// 계약서 1조 "1회당 N일 기준으로 유효기간이 산정" — 문구에서 직접 읽는다(계약서가 바뀌면 따라감). 못 읽으면 4일.
export const SESSION_VALID_DAYS: number = (() => {
  const body = CONTRACT_SECTIONS.find((s) => s.title.includes("세션 유효기간"))?.body ?? "";
  const m = body.match(/1회당\s*(\d+)\s*일/);
  return m ? Number(m[1]) : 4;
})();
export const DEFAULT_LINK_DAYS = 7;

export type SettlementInput = {
  kind: RefundKind;
  received: number;       // 실제로 받은 금액(처음 결제 + 잔금)
  salePrice: number;      // 판매가(미수금 경고용)
  totalSessions: number;  // 지금 총 횟수
  usedSessions: number;   // 사용 횟수(입력값)
  normalUnitPrice: number;
  penaltyPct: number;
  newTotalSessions?: number; // 다운그레이드
  newUnitPrice?: number;     // 다운그레이드
};

export type SettlementResult = {
  received: number;
  unpaid: number;
  usedSessions: number;
  normalUnitPrice: number;
  usageDeduction: number;   // 환불: 사용 횟수 × 정상 단가
  newTotalSessions: number | null;
  newUnitPrice: number | null;
  newProductTotal: number | null; // 다운그레이드: 새 총 횟수 × 새 회당 가격
  remainingAfter: number | null;  // 다운그레이드: 새 총 횟수 − 사용 횟수
  penaltyBase: number;
  penaltyPct: number;
  penalty: number;
  refundAmount: number;
  blockers: string[];  // 하나라도 있으면 발행 불가
  warnings: string[];  // 발행은 가능하지만 확인할 것
};

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
const isWhole = (n: number) => Number.isFinite(n) && Math.floor(n) === n;

export function computeSettlement(i: SettlementInput): SettlementResult {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const received = Math.max(0, Math.floor(Number(i.received) || 0));
  const used = Number(i.usedSessions);
  const unit = Number(i.normalUnitPrice);
  const pct = Number(i.penaltyPct);
  if (!isWhole(used) || used < 0) blockers.push("사용 횟수는 0 이상의 정수로 입력해주세요");
  if (!isWhole(unit) || unit < 0) blockers.push("정상 단가는 0원 이상으로 입력해주세요");
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) blockers.push("위약금 %는 0~100 사이로 입력해주세요");
  const safeUsed = isWhole(used) && used >= 0 ? used : 0;
  if (safeUsed > i.totalSessions) blockers.push(`사용 횟수(${safeUsed}회)가 총 횟수(${i.totalSessions}회)보다 많아요`);

  const unpaid = Math.max(0, Math.floor(Number(i.salePrice) || 0) - received);
  if (unpaid > 0) warnings.push(`미수금 ${won(unpaid)}이 남아 있어요. 실제로 받은 금액(${won(received)}) 기준으로 계산했어요`);
  if (Number.isFinite(pct) && pct !== CONTRACT_PENALTY_PCT) warnings.push(`위약금 ${pct}%는 계약서 기준(${CONTRACT_PENALTY_PCT}%)과 달라요`);

  const penaltyBase = received; // A안: 실제로 받은 금액 전체
  const penalty = Number.isFinite(pct) && pct >= 0 ? Math.floor((penaltyBase * pct) / 100) : 0; // 원 단위 버림

  let usageDeduction = 0;
  let newTotal: number | null = null;
  let newUnit: number | null = null;
  let newProductTotal: number | null = null;
  let remainingAfter: number | null = null;
  let refundAmount: number;

  if (i.kind === "refund") {
    usageDeduction = safeUsed * (isWhole(unit) && unit >= 0 ? unit : 0);
    refundAmount = received - usageDeduction - penalty;
    if (usageDeduction >= received && received > 0) blockers.push(`사용분 공제(${won(usageDeduction)})가 받은 금액(${won(received)}) 이상이라 돌려줄 금액이 없어요`);
  } else {
    newTotal = Number(i.newTotalSessions);
    newUnit = Number(i.newUnitPrice);
    if (!isWhole(newTotal) || newTotal < 1) blockers.push("새 총 횟수를 1회 이상으로 입력해주세요");
    else if (newTotal >= i.totalSessions) blockers.push(`새 총 횟수(${newTotal}회)는 지금 총 횟수(${i.totalSessions}회)보다 적어야 해요`);
    if (!isWhole(newUnit) || newUnit < 0) blockers.push("새 상품의 회당 가격을 0원 이상으로 입력해주세요");
    const nt = isWhole(newTotal) && newTotal >= 1 ? newTotal : 0;
    const nu = isWhole(newUnit) && newUnit >= 0 ? newUnit : 0;
    if (nt > 0 && safeUsed > nt) blockers.push(`이미 사용한 횟수(${safeUsed}회)가 새 총 횟수(${nt}회)보다 많아서 다운그레이드할 수 없어요`);
    newProductTotal = nt * nu;
    remainingAfter = nt - safeUsed;
    refundAmount = received - newProductTotal - penalty;
    if (nu > 0 && isWhole(unit) && nu < unit) warnings.push(`새 회당 가격(${won(nu)})이 정상 단가(${won(unit)})보다 낮아요. 그냥 환불할 때보다 고객이 더 많이 돌려받을 수 있어요`);
  }

  if (blockers.length === 0 && refundAmount <= 0) {
    blockers.push(refundAmount === 0 ? "돌려줄 금액이 0원이라 발행할 수 없어요" : `계산하면 돌려줄 금액이 ${won(refundAmount)}(0원 미만)이라 발행할 수 없어요 — 공제와 위약금이 받은 금액보다 커요`);
  }
  if (received === 0) blockers.push("받은 금액이 0원이라 돌려줄 금액이 없어요");

  return {
    received, unpaid, usedSessions: safeUsed, normalUnitPrice: unit, usageDeduction,
    newTotalSessions: newTotal, newUnitPrice: newUnit, newProductTotal, remainingAfter,
    penaltyBase, penaltyPct: pct, penalty, refundAmount, blockers: [...new Set(blockers)], warnings,
  };
}

// ---- 사용 횟수 자동 계산(대표가 적기 전에 미리 채워지는 값) ----
// 이용권에 기록된 "사용 횟수"(잔여 계산에 쓰는 바로 그 숫자 — 완료·노쇼 레슨 + 직접 조정 + 앱 쓰기 전 사용분)에서
// 다른 사람에게 양도로 넘긴 횟수만 뺀 값. 레슨 기록 수보다 작아지지는 않게 한다.
export function autoUsedSessions(args: { productUsed: number; lessonCount: number; transferredOut: number }): { auto: number; lessons: number; adjusted: number } {
  const lessons = Math.max(0, Math.floor(Number(args.lessonCount) || 0));
  const own = Math.max(0, Math.floor(Number(args.productUsed) || 0) - Math.max(0, Math.floor(Number(args.transferredOut) || 0)));
  const auto = Math.max(lessons, own);
  return { auto, lessons, adjusted: auto - lessons };
}

// ---- 계약서 조항 확인: 양도받은 이용권 / 유효기간 ----
const DAY = 86400000;
// 유효기간 마지막 날(YYYY-MM-DD): 끝나는 날이 저장돼 있으면 그 날, 아니면 계약서 1조대로 시작일 + 총 횟수 × 4일.
export function validUntil(p: { type: string; startDate?: string | null; endDate?: string | null; totalSessions: number }): string | null {
  if (p.endDate) return p.endDate;
  if (p.type !== "session" || !p.startDate) return null;
  const d = new Date(`${p.startDate}T00:00:00Z`).getTime() + p.totalSessions * SESSION_VALID_DAYS * DAY;
  return new Date(d).toISOString().slice(0, 10);
}

export type ExceptionType = "transferred" | "expired" | "transferred_out";
export const EXCEPTION_LABEL: Record<ExceptionType, string> = {
  transferred: "양도받은 이용권",
  expired: "유효기간 지남",
  transferred_out: "다른 사람에게 일부 양도한 이용권",
};
export type ContractCheck = { type: ExceptionType; message: string };

// 발행 전에 반드시 경고하고, 대표가 사유를 적어야만 진행되는 경우들
export function contractChecks(args: {
  kind: RefundKind;
  isTransferredIn: boolean;
  transferredOutSessions: number;
  validUntil: string | null;
  today: string; // YYYY-MM-DD(한국)
}): ContractCheck[] {
  const out: ContractCheck[] = [];
  if (args.isTransferredIn) {
    out.push({ type: "transferred", message: `양도받은 이용권이에요. 계약서 2조: "타인에게 양도받은 계약은 재환불이 불가능합니다." ${args.kind === "downgrade" ? "다운그레이드도 환불과 같이 막아요." : ""}`.trim() });
  }
  if (args.validUntil && args.today > args.validUntil) {
    out.push({ type: "expired", message: `유효기간(${args.validUntil.replace(/-/g, ".")}까지)이 지났어요. 계약서 3조: 환불은 유효기간 내에만 신청 가능하고, 기간이 지난 미사용 세션은 환불 대상이 아니에요` });
  }
  if (args.transferredOutSessions > 0) {
    out.push({ type: "transferred_out", message: `이 이용권에서 ${args.transferredOutSessions}회를 다른 사람에게 양도했어요. 받은 금액에 양도한 횟수 몫이 들어 있을 수 있어요` });
  }
  return out;
}

// ---- 발행 스냅샷(고객에게 보여줄 내용 그대로) ----
export type RefundSnapshot = {
  v: 1;
  kind: RefundKind;
  shopName: string;
  customerName: string;
  productName: string;
  productType: string;
  totalSessions: number;
  salePrice: number;
  received: number;
  unpaid: number;
  usedSessions: number;
  usedAuto: number;           // 자동으로 센 값(완료+노쇼)
  usedEdited: boolean;
  usedEditReason: string | null;
  normalUnitPrice: number;
  usageDeduction: number;
  penaltyBasis: "received";
  penaltyBase: number;
  penaltyPct: number;
  penalty: number;
  newTotalSessions: number | null;
  newUnitPrice: number | null;
  newProductTotal: number | null;
  remainingAfter: number | null;
  refundAmount: number;
  rounding: "floor";
  validUntil: string | null;
  contractVersion: string;
  clauses: { title: string; body: string }[];
  issuedAtLocal: string; // 표시용
};

export function buildSnapshot(args: {
  kind: RefundKind; shopName: string; customerName: string; productName: string; productType: string;
  totalSessions: number; salePrice: number; usedAuto: number; usedEditReason: string | null; validUntil: string | null;
  result: SettlementResult; issuedAtLocal: string;
}): RefundSnapshot {
  const r = args.result;
  return {
    v: 1, kind: args.kind, shopName: args.shopName, customerName: args.customerName, productName: args.productName, productType: args.productType,
    totalSessions: args.totalSessions, salePrice: args.salePrice, received: r.received, unpaid: r.unpaid,
    usedSessions: r.usedSessions, usedAuto: args.usedAuto, usedEdited: r.usedSessions !== args.usedAuto,
    usedEditReason: r.usedSessions !== args.usedAuto ? (args.usedEditReason || "").trim() || null : null,
    normalUnitPrice: r.normalUnitPrice, usageDeduction: r.usageDeduction,
    penaltyBasis: "received", penaltyBase: r.penaltyBase, penaltyPct: r.penaltyPct, penalty: r.penalty,
    newTotalSessions: r.newTotalSessions, newUnitPrice: r.newUnitPrice, newProductTotal: r.newProductTotal, remainingAfter: r.remainingAfter,
    refundAmount: r.refundAmount, rounding: "floor", validUntil: args.validUntil,
    contractVersion: CONTRACT_VERSION, clauses: contractRefundClauses(), issuedAtLocal: args.issuedAtLocal,
  };
}

// 고객·관리자 화면 공통 "정산 내역" 표 줄
export function settlementRows(s: Pick<RefundSnapshot, "kind" | "productName" | "totalSessions" | "received" | "unpaid" | "usedSessions" | "normalUnitPrice" | "usageDeduction" | "penaltyPct" | "penalty" | "newTotalSessions" | "newUnitPrice" | "newProductTotal" | "remainingAfter" | "refundAmount">): [string, string][] {
  const rows: [string, string][] = [["결제금액(실제 받은 금액)", won(s.received)]];
  if (s.kind === "refund") {
    rows.push(["사용 횟수 × 정상 단가", `${s.usedSessions}회 × ${won(s.normalUnitPrice)}`]);
    rows.push(["사용분 공제", `− ${won(s.usageDeduction)}`]);
  } else {
    rows.push(["변경 전 상품", `${s.productName} (총 ${s.totalSessions}회)`]);
    const okN = (n: number | null | undefined) => n !== null && n !== undefined && Number.isFinite(n);
    rows.push(["변경 후 상품", okN(s.newTotalSessions) && okN(s.newUnitPrice) ? `총 ${s.newTotalSessions}회 × 회당 ${won(s.newUnitPrice as number)}` : "-"]);
    rows.push(["새 상품 금액", okN(s.newProductTotal) ? `− ${won(s.newProductTotal as number)}` : "-"]);
    rows.push(["지금까지 사용한 횟수", `${s.usedSessions}회`]);
    // 쓰던 도중에 바꾸는 고객도 있어서 "남는 횟수"가 아니라 "변경으로 확정되는 총 횟수"를 보여주고, 사용분·앞으로 이용할 횟수를 함께 적는다
    rows.push(["변경 확정 횟수", okN(s.remainingAfter) && okN(s.newTotalSessions) && (s.newTotalSessions as number) > 0
      ? `총 ${s.newTotalSessions}회 (사용 ${s.usedSessions}회 포함 · 앞으로 ${s.remainingAfter}회)` : "-"]);
  }
  rows.push([`위약금 (${s.penaltyPct}%)`, `− ${won(s.penalty)}`]);
  rows.push(["최종 반환금", won(s.refundAmount)]);
  return rows;
}

// ---- 상태 ----
export type RefundStatus = "issued" | "submitted" | "cancelled" | "expired";
export const STATUS_LABEL: Record<RefundStatus, string> = { issued: "발행됨", submitted: "고객 확인·서명 완료", cancelled: "취소됨", expired: "만료됨" };
// 서명까지 받은 뒤 취소한 건은 따로 알아보게
export const statusLabelOf = (st: RefundStatus, hasSubmission: boolean) => (st === "cancelled" && hasSubmission ? "서명 후 취소됨" : STATUS_LABEL[st]);
// 취소가 가장 우선(2026-12-29부터 서명·제출 뒤에도 대표가 사유를 적고 취소할 수 있음), 그다음 제출, 그다음 만료.
export function refundStatus(args: { submitted: boolean; cancelled: boolean; expiresAt: string | number; now?: number }): RefundStatus {
  if (args.cancelled) return "cancelled";
  if (args.submitted) return "submitted";
  return new Date(args.expiresAt).getTime() < (args.now ?? Date.now()) ? "expired" : "issued";
}

// ---- 링크·계좌 ----
export const isValidRefundToken = (t: string) => /^[0-9a-f]{64}$/.test(t);
export const refundLinkUrl = (origin: string, token: string) => `${origin}/refund/${token}`;
export const BANKS = [
  "KB국민은행", "신한은행", "우리은행", "하나은행", "NH농협은행", "IBK기업은행", "카카오뱅크", "토스뱅크", "케이뱅크",
  "SC제일은행", "한국씨티은행", "새마을금고", "신협", "우체국", "수협은행", "부산은행", "대구은행(iM뱅크)", "경남은행", "광주은행", "전북은행", "제주은행", "KDB산업은행",
] as const;
export const onlyDigits = (s: string) => s.replace(/\D/g, "");
export const isValidAccountNumber = (digits: string) => /^[0-9]{8,16}$/.test(digits);
export const accountLast4 = (digits: string) => digits.slice(-4);
export const maskAccount = (last4: string) => `****${last4}`;
// 예금주가 회원 이름과 다르면 경고만(막지 않음). 띄어쓰기·대소문자는 무시.
export const holderDiffers = (holder: string, customerName: string) =>
  holder.replace(/\s/g, "").toLowerCase() !== customerName.replace(/\s/g, "").toLowerCase();

export const PRIVACY_NOTICE = {
  purpose: "환불(반환금) 입금",
  items: "은행, 계좌번호, 예금주, 서명, 제출 시각·접속 정보(IP·기기)",
  retention: "반환금 입금이 끝난 뒤 30일까지 보관하고, 그 뒤에는 계좌번호를 뒤 4자리만 남기고 가립니다",
};

export function guideMessage(args: { kind: RefundKind; customerName: string; productName: string; refundAmount: number; url: string; expiresAtLocal: string }): string {
  const what = args.kind === "refund" ? "환불" : "회차 변경(다운그레이드)";
  return [
    `[던휘트니스 삼성점] ${args.customerName}님, ${args.productName} ${what} 정산 내역을 보내드려요.`,
    `반환 예정 금액: ${won(args.refundAmount)}`,
    `아래 링크에서 내역을 확인하시고, 입금받을 계좌 입력과 서명을 부탁드려요. (${args.expiresAtLocal}까지)`,
    args.url,
  ].join("\n");
}
export { won as formatWon };
