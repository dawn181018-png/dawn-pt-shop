"use client";

// 판매내역 > 상품의 "환불" / "다운그레이드" 창(대표 전용, 서류 단계).
// 진행 중이거나 서명 완료된 안내가 있으면 그 상태·상세가 먼저 보이고, 없으면 계산 입력창이 열린다.
// 발행하면 고객에게 보일 내용을 그대로 저장(스냅샷)하고, 숫자를 바꾸려면 기존 링크를 취소하고 새로 발행한다.
// 이용권(횟수·상태)·결제·매출은 여기서 아무것도 바꾸지 않는다.
import { useEffect, useMemo, useState } from "react";
import { Copy, Eye, EyeOff, Link2, X } from "lucide-react";
import * as db from "@/lib/db";
import {
  CONTRACT_NORMAL_UNIT_PRICE, CONTRACT_PENALTY_PCT, DEFAULT_LINK_DAYS, EXCEPTION_LABEL, KIND_LABEL, statusLabelOf,
  buildSnapshot, computeSettlement, contractChecks, formatWon, guideMessage, holderDiffers, maskAccount, refundLinkUrl,
  refundStatus, settlementRows, validUntil, type ContractCheck, type RefundKind,
} from "@/lib/refund";
import type { RefundRecord } from "@/lib/refundTypes";
import type { Product } from "@/lib/types";
import { refundKeyReady, revealRefundAccount } from "@/app/refund/adminActions";

const kst = (iso: string | number) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
// 금액 입력칸은 1,000단위 쉼표로 보여주고, 저장·계산은 숫자만 쓴다
const withComma = (s: string) => (s === "" ? "" : Number(s).toLocaleString("ko-KR"));
const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(/,/g, "")));
const ACTION_LABEL: Record<string, string> = { issued: "발행", exception_approved: "예외 승인", cancelled: "취소", submitted: "고객 제출" };

export const recordStatus = (r: RefundRecord) =>
  refundStatus({ submitted: !!r.submission, cancelled: r.events.some((e) => e.action === "cancelled"), expiresAt: r.expiresAt });

function SignatureImg({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; db.getSignatureUrl(path).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [path]);
  return url ? <img src={url} alt="고객 서명" className="rf-admin-sign" /> : <div className="ptm-receipt-loading">서명 불러오는 중…</div>;
}

async function copyText(text: string, flash: (m: string, ms?: number) => void, done: string) {
  try { await navigator.clipboard.writeText(text); flash(done); } catch { flash("복사하지 못했어요. 길게 눌러 복사해주세요"); }
}

