// 디자인 시안 생성기 — 앱 코드와 완전히 분리된 보기 전용 페이지(가짜 데이터, 기능 없음, 로그인·DB 연결 없음).
// 사용: node design-preview/build.mjs            → design-preview/a.html, b.html, c.html, index.html
//       node design-preview/build.mjs --embed DIR → 글꼴을 같은 폴더(fonts/)에서 읽는 버전(미리보기 페이지·이미지용)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { THEMES } from "./themes.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const embedIdx = process.argv.indexOf("--embed");
const outDir = embedIdx > 0 ? process.argv[embedIdx + 1] : here;
const fontCss = embedIdx > 0
  ? `@font-face{font-family:"Pretendard";src:url("fonts/PretendardVariable.woff2") format("woff2-variations");font-weight:45 920;font-display:swap;}`
  : `@import url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css");`;

// ---------- 가짜 데이터 ----------
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const sig = (seed, w = 120, h = 34) => {
  let d = `M4 ${h * 0.6}`; let x = 4;
  for (let i = 0; i < 9; i++) { x += w / 11; const y = h * (0.25 + ((Math.sin(seed * 3.1 + i * 1.7) + 1) / 2) * 0.55); d += ` Q ${x - w / 22} ${h - y} ${x} ${y}`; }
  return `<svg viewBox="0 0 ${w} ${h}" class="sig" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
};
const ico = {
  cal: `<svg viewBox="0 0 24 24" class="i"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>`,
  users: `<svg viewBox="0 0 24 24" class="i"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" class="i"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.4"/></svg>`,
  won: `<svg viewBox="0 0 24 24" class="i"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9l2 6 3-6 3 6 2-6M6 12h12"/></svg>`,
  chart: `<svg viewBox="0 0 24 24" class="i"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>`,
  bag: `<svg viewBox="0 0 24 24" class="i"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  left: `<svg viewBox="0 0 24 24" class="i"><path d="M15 5l-7 7 7 7"/></svg>`,
  right: `<svg viewBox="0 0 24 24" class="i"><path d="M9 5l7 7-7 7"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" class="i"><path d="M12 5v14M5 12h14"/></svg>`,
  x: `<svg viewBox="0 0 24 24" class="i"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  check: `<svg viewBox="0 0 24 24" class="i"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  sync: `<svg viewBox="0 0 24 24" class="i"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>`,
  note: `<svg viewBox="0 0 24 24" class="i"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h4"/></svg>`,
  search: `<svg viewBox="0 0 24 24" class="i"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" class="i"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>`,
};
const tabsList = [["cal", "스케줄"], ["users", "고객관리"], ["tag", "이용권 관리"], ["won", "회계관리"], ["chart", "통계분석"], ["bag", "상품판매"]];
const tabs = (active, compact = false) => `<nav class="tabs${compact ? " compact" : ""}">${tabsList.map(([i, t]) => `<span class="tab${t === active ? " on" : ""}">${ico[i]}${t}</span>`).join("")}</nav>`;
const chips = `<div class="chips"><span class="chip on">전체</span><span class="chip"><i class="dot owner"></i>대표</span><span class="chip"><i class="dot t0"></i>강사A</span><span class="chip"><i class="dot t1"></i>강사B</span></div>`;
const appTop = (active) => `
  <header class="apptop">
    <div class="brand"><b>DAWN</b> FITNESS <span>삼성점 · 회원 관리</span></div>
    <span class="sync">${ico.sync}14:02 갱신</span>
    <span class="grow"></span>
    <span class="btn ghost sm">백업 받기</span><span class="btn ghost sm">로그아웃</span>
  </header>
  ${tabs(active)}`;

// 하루 시간표 카드(휴대폰) — 1시간 = 60px, 50분 수업 = 48px(지금 앱과 같은 크기)
const lessons = [
  { t: "09:00", e: "09:50", n: "회원A", p: "PT 30회 이용권", s: "done", sign: true, rem: "12/30 · 잔여 18" },
  { t: "10:00", e: "10:50", n: "회원B", p: "PT 50회 이용권", s: "noshow", rem: "31/50 · 잔여 19" },
  { t: "11:00", e: "11:50", n: "회원C", p: "PT 20회 이용권", s: "live", rem: "8/20 · 잔여 12", dlg: "강사A", tc: "t0" },
  { t: "13:00", e: "13:50", n: "회원D", p: "체험 PT", s: "new", rem: "1/1" },
  { t: "14:00", e: "14:50", n: "회원E", p: "PT 30회 이용권", s: "sched", rem: "5/30 · 잔여 25", dlg: "강사B", tc: "t1" },
  { t: "16:00", e: "16:50", n: "회원F", p: "PT 10회 이용권", s: "sched", rem: "9/10 · 잔여 1" },
];
const statusTag = (s) => s === "done" ? `<span class="st done">${ico.check}완료 · 서명</span>` : s === "noshow" ? `<span class="st noshow">NO SHOW</span>` : s === "live" ? `<span class="st live">진행 중</span>` : s === "new" ? `<span class="st new">NEW</span>` : `<span class="st sched">예약</span>`;
const tlCard = (l, top) => `<div class="tl ${l.s}${l.tc ? " dl " + l.tc : ""}" style="top:${top}px">
  <div class="tl1"><b>${l.n}</b>${l.dlg ? `<span class="dtag ${l.tc}">${l.dlg}</span>` : ""}<span class="tm">${l.t}–${l.e}</span></div>
  <div class="tl2">${statusTag(l.s)}<span class="pn">${l.p}</span><span class="rm">${l.rem}</span></div></div>`;

