"use client";

// 환불·다운그레이드 정산 안내(고객 휴대폰, 로그인 없음): 안내 → 정산 내역 → 약관 원문 → 계좌 입력 → 동의 2개 → 서명 →
// 입력 내용 한 번 더 확인 → 제출 → 완료(이후에는 수정 불가, 확인만). 보이는 숫자는 발행 순간 저장된 스냅샷 그대로다.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import SignaturePad, { type PointGroup } from "signature_pad";
import { Check } from "lucide-react";
import { BANKS, KIND_LABEL, PRIVACY_NOTICE, holderDiffers, isValidAccountNumber, maskAccount, onlyDigits, settlementRows, formatWon, type RefundSnapshot } from "@/lib/refund";
import type { RefundViewData } from "@/lib/supabase/refundServer";
import { submitRefund } from "./actions";
import "@/components/ptm.css";

const noopSubscribe = () => () => {};
const useIsHydrated = () => useSyncExternalStore(noopSubscribe, () => true, () => false);
const koDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function Header({ s }: { s: RefundSnapshot }) {
  return (
    <div className="ptm-sign-card">
      <div className="ptm-eyebrow">{s.shopName}</div>
      <div className="ptm-sign-title">{s.kind === "refund" ? "환불 정산 안내" : "회차 변경(다운그레이드) 정산 안내"}</div>
      <div className="ptm-sign-summary">
        <div className="ptm-sign-row"><span>회원명</span><b>{s.customerName}</b></div>
        <div className="ptm-sign-row"><span>상품명</span><b>{s.productName}</b></div>
        <div className="ptm-sign-row"><span>구분</span><b>{KIND_LABEL[s.kind]}</b></div>
      </div>
    </div>
  );
}

function Settlement({ s }: { s: RefundSnapshot }) {
  const rows = settlementRows(s);
  return (
    <div className="ptm-sign-card">
      <div className="ptm-sale-card-title">정산 내역</div>
      <div className="ptm-sign-summary rf-table">
        {rows.map(([k, v], i) => (
          <div key={k} className={`ptm-sign-row${i === rows.length - 1 ? " rf-total" : ""}`}><span>{k}</span><b>{v}</b></div>
        ))}
      </div>
      {s.unpaid > 0 && <div className="ptm-sign-muted" style={{ marginTop: 8 }}>결제금액은 실제로 받은 금액 기준이에요(판매가 {formatWon(s.salePrice)} 중 {formatWon(s.unpaid)} 미결제).</div>}
      {s.kind === "refund" && <div className="ptm-sign-muted" style={{ marginTop: 6 }}>사용분은 계약서에 따라 정상 단가로 다시 계산해 공제해요.</div>}
    </div>
  );
}

