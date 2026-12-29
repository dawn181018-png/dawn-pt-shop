"use client";

// 고객 상세 > 판매내역 맨 위 "이용 패턴·재등록 제안" 카드(대표 전용, 조회·계산만 — 아무것도 저장하지 않는다).
// 접힌 상태: 월 평균 레슨 수 · 월 평균 금액 · 12개월 예상 금액 한 줄. 펼치면 요약·이용권별·월별 그래프·예측·비교·제안·유효기간 점검.
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  DAYS_PER_MONTH, MIN_LESSONS, MIN_SPAN_MONTHS, SMALL_SAMPLE, renewalPlan, simulatePrice,
  type Cohort, type Forecast, type MemberSummary, type PassRow,
} from "@/lib/usagePattern";

const won = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "-" : `${Math.round(n).toLocaleString("ko-KR")}원`);
const man = (n: number) => (n >= 10000 ? `${Math.round(n / 10000).toLocaleString("ko-KR")}만원` : won(n));
const r1 = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "-" : (Math.round(n * 10) / 10).toLocaleString("ko-KR"));
const dot = (s: string | null) => (s ? s.replace(/-/g, ".") : "-");
const digits = (s: string) => s.replace(/[^\d]/g, "");

type Props = {
  summary: MemberSummary;
  passes: PassRow[];
  bars: { key: string; label: string; count: number }[];
  forecasts: Forecast[];
  cohort: Cohort;
  pace: string | null;
  validDaysPerSession: number;
  refundInProgress: boolean;
};