// ---------- 화면 1: 스케줄 ----------
const monthCells = () => {
  const out = []; const lead = 2; // 2026-12-01 = 화요일
  for (let i = 0; i < lead; i++) out.push(`<span class="mc empty"></span>`);
  for (let d = 1; d <= 31; d++) {
    const dow = (lead + d - 1) % 7; const n = (d * 7) % 5;
    out.push(`<span class="mc${d === 8 ? " today" : ""}${dow === 0 ? " sun" : dow === 6 ? " sat" : ""}"><b>${d}</b><i class="bar n${d % 6 === 0 ? 0 : n}"></i></span>`);
  }
  while (out.length % 7) out.push(`<span class="mc empty"></span>`);
  return out.join("");
};
const mobileSchedule = () => `
<div class="phone"><div class="screen sched-m">
  <div class="mtop"><div><div class="eyebrow">DAWN FITNESS</div><div class="mtitle">회원 관리 <span class="sync">${ico.sync}14:02</span></div></div><span class="btn ghost xs">로그아웃</span></div>
  ${tabs("스케줄", true)}
  ${chips}
  <section class="card cal">
    <div class="calhead"><div class="ym"><span>2026년</span> 12월</div><div class="navs"><span class="btn icon">${ico.left}</span><span class="btn ghost sm">오늘</span><span class="btn icon">${ico.right}</span><span class="btn icon primary">${ico.plus}</span></div></div>
    <div class="wk">${WD.map((w) => `<span>${w}</span>`).join("")}</div>
    <div class="mgrid">${monthCells()}</div>
    <div class="dayhead">12월 8일 화요일 <span>수업 6</span></div>
    <div class="tlwrap">
      ${[9, 10, 11, 12, 13, 14, 15, 16].map((h, i) => `<div class="hr" style="top:${i * 60}px"><span>${h}시</span></div>`).join("")}
      <div class="now" style="top:${2 * 60 + 25}px;left:36px"><span>11:25</span></div>
      ${lessons.map((l) => tlCard(l, (parseInt(l.t) - 9) * 60 + 1)).join("")}
    </div>
  </section>
</div></div>`;
const weekDays = [7, 8, 9, 10, 11, 12, 13];
const pcSchedule = () => `
<div class="pc"><div class="screen">
  ${appTop("스케줄")}
  <div class="toolbar"><span class="btn icon">${ico.left}</span><span class="btn ghost sm">오늘</span><span class="btn icon">${ico.right}</span><b class="wlabel">2026년 12월 7일 – 13일</b><span class="grow"></span>${chips}<span class="btn primary">${ico.plus}예약 추가</span></div>
  <div class="kpis">
    <div class="kpi"><span>오늘 수업</span><b>6</b><em>완료 1 · 예정 4</em></div>
    <div class="kpi"><span>이번 주</span><b>38</b><em>지난주보다 +4</em></div>
    <div class="kpi warn"><span>처리 전</span><b>2</b><em>완료/노쇼 처리 필요</em></div>
    <div class="kpi"><span>잔여 3회 이하</span><b>5명</b><em>재등록 안내</em></div>
  </div>
  <section class="card week">
    <div class="wh"><span></span>${weekDays.map((d, i) => `<span class="${d === 8 ? "today" : ""}">${WD[(i + 1) % 7]} <b>${d}</b></span>`).join("")}</div>
    <div class="wbody">
      <div class="hcol">${[9, 10, 11, 12, 13, 14, 15, 16].map((h) => `<span>${h}:00</span>`).join("")}</div>
      ${weekDays.map((d, di) => `<div class="dcol${d === 8 ? " today" : ""}">${(d === 8 ? lessons : lessons.slice(0, 3 + (di % 3)).map((l, k) => ({ ...l, s: d < 8 ? (k === 1 ? "noshow" : "done") : "sched", n: `회원${String.fromCharCode(71 + ((di + k) % 6))}` })))
        .map((l) => `<div class="wb ${l.s}${l.tc ? " dl " + l.tc : ""}" style="top:${(parseInt(l.t) - 9) * 52 + 1}px"><b>${l.n}</b><span>${l.t} · ${l.p.replace(" 이용권", "")}</span><span class="rm">${l.rem}</span></div>`).join("")}
        ${d === 8 ? `<div class="now" style="top:${2 * 52 + 22}px"></div>` : ""}</div>`).join("")}
    </div>
  </section>
</div></div>`;

// ---------- 화면 2: 고객 상세(이용권 탭) ----------
const ticket = (name, used, total, state, date) => `
  <div class="ticket${state === "끝" ? " ended" : ""}">
    <div class="tk1"><b>${name}</b>${state === "끝" ? `<span class="badge gray">사용완료</span>` : `<span class="badge ok">사용 중</span>`}<span class="grow"></span><span class="muted">${date} 등록</span></div>
    <div class="tk2"><div class="prog"><i style="width:${(used / total) * 100}%"></i></div><span class="num"><b>${total - used}</b> / ${total}회 남음</span></div>
    <div class="tk3"><span>사용 ${used}회</span><span>결제 완료</span><span class="link">서명 시트</span><span class="link">예약 내역</span></div>
  </div>`;
const custBody = () => `
  <nav class="dtabs"><span>홈</span><span class="on">이용권</span><span>판매내역</span><span>운동일지</span><span>서명</span></nav>
  <div class="sumrow"><div><span>남은 횟수</span><b>18회</b></div><div><span>이번 달 출석</span><b>7회</b></div><div><span>최근 방문</span><b>12/05</b></div></div>
  ${ticket("PT 30회 이용권", 12, 30, "중", "2026.10.02")}
  ${ticket("PT 10회 이용권", 10, 10, "끝", "2026.07.15")}
  ${ticket("PT 20회 이용권", 20, 20, "끝", "2026.03.03")}
  <span class="btn outline wide">${ico.plus}상품(이용권) 추가</span>`;