function Clauses({ s }: { s: RefundSnapshot }) {
  return (
    <div className="ptm-sign-card">
      <div className="ptm-sale-card-title">관련 계약 조항 (계약서 원문)</div>
      <div className="ptm-contract-box ptm-sign-contract">
        {s.clauses.map((c, i) => (
          <div key={i} className="ptm-contract-section">
            <div className="ptm-contract-section-title">{c.title}</div>
            <div className="ptm-contract-section-body">{c.body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function RefundView({ token, initialView }: { token: string; initialView: RefundViewData }) {
  const [view, setView] = useState<RefundViewData>(initialView);
  const [bank, setBank] = useState("");
  const [account, setAccount] = useState("");
  const [holder, setHolder] = useState("");
  const [privacy, setPrivacy] = useState(false);
  const [content, setContent] = useState(false);
  const [isEmpty, setIsEmpty] = useState(true);
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [signature, setSignature] = useState<{ url: string; strokes: PointGroup[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const hydrated = useIsHydrated();
  const canSign = privacy && content;

  useEffect(() => {
    if (view.state !== "issued" || step !== "form" || !canSign) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pad = new SignaturePad(canvas, { backgroundColor: "rgb(255,255,255)" });
    padRef.current = pad;
    pad.addEventListener("endStroke", () => setIsEmpty(pad.isEmpty()));
    let lastWidth = -1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (Math.round(rect.width) === lastWidth) return;
      lastWidth = Math.round(rect.width);
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const strokes = pad.toData();
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;
      canvas.getContext("2d")?.scale(ratio, ratio);
      pad.clear();
      if (strokes.length > 0) pad.fromData(strokes);
      setIsEmpty(pad.isEmpty());
    };
    resize();
    if (signature && signature.strokes.length > 0) { pad.fromData(signature.strokes); setIsEmpty(pad.isEmpty()); } // "수정"으로 돌아오면 서명 복원
    window.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); pad.off(); };
  }, [view.state, step, canSign, signature]);

  if (view.state === "invalid" || view.state === "cancelled" || view.state === "expired" || view.state === "unavailable") {
    const message = { invalid: "유효하지 않은 링크예요.", cancelled: "취소된 안내예요.", expired: "링크 유효기간이 지났어요.", unavailable: "지금은 안내를 불러올 수 없어요." }[view.state];
    const hint = view.state === "unavailable" ? "잠시 후 링크를 다시 열어주세요." : "센터에 문의해주세요.";
    return (
      <div className="ptm-root ptm-sign-root">
        <div className="ptm-sign-card" style={{ textAlign: "center" }}>
          <div className="ptm-eyebrow">Dawn Fitness</div>
          <div className="ptm-sign-title">{message}</div>
          <div className="ptm-sign-muted">{hint}</div>
        </div>
      </div>
    );
  }

  if (view.state === "submitted") {
    return (
      <div className="ptm-root ptm-sign-root rf-root">
        <div className="ptm-sign-card" style={{ textAlign: "center" }}>
          <div className="ptm-sign-done-icon"><Check size={22} /></div>
          <div className="ptm-sign-title">제출이 완료됐어요</div>
          <div className="ptm-sign-muted">제출일시 {koDateTime(view.submittedAt)} · 내용은 더 이상 수정할 수 없어요. 문의는 센터로 해주세요.</div>
          <div className="ptm-sign-summary" style={{ textAlign: "left" }}>
            <div className="ptm-sign-row"><span>입금받을 계좌</span><b>{view.bank} {maskAccount(view.accountLast4)}</b></div>
            <div className="ptm-sign-row"><span>예금주</span><b>{view.accountHolder}</b></div>
            <div className="ptm-sign-row"><span>최종 반환금</span><b>{formatWon(view.snapshot.refundAmount)}</b></div>
          </div>
        </div>
        <Header s={view.snapshot} />
        <Settlement s={view.snapshot} />
      </div>
    );
  }

  const s = view.snapshot;
  const digits = onlyDigits(account);
  const accountOk = isValidAccountNumber(digits);
  const formOk = !!bank && accountOk && holder.trim().length > 0 && privacy && content && !isEmpty;
  const holderWarn = holder.trim().length > 0 && holderDiffers(holder, s.customerName);

  const goConfirm = () => {
    const pad = padRef.current;
    if (!formOk || !pad || pad.isEmpty()) return;
    setSignature({ url: pad.toDataURL("image/png"), strokes: pad.toData() });
    setError("");
    setStep("confirm");
    window.scrollTo({ top: 0 });
  };
  const submit = async () => {
    if (!signature || saving) return;
    setSaving(true);
    setError("");
    const r = await submitRefund(token, { bank, accountNumber: digits, accountHolder: holder.trim(), privacyAgreed: privacy, contentAgreed: content, signatureDataUrl: signature.url });
    if (r.ok) setView(r.view);
    else setError(r.error);
    setSaving(false);
  };

  if (step === "confirm" && signature) {
    return (
      <div className="ptm-root ptm-sign-root rf-root">
        <div className="ptm-sign-card">
          <div className="ptm-sign-title">입력 내용을 한 번 더 확인해주세요</div>
          <div className="ptm-sign-muted">계좌번호가 틀리면 입금이 늦어질 수 있어요. 제출하면 수정할 수 없어요.</div>
          <div className="ptm-sign-summary">
            <div className="ptm-sign-row"><span>은행</span><b>{bank}</b></div>
            <div className="ptm-sign-row"><span>계좌번호</span><b className="rf-account">{digits}</b></div>
            <div className="ptm-sign-row"><span>예금주</span><b>{holder.trim()}</b></div>
            <div className="ptm-sign-row rf-total"><span>최종 반환금</span><b>{formatWon(s.refundAmount)}</b></div>
          </div>
          {holderWarn && <div className="ptm-unpaid-note" style={{ marginTop: 10 }}>예금주({holder.trim()})가 회원명({s.customerName})과 달라요. 맞는지 확인해주세요.</div>}
          <img src={signature.url} alt="서명" className="rf-sign-preview" />
          <div className="ptm-signature-actions">
            <button className="ptm-res-btn" onClick={() => setStep("form")} disabled={saving}>수정</button>
            <button className="ptm-save-btn" style={{ marginTop: 0 }} onClick={submit} disabled={saving}>{saving ? "제출 중..." : <><Check size={15} /> 제출하기</>}</button>
          </div>
          {error && <div className="ptm-unpaid-note" style={{ marginTop: 10 }}>{error}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="ptm-root ptm-sign-root rf-root">
      <Header s={s} />
      <Settlement s={s} />
      <Clauses s={s} />
      <div className="ptm-sign-card">
        <div className="ptm-sale-card-title">입금받을 계좌</div>
        <div className="ptm-field"><label>은행</label>
          <select value={bank} onChange={(e) => setBank(e.target.value)} className="rf-input">
            <option value="">은행을 선택해주세요</option>
            {BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <div className="ptm-field"><label>계좌번호 (숫자만)</label>
          <input className="rf-input" inputMode="numeric" autoComplete="off" value={digits} maxLength={16} placeholder="- 없이 숫자만" onChange={(e) => setAccount(onlyDigits(e.target.value))} />
          {digits.length > 0 && !accountOk && <div className="rf-hint">계좌번호는 8~16자리 숫자예요</div>}
        </div>
        <div className="ptm-field"><label>예금주</label>
          <input className="rf-input" autoComplete="off" value={holder} maxLength={40} placeholder="예금주 이름" onChange={(e) => setHolder(e.target.value)} />
          {holderWarn && <div className="rf-hint">회원명({s.customerName})과 달라요. 맞는지 확인해주세요(그대로 진행할 수 있어요).</div>}
        </div>
      </div>
      <div className="ptm-sign-card">
        <div className="ptm-sale-card-title">동의</div>
        <div className="rf-privacy">
          <div><b>개인정보 수집·이용 안내</b></div>
          <div>목적: {PRIVACY_NOTICE.purpose}</div>
          <div>항목: {PRIVACY_NOTICE.items}</div>
          <div>보유 기간: {PRIVACY_NOTICE.retention}</div>
        </div>
        {hydrated ? (
          <>
            <label className="ptm-contract-agree"><input type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} /> 개인정보 수집·이용에 동의합니다</label>
            <label className="ptm-contract-agree"><input type="checkbox" checked={content} onChange={(e) => setContent(e.target.checked)} /> 위 정산 내역을 확인했으며 동의합니다</label>
          </>
        ) : <div className="ptm-sign-muted" style={{ padding: "10px 2px" }}>화면을 준비하고 있어요...</div>}
        {canSign && (
          <>
            <div className="ptm-signature-hint">아래 영역에 서명해주세요</div>
            <div className="ptm-signature-canvas-wrap"><canvas ref={canvasRef} className="ptm-signature-canvas" /></div>
            <div className="ptm-signature-actions">
              <button className="ptm-res-btn" onClick={() => { padRef.current?.clear(); setIsEmpty(true); setSignature(null); }}>지우기</button>
              <button className="ptm-save-btn" style={{ marginTop: 0 }} onClick={goConfirm} disabled={!formOk}>입력 내용 확인</button>
            </div>
          </>
        )}
        {!formOk && canSign && <div className="ptm-sign-muted" style={{ marginTop: 8 }}>은행·계좌번호·예금주를 입력하고 서명하면 다음으로 넘어가요.</div>}
        <div className="ptm-sign-muted" style={{ marginTop: 10 }}>링크 유효기간: {koDateTime(view.expiresAt)}까지</div>
      </div>
    </div>
  );
}
