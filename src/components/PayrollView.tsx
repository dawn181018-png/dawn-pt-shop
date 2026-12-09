"use client";

// 페이롤(급여 요약) 화면 — 이미 있는 예약·이용권 데이터를 모아 보여 주고, 수업료 비율만 저장한다(관리자 전용).
// 매출·세션 차감·잔여 횟수·결제 계산과 데이터는 바꾸지 않는다. 계산 규칙은 lib/payroll 한 곳.

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import type { StatusLogActor } from "@/lib/delegateSettlement";
import {
  CHECK_KEY, diffWith, kstMonth, monthPayroll, payrollTrainerKey, rateFor, shiftYm, toPayLessons, type PayrollRate,
} from "@/lib/payroll";
import { OWNER_KEY } from "@/lib/trainers";
import type { Reservation } from "@/lib/types";

type Res = Reservation & { unitPrice?: number };
type Trainer = { key: string; name: string };

const won = (n: number) => `${Math.round(n).toLocaleString()}원`;
const shortWon = (n: number) => (n >= 10000 ? `${Math.round(n / 10000).toLocaleString()}만` : n > 0 ? `${Math.round(n).toLocaleString()}` : "0");
const signed = (n: number, unit: string) => (n > 0 ? `+${n.toLocaleString()}${unit}` : n < 0 ? `−${Math.abs(n).toLocaleString()}${unit}` : `±0${unit}`);
const tone = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "same");
const ymLabel = (ym: string) => `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5, 7))}월`;