const pcCustomer = () => `
<div class="pc"><div class="screen dim">
  ${appTop("고객관리")}
  <div class="modal wide">
    <aside class="caside"><div class="avatar">A</div><div class="cname">회원A <span class="badge">여</span></div><div class="muted">010-0000-0000</div>
      <dl><dt>첫 등록</dt><dd>2026.03.03</dd><dt>담당</dt><dd>대표</dd><dt>생일</dt><dd>01.01</dd></dl>
      <span class="btn outline wide">문자 보내기</span><span class="btn outline wide">보관</span></aside>
    <div class="cmain"><div class="mhead"><b>회원A · 010-0000-0000</b><span class="btn icon close">${ico.x}</span></div>${custBody()}</div>
  </div>
</div></div>`;
const mobileCustomer = () => `
<div class="phone"><div class="screen dim">
  <div class="sheet"><div class="grip"></div><div class="mhead"><b>회원A · 010-0000-0000</b><span class="btn icon close">${ico.x}</span></div>${custBody()}</div>
</div></div>`;

// ---------- 화면 3: 상품판매 3단계 ----------
const stepper = (on) => `<div class="stepper">${["고객", "상품 · 결제", "계약서 · 서명"].map((s, i) => `<span class="step${i + 1 === on ? " on" : i + 1 < on ? " ok" : ""}"><i>${i + 1 < on ? "✓" : i + 1}</i>${s}</span>`).join(`<span class="sline"></span>`)}</div>`;
const saleStep2 = () => `
  ${stepper(2)}
  <div class="fixed">회원A님 · 이용권 판매</div>
  <div class="label">상품 선택</div>
  <div class="pgrid"><div class="pcard on"><b>PT 30회</b><span>3,000,000원</span></div><div class="pcard"><b>PT 20회</b><span>2,000,000원</span></div><div class="pcard"><b>PT 10회</b><span>1,100,000원</span></div></div>
  <div class="row2"><label class="field"><span>판매가</span><i class="inp">3,000,000</i></label><label class="field"><span>결제(입금) 금액</span><i class="inp">3,000,000</i></label></div>
  <div class="label">결제 수단</div><div class="seg"><span class="on">카드</span><span>현금</span><span>계좌이체</span></div>
  <div class="note ok">${ico.check}전액 결제 · 미수금 없음</div>
  <div class="actions"><span class="btn ghost">이전</span><span class="btn primary grow">다음 · 계약서 확인</span></div>`;
const saleStep3 = () => `
  ${stepper(3)}
  <div class="contract"><b>PT 이용 계약서 (요약)</b><p>1. 이용권은 등록일부터 사용할 수 있어요.</p><p>2. 예약 변경은 하루 전까지 가능해요.</p><p>3. 노쇼는 1회 사용으로 계산돼요.</p></div>
  <label class="agree"><i class="cbx on">${ico.check}</i>계약 내용을 확인했고 동의해요</label>
  <div class="label">회원 서명</div><div class="sigpad">${sig(3, 220, 60)}<span>이 칸에 서명해 주세요</span></div>
  <div class="actions"><span class="btn ghost">지우기</span><span class="btn primary grow">서명 완료 · 등록</span></div>`;
const pcSale = () => `
<div class="pc"><div class="screen">
  ${appTop("상품판매")}
  <div class="salewrap">
    <section class="card sale">${saleStep2()}</section>
    <aside class="card summary"><div class="label">판매 요약</div><dl><dt>고객</dt><dd>회원A</dd><dt>상품</dt><dd>PT 30회</dd><dt>판매가</dt><dd>3,000,000원</dd><dt>결제</dt><dd>3,000,000원</dd><dt>미수금</dt><dd>0원</dd></dl>
      <div class="label" style="margin-top:14px">다음 단계 미리보기</div><div class="mini">${saleStep3()}</div></aside>
  </div>
</div></div>`;
const mobileSale = () => `
<div class="phone"><div class="screen"><div class="mtop"><div class="mtitle">상품판매</div></div><section class="card sale">${saleStep3()}</section></div></div>`;

// ---------- 화면 4: 회계·통계 숫자 카드 ----------
const money = [["이번 달 등록 매출", "12,340,000원", "신규 4건 · 재등록 6건", "up"], ["세션 매출(완료 기준)", "9,870,000원", "완료 142회 · 노쇼 6회", ""], ["미수금", "1,200,000원", "2건 · 받을 돈", "warn"], ["지난달 대비", "▲ 8.4%", "등록 매출 기준", "up"]];
const statsBody = (mobile) => `
  <div class="mhead2"><b>2026년 12월</b><span class="seg sm"><span class="on">회계</span><span>통계</span><span>단가</span></span></div>
  <div class="mgrid4${mobile ? " m" : ""}">${money.map(([l, v, s, k]) => `<div class="kpi big ${k}"><span>${l}</span><b>${v}</b><em>${s}</em></div>`).join("")}</div>
  <section class="card chart"><div class="label">월별 등록 매출</div><div class="bars">${[38, 52, 44, 61, 57, 72, 66, 80, 69, 74, 88, 92].map((h, i) => `<span style="height:${h}%" class="${i === 11 ? "on" : ""}"><i>${i + 1}월</i></span>`).join("")}</div></section>
  <section class="card list"><div class="label">최근 결제</div>${["회원A · PT 30회 · 카드", "회원B · PT 20회 · 계좌이체", "회원C · 미수금 결제 · 현금"].map((t, i) => `<div class="lrow"><span>${t}</span><span class="grow"></span><b>${["3,000,000", "2,000,000", "600,000"][i]}원</b></div>`).join("")}</section>`;
const pcStats = () => `<div class="pc"><div class="screen">${appTop("회계관리")}<div class="pad">${statsBody(false)}</div></div></div>`;
const mobileStats = () => `<div class="phone"><div class="screen"><div class="mtop"><div class="mtitle">회계 · 통계</div></div>${statsBody(true)}</div></div>`;