function RecordDetail({ r, flash, onChanged, onReuse }: { r: RefundRecord; flash: (m: string, ms?: number) => void; onChanged: () => void; onReuse?: (r: RefundRecord) => void }) {
  const st = recordStatus(r);
  const [account, setAccount] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [askCancel, setAskCancel] = useState(false);
  const url = typeof window !== "undefined" ? refundLinkUrl(window.location.origin, r.token) : "";
  const msg = guideMessage({ kind: r.kind, customerName: r.snapshot.customerName, productName: r.snapshot.productName, refundAmount: r.snapshot.refundAmount, url, expiresAtLocal: kst(r.expiresAt) });
  const s = r.submission;

  const reveal = async () => {
    if (account) { setAccount(null); return; }
    const res = await revealRefundAccount(r.id);
    if (res.ok) setAccount(res.account); else flash(res.error, 4000);
  };
  const copyAccount = async () => {
    const res = account ? { ok: true as const, account } : await revealRefundAccount(r.id);
    if (res.ok) await copyText(res.account, flash, "계좌번호를 복사했어요"); else flash(res.error, 4000);
  };
  const signed = st === "submitted";
  const cancel = async () => {
    if (signed && !cancelReason.trim()) { flash("서명까지 받은 안내를 취소하려면 사유를 적어주세요", 4000); return; }
    setCancelling(true);
    try {
      await db.cancelRefundRequest(r.id, cancelReason.trim() || null);
      flash(signed ? "서명된 안내를 취소했어요. 고객 링크는 '취소된 안내'로 바뀌어요" : "링크를 취소했어요. 고객은 더 이상 열 수 없어요", 4000);
      onChanged();
    }
    catch (e) { flash(`취소 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000); }
    finally { setCancelling(false); setAskCancel(false); }
  };

  return (
    <div className="rf-detail">
      <div className="rf-detail-head">
        <span className={`rf-badge s-${st}`}>{statusLabelOf(st, !!s)}</span>
        <b>{KIND_LABEL[r.kind]}</b>
        <span className="rf-muted">반환금 {formatWon(r.snapshot.refundAmount)}</span>
      </div>

      {st === "issued" && (
        <div className="rf-linkbox">
          <div className="rf-label">고객 확인용 링크</div>
          <input className="ptm-sign-link-input" readOnly value={url} onFocus={(e) => e.target.select()} />
          <button className="ptm-res-btn rf-btn" onClick={() => copyText(url, flash, "링크를 복사했어요")}><Copy size={13} /> 링크 복사</button>
          <div className="rf-label" style={{ marginTop: 10 }}>안내 문자 예시</div>
          <textarea className="rf-msg" readOnly rows={5} value={msg} />
          <button className="ptm-res-btn rf-btn" onClick={() => copyText(msg, flash, "안내 문자를 복사했어요")}><Copy size={13} /> 안내 문자 복사</button>
        </div>
      )}

      <div className="rf-label">계산 내역 (발행할 때 저장된 그대로)</div>
      <div className="ptm-sign-summary rf-table">
        {settlementRows(r.snapshot).map(([k, v]) => <div key={k} className="ptm-sign-row"><span>{k}</span><b>{v}</b></div>)}
      </div>
      {r.snapshot.usedEdited && <div className="rf-muted">사용 횟수 수정함: 자동 {r.snapshot.usedAuto}회 → {r.snapshot.usedSessions}회 · 사유: {r.snapshot.usedEditReason || "-"}</div>}
      {r.snapshot.unpaid > 0 && <div className="rf-muted">미수금 {formatWon(r.snapshot.unpaid)} 있는 상태로 발행(받은 금액 기준)</div>}

      <div className="ptm-sign-summary rf-table">
        <div className="ptm-sign-row"><span>링크 발행</span><span>{kst(r.createdAt)}</span></div>
        <div className="ptm-sign-row"><span>만료</span><span>{kst(r.expiresAt)}</span></div>
        {s && <div className="ptm-sign-row"><span>고객 제출</span><b>{kst(s.submittedAt)}</b></div>}
      </div>

      {s && (
        <>
          <div className="rf-label">고객이 입력한 계좌</div>
          <div className="ptm-sign-summary rf-table">
            <div className="ptm-sign-row"><span>은행</span><b>{s.bank}</b></div>
            <div className="ptm-sign-row"><span>계좌번호</span>
              <span className="rf-acct">
                <b>{account ?? maskAccount(s.accountLast4)}</b>
                <button className="ptm-res-btn rf-mini" onClick={reveal}>{account ? <><EyeOff size={12} /> 가리기</> : <><Eye size={12} /> 보기</>}</button>
                <button className="ptm-res-btn rf-mini" onClick={copyAccount}><Copy size={12} /> 복사</button>
              </span>
            </div>
            <div className="ptm-sign-row"><span>예금주</span><b>{s.accountHolder}</b></div>
            {holderDiffers(s.accountHolder, r.snapshot.customerName) && <div className="rf-warn">예금주가 회원명({r.snapshot.customerName})과 달라요</div>}
            <div className="ptm-sign-row"><span>개인정보 동의</span><span>{kst(s.privacyAgreedAt)}</span></div>
            <div className="ptm-sign-row"><span>정산 내역 동의</span><span>{kst(s.contentAgreedAt)}</span></div>
            <div className="ptm-sign-row"><span>접속 정보</span><span className="rf-ua">{s.clientIp || "-"} · {(s.userAgent || "-").slice(0, 60)}</span></div>
          </div>
          <div className="rf-label">고객 서명</div>
          <SignatureImg path={s.signaturePath} />
        </>
      )}

      <div className="rf-label">진행 기록</div>
      <ul className="rf-events">
        {r.events.map((e) => (
          <li key={e.id}>{kst(e.createdAt)} · {ACTION_LABEL[e.action] || e.action}
            {e.action === "exception_approved" && e.detail?.type ? ` (${EXCEPTION_LABEL[e.detail.type as keyof typeof EXCEPTION_LABEL] ?? String(e.detail.type)})` : ""}
            {e.reason ? ` · 사유: ${e.reason}` : ""}</li>
        ))}
      </ul>

      {(st === "issued" || st === "submitted") && (
        askCancel ? (
          <div className="rf-cancel">
            {signed && (
              <div className="rf-warn">
                고객이 서명까지 한 안내를 취소해요. 고객 링크는 &apos;취소된 안내&apos;로 바뀌고, 이용권은 그대로라 계속 이용할 수 있어요.
                고객이 입력한 계좌·서명은 지우지 않고 기록으로 남아요. 내용을 바꾸려면 취소한 뒤 새로 발행하세요.
              </div>
            )}
            <input className="rf-in" placeholder={signed ? "취소 사유(필수) — 예: 고객이 계속 이용하기로 함" : "취소 사유(선택) — 예: 숫자 다시 계산"} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            <div className="ptm-signature-actions">
              <button className="ptm-res-btn" onClick={() => setAskCancel(false)} disabled={cancelling}>돌아가기</button>
              <button className="ptm-save-btn danger" style={{ marginTop: 0 }} onClick={cancel} disabled={cancelling || (signed && !cancelReason.trim())}>{cancelling ? "취소 중..." : signed ? "서명된 안내 취소 확정" : "링크 취소 확정"}</button>
            </div>
          </div>
        ) : (
          <button className="ptm-res-btn danger rf-btn" onClick={() => setAskCancel(true)}>
            {signed ? "서명된 안내 취소 (계속 이용하거나 내용을 바꿔 다시 보낼 때)" : "링크 취소 (숫자를 바꾸려면 취소 후 새로 발행)"}
          </button>
        )
      )}
      {onReuse && (st === "cancelled" || st === "expired") && (
        <button className="ptm-res-btn rf-btn" onClick={() => onReuse(r)}>이 내용 불러와서 고쳐 다시 보내기</button>
      )}
    </div>
  );
}

type Props = {
  product: Product;
  customerName: string;
  kind: RefundKind;
  records: RefundRecord[];     // 이 상품의 기록(오래된 것부터)
  received: number;            // 실제로 받은 금액(처음 결제 + 잔금)
  usedAuto: number;            // 자동 사용 횟수(이용권 사용 횟수 − 양도로 넘긴 횟수)
  usedLessons: number;         // 그중 완료·노쇼 레슨 기록 수
  isTransferredIn: boolean;
  transferredOutSessions: number;
  onClose: () => void;
  onChanged: () => void;
  flash: (m: string, ms?: number) => void;
};

export default function RefundSheet({ product, customerName, kind: initialKind, records, received, usedAuto, usedLessons, isTransferredIn, transferredOutSessions, onClose, onChanged, flash }: Props) {
  const active = [...records].reverse().find((r) => ["issued", "submitted"].includes(recordStatus(r)));
  const past = [...records].reverse().filter((r) => r !== active);
  const [kind, setKind] = useState<RefundKind>(initialKind);
  const [used, setUsed] = useState(String(usedAuto));
  const [usedReason, setUsedReason] = useState("");
  const [unit, setUnit] = useState(String(CONTRACT_NORMAL_UNIT_PRICE));
  const [pct, setPct] = useState(String(CONTRACT_PENALTY_PCT));
  const [newTotal, setNewTotal] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [exReasons, setExReasons] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [keyReady, setKeyReady] = useState<boolean | null>(null);
  const [showPast, setShowPast] = useState(false);
  // 취소·만료된 지난 안내의 숫자를 계산 창에 다시 채운다(고친 뒤 새로 발행)
  const reuse = (r: RefundRecord) => {
    const sn = r.snapshot;
    setKind(r.kind);
    setUsed(String(sn.usedSessions));
    setUsedReason(sn.usedSessions !== usedAuto ? sn.usedEditReason || "" : "");
    setUnit(String(sn.normalUnitPrice));
    setPct(String(sn.penaltyPct));
    setNewTotal(sn.newTotalSessions ? String(sn.newTotalSessions) : "");
    setNewUnit(sn.newUnitPrice !== null && sn.newUnitPrice !== undefined ? String(sn.newUnitPrice) : "");
    setConfirming(false);
    setShowPast(false);
    flash("지난 안내의 숫자를 불러왔어요. 고친 뒤 새로 발행하세요", 4000);
  };
  const [today] = useState(kstToday); // 창을 연 날 기준(유효기간 지남 확인)
  useEffect(() => { let on = true; refundKeyReady().then((v) => { if (on) setKeyReady(v); }).catch(() => { if (on) setKeyReady(false); }); return () => { on = false; }; }, []);

  const until = validUntil(product);
  const result = useMemo(() => computeSettlement({
    kind, received, salePrice: Number(product.price) || 0, totalSessions: product.totalSessions,
    usedSessions: num(used), normalUnitPrice: num(unit), penaltyPct: num(pct),
    newTotalSessions: kind === "downgrade" ? num(newTotal) : undefined, newUnitPrice: kind === "downgrade" ? num(newUnit) : undefined,
  }), [kind, received, product.price, product.totalSessions, used, unit, pct, newTotal, newUnit]);
  const checks: ContractCheck[] = contractChecks({ kind, isTransferredIn, transferredOutSessions, validUntil: until, today });
  const usedEdited = num(used) !== usedAuto;
  const missingReasons = checks.filter((c) => !(exReasons[c.type] || "").trim());
  const needUsedReason = usedEdited && !usedReason.trim();
  const canIssue = result.blockers.length === 0 && missingReasons.length === 0 && !needUsedReason && keyReady === true && !issuing;

  const issue = async () => {
    if (!canIssue) return;
    setIssuing(true);
    try {
      const issuedAt = new Date().toISOString(); // 버튼을 눌렀을 때(렌더 중 아님)
      const snapshot = buildSnapshot({
        kind, shopName: "던휘트니스 삼성점", customerName, productName: product.name, productType: product.type,
        totalSessions: product.totalSessions, salePrice: Number(product.price) || 0, usedAuto, usedEditReason: usedReason,
        validUntil: until, result, issuedAtLocal: kst(issuedAt),
      });
      await db.issueRefundRequest(product.id, kind, snapshot, DEFAULT_LINK_DAYS, checks.map((c) => ({ type: c.type, reason: exReasons[c.type].trim() })));
      flash("링크를 발행했어요. 링크와 안내 문자를 복사해서 보내주세요", 4000);
      setConfirming(false);
      onChanged();
    } catch (e) {
      flash(`발행 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 5000);
    } finally { setIssuing(false); }
  };

  return (
    <div className="ptm-overlay" onClick={onClose}>
      <div className="ptm-sheet rf-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ptm-sheet-head">
          <span className="ptm-sheet-title">환불·다운그레이드 · {customerName} · {product.name}</span>
          <button className="ptm-icon-btn" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="rf-note">서류 단계예요. 고객이 서명해도 이용권 횟수·상태, 결제·매출 기록은 바뀌지 않아요.</div>

        {active ? (
          <RecordDetail r={active} flash={flash} onChanged={onChanged} />
        ) : (
          <div className="rf-calc">
            <div className="ptm-type-toggle">
              <button className={`ptm-type-btn ${kind === "refund" ? "active" : ""}`} onClick={() => { setKind("refund"); setConfirming(false); }}>환불</button>
              <button className={`ptm-type-btn ${kind === "downgrade" ? "active" : ""}`} onClick={() => { setKind("downgrade"); setConfirming(false); }}>다운그레이드</button>
            </div>
            <div className="ptm-sign-summary rf-table">
              <div className="ptm-sign-row"><span>판매가</span><span>{formatWon(Number(product.price) || 0)}</span></div>
              <div className="ptm-sign-row"><span>실제로 받은 금액</span><b>{formatWon(received)}</b></div>
              <div className="ptm-sign-row"><span>총 횟수</span><span>{product.totalSessions}회</span></div>
              <div className="ptm-sign-row"><span>유효기간</span><span>{until ? `${until.replace(/-/g, ".")}까지` : "-"}</span></div>
            </div>
            <div className="rf-grid">
              <label>사용 횟수{usedEdited && <span className="rf-edited">수정함</span>}
                <input className="rf-in" inputMode="numeric" value={used} onChange={(e) => setUsed(e.target.value.replace(/[^\d]/g, ""))} />
                <span className="rf-muted">자동 {usedAuto}회 = 레슨 기록 {usedLessons}회{usedAuto - usedLessons > 0 ? ` + 직접 조정 ${usedAuto - usedLessons}회` : ""}{transferredOutSessions > 0 ? ` (양도 ${transferredOutSessions}회 제외)` : ""}</span>
              </label>
              <label>1회 정상 단가(원)
                <input className="rf-in" inputMode="numeric" value={withComma(unit)} onChange={(e) => setUnit(e.target.value.replace(/[^\d]/g, ""))} />
                <span className="rf-muted">계약서 기준 {formatWon(CONTRACT_NORMAL_UNIT_PRICE)}</span>
              </label>
              <label>위약금 %
                <input className="rf-in" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value.replace(/[^\d.]/g, ""))} />
                <span className="rf-muted">계약서 기준 {CONTRACT_PENALTY_PCT}% · 받은 금액 기준</span>
              </label>
              {kind === "downgrade" && (
                <>
                  <label>새 총 횟수
                    <input className="rf-in" inputMode="numeric" value={newTotal} placeholder="예: 20" onChange={(e) => setNewTotal(e.target.value.replace(/[^\d]/g, ""))} />
                  </label>
                  <label>새 상품 회당 가격(원)
                    <input className="rf-in" inputMode="numeric" value={withComma(newUnit)} placeholder="예: 60,000" onChange={(e) => setNewUnit(e.target.value.replace(/[^\d]/g, ""))} />
                  </label>
                </>
              )}
            </div>
            {usedEdited && <input className="rf-in" placeholder="사용 횟수를 고친 사유(필수)" value={usedReason} onChange={(e) => setUsedReason(e.target.value)} />}

            <div className="rf-label">계산 결과</div>
            <div className="ptm-sign-summary rf-table">
              {settlementRows({ ...result, kind, productName: product.name, totalSessions: product.totalSessions, penaltyPct: Number.isFinite(result.penaltyPct) ? result.penaltyPct : 0 }).map(([k, v], i, arr) => (
                <div key={k} className={`ptm-sign-row${i === arr.length - 1 ? ` rf-total${result.blockers.length ? " rf-blocked" : ""}` : ""}`}><span>{k}</span><b>{i === arr.length - 1 && result.blockers.length ? `${v} (발행 불가)` : v}</b></div>
              ))}
            </div>
            {result.warnings.map((w) => <div key={w} className="rf-warn">⚠ {w}</div>)}
            {result.blockers.map((b) => <div key={b} className="rf-block">✕ {b}</div>)}

            {checks.length > 0 && (
              <div className="rf-checks">
                <div className="rf-label">계약서 조항과 부딪히는 경우 — 예외로 진행하려면 사유를 적어주세요(기록에 남아요)</div>
                {checks.map((c) => (
                  <div key={c.type} className="rf-check">
                    <div className="rf-block">✕ {c.message}</div>
                    <input className="rf-in" placeholder={`예외 사유 — ${EXCEPTION_LABEL[c.type]}`} value={exReasons[c.type] || ""} onChange={(e) => setExReasons({ ...exReasons, [c.type]: e.target.value })} />
                  </div>
                ))}
              </div>
            )}
            {keyReady === false && <div className="rf-block">✕ 계좌번호 암호화 열쇠(REFUND_ACCOUNT_KEY)가 서버에 설정돼 있지 않아 고객이 제출할 수 없어요. 설정 후 발행해주세요</div>}

            {!confirming ? (
              <button className="ptm-save-btn rf-issue" disabled={!canIssue} onClick={() => setConfirming(true)}><Link2 size={15} /> 링크 발행</button>
            ) : (
              <div className="rf-confirm">
                <b>이 내용으로 링크를 발행할까요?</b>
                <div className="rf-muted">발행하면 고객에게 보이는 숫자가 그대로 저장돼요. 나중에 바꾸려면 이 링크를 취소하고 새로 발행해야 해요.{checks.length > 0 ? ` 예외 ${checks.length}건이 사유와 함께 기록돼요.` : ""}</div>
                <div className="ptm-signature-actions">
                  <button className="ptm-res-btn" onClick={() => setConfirming(false)} disabled={issuing}>돌아가기</button>
                  <button className="ptm-save-btn" style={{ marginTop: 0 }} onClick={issue} disabled={!canIssue}>{issuing ? "발행 중..." : `반환금 ${formatWon(result.refundAmount)}로 발행`}</button>
                </div>
              </div>
            )}
          </div>
        )}

        {past.length > 0 && (
          <div className="rf-past">
            <button className="ptm-pay-history-toggle" onClick={() => setShowPast(!showPast)}>지난 안내 {past.length}건 {showPast ? "접기" : "보기"}</button>
            {showPast && past.map((r) => <RecordDetail key={r.id} r={r} flash={flash} onChanged={onChanged} onReuse={active ? undefined : reuse} />)}
          </div>
        )}
      </div>
    </div>
  );
}
