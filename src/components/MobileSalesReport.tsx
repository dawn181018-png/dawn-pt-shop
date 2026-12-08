"use client";
// 휴대폰 전용 매출 리포트(회계·통계분석). 일간/주간/월간을 고르고 ‹ › 로 기간을 옮기면
// 합계 → 최근 기간 막대 → 결제수단별 → 구분별(신규·재등록·잔금·양도·미수금) 순서로 나눠서 보여준다.
// 금액 계산은 부모가 넘겨준 rowsFor(= lib/accounting의 buildPaymentRows, PC 회계와 같은 함수)를 그대로 쓴다.
import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { summarizePayments, dailyTotals, type PaymentRow } from "@/lib/accounting";
import {
  periodRange, shiftPeriod, recentPeriods, samePeriod, periodTitle, barLabel, shortWon, methodBreakdown, diffOf, weekdayOf,
  type ReportPeriod, type DateRange,
} from "@/lib/salesReport";

type Session = { revenue: number; done: number; noshow: number };

const PERIOD_NAME: Record<ReportPeriod, string> = { day: "일간", week: "주간", month: "월간" };
const PREV_NAME: Record<ReportPeriod, string> = { day: "전날", week: "지난주", month: "지난달" };
const AVG_NAME: Record<ReportPeriod, string> = { day: "최근 6일", week: "최근 6주", month: "최근 6개월" };
const CUR_NAME: Record<ReportPeriod, string> = { day: "오늘", week: "이번 주", month: "이번 달" };
const METHOD_NAME = { card: "카드", cash: "현금", transfer: "계좌이체" } as const;
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;

function Diff({ now, base, unit = "won" }: { now: number; base: number; unit?: "won" | "count" }) {
  const { diff, pct } = diffOf(now, base);
  const cls = diff > 0 ? "up" : diff < 0 ? "down" : "same";
  const abs = Math.abs(diff);
  const txt = unit === "won" ? won(abs) : `${Math.round(abs * 10) / 10}건`;
  return <span className={`msr-diff ${cls}`}>{diff > 0 ? "▲" : diff < 0 ? "▼" : "−"} {txt}{pct !== null && diff !== 0 ? ` (${Math.abs(pct)}%)` : ""}</span>;
}