// ---------- 화면 5: 서명 시트 ----------
const sheetRows = (from, n) => Array.from({ length: n }, (_, k) => {
  const i = from + k; const st = i === 4 ? "noshow" : i > 14 ? "plan" : i > 17 ? "" : "done";
  return `<div class="srow ${st}"><span class="no">${i}</span><span class="dt">${i <= 17 ? `26.${9 + Math.floor(i / 8)}.${(i * 3) % 28 + 1}` : ""}<small>${i <= 17 ? "10:00" : ""}</small></span><span class="sg">${st === "noshow" ? `<em class="ns">NO SHOW</em>` : st === "plan" ? `<em class="pl">예정</em>` : st === "done" ? sig(i) : ""}</span></div>`;
}).join("");
const sheetPage = () => `
  <div class="a4"><div class="a4h"><div class="eyebrow">DAWN FITNESS · 레슨 서명 시트</div><div class="a4t"><b>회원A</b> 님 · PT 20회 이용권</div>
  <div class="a4s"><span>사용 <b class="pri">14</b>회</span><span>남은 <b>6</b>회</span><span>총 <b>20</b>회</span></div><div class="muted">첫 수업 2026.09.01 ~ 최근 수업 2026.12.05</div></div>
  <div class="a4c"><div>${sheetRows(1, 10)}</div><div>${sheetRows(11, 10)}</div></div></div>`;
const pcSheet = () => `<div class="pc"><div class="screen dim">${appTop("고객관리")}<div class="modal sheetm"><div class="mhead"><b>서명 시트</b><span class="grow"></span><span class="btn ghost sm">이미지로 저장</span><span class="btn ghost sm">인쇄 · PDF</span><span class="btn icon close">${ico.x}</span></div>${sheetPage()}</div></div></div>`;
const mobileSheet = () => `<div class="phone"><div class="screen dim"><div class="sheet"><div class="grip"></div><div class="mhead"><b>서명 시트</b><span class="btn icon close">${ico.x}</span></div><div class="a4scale">${sheetPage()}</div><div class="actions"><span class="btn ghost grow">이미지로 저장</span><span class="btn ghost grow">공유</span></div></div></div></div>`;

// ---------- 화면 6: 로그인 ----------
const loginCard = () => `<div class="login"><div class="logo"><b>DAWN</b> FITNESS</div><div class="muted">삼성점 회원 관리</div>
  <label class="field"><span>이메일</span><i class="inp">trainer@example.com</i></label><label class="field"><span>비밀번호</span><i class="inp">••••••••</i></label>
  <span class="btn primary wide lg">${ico.lock}로그인</span><div class="muted small">비밀번호를 잊으셨나요?</div></div>`;
const pcLogin = () => `<div class="pc"><div class="screen center hero">${loginCard()}</div></div>`;
const mobileLogin = () => `<div class="phone"><div class="screen center hero">${loginCard()}</div></div>`;

const SCREENS = [
  ["schedule", "스케줄 (PC 주간표 · 휴대폰 월 달력 + 하루 시간표)", pcSchedule, mobileSchedule],
  ["customer", "고객 상세창 · 이용권 탭 (사용완료 표시)", pcCustomer, mobileCustomer],
  ["sale", "상품판매 3단계 (PC: 2단계 상품·결제 + 3단계 미리보기 / 휴대폰: 3단계 계약서·서명)", pcSale, mobileSale],
  ["stats", "회계관리 · 통계분석 숫자 카드", pcStats, mobileStats],
  ["sheet", "서명 시트", pcSheet, mobileSheet],
  ["login", "로그인", pcLogin, mobileLogin],
];