export default function UsagePatternCard({ summary: s, passes, bars, forecasts, cohort, pace, validDaysPerSession, refundInProgress }: Props) {
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<"recent" | "all">("recent");
  const [mode, setMode] = useState<"unit" | "discount">("discount");
  const [unitIn, setUnitIn] = useState("");
  const [discIn, setDiscIn] = useState("");
  const recent = forecasts.find((f) => f.basis === "recent");
  const all = forecasts.find((f) => f.basis === "all");
  const chosen = basis === "recent" ? recent : all;
  const avgUnit = s.avgUnit ?? 0;
  const lo = forecasts.length ? Math.min(...forecasts.map((f) => f.amount12)) : null;
  const hi = forecasts.length ? Math.max(...forecasts.map((f) => f.amount12)) : null;
  const months = Math.max(1, s.spanDays / DAYS_PER_MONTH);

  return (
    <div className="up-card">
      <button className="up-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="up-head-title">이용 패턴·재등록 제안 {refundInProgress && <span className="up-flag">환불/변경 진행 중인 이용권 있음</span>}</div>
        <div className="up-head-nums">
          <span><b>{s.insufficient ? r1(s.usedCount / months) : r1(s.monthlyLessons)}</b>회/월</span>
          <span><b>{man(s.insufficient ? s.lessonAmount / months : s.monthlyAmount ?? 0)}</b>/월</span>
          <span>12개월 예상 <b>{lo !== null && hi !== null ? (man(lo) === man(hi) ? man(lo) : `${man(lo)}~${man(hi)}`) : "데이터 부족"}</b></span>
        </div>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open && (
        <div className="up-body">
          {/* 1) 이용 요약 */}
          <div className="up-sec">
            <div className="up-sec-title">이용 요약</div>
            <div className="up-stats">
              <div><b>{r1(s.spanMonths)}</b><span>이용 기간(개월)</span></div>
              <div><b>{s.usedCount}</b><span>사용 횟수{s.manualCount > 0 ? ` (기록 ${s.doneCount} + 직접 입력 ${s.manualCount})` : ""}</span></div>
              <div><b>{won(s.totalPaid)}</b><span>총 결제금액</span></div>
              <div><b>{won(s.avgUnit)}</b><span>평균 1회 단가</span></div>
            </div>
            <div className="up-rows">
              <div className="up-row"><span>월 평균 레슨 · 금액 (전체 기간)</span><b>{r1(s.monthlyLessons)}회 · {won(s.monthlyAmount)}</b></div>
              <div className="up-row"><span>월 평균 레슨 · 금액 (최근 3개월)</span><b>{r1(s.monthlyLessonsRecent)}회 · {won(s.monthlyAmountRecent)}</b></div>
              {s.monthlyLessonsActive !== null && <div className="up-row sub"><span>참고: 레슨 없던 달 빼면</span><span>{r1(s.monthlyLessonsActive)}회/월 (레슨 있던 달 {s.activeMonths}개월)</span></div>}
              {s.manualCount > 0 && <div className="up-row sub"><span>직접 입력한 사용분(예전 계약 등)</span><span>{s.manualCount}회 · {won(s.manualAmount)}</span></div>}
            </div>
            <div className="up-note">
              기간 {dot(s.start)}({s.startBasis === "lesson" ? "첫 완료 레슨" : s.startBasis === "pass" ? "직접 입력한 이용권 시작일" : s.startBasis === "payment" ? "첫 결제" : "-"}) ~ {dot(s.end)}({s.endBasis === "today" ? "오늘, 남은 이용권 있음" : s.endBasis === "lastLesson" ? "마지막 레슨, 이용권 소진" : "-"}) · 쉰 기간 포함 · 최근 3개월 = 오늘부터 90일
              <br />사용 횟수 = 이용권에 적힌 사용 횟수(예약 기록 + 직접 입력, 양도로 넘긴 횟수 제외) · 1회 = 판매가 ÷ 총 횟수(서비스 포함) · 노쇼 {s.noshowCount}회는 제외 · 결제금액은 미수금 제외
              <br />예약 기록 완료 {s.doneCount}회 · {won(s.recordedAmount)}은 통계분석 &ldquo;세션 매출&rdquo;과 같은 숫자예요. 직접 입력분은 날짜가 없어 월별 그래프·최근 3개월에는 안 들어가요.
            </div>
          </div>

          {/* 2) 이용권별 */}
          <div className="up-sec">
            <div className="up-sec-title">이용권별 (최신순)</div>
            {passes.length === 0 ? <div className="up-note">이용권이 없어요</div> : passes.map((p) => (
              <div key={p.id} className="up-pass">
                <div className="up-pass-top"><b>{p.name}</b>{p.isTransfer && <span className="up-tag">양도받음</span>}<span className="up-muted">{dot(p.purchaseDate)} 구매</span></div>
                <div className="up-pass-line">
                  {p.type === "session" ? `${p.totalSessions}회` : "기간권"} · {won(p.received)} · 1회 {won(p.unit)} · 사용 {p.doneCount + p.manualCount}회{p.manualCount > 0 ? ` (기록 ${p.doneCount} + 직접 입력 ${p.manualCount})` : ""}
                </div>
                <div className="up-pass-line up-muted">
                  {p.firstUse ? `기록 ${dot(p.firstUse)}~${dot(p.lastUse)}${p.monthlyAvg !== null ? ` · 월 평균 ${r1(p.monthlyAvg)}회` : ""} · 시작한 달 ${p.firstMonthCount}회` : p.manualCount > 0 ? "예약 기록 없음(직접 입력)" : "아직 사용 안 함"}
                </div>
              </div>
            ))}
          </div>

          {/* 3) 월별 그래프 */}
          <div className="up-sec">
            <div className="up-sec-title">최근 12개월 완료 레슨 수</div>
            <div className="up-chart">
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={bars} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                  <XAxis dataKey="label" stroke="#8a94a6" fontSize={10} tickLine={false} axisLine={false} interval={0} />
                  <YAxis stroke="#8a94a6" fontSize={10} allowDecimals={false} tickLine={false} axisLine={false} width={40} />
                  <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} contentStyle={{ background: "#ffffff", border: "1px solid #dde3ee", borderRadius: 8, color: "#1f2937", fontSize: 12 }}
                    formatter={(v) => [`${v}회`, "완료 레슨"]} labelFormatter={(_l, p) => (p?.[0]?.payload?.key ? String(p[0].payload.key).replace("-", "년 ") + "월" : "")} />
                  <Bar dataKey="count" fill="#1aa35a" radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {s.insufficient ? (
            <div className="up-warn">
              데이터가 부족해 예측이 불안정합니다 (이용 {r1(s.spanMonths)}개월 · 사용 {s.usedCount}회 — 예측은 {MIN_SPAN_MONTHS}개월 이상, {MIN_LESSONS}회 이상부터 보여드려요). 지금까지의 실제 이용량만 참고하세요.
            </div>
          ) : (
            <>
              {/* 4) 1년 예측 */}
              <div className="up-sec">
                <div className="up-sec-title">1년 예측 (범위)</div>
                <div className="up-rows">
                  {recent && <div className="up-row"><span>최근 3개월 속도</span><b>{recent.lessons12}회 · {won(recent.amount12)}</b></div>}
                  {all && <div className="up-row"><span>전체 기간 속도</span><b>{all.lessons12}회 · {won(all.amount12)}</b></div>}
                </div>
                <div className="up-note">계산: 월 평균 레슨 수 × 12 × 평균 1회 단가({won(s.avgUnit)}) — 최근 {r1(recent?.monthlyLessons)}회/월, 전체 {r1(all?.monthlyLessons)}회/월</div>
              </div>

              {/* 5) 비교 */}
              <div className="up-sec">
                <div className="up-sec-title">1년 이상 이용한 회원들과 비교 <span className="up-muted">({cohort.count}명)</span></div>
                {cohort.small && <div className="up-warn">표본이 적어 참고만 하세요 (비교 회원 {cohort.count}명, {SMALL_SAMPLE}명 미만)</div>}
                {cohort.count > 0 && (
                  <div className="up-rows">
                    <div className="up-row"><span>이 회원 월 평균</span><b>{r1(s.monthlyLessons)}회 · {won(s.monthlyAmount)}</b></div>
                    <div className="up-row"><span>1년 이상 회원 월 평균</span><b>{r1(cohort.avgMonthlyLessons)}회 · {won(cohort.avgMonthlyAmount)}</b></div>
                    <div className="up-row sub"><span>1년으로 치면</span><span>{r1((cohort.avgMonthlyLessons ?? 0) * 12)}회 · {won((cohort.avgMonthlyAmount ?? 0) * 12)}</span></div>
                  </div>
                )}
                {pace && <div className="up-pace">{pace}</div>}
                <div className="up-note">비교 회원 = 이용 기간이 1년 이상인 다른 회원(이 회원 제외, 직접 입력한 사용분 포함). 각자의 월 평균을 평균 냈어요. 다른 회원 이름은 보이지 않아요.</div>
              </div>

              {/* 6) 재등록 제안 + 7) 유효기간 점검 */}
              <div className="up-sec">
                <div className="up-sec-title">재등록 제안</div>
                <div className="up-toggle">
                  <button className={basis === "recent" ? "active" : ""} onClick={() => setBasis("recent")}>최근 3개월 기준 {r1(recent?.monthlyLessons)}회/월</button>
                  <button className={basis === "all" ? "active" : ""} onClick={() => setBasis("all")}>전체 기간 기준 {r1(all?.monthlyLessons)}회/월</button>
                </div>
                <div className="up-sim-in">
                  <div className="up-toggle small">
                    <button className={mode === "discount" ? "active" : ""} onClick={() => setMode("discount")}>할인율(%)</button>
                    <button className={mode === "unit" ? "active" : ""} onClick={() => setMode("unit")}>회당 단가</button>
                  </div>
                  {mode === "discount"
                    ? <input className="up-in" inputMode="decimal" placeholder="예: 10" value={discIn} onChange={(e) => setDiscIn(e.target.value.replace(/[^\d.]/g, ""))} />
                    : <input className="up-in" inputMode="numeric" placeholder="예: 45,000" value={unitIn ? Number(unitIn).toLocaleString("ko-KR") : ""} onChange={(e) => setUnitIn(digits(e.target.value))} />}
                  <span className="up-muted">저장되지 않는 계산용이에요</span>
                </div>
                {chosen && ([6, 12] as const).map((m) => {
                  const plan = renewalPlan(chosen.monthlyLessons, m, validDaysPerSession);
                  const sim = simulatePrice({ sessions: plan.sessions, months: m, avgUnit, unitInput: mode === "unit" && unitIn ? Number(unitIn) : null, discountPct: mode === "discount" && discIn ? Number(discIn) : null });
                  const changed = (mode === "unit" && !!unitIn) || (mode === "discount" && !!discIn);
                  return (
                    <div key={m} className="up-plan">
                      <div className="up-plan-head"><b>{m}개월</b><span>추천 {plan.sessions}회</span></div>
                      <div className="up-row"><span>현재 평균 단가({won(avgUnit)})로</span><b>{won(sim.base)} · 월 {won(sim.baseMonthly)}</b></div>
                      {changed && <div className="up-row"><span>입력한 조건(1회 {won(sim.unit)})으로</span><b>{won(sim.total)} · 월 {won(sim.monthly)}</b></div>}
                      {changed && sim.saving !== 0 && <div className="up-row sub"><span>현재 단가 대비</span><span>{sim.saving > 0 ? `${won(sim.saving)} 할인` : `${won(-sim.saving)} 더 받음`}</span></div>}
                      <div className={`up-valid${plan.expiryRisk ? " risk" : ""}`}>
                        유효기간 {plan.validityDays}일({plan.sessions}회 × {validDaysPerSession}일) · 예상 소진 {plan.burnDays ?? "-"}일({plan.sessions}회 ÷ 월 {r1(chosen.monthlyLessons)}회)
                        {plan.expiryRisk && <b> — 만료 위험: 유효기간이 소진 예상보다 {(plan.burnDays ?? 0) - plan.validityDays}일 짧아요</b>}
                      </div>
                    </div>
                  );
                })}
                <div className="up-note">추천 횟수 = 월 평균 레슨 수 × 개월 수(반올림). 유효기간 = 계약서 1조 &ldquo;1회당 {validDaysPerSession}일&rdquo;. 예측은 지금까지의 속도가 그대로 간다고 가정한 참고 숫자예요.</div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