export default function MobileSalesReport({
  period, date, todayStr, onChange, rowsFor, sessionFor,
}: {
  period: ReportPeriod;
  date: string;
  todayStr: string;
  onChange: (period: ReportPeriod, date: string) => void;
  rowsFor: (range: DateRange) => PaymentRow[];
  sessionFor?: (range: DateRange) => Session; // 있으면(통계분석) 레슨 매출·비교도 보여준다
}) {
  const range = useMemo(() => periodRange(period, date), [period, date]);
  const rows = useMemo(() => rowsFor(range), [rowsFor, range]);
  const sum = useMemo(() => summarizePayments(rows), [rows]);
  const methods = useMemo(() => methodBreakdown(rows), [rows]);
  const barCount = period === "day" ? 7 : 6;
  const bars = useMemo(
    () => recentPeriods(period, date, barCount).map((p) => ({ ...p, amount: rowsFor(p.range).reduce((s, r) => s + r.paid, 0) })),
    [period, date, barCount, rowsFor],
  );
  const maxBar = Math.max(1, ...bars.map((b) => b.amount));
  const weekDays = useMemo(() => (period === "week" ? dailyTotals(rows, range.start, 7) : []), [period, rows, range]);
  const session = useMemo(() => (sessionFor ? sessionFor(range) : null), [sessionFor, range]);
  // 비교(통계분석만): 바로 전 기간, 그 전 6개 기간 평균
  const compare = useMemo(() => {
    if (!sessionFor) return null;
    const prevDate = shiftPeriod(period, date, -1);
    const prevRange = periodRange(period, prevDate);
    const prevReg = rowsFor(prevRange).reduce((s, r) => s + r.paid, 0);
    const prevSes = sessionFor(prevRange);
    const six = Array.from({ length: 6 }, (_, i) => periodRange(period, shiftPeriod(period, date, -(i + 1))));
    const avgReg = six.reduce((s, r) => s + rowsFor(r).reduce((t, x) => t + x.paid, 0), 0) / 6;
    const sixSes = six.map((r) => sessionFor(r));
    const avgSes = sixSes.reduce((s, x) => s + x.revenue, 0) / 6;
    const avgDone = sixSes.reduce((s, x) => s + x.done, 0) / 6;
    return { prevReg, prevSes, avgReg, avgSes, avgDone };
  }, [sessionFor, period, date, rowsFor]);

  const title = periodTitle(period, date);
  const isCurrent = samePeriod(period, date, todayStr);
  const go = (delta: number) => onChange(period, shiftPeriod(period, date, delta));

  return (
    <div className="msr">
      <div className="msr-seg" role="tablist">
        {(["day", "week", "month"] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={period === p} className={period === p ? "on" : ""} onClick={() => onChange(p, date)}>{PERIOD_NAME[p]}</button>
        ))}
      </div>

      <div className="msr-nav">
        <button type="button" className="msr-arrow" onClick={() => go(-1)} aria-label="이전 기간"><ChevronLeft size={24} /></button>
        <button type="button" className="msr-title" onClick={() => onChange(period, todayStr)} title={`${CUR_NAME[period]}로 이동`}>
          <b>{title.main}</b>
          {title.sub ? <span> · {title.sub}</span> : isCurrent ? <span> · {CUR_NAME[period]}</span> : null}
        </button>
        <button type="button" className="msr-arrow" onClick={() => go(1)} aria-label="다음 기간"><ChevronRight size={24} /></button>
      </div>

      <section className="msr-card">
        <div className="msr-card-title">{PERIOD_NAME[period]} 매출</div>
        <div className="msr-total">{won(sum.totalAmount)}</div>
        <div className="msr-count">
          판매 {sum.totalCount}건 · {sum.totalPeople}명{sum.collectionCount > 0 && ` · 잔금 ${sum.collectionCount}건 포함`}
        </div>
        <div className="msr-note">실제 받은 금액 기준 · 미수금은 빼고 아래에 따로</div>

        <div className={`msr-bars n${barCount}`}>
          {bars.map((b) => {
            const sel = b.date === date || samePeriod(period, b.date, date);
            const h = b.amount > 0 ? Math.max(6, Math.round((b.amount / maxBar) * 100)) : 0;
            const label = barLabel(period, b.date);
            return (
              <button key={b.range.start} type="button" className={`msr-bar${sel ? " on" : ""}${b.amount ? "" : " zero"}`} onClick={() => onChange(period, b.range.start)}>
                <span className="msr-bar-val">{shortWon(b.amount)}</span>
                <span className="msr-bar-track"><span className="msr-bar-fill" style={{ height: `${h}%` }} /></span>
                <span className="msr-bar-lab">{label}{period === "week" && <><br /><small>{`${Number(b.range.end.slice(5, 7))}/${Number(b.range.end.slice(8, 10))}`}</small></>}</span>
              </button>
            );
          })}
        </div>

        <div className="msr-list">
          <div className="msr-list-head">결제수단별</div>
          {methods.map((m) => (
            <div key={m.method} className={`msr-line${m.amount ? "" : " zero"}`}>
              <i className={`msr-dot m-${m.method}`} />
              <div className="msr-line-main"><div className="msr-line-name">{METHOD_NAME[m.method]}</div><div className="msr-line-sub">{m.count}건 · {m.pct}%</div></div>
              <div className="msr-line-amt">{won(m.amount)}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="msr-card">
        <div className="msr-list">
          <div className="msr-list-head">등록 구분별</div>
          <div className={`msr-line${sum.newAmount ? "" : " zero"}`}><i className="msr-dot k-new" /><div className="msr-line-main"><div className="msr-line-name">신규 등록</div><div className="msr-line-sub">{sum.newCount}건 · {sum.newPeople}명</div></div><div className="msr-line-amt">{won(sum.newAmount)}</div></div>
          <div className={`msr-line${sum.renewAmount ? "" : " zero"}`}><i className="msr-dot k-renew" /><div className="msr-line-main"><div className="msr-line-name">재등록</div><div className="msr-line-sub">{sum.renewCount}건 · {sum.renewPeople}명</div></div><div className="msr-line-amt">{won(sum.renewAmount)}</div></div>
          {sum.collectionCount > 0 && (
            <div className="msr-line"><i className="msr-dot k-col" /><div className="msr-line-main"><div className="msr-line-name">잔금(미수금 결제)</div><div className="msr-line-sub">{sum.collectionCount}건 · 판매 건수에는 안 셈</div></div><div className="msr-line-amt">{won(sum.collectionAmount)}</div></div>
          )}
          <div className={`msr-line sub${sum.transferAmount ? "" : " zero"}`}><i className="msr-dot k-tr" /><div className="msr-line-main"><div className="msr-line-name">양도</div><div className="msr-line-sub">위 금액 중 · {sum.transferCount}건</div></div><div className="msr-line-amt">{won(sum.transferAmount)}</div></div>
          <div className={`msr-line sub${sum.unpaidAmount ? " warn" : " zero"}`}><i className="msr-dot k-unpaid" /><div className="msr-line-main"><div className="msr-line-name">미수금</div><div className="msr-line-sub">합계에서 빠짐 · {sum.unpaidCount}건</div></div><div className="msr-line-amt">{won(sum.unpaidAmount)}</div></div>
        </div>
      </section>

      {period === "week" && (
        <section className="msr-card">
          <div className="msr-list">
            <div className="msr-list-head">요일별 <span>누르면 그날 매출로</span></div>
            {weekDays.map((d) => (
              <button key={d.date} type="button" className={`msr-line btn${d.amount ? "" : " zero"}${d.date === todayStr ? " today" : ""}`} onClick={() => onChange("day", d.date)}>
                <span className="msr-wd">{WD[weekdayOf(d.date)]}</span>
                <div className="msr-line-main"><div className="msr-line-name">{Number(d.date.slice(5, 7))}월 {Number(d.date.slice(8, 10))}일</div><div className="msr-line-sub">{d.count}건</div></div>
                <div className="msr-line-amt">{won(d.amount)}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {session && compare && (
        <>
          <section className="msr-card">
            <div className="msr-card-title">레슨(세션) 매출 <span>레슨 완료 기준</span></div>
            <div className="msr-total sm">{won(session.revenue)}</div>
            <div className="msr-count">
              완료 {session.done}건 · 노쇼 {session.noshow}건
              {session.done + session.noshow > 0 && ` · 노쇼율 ${Math.round((session.noshow / (session.done + session.noshow)) * 1000) / 10}%`}
            </div>
            <div className="msr-note">등록 매출(결제일 기준)과 레슨 매출(완료한 날 기준)은 기준이 달라 서로 다를 수 있어요.</div>
          </section>
          <section className="msr-card">
            <div className="msr-list">
              <div className="msr-list-head">{PREV_NAME[period]} 대비</div>
              <div className="msr-line"><div className="msr-line-main"><div className="msr-line-name">등록 매출</div><div className="msr-line-sub">{PREV_NAME[period]} {won(compare.prevReg)}</div></div><Diff now={sum.totalAmount} base={compare.prevReg} /></div>
              <div className="msr-line"><div className="msr-line-main"><div className="msr-line-name">레슨 매출</div><div className="msr-line-sub">{PREV_NAME[period]} {won(compare.prevSes.revenue)}</div></div><Diff now={session.revenue} base={compare.prevSes.revenue} /></div>
              <div className="msr-line"><div className="msr-line-main"><div className="msr-line-name">레슨 수</div><div className="msr-line-sub">{PREV_NAME[period]} {compare.prevSes.done}건</div></div><Diff now={session.done} base={compare.prevSes.done} unit="count" /></div>
              <div className="msr-list-head" style={{ marginTop: 6 }}>{AVG_NAME[period]} 평균 대비</div>
              <div className="msr-line"><div className="msr-line-main"><div className="msr-line-name">등록 매출</div><div className="msr-line-sub">평균 {won(compare.avgReg)}</div></div><Diff now={sum.totalAmount} base={compare.avgReg} /></div>
              <div className="msr-line"><div className="msr-line-main"><div className="msr-line-name">레슨 매출</div><div className="msr-line-sub">평균 {won(compare.avgSes)}</div></div><Diff now={session.revenue} base={compare.avgSes} /></div>
              <div className="msr-line"><div className="msr-line-main"><div className="msr-line-name">레슨 수</div><div className="msr-line-sub">평균 {Math.round(compare.avgDone * 10) / 10}건</div></div><Diff now={session.done} base={compare.avgDone} unit="count" /></div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