// ---------- 공통 스타일(모든 시안이 같은 구조, 값만 다름) ----------
const css = (t) => `
${fontCss}
:root{${Object.entries(t.c).map(([k, v]) => `--${k}:${v};`).join("")}--r-sm:${t.radius.sm}px;--r-md:${t.radius.md}px;--r-lg:${t.radius.lg}px;--sh-card:${t.shadow.card};--sh-pop:${t.shadow.pop};--card-bd:${t.cardBorder ? "1px solid var(--line)" : "1px solid transparent"};}
*{box-sizing:border-box}body{margin:0;background:#e9ebf0;color:#1d2433;font-family:Pretendard,"Pretendard Variable",-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;-webkit-font-smoothing:antialiased}
.doc{max-width:1400px;margin:0 auto;padding:28px 20px 60px}.doc h1{font-size:26px;margin:0 0 6px}.doc .lead{color:#556;margin:0 0 18px;line-height:1.6}
.doc h2{font-size:18px;margin:36px 0 12px}.frames{display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap}
.fwrap{display:flex;flex-direction:column;gap:6px}.fcap{font-size:12px;color:#667}.pcbox{width:min(100%,960px);aspect-ratio:1280/800;overflow:hidden;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.15)}
.pcbox>.pc{transform:scale(var(--k,.75));transform-origin:top left}
.pc,.phone{font-family:Pretendard,"Pretendard Variable",-apple-system,"Apple SD Gothic Neo",sans-serif;color:var(--ink);font-size:14px;letter-spacing:-0.01em}
.pc{width:1280px;height:800px;background:var(--bg);overflow:hidden}.phone{width:390px;height:844px;background:var(--bg);overflow:hidden;border-radius:34px;box-shadow:0 0 0 10px #111,0 18px 40px rgba(0,0,0,.25);margin:10px}
.screen{height:100%;display:flex;flex-direction:column;gap:12px;padding:18px 24px;position:relative;overflow:hidden}.phone .screen{padding:54px 12px 12px;gap:8px}
.screen.dim::after{content:"";position:absolute;inset:0;background:rgba(10,14,22,.45);z-index:5}
.screen.center{align-items:center;justify-content:center}.screen.hero{background:radial-gradient(1200px 600px at 20% 0%,var(--primaryWeak),transparent),var(--bg)}
.i{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}
.grow{flex:1}.muted{color:var(--inkDim);font-size:12.5px}.small{font-size:12px}.pri{color:var(--primaryText)}
.apptop{display:flex;align-items:center;gap:10px}.brand{font-size:15px;letter-spacing:.08em;color:var(--ink)}.brand b{color:var(--primaryText)}.brand span{letter-spacing:0;color:var(--inkDim);font-size:13px;margin-left:6px}
.sync{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--inkDim);border:1px solid var(--line);border-radius:999px;padding:2px 8px;background:var(--surface);font-weight:600}.sync .i{width:12px;height:12px}
.tabs{display:flex;gap:4px;background:var(--surface);border:var(--card-bd);box-shadow:var(--sh-card);border-radius:var(--r-md);padding:4px;width:fit-content;max-width:100%;overflow:hidden}
.tab{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:calc(var(--r-md) - 3px);color:var(--inkDim);font-weight:600;font-size:13.5px;white-space:nowrap}.tab.on{background:var(--primary);color:var(--primaryInk)}
.tabs.compact .tab{padding:7px 11px;font-size:13px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--inkDim);font-size:12.5px;font-weight:600}.chip.on{border-color:var(--primary);color:var(--primaryText);background:var(--primaryWeak)}
.dot{width:9px;height:9px;border-radius:50%;display:inline-block}.dot.owner{background:var(--surface);border:1.5px solid var(--inkFaint)}.dot.t0{background:var(--t0)}.dot.t1{background:var(--t1)}.dot.t2{background:var(--t2)}.dot.t3{background:var(--t3)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 16px;border-radius:var(--r-sm);font-weight:700;font-size:13.5px;border:1px solid transparent;white-space:nowrap}
.btn.primary{background:var(--primary);color:var(--primaryInk)}.btn.ghost{background:var(--surface);border-color:var(--line);color:var(--ink)}.btn.outline{border-color:var(--line);color:var(--primaryText);background:transparent}
.btn.sm{height:32px;padding:0 12px;font-size:12.5px}.btn.xs{height:28px;padding:0 10px;font-size:12px}.btn.lg{height:48px;font-size:15px}.btn.wide{width:100%}
.btn.icon{width:36px;height:36px;padding:0;background:var(--surface);border-color:var(--line);color:var(--ink)}.btn.icon.primary{background:var(--primary);color:var(--primaryInk);border-color:var(--primary)}.btn.close{width:44px;height:44px}
.card{background:var(--surface);border:var(--card-bd);border-radius:var(--r-lg);box-shadow:var(--sh-card)}
.toolbar{display:flex;align-items:center;gap:8px}.wlabel{font-size:17px;margin-left:6px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.kpi{background:var(--surface);border:var(--card-bd);box-shadow:var(--sh-card);border-radius:var(--r-md);padding:12px 14px;display:flex;flex-direction:column;gap:2px}
.kpi span{font-size:12px;color:var(--inkDim);font-weight:600}.kpi b{font-size:22px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.kpi em{font-style:normal;font-size:11.5px;color:var(--inkFaint)}
.kpi.warn b{color:var(--warning)}.kpi.up b{color:var(--ink)}.kpi.big b{font-size:26px}
.week{flex:1;display:flex;flex-direction:column;overflow:hidden}.wh{display:grid;grid-template-columns:56px repeat(7,1fr);border-bottom:1px solid var(--line)}.wh span{padding:10px 8px;font-size:12.5px;color:var(--inkDim);font-weight:600}.wh b{font-size:15px;color:var(--ink);margin-left:3px}.wh .today b{background:var(--primary);color:var(--primaryInk);border-radius:999px;padding:1px 7px}
.wbody{flex:1;display:grid;grid-template-columns:56px repeat(7,1fr);position:relative}.hcol{display:flex;flex-direction:column}.hcol span{height:52px;font-size:11px;color:var(--inkFaint);padding:2px 8px;border-top:1px solid var(--line)}
.dcol{position:relative;border-left:1px solid var(--line);background:repeating-linear-gradient(var(--surface) 0 51px,var(--line) 51px 52px)}.dcol.today{background:repeating-linear-gradient(color-mix(in srgb,var(--primaryWeak) 55%,var(--surface)) 0 51px,var(--line) 51px 52px)}
.wb{position:absolute;left:4px;right:4px;height:44px;border-radius:var(--r-sm);padding:4px 7px;display:flex;flex-direction:column;font-size:11px;line-height:1.3;background:var(--schedWeak);border-left:3px solid var(--lc);color:var(--ink);overflow:hidden;--lc:var(--sched)}
.wb b{font-size:12.5px}.wb span{color:var(--inkDim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wb .rm{position:absolute;right:6px;top:4px;font-weight:700;color:var(--inkDim)}
.wb.done,.tl.done{background:var(--doneWeak);--lc:var(--done)}.wb.noshow,.tl.noshow{background:var(--dangerWeak);--lc:var(--danger)}.wb.new,.tl.new{background:var(--successWeak);--lc:var(--success)}
.wb.dl.t0,.tl.dl.t0{--lc:var(--t0);background:color-mix(in srgb,var(--t0) 16%,var(--surface))}.wb.dl.t1,.tl.dl.t1{--lc:var(--t1);background:color-mix(in srgb,var(--t1) 16%,var(--surface))}
.wb.live,.tl.live{outline:2px solid var(--sched);outline-offset:-2px}
.now{position:absolute;left:0;right:0;height:0;border-top:2px solid var(--nowLine);z-index:3}.now::before{content:"";position:absolute;left:-4px;top:-5px;width:8px;height:8px;border-radius:50%;background:var(--nowLine)}.now span{position:absolute;left:-36px;top:-8px;font-size:10px;font-weight:700;color:var(--nowLine);background:var(--surface);padding-right:2px}
/* 휴대폰 스케줄 — 지금 앱과 같은 높이(날짜 줄 32px, 1시간 60px, 50분 카드 48px) */
.mtop{display:flex;justify-content:space-between;align-items:flex-start}.eyebrow{font-size:11px;letter-spacing:.16em;color:var(--primaryText);font-weight:700}.mtitle{font-size:21px;font-weight:800;display:flex;align-items:center;gap:8px}
.sched-m .cal{flex:1;display:flex;flex-direction:column;padding:6px 6px 4px;overflow:hidden}.calhead{display:flex;justify-content:space-between;align-items:center;padding:0 4px 4px}.ym{font-size:19px;font-weight:800}.ym span{font-size:12px;color:var(--primaryText);font-weight:700;margin-right:3px}
.navs{display:flex;gap:6px}.navs .btn.icon{width:34px;height:32px}.navs .btn.sm{height:32px}
.wk,.mgrid{display:grid;grid-template-columns:repeat(7,1fr)}.wk span{text-align:center;font-size:10px;color:var(--inkFaint);padding:1px 0 2px;border-top:1px solid var(--line)}
.mc{height:32px;display:flex;flex-direction:column;align-items:center;gap:2px;padding-top:2px;border-top:1px solid var(--line)}.mc b{width:22px;height:22px;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:13.5px;font-weight:600}
.mc.sun b{color:var(--danger)}.mc.sat b{color:var(--inkFaint)}.mc.today b{background:var(--primary);color:var(--primaryInk)}.mc .bar{height:3px;border-radius:2px;background:var(--primary);width:0}.mc .bar.n1{width:5px}.mc .bar.n2,.mc .bar.n3{width:42%}.mc .bar.n4{width:72%}
.dayhead{font-size:12px;font-weight:700;color:var(--inkDim);padding:4px 4px 3px;border-top:1px solid var(--line);display:flex;justify-content:space-between}.dayhead span{color:var(--inkFaint);font-weight:600}
.tlwrap{position:relative;flex:1;overflow:hidden;margin-top:6px}.hr{position:absolute;left:0;right:0;border-top:1px solid var(--line)}.hr span{position:absolute;left:0;top:-7px;font-size:10px;color:var(--inkFaint);background:var(--surface);padding-right:4px}
.tl{position:absolute;left:36px;right:2px;height:48px;border-radius:var(--r-sm);padding:4px 7px 4px 8px;border-left:4px solid var(--lc);background:var(--schedWeak);--lc:var(--sched);display:flex;flex-direction:column;gap:2px;overflow:hidden}
.tl1{display:flex;align-items:center;gap:5px;font-size:13px}.tl1 .tm{margin-left:auto;font-size:10.5px;color:var(--inkDim);font-weight:600}.tl2{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--inkDim);white-space:nowrap;overflow:hidden}.tl2 .pn{overflow:hidden;text-overflow:ellipsis}.tl2 .rm{margin-left:auto;font-weight:700}
.dtag{font-size:9.5px;font-weight:800;padding:1px 5px;border-radius:4px;color:#1b1b1b}.dtag.t0{background:var(--t0)}.dtag.t1{background:var(--t1)}
.st{display:inline-flex;align-items:center;gap:2px;font-weight:700;flex-shrink:0}.st .i{width:11px;height:11px}.st.done{color:var(--done)}.st.noshow{color:var(--danger)}.st.live{color:var(--primaryText)}.st.new{color:var(--newInk);background:var(--success);padding:0 4px;border-radius:4px;font-size:9.5px}.st.sched{color:var(--inkFaint)}
/* 모달·시트 */
.modal{position:absolute;z-index:6;background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--sh-pop);border:var(--card-bd)}.modal.wide{left:60px;right:60px;top:70px;bottom:30px;display:flex;overflow:hidden}
.caside{width:250px;background:var(--surface2);padding:22px 16px;display:flex;flex-direction:column;gap:8px;border-right:1px solid var(--line)}.avatar{width:48px;height:48px;border-radius:50%;background:var(--primary);color:var(--primaryInk);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:19px}
.cname{font-size:18px;font-weight:800;display:flex;align-items:center;gap:6px}.caside dl{display:grid;grid-template-columns:auto 1fr;margin:6px 0;border-top:1px solid var(--line)}.caside dt,.caside dd{margin:0;padding:8px 0;border-bottom:1px solid var(--line);font-size:12.5px}.caside dt{color:var(--inkDim)}.caside dd{text-align:right;font-weight:700}
.cmain{flex:1;padding:16px 24px;display:flex;flex-direction:column;gap:10px;overflow:hidden}.mhead{display:flex;align-items:center;gap:8px;justify-content:space-between}.mhead b{font-size:17px}
.dtabs{display:flex;gap:4px;background:var(--surface2);border-radius:var(--r-md);padding:4px}.dtabs span{flex:1;text-align:center;padding:8px 0;border-radius:calc(var(--r-md) - 3px);font-size:13px;font-weight:600;color:var(--inkDim)}.dtabs .on{background:var(--surface);color:var(--primaryText);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.sumrow{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.sumrow div{background:var(--surface2);border-radius:var(--r-md);padding:10px 12px;display:flex;flex-direction:column}.sumrow span{font-size:11.5px;color:var(--inkDim)}.sumrow b{font-size:18px}
.ticket{border:1px solid var(--line);border-radius:var(--r-md);padding:12px 14px;display:flex;flex-direction:column;gap:8px;background:var(--surface)}.ticket.ended{background:var(--surface2)}.ticket.ended b,.ticket.ended .num{color:var(--inkDim)}
.tk1,.tk2,.tk3{display:flex;align-items:center;gap:8px}.tk1 b{font-size:14.5px}.tk3{font-size:12px;color:var(--inkDim);gap:12px}.tk3 .link{color:var(--primaryText);font-weight:700}
.prog{flex:1;height:8px;border-radius:999px;background:var(--surface2);overflow:hidden;border:1px solid var(--line)}.prog i{display:block;height:100%;background:var(--primary);border-radius:999px}.ended .prog i{background:var(--inkFaint)}.num{font-size:12.5px;color:var(--inkDim)}.num b{color:var(--ink);font-size:15px}
.badge{font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:var(--primaryWeak);color:var(--primaryText)}.badge.ok{background:var(--successWeak);color:var(--success)}.badge.gray{background:var(--surface2);color:var(--inkDim);border:1px solid var(--line)}
.sheet{position:absolute;z-index:6;left:8px;right:8px;top:52px;bottom:10px;background:var(--surface);border-radius:var(--r-lg);box-shadow:var(--sh-pop);padding:0 14px 14px;display:flex;flex-direction:column;gap:9px;overflow:hidden}.grip{width:40px;height:5px;border-radius:3px;background:var(--line);margin:8px auto 2px;flex-shrink:0}
/* 상품판매 */
.salewrap{flex:1;display:grid;grid-template-columns:1fr 340px;gap:14px;overflow:hidden}.sale{padding:18px 20px;display:flex;flex-direction:column;gap:10px}.summary{padding:16px;overflow:hidden}.summary dl{display:grid;grid-template-columns:auto 1fr;margin:6px 0}.summary dt,.summary dd{margin:0;padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px}.summary dd{text-align:right;font-weight:700}
.mini{transform:scale(.62);transform-origin:top left;width:161%;pointer-events:none}
.stepper{display:flex;align-items:center;gap:8px}.step{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--inkFaint);white-space:nowrap}.step i{width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:12px;background:var(--surface2);border:1px solid var(--line)}
.step.on{color:var(--primaryText)}.step.on i{background:var(--primary);color:var(--primaryInk);border-color:var(--primary)}.step.ok{color:var(--ink)}.step.ok i{background:var(--successWeak);color:var(--success);border-color:transparent}.sline{flex:1;height:1px;background:var(--line);min-width:12px}
.fixed{background:var(--primaryWeak);color:var(--primaryText);font-weight:700;font-size:13px;padding:9px 12px;border-radius:var(--r-sm)}.label{font-size:12px;font-weight:700;color:var(--inkDim)}
.pgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.pcard{border:1px solid var(--line);border-radius:var(--r-md);padding:12px;display:flex;flex-direction:column;gap:2px}.pcard b{font-size:14px}.pcard span{font-size:12.5px;color:var(--inkDim)}.pcard.on{border:2px solid var(--primary);background:var(--primaryWeak)}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.field{display:flex;flex-direction:column;gap:4px}.field span{font-size:12px;font-weight:700;color:var(--inkDim)}.inp{font-style:normal;height:44px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface2);display:flex;align-items:center;padding:0 12px;font-size:16px;font-variant-numeric:tabular-nums}
.seg{display:flex;background:var(--surface2);border-radius:var(--r-sm);padding:3px;gap:3px;border:1px solid var(--line)}.seg span{flex:1;text-align:center;height:38px;display:flex;align-items:center;justify-content:center;border-radius:calc(var(--r-sm) - 2px);font-size:13px;font-weight:700;color:var(--inkDim)}.seg .on{background:var(--surface);color:var(--primaryText);box-shadow:0 1px 3px rgba(0,0,0,.1)}.seg.sm span{height:30px;padding:0 12px}
.note{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;padding:9px 12px;border-radius:var(--r-sm)}.note.ok{background:var(--successWeak);color:var(--success)}
.actions{display:flex;gap:8px;margin-top:auto}.actions .btn{height:46px}
.contract{background:var(--surface2);border-radius:var(--r-md);padding:12px 14px;font-size:12.5px;line-height:1.6}.contract p{margin:2px 0;color:var(--inkDim)}
.agree{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;min-height:44px}.cbx{width:22px;height:22px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;background:var(--primary);color:var(--primaryInk)}
.sigpad{height:150px;border:1.5px dashed var(--line);border-radius:var(--r-md);background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#111;position:relative}.sigpad .sig{width:240px;height:70px}.sigpad span{position:absolute;bottom:8px;font-size:11px;color:#9aa}
/* 회계·통계 */
.pad{flex:1;display:flex;flex-direction:column;gap:12px;overflow:hidden}.mhead2{display:flex;justify-content:space-between;align-items:center}.mhead2 b{font-size:20px}
.mgrid4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.mgrid4.m{grid-template-columns:1fr 1fr}.mgrid4.m .kpi.big b{font-size:19px}
.chart{padding:14px 16px;flex:1;display:flex;flex-direction:column;min-height:150px}.bars{flex:1;display:flex;align-items:flex-end;gap:8px;padding-top:10px}.bars span{flex:1;background:color-mix(in srgb,var(--primary) 28%,var(--surface));border-radius:6px 6px 2px 2px;position:relative}.bars span.on{background:var(--primary)}.bars i{position:absolute;bottom:-18px;left:0;right:0;text-align:center;font-style:normal;font-size:10px;color:var(--inkFaint)}
.list{padding:12px 16px}.lrow{display:flex;gap:8px;padding:9px 0;border-bottom:1px solid var(--line);font-size:13px}.lrow:last-child{border:0}.lrow b{font-variant-numeric:tabular-nums}
/* 서명 시트(종이 느낌 — 모든 시안에서 흰 종이) */
.modal.sheetm{left:150px;right:150px;top:70px;bottom:20px;padding:14px 18px;display:flex;flex-direction:column;gap:10px;overflow:hidden}
.a4{background:#fff;color:#1d2433;border-radius:6px;border:1px solid #e3e6ec;padding:20px 24px;flex:1;overflow:hidden;--pt:${t.code === "C" ? "#8a6a2a" : t.c.primaryText}}.a4 .eyebrow{color:var(--pt)}.a4 .muted{color:#667085}.a4t{font-size:18px;margin:4px 0}.a4s{display:flex;gap:16px;font-size:13px;margin:6px 0 2px}.a4s b{font-size:24px}.a4s .pri{color:var(--pt)}
.a4c{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px;border-top:2px solid #1d2433;padding-top:10px}.srow{display:grid;grid-template-columns:28px 88px 1fr;align-items:center;height:36px;border-bottom:1px solid #eceef2;font-size:12px}
.srow .no{font-weight:800;text-align:center;color:#1d2433}.srow.plan .no,.srow.plan .dt{color:#a0a6b4}.srow .dt small{display:block;font-size:9.5px;color:#7b8394}.srow .sg{color:#16213a}.srow .sig{width:96px;height:28px}.ns{font-style:normal;font-weight:800;color:#d92d20}.pl{font-style:normal;color:#a0a6b4}
.a4scale{flex:1;overflow:hidden}.a4scale .a4{transform:scale(.46);transform-origin:top left;width:217%}
/* 로그인 */
.login{width:360px;background:var(--surface);border:var(--card-bd);box-shadow:var(--sh-pop);border-radius:var(--r-lg);padding:28px 26px;display:flex;flex-direction:column;gap:12px}.phone .login{width:100%;box-shadow:none;border-radius:var(--r-lg)}.logo{font-size:22px;letter-spacing:.12em}.logo b{color:var(--primaryText)}
.tokens{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0}.tok{border-radius:10px;overflow:hidden;border:1px solid #dde;background:#fff;font-size:12px}.tok i{display:block;height:44px}.tok div{padding:6px 8px}.tok code{color:#556}
.rules{background:#fff;border-radius:12px;padding:14px 18px;line-height:1.7;font-size:14px}.rules td,.rules th{padding:4px 10px;border-bottom:1px solid #eef;text-align:left;font-size:13px}
${t.extra || ""}
@media (max-width:700px){.doc{padding:16px 10px}.phone{transform:scale(.82);transform-origin:top left;margin:0 -60px -150px 0}}
`;