export default function PayrollView({
  reservations, customerNames, openableCustomerIds, trainers, delegationEmailById, firstDay, statusLogs,
  rates, deductionRate, onSaveRate, onOpenCustomer, onOpenSettlement,
}: {
  reservations: Res[];
  customerNames: Map<string, string>;
  openableCustomerIds: Set<string>;
  trainers: Trainer[]; // 대표(나) + 대리 트레이너
  delegationEmailById: Map<string, string>;
  firstDay: string | null;
  statusLogs: Map<string, StatusLogActor>;
  rates: PayrollRate[] | null; // null = 비율 표가 아직 DB에 없음
  deductionRate: number;
  onSaveRate: (trainerKey: string, ratePct: number, effectiveMonth: string) => Promise<boolean>;
  onOpenCustomer: (customerId: string) => void;
  onOpenSettlement: () => void;
}) {
  const thisMonth = kstMonth();
  const [month, setMonth] = useState(thisMonth);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<{ key: string; pct: string; from: string } | null>(null);
  const [confirm, setConfirm] = useState<{ key: string; pct: number; from: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const rateList = useMemo(() => rates || [], [rates]);

  const ctx = useMemo(() => ({ delegationEmailById, firstDay, logs: statusLogs }), [delegationEmailById, firstDay, statusLogs]);
  const lessons = useMemo(() => toPayLessons(reservations, ctx), [reservations, ctx]);
  const noshowByMonth = useMemo(() => {
    const map = new Map<string, number>();
    reservations.forEach((r) => {
      if (r.status !== "noshow" || r.type === "misc") return;
      const key = payrollTrainerKey(r, { delegationEmailById, firstDay, log: statusLogs.get(r.id) });
      if (filter !== "all" && key !== filter) return;
      const m = r.date.slice(0, 7);
      map.set(m, (map.get(m) || 0) + 1);
    });
    return map;
  }, [reservations, filter, delegationEmailById, firstDay, statusLogs]);

  const cur = useMemo(() => monthPayroll(lessons, month, filter, rateList), [lessons, month, filter, rateList]);
  const prevMonth = shiftYm(month, -1);
  const prev = useMemo(() => monthPayroll(lessons, prevMonth, filter, rateList), [lessons, prevMonth, filter, rateList]);
  // 추이 6개월: 고른 달이 최근 6개월 안이면 이번 달까지 고정(막대를 눌러도 막대 묶음이 밀리지 않게), 아니면 고른 달까지
  const trendEnd = month <= thisMonth && month >= shiftYm(thisMonth, -5) ? thisMonth : month;
  const trend = useMemo(() => Array.from({ length: 6 }, (_, i) => monthPayroll(lessons, shiftYm(trendEnd, i - 5), filter, rateList)), [lessons, trendEnd, filter, rateList]);

  const nameOfTrainer = (key: string) => (key === CHECK_KEY ? "담당 확인 필요" : trainers.find((t) => t.key === key)?.name || key);
  // 필터 칩: 레슨 기록이 있는 담당자만(대표는 항상), 확인 필요는 있을 때만
  const keysWithLessons = useMemo(() => new Set(lessons.map((l) => l.trainerKey)), [lessons]);
  const chips = [
    { key: "all", name: "전체" },
    ...trainers.filter((t) => t.key === OWNER_KEY || keysWithLessons.has(t.key)),
    ...(keysWithLessons.has(CHECK_KEY) ? [{ key: CHECK_KEY, name: "담당 확인 필요" }] : []),
  ];
  const showChips = chips.length > 2;

  // 고객별: 이번 달 레슨이 있는 회원 + 전달엔 있었는데 이번 달 0회인 회원(줄어든 것도 보이게)
  const prevByCustomer = new Map(prev.customers.map((c) => [c.customerId, c.count]));
  const rows = [
    ...cur.customers.map((c) => ({ ...c, prevCount: prevByCustomer.get(c.customerId) || 0 })),
    ...prev.customers.filter((p) => !cur.customers.some((c) => c.customerId === p.customerId))
      .map((p) => ({ customerId: p.customerId, count: 0, amount: 0, pay: 0, prevCount: p.count })),
  ];
  const q = search.trim();
  const shownRows = q ? rows.filter((r) => (customerNames.get(r.customerId) || "").includes(q)) : rows;

  const dLessons = diffWith(cur.lessonCount, prev.lessonCount);
  const dMembers = diffWith(cur.memberCount, prev.memberCount);
  const dPay = diffWith(cur.pay, prev.pay);
  const maxCount = Math.max(1, ...trend.map((t) => t.lessonCount));
  const maxPay = Math.max(1, ...trend.map((t) => t.pay));
  const singleRate = cur.byTrainer.length === 1 ? cur.byTrainer[0].rate : filter !== "all" ? rateFor(rateList, filter, month) : null;
  const noshow = noshowByMonth.get(month) || 0;
  const rateTrainers = trainers; // 비율 설정 대상: 대표 + 대리 트레이너

  const startEdit = (key: string) => {
    const r = rateFor(rateList, key, month);
    setEdit({ key, pct: r === null ? "" : String(r), from: month });
  };
  const askConfirm = () => {
    if (!edit) return;
    const pct = Number(edit.pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100 || edit.pct.trim() === "") { alert("비율은 0~100 사이 숫자로 입력해주세요."); return; }
    if (!/^\d{4}-\d{2}$/.test(edit.from)) { alert("적용 시작월을 골라주세요."); return; }
    setConfirm({ key: edit.key, pct, from: edit.from });
  };
  const doSave = async () => {
    if (!confirm) return;
    setSaving(true);
    try {
      const ok = await onSaveRate(confirm.key, confirm.pct, confirm.from);
      if (ok) { setConfirm(null); setEdit(null); }
    } finally { setSaving(false); }
  };

  return (
    <div className="pr">
      <div className="pr-top">
        <button type="button" className="ptm-nav-btn" onClick={() => setMonth(shiftYm(month, -1))} aria-label="이전 달"><ChevronLeft size={16} /></button>
        <span className="pr-month">{ymLabel(month)}</span>
        <button type="button" className="ptm-nav-btn" onClick={() => setMonth(shiftYm(month, 1))} aria-label="다음 달"><ChevronRight size={16} /></button>
        {month !== thisMonth && <button type="button" className="ptm-nav-today" onClick={() => setMonth(thisMonth)}>이번달</button>}
      </div>

      {showChips && (
        <div className="pr-chips">
          {chips.map((c) => (
            <button key={c.key} type="button" className={filter === c.key ? "on" : ""} onClick={() => setFilter(c.key)}>{c.name}</button>
          ))}
        </div>
      )}
      {filter !== "all" && filter !== OWNER_KEY && (
        <div className="pr-note">
          {filter === CHECK_KEY
            ? "대리 기록은 있지만 누가 진행했는지 확실하지 않은 레슨이에요. 추측하지 않고 따로 모았어요."
            : "대리 트레이너 요약이에요. 실제 지급 확정은 대리 레슨 > 월 정산에서 해요."}
          {" "}<button type="button" className="pr-link" onClick={onOpenSettlement}>대리 레슨 월 정산 열기 ›</button>
        </div>
      )}

      <div className="pr-cards">
        <div className="pr-card">
          <div className="pr-card-label">진행 회원</div>
          <div className="pr-card-num">{cur.memberCount}<small>명</small></div>
          <div className={`pr-diff ${tone(dMembers.diff)}`}>전달 대비 {signed(dMembers.diff, "명")}</div>
        </div>
        <div className="pr-card">
          <div className="pr-card-label">진행 레슨</div>
          <div className="pr-card-num">{cur.lessonCount}<small>개</small></div>
          <div className={`pr-diff ${tone(dLessons.diff)}`}>전달 대비 {signed(dLessons.diff, "개")}{dLessons.pct !== null ? ` (${dLessons.pct > 0 ? "+" : ""}${dLessons.pct}%)` : ""}</div>
        </div>
        <div className="pr-card pr-card-wide">
          <div className="pr-card-label">{ymLabel(month)} 급여</div>
          <div className="pr-card-num">{won(cur.pay)}</div>
          <div className={`pr-diff ${tone(dPay.diff)}`}>전달 대비 {signed(dPay.diff, "원")}{dPay.pct !== null ? ` (${dPay.pct > 0 ? "+" : ""}${dPay.pct}%)` : ""}</div>
          <div className="pr-card-sub">
            레슨 금액 {won(cur.amount)} × {singleRate !== null ? `${singleRate}%` : "담당자별 비율"}
            {cur.pay > 0 && <> · 참고: {deductionRate}% 공제 후 {won(cur.pay - Math.round((cur.pay * deductionRate) / 100))}</>}
          </div>
        </div>
      </div>

      {cur.unrated.length > 0 && (
        <div className="pr-warn">
          {cur.unrated.map(nameOfTrainer).join(", ")}: 수업료 비율이 없어 급여 0원으로 계산했어요
          {cur.unrated.includes(CHECK_KEY) ? " (확인 필요 레슨은 대리 레슨 월 정산에서 담당을 확인해주세요)" : " — 아래에서 비율을 정해주세요"}.
        </div>
      )}

      <div className="pr-sec">
        <div className="pr-sec-title">최근 6개월 추이 <small>막대를 누르면 그 달로 이동</small></div>
        <div className="pr-trend">
          {trend.map((t) => (
            <button key={t.month} type="button" className={`pr-tcol${t.month === month ? " on" : ""}`} onClick={() => setMonth(t.month)}>
              <span className="pr-tbars">
                <span className="pr-tbar count" style={{ height: `${(t.lessonCount / maxCount) * 100}%` }} />
                <span className="pr-tbar pay" style={{ height: `${(t.pay / maxPay) * 100}%` }} />
              </span>
              <span className="pr-tlabel">{Number(t.month.slice(5, 7))}월</span>
              <span className="pr-tval">{t.lessonCount}개</span>
              <span className="pr-tval pay">{shortWon(t.pay)}</span>
            </button>
          ))}
        </div>
        <div className="pr-legend"><span className="count" /> 레슨 수 <span className="pay" /> 급여</div>
      </div>

      <div className="pr-sec">
        <div className="pr-sec-title">고객별 <small>레슨 많은 순 · 누르면 고객 상세</small></div>
        <div className="pr-search">
          <Search size={15} />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="회원 이름 검색 (예: 지훈)" aria-label="회원 이름 검색" />
          {search && <button type="button" onClick={() => setSearch("")} aria-label="검색어 지우기"><X size={14} /></button>}
        </div>
        {cur.lessonCount === 0 && !q ? (
          <div className="pr-empty">해당 월에 완료된 레슨이 없습니다</div>
        ) : shownRows.length === 0 ? (
          <div className="pr-empty">“{q}” 회원의 {ymLabel(month)} 완료 레슨이 없습니다</div>
        ) : (
          <div className="pr-list">
            {shownRows.map((r) => {
              const d = r.count - r.prevCount;
              const can = openableCustomerIds.has(r.customerId);
              return (
                <button key={r.customerId} type="button" className="pr-row" disabled={!can} onClick={() => can && onOpenCustomer(r.customerId)}>
                  <span className="pr-row-name">{customerNames.get(r.customerId) || "(삭제된 고객)"}{!can && <small> 보관</small>}</span>
                  <span className="pr-row-count">{r.count}개</span>
                  <span className={`pr-row-diff ${tone(d)}`}>{signed(d, "")}</span>
                  <span className="pr-row-pay">{won(r.pay)}</span>
                </button>
              );
            })}
          </div>
        )}
        {noshow > 0 && <div className="pr-small">NO SHOW {noshow}회는 레슨 수·급여에 넣지 않았어요.</div>}
      </div>

      <div className="pr-sec">
        <div className="pr-sec-title">수업료 비율 <small>{ymLabel(month)} 기준</small></div>
        {rates === null && <div className="pr-warn">수업료 비율 저장 기능이 아직 DB에 설치되지 않았어요. 지금은 기본값(대표 100%)으로 계산해요.</div>}
        <div className="pr-rates">
          {rateTrainers.map((t) => {
            const r = rateFor(rateList, t.key, month);
            const editing = edit?.key === t.key;
            return (
              <div key={t.key} className="pr-rate">
                <div className="pr-rate-head">
                  <span className="pr-rate-name">{t.name}</span>
                  <span className="pr-rate-val">{r === null ? "미설정" : `${r}%`}</span>
                  {!editing && rates !== null && <button type="button" className="pr-link" onClick={() => startEdit(t.key)}>변경</button>}
                </div>
                {editing && edit && (
                  <div className="pr-rate-form">
                    <label>비율(%)<input type="number" inputMode="decimal" min={0} max={100} value={edit.pct} onChange={(e) => setEdit({ ...edit, pct: e.target.value })} /></label>
                    <label>적용 시작월<input type="month" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} /></label>
                    <div className="pr-rate-btns">
                      <button type="button" className="ptm-res-btn" onClick={() => setEdit(null)}>취소</button>
                      <button type="button" className="ptm-save-btn" onClick={askConfirm}>저장</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="pr-rules">
        완료 처리된 레슨 기준(통계분석 세션 매출과 같은 기준) · 레슨 1회 금액 = 이용권 판매가 ÷ 총 횟수(서비스 포함) ·
        NO SHOW는 금액에 넣지 않고 따로 표시 · 수동 조정은 레슨 기록이 없어 제외 · 양도받은 이용권은 양도 금액 ÷ 양도 횟수 ·
        미수금은 빼지 않음 · 삭제(보관)된 이용권으로 이미 완료한 레슨은 포함 · 기타 일정 제외 · 날짜는 한국 날짜 기준 ·
        비율은 적용 시작월부터, 지난 달은 그때 비율 그대로 · 대리 기능을 쓰기 전 레슨은 대표(나)
      </div>

      {confirm && (
        <div className="ptm-overlay" onClick={() => !saving && setConfirm(null)}>
          <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head"><span className="ptm-sheet-title">수업료 비율 변경</span></div>
            <p className="pr-confirm">
              <b>{nameOfTrainer(confirm.key)}</b>의 수업료 비율을 <b>{rateFor(rateList, confirm.key, confirm.from) ?? "미설정"}{rateFor(rateList, confirm.key, confirm.from) !== null ? "%" : ""} → {confirm.pct}%</b>로 바꿀까요?<br />
              <b>{ymLabel(confirm.from)}</b>부터 적용되고, 그 전 달 급여는 그대로예요.
              {confirm.from < thisMonth && <><br /><span className="pr-warn-text">지난 달부터 적용하면 {ymLabel(confirm.from)} ~ 이번 달 급여가 새 비율로 바뀌어요.</span></>}
            </p>
            <div className="pr-rate-btns">
              <button type="button" className="ptm-res-btn" disabled={saving} onClick={() => setConfirm(null)}>취소</button>
              <button type="button" className="ptm-save-btn" disabled={saving} onClick={doSave}>{saving ? "저장 중…" : "변경하기"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
