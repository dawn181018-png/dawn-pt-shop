"use client";
// 스케줄 "명령 입력창"(대표 화면 전용). 문장을 해석해 확인 카드를 띄우고, "실행"을 한 번 누르면
// 부모가 넘겨준 기존 함수(예약 옮기기 / 예약 취소)를 그대로 부른다. 여기서는 아무것도 직접 저장하지 않는다.
// 애매하면(이름·날짜·시간·예약이 하나로 정해지지 않으면) 실행 버튼이 잠기고 카드에서 고르게 한다.
import { useMemo, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import {
  parseCommand, kstNow, matchReservations, nearbyReservations, overlapCount, endTime, isPast, shortDate, hhmm,
  type DateOpt, type TimeOpt, type ResLite, type Ymd,
} from "@/lib/scheduleCommand";

type CustomerLite = { id: string; name: string };
type Draft = {
  text: string;
  action: "move" | "cancel";
  unsupported: string | null;
  nameText: string | null;
  customerId: string;
  customerOpts: { id: string; name: string; exact: boolean }[];
  srcDateOpts: DateOpt[]; srcDate: Ymd | "";
  srcTimeOpts: TimeOpt[]; srcTime: string;
  resId: string; // 직접 고른 예약(후보 목록에서)
  toDateOpts: DateOpt[]; toDate: Ymd | "";
  toTimeOpts: TimeOpt[]; toTime: string;
  pastOk: boolean;
  keepTime: boolean; // "목요일로 옮겨줘"처럼 시간을 말하지 않으면 원래 시간 그대로
};
type Done = { kind: "move" | "cancel"; resId: string; name: string; before: { date: Ymd; time: string }; after?: { date: Ymd; time: string }; duration: number };

const STATUS_BLOCK: Record<string, string> = {
  done: "이미 완료(출석) 처리된 예약이라 바꾸거나 취소할 수 없어요. 세션이 이미 차감됐어요.",
  noshow: "NO SHOW 처리된 예약이라 바꾸거나 취소할 수 없어요. 세션이 이미 차감됐어요.",
  cancelled: "이미 취소된 예약이에요.",
};

export default function ScheduleCommandBox({
  reservations, customers, onMove, onCancel,
}: {
  reservations: ResLite[];
  customers: CustomerLite[];
  onMove: (resId: string, date: Ymd, time: string) => Promise<void>;
  onCancel: (resId: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // X 버튼: 입력한 명령을 한 번에 지우고(틀린 명령 안내도 같이 닫음) 바로 다시 입력할 수 있게 입력칸에 커서를 둔다.
  const clearText = () => { setText(""); setMsg(null); inputRef.current?.focus(); };
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const nameOf = (id: string | null) => customers.find((c) => c.id === id)?.name || "";

  const startDraft = (input: string) => {
    const t = input.trim();
    if (!t) return;
    setDone(null);
    const now = kstNow();
    const p = parseCommand(t, now.date, customers.map((c) => c.name));
    if (!p.action && p.unsupported) { setMsg(p.unsupported); setDraft(null); return; }
    if (!p.action) { setMsg("무엇을 할지 모르겠어요. 문장 끝에 \"옮겨줘/변경해줘\" 또는 \"취소해줘\"를 넣어주세요."); setDraft(null); return; }
    const exactIds = customers.filter((c) => p.exactNames.includes(c.name));
    const simIds = customers.filter((c) => p.similarNames.includes(c.name));
    const customerOpts = [...exactIds.map((c) => ({ ...c, exact: true })), ...simIds.map((c) => ({ ...c, exact: false }))];
    const customerId = exactIds.length === 1 ? exactIds[0].id : "";
    const d: Draft = {
      text: t, action: p.action, unsupported: p.unsupported, nameText: p.nameText,
      customerId, customerOpts,
      srcDateOpts: p.source.dates, srcDate: p.source.dates.length === 1 ? p.source.dates[0].date : "",
      srcTimeOpts: p.source.times, srcTime: p.source.times.length === 1 ? p.source.times[0].time : "",
      resId: "",
      toDateOpts: p.target?.dates || [], toDate: p.target && p.target.dates.length === 1 ? p.target.dates[0].date : "",
      toTimeOpts: p.target?.times || [], toTime: p.target && p.target.times.length === 1 ? p.target.times[0].time : "",
      pastOk: false,
      keepTime: p.targetTimeFromSource,
    };
    setMsg(null);
    setDraft(autoResolve(d));
  };

  // 날짜·시간 후보가 여럿이어도, 그 회원의 실제 예약이 딱 하나에만 있으면 그걸로 정한다(추측이 아니라 예약 기록으로 확인).
  const autoResolve = (d: Draft): Draft => {
    if (!d.customerId || d.resId) return withKeptTime(d);
    const dates = d.srcDate ? [d.srcDate] : d.srcDateOpts.map((x) => x.date);
    const times = d.srcTime ? [d.srcTime] : d.srcTimeOpts.map((x) => x.time);
    if (dates.length === 0 && times.length === 0) return d;
    // 날짜를 안 말했으면 오늘 이후 예약에서만 찾는다
    const hits = matchReservations(reservations, [d.customerId], dates, times).filter((r) => dates.length > 0 || r.date >= kstNow().date);
    const live = hits.filter((r) => r.status !== "cancelled");
    const pick = live.length === 1 ? live[0] : live.length === 0 && hits.length === 1 ? hits[0] : null;
    return pick ? withKeptTime({ ...d, resId: pick.id, srcDate: pick.date, srcTime: hhmm(pick.time) }) : d;
  };
  const withKeptTime = (d: Draft): Draft => (d.keepTime && d.srcTime && !d.toTime ? { ...d, toTime: d.srcTime } : d);

  const view = useMemo(() => {
    if (!draft) return null;
    const now = kstNow();
    const custIds = draft.customerId ? [draft.customerId] : [];
    const dates = draft.srcDate ? [draft.srcDate] : draft.srcDateOpts.map((x) => x.date);
    const times = draft.srcTime ? [draft.srcTime] : draft.srcTimeOpts.map((x) => x.time);
    const matches = custIds.length && (dates.length || times.length)
      ? matchReservations(reservations, custIds, dates, times).filter((r) => dates.length > 0 || r.date >= now.date) : [];
    const live = matches.filter((r) => r.status !== "cancelled");
    const chosen = draft.resId ? reservations.find((r) => r.id === draft.resId) || null
      : live.length === 1 && draft.srcDate && draft.srcTime ? live[0] : null;
    const candidates = chosen ? [] : live.length > 1 ? live : custIds.length ? nearbyReservations(reservations, custIds, draft.srcDate || dates[0] || now.date) : [];
    const notFound = !chosen && custIds.length > 0 && live.length === 0 && (dates.length > 0 || times.length > 0);
    const block = chosen ? STATUS_BLOCK[chosen.status] || null : null;
    const dur = chosen?.duration || 50;
    const overlap = chosen && draft.action === "move" && draft.toDate && draft.toTime ? overlapCount(reservations, chosen.id, draft.toDate, draft.toTime, dur) : 0;
    const past = draft.action === "move" && draft.toDate && draft.toTime ? isPast(draft.toDate, draft.toTime, now) : false;
    const same = !!chosen && draft.action === "move" && chosen.date === draft.toDate && hhmm(chosen.time) === draft.toTime;
    const ready = !!chosen && !block && !draft.unsupported && (draft.action === "cancel" || (!!draft.toDate && !!draft.toTime && !same && (!past || draft.pastOk)));
    return { chosen, candidates, notFound, block, dur, overlap, past, same, ready };
  }, [draft, reservations]);

  const run = async () => {
    if (!draft || !view?.chosen || !view.ready || busy) return;
    const r = view.chosen;
    setBusy(true);
    try {
      if (draft.action === "move") {
        await onMove(r.id, draft.toDate as Ymd, draft.toTime);
        setDone({ kind: "move", resId: r.id, name: nameOf(r.customerId), before: { date: r.date, time: hhmm(r.time) }, after: { date: draft.toDate as Ymd, time: draft.toTime }, duration: view.dur });
      } else {
        await onCancel(r.id);
        setDone({ kind: "cancel", resId: r.id, name: nameOf(r.customerId), before: { date: r.date, time: hhmm(r.time) }, duration: view.dur });
      }
      setDraft(null);
      setText("");
    } finally { setBusy(false); }
  };

  // 실행 결과: 화면의 예약 목록이 실제로 바뀌었는지로 판단(실패하면 위쪽 알림에 이유가 뜬다)
  const result = useMemo(() => {
    if (!done) return null;
    const cur = reservations.find((r) => r.id === done.resId);
    if (done.kind === "move" && done.after) {
      const ok = !!cur && cur.date === done.after.date && hhmm(cur.time) === done.after.time;
      return ok
        ? { ok, text: `변경됐습니다. ${done.name} · ${shortDate(done.before.date)} ${done.before.time} → ${shortDate(done.after.date)} ${done.after.time}. 되돌리려면 아래 버튼(원래 시간 ${shortDate(done.before.date)} ${done.before.time})을 누르세요.` }
        : { ok, text: "변경되지 않았어요. 화면 아래 알림의 이유를 확인해주세요." };
    }
    const ok = !!cur && cur.status === "cancelled";
    return ok
      ? { ok, text: `취소됐습니다. ${done.name} · ${shortDate(done.before.date)} ${done.before.time} (취소 내역에 남았어요). 되돌리려면 같은 시간에 예약을 다시 잡아주세요.` }
      : { ok, text: "취소되지 않았어요. 화면 아래 알림의 이유를 확인해주세요." };
  }, [done, reservations]);

  const undo = () => {
    if (!done || done.kind !== "move" || !done.after) return;
    const cur = reservations.find((r) => r.id === done.resId);
    if (!cur) return;
    setDraft({
      text: "되돌리기", action: "move", unsupported: null, nameText: done.name,
      customerId: cur.customerId || "", customerOpts: [{ id: cur.customerId || "", name: done.name, exact: true }],
      srcDateOpts: [{ date: cur.date, label: "" }], srcDate: cur.date, srcTimeOpts: [{ time: hhmm(cur.time), label: "" }], srcTime: hhmm(cur.time),
      resId: cur.id,
      toDateOpts: [{ date: done.before.date, label: "" }], toDate: done.before.date, toTimeOpts: [{ time: done.before.time, label: "" }], toTime: done.before.time,
      pastOk: false, keepTime: false,
    });
    setDone(null);
  };

  const upd = (patch: Partial<Draft>) => setDraft((d) => (d ? autoResolve({ ...d, ...patch }) : d));

  return (
    <div className="scb">
      <form className="scb-row" onSubmit={(e) => { e.preventDefault(); startDraft(text); }}>
        <div className="scb-field-wrap">
          <input
            ref={inputRef}
            className="scb-input" type="text" value={text} onChange={(e) => setText(e.target.value)}
            placeholder="예: 내일 오후 3시 홍길동 님 예약 취소해줘" enterKeyHint="go" autoComplete="off" aria-label="스케줄 명령 입력"
          />
          {text && (
            <button type="button" className="scb-clear" onClick={clearText} aria-label="입력 모두 지우기" title="모두 지우기">
              <X size={14} strokeWidth={3} />
            </button>
          )}
        </div>
        <button type="submit" className="scb-go" disabled={!text.trim()}><Send size={16} /> 실행</button>
      </form>
      {msg && <div className="scb-msg warn">{msg}</div>}
      {result && (
        <div className={`scb-msg ${result.ok ? "ok" : "warn"}`}>
          {result.text}
          {result.ok && done?.kind === "move" && <button type="button" className="scb-undo" onClick={undo}>되돌리기</button>}
          <button type="button" className="scb-x" onClick={() => setDone(null)} aria-label="닫기"><X size={14} /></button>
        </div>
      )}

      {draft && view && (
        <div className="ptm-overlay" onClick={() => !busy && setDraft(null)}>
          <div className="ptm-sheet scb-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{draft.action === "move" ? "예약 변경 확인" : "예약 취소 확인"}</span>
              <button className="ptm-icon-btn" onClick={() => !busy && setDraft(null)} aria-label="닫기"><X size={16} /></button>
            </div>
            <div className="scb-said">“{draft.text}”</div>
            {draft.unsupported && <div className="scb-alert">{draft.unsupported}</div>}

            {/* 회원 */}
            <div className="scb-field">
              <div className="scb-label">회원</div>
              {draft.customerOpts.length === 0 ? (
                <div className="scb-alert">“{draft.nameText || "이름"}” 회원을 찾지 못했습니다. 이름을 정확히 입력해주세요.</div>
              ) : (
                <div className="scb-chips">
                  {draft.customerOpts.map((c) => (
                    <button key={c.id} type="button" className={draft.customerId === c.id ? "on" : ""} onClick={() => upd({ customerId: c.id, resId: "" })}>
                      {c.name}{!c.exact && <small> (비슷한 이름)</small>}
                    </button>
                  ))}
                </div>
              )}
              {draft.customerOpts.filter((c) => c.exact).length > 1 && !draft.customerId && <div className="scb-hint">같은 이름의 회원이 여러 명이에요. 한 명을 골라주세요.</div>}
              {draft.customerOpts.length > 0 && draft.customerOpts.every((c) => !c.exact) && !draft.customerId && <div className="scb-hint">“{draft.nameText}”과 정확히 같은 회원이 없어요. 맞는 회원을 골라주세요.</div>}
            </div>

            {/* 대상 예약 */}
            <div className="scb-field">
              <div className="scb-label">대상 예약</div>
              {draft.srcDateOpts.length > 1 && !draft.srcDate && (
                <div className="scb-chips">{draft.srcDateOpts.map((o) => <button key={o.date} type="button" onClick={() => upd({ srcDate: o.date, resId: "" })}>{o.label} {shortDate(o.date)}</button>)}</div>
              )}
              {draft.srcTimeOpts.length > 1 && !draft.srcTime && (
                <div className="scb-chips">{draft.srcTimeOpts.map((o) => <button key={o.time} type="button" onClick={() => upd({ srcTime: o.time, resId: "" })}>{o.time} <small>{o.label}</small></button>)}</div>
              )}
              {view.chosen ? (
                <div className="scb-res on">
                  {nameOf(view.chosen.customerId)} · {shortDate(view.chosen.date)} {hhmm(view.chosen.time)}–{endTime(hhmm(view.chosen.time), view.dur)} ({view.dur}분){view.chosen.seriesId ? " · 반복 예약 회차" : ""}
                  <button type="button" className="scb-link" onClick={() => upd({ resId: "", srcDate: "", srcTime: "" })}>다른 예약 고르기</button>
                </div>
              ) : (
                <>
                  {view.notFound && <div className="scb-alert">찾지 못했습니다. {draft.srcDate ? shortDate(draft.srcDate) : ""} {draft.srcTime} 에 이 회원 예약이 없어요.</div>}
                  {draft.customerId && draft.srcDateOpts.length === 0 && <div className="scb-hint">날짜가 없어요. 아래에서 예약을 골라주세요.</div>}
                  {draft.customerId && draft.srcTimeOpts.length === 0 && draft.srcDateOpts.length > 0 && <div className="scb-hint">시간이 없어요. 아래에서 예약을 골라주세요.</div>}
                  {view.candidates.length > 0 && (
                    <div className="scb-list">
                      <div className="scb-hint">{view.notFound ? "가까운 날짜 예약" : "예약 후보"} — 눌러서 고르세요</div>
                      {view.candidates.map((r) => (
                        <button key={r.id} type="button" className="scb-res" onClick={() => upd({ resId: r.id, srcDate: r.date, srcTime: hhmm(r.time) })}>
                          {shortDate(r.date)} {hhmm(r.time)} ({r.duration || 50}분){r.status !== "scheduled" ? ` · ${r.status === "done" ? "완료" : r.status === "noshow" ? "NO SHOW" : "취소됨"}` : ""}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
              {view.block && <div className="scb-alert">{view.block}</div>}
            </div>

            {/* 옮길 곳 */}
            {draft.action === "move" && (
              <div className="scb-field">
                <div className="scb-label">옮길 날짜·시간 <small>(수업 길이 {view.dur}분 그대로)</small></div>
                {draft.toDateOpts.length > 1 && (
                  <div className="scb-chips">{draft.toDateOpts.map((o) => <button key={o.date} type="button" className={draft.toDate === o.date ? "on" : ""} onClick={() => upd({ toDate: o.date, pastOk: false })}>{o.label} {shortDate(o.date)}</button>)}</div>
                )}
                {draft.toTimeOpts.length > 1 && (
                  <div className="scb-chips">{draft.toTimeOpts.map((o) => <button key={o.time} type="button" className={draft.toTime === o.time ? "on" : ""} onClick={() => upd({ toTime: o.time, pastOk: false })}>{o.time} <small>{o.label}</small></button>)}</div>
                )}
                {(draft.toDateOpts.length > 1 && !draft.toDate) && <div className="scb-hint">날짜가 애매해요. 위에서 골라주세요.</div>}
                {(draft.toTimeOpts.length > 1 && !draft.toTime) && <div className="scb-hint">오전인지 오후인지 골라주세요.</div>}
                <div className="scb-dt">
                  <input type="date" value={draft.toDate} onChange={(e) => upd({ toDate: e.target.value, pastOk: false })} aria-label="옮길 날짜" />
                  <input type="time" step={300} value={draft.toTime} onChange={(e) => upd({ toTime: e.target.value, pastOk: false })} aria-label="옮길 시간" />
                </div>
                {draft.toDateOpts.length === 0 && draft.toTimeOpts.length === 0 && !draft.toDate && !draft.toTime && (
                  <div className="scb-alert">문장에서 옮길 날짜·시간을 찾지 못했어요. “목요일 저녁 7시로”처럼 “…로”를 붙여 말하거나 아래 칸에서 골라주세요.</div>
                )}
                {view.same && <div className="scb-hint">지금 예약과 같은 시간이에요.</div>}
                {view.past && (
                  <label className="scb-alert scb-check"><input type="checkbox" checked={draft.pastOk} onChange={(e) => upd({ pastOk: e.target.checked })} /> 지나간 시간이에요. 그래도 옮길게요.</label>
                )}
              </div>
            )}

            {/* 요약 + 실행 */}
            {view.chosen && !view.block && (draft.action === "cancel" || (draft.toDate && draft.toTime)) && (
              <div className="scb-summary">
                {nameOf(view.chosen.customerId)} · {shortDate(view.chosen.date)} {hhmm(view.chosen.time)}
                {draft.action === "move" ? <> → {shortDate(draft.toDate as Ymd)} {draft.toTime} 변경 ({view.dur}분)</> : <> 예약 취소 ({view.dur}분)</>}
                {draft.action === "move" && view.overlap > 0 && <div className="scb-overlap">같은 시간대에 다른 예약 {view.overlap}건 있음 (막지 않아요)</div>}
                {view.chosen.seriesId && <div className="scb-note">반복 예약 중 이 한 회차만 {draft.action === "move" ? "바뀌어요" : "취소돼요"}. 나머지 회차는 그대로예요.</div>}
              </div>
            )}
            <button type="button" className="ptm-save-btn scb-run" disabled={!view.ready || busy} onClick={run}>
              {busy ? "처리 중…" : draft.action === "move" ? "실행 — 예약 변경" : "실행 — 예약 취소"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