const tokenSwatches = (t) => Object.entries(t.c).map(([k, v]) => `<div class="tok"><i style="background:${v}"></i><div><b>${k}</b><br><code>${v}</code></div></div>`).join("");
const page = (key) => {
  const t = THEMES[key];
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>시안 ${t.code} ${t.name}</title><style>${css(t)}</style></head><body>
<div class="doc">
  <h1>시안 ${t.code} · ${t.name}</h1><p class="lead">${t.tagline}<br>모든 이름·전화번호·금액은 가짜 데이터예요. 기능은 없고 보이기만 해요. <a href="index.html">← 시안 비교로</a></p>
  <h2>디자인 규칙</h2>
  <div class="rules"><table><tr><th>글꼴</th><td>${t.fontNote} · 크기 단계 11 / 12.5 / 13.5 / 15 / 17 / 21 / 26px</td></tr>
  <tr><th>모서리</th><td>작은 것 ${t.radius.sm}px · 보통 ${t.radius.md}px · 카드 ${t.radius.lg}px · 칩 동그랗게</td></tr>
  <tr><th>그림자</th><td>카드: ${t.shadow.card} · 떠 있는 창: ${t.shadow.pop}</td></tr>
  <tr><th>간격</th><td>4px 단위(4·8·12·16·24)</td></tr><tr><th>아이콘</th><td>선 굵기 1.9의 둥근 선 아이콘(지금 앱의 lucide와 같은 계열)</td></tr>
  <tr><th>버튼·입력칸</th><td>버튼 높이 40(작은 32·큰 48), 휴대폰 주요 버튼 44 이상 · 입력칸 높이 44, 글자 16px(아이폰 자동 확대 방지)</td></tr></table></div>
  <div class="tokens">${tokenSwatches(t)}</div>
  ${SCREENS.map(([id, title, pc, m]) => `<h2>${title}</h2><div class="frames"><div class="fwrap"><div class="fcap">PC (1280×800)</div><div class="pcbox" style="--k:.75"><div id="pc-${id}">${pc()}</div></div></div>
    <div class="fwrap"><div class="fcap">휴대폰 (390×844)</div><div id="m-${id}">${m()}</div></div></div>`).join("")}
</div></body></html>`;
};
const indexPage = () => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>던휘트니스 디자인 시안</title><style>${css(THEMES.a)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}.vc{background:#fff;border-radius:14px;padding:16px;box-shadow:0 4px 16px rgba(0,0,0,.06);text-decoration:none;color:inherit;display:block}.vc h3{margin:0 0 4px}.sw{display:flex;gap:4px;margin:10px 0}.sw i{width:28px;height:28px;border-radius:7px;border:1px solid #0001}</style></head><body><div class="doc">
<h1>던휘트니스 회원관리 · 디자인 시안</h1><p class="lead">세 가지 방향을 같은 화면·같은 가짜 데이터로 만들었어요. 안을 눌러 PC·휴대폰 화면을 보세요.</p>
<div class="cards">${Object.entries(THEMES).map(([k, t]) => `<a class="vc" href="${k}.html"><h3>시안 ${t.code} · ${t.name}</h3><div class="muted">${t.tagline}</div><div class="sw">${["bg", "surface", "primary", "done", "danger", "success", "t0", "t1"].map((c) => `<i style="background:${t.c[c]}"></i>`).join("")}</div></a>`).join("")}</div>
</div></body></html>`;

fs.mkdirSync(outDir, { recursive: true });
for (const k of Object.keys(THEMES)) fs.writeFileSync(path.join(outDir, `${k}.html`), page(k));
fs.writeFileSync(path.join(outDir, "index.html"), indexPage());
console.log("written to", outDir);
