// 아이폰 감성 디자인 시안(2차) 생성기 — 앱 코드와 완전히 분리된 보기 전용 페이지(가짜 데이터, 기능·로그인·DB 연결 없음).
// 사용: node design-preview/build-ios.mjs            → design-preview/ios/a.html, b.html, c.html, index.html
//       node design-preview/build-ios.mjs --embed DIR → 글꼴을 같은 폴더(fonts/)에서 읽는 버전(미리보기 페이지·이미지용)
// 글꼴: 아이폰·맥에서는 시스템 글꼴(SF·애플 SD 고딕), 그 밖의 기기에서는 같은 느낌의 Pretendard(무료·상업 사용 가능)로 보인다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { THEMES } from "./themes-ios.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const embedIdx = process.argv.indexOf("--embed");
const outDir = embedIdx > 0 ? process.argv[embedIdx + 1] : path.join(here, "ios");
const fontCss = embedIdx > 0
  ? `@font-face{font-family:"Pretendard";src:url("fonts/PretendardVariable.woff2") format("woff2-variations");font-weight:45 920;font-display:swap;}`
  : `@import url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css");`;
const FONT = `-apple-system,BlinkMacSystemFont,"SF Pro Text","Apple SD Gothic Neo",Pretendard,"Pretendard Variable","Noto Sans KR",sans-serif`;

// ---------- 아이콘(둥근 선) ----------
const p = (d) => `<svg viewBox="0 0 24 24" class="i">${d}</svg>`;
const ico = {
  cal: p(`<rect x="3" y="5" width="18" height="16" rx="3.5"/><path d="M8 3v4M16 3v4M3 10h18"/>`),
  users: p(`<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>`),
  tag: p(`<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.4"/>`),
  won: p(`<rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="M7 9l2 6 3-6 3 6 2-6M6 12h12"/>`),
  chart: p(`<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`),
  bag: p(`<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>`),
  more: p(`<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>`),
  left: p(`<path d="M15 5l-7 7 7 7"/>`), right: p(`<path d="M9 5l7 7-7 7"/>`), plus: p(`<path d="M12 5v14M5 12h14"/>`),
  x: p(`<path d="M7 7l10 10M17 7L7 17"/>`), check: p(`<path d="M5 12.5l4.5 4.5L19 7.5"/>`), chev: p(`<path d="M10 6l6 6-6 6"/>`),
  sync: p(`<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>`), lock: p(`<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>`),
  search: p(`<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>`), share: p(`<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/>`),
};
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const sig = (seed, w = 120, h = 34) => {
  let d = `M4 ${h * 0.6}`; let x = 4;
  for (let i = 0; i < 9; i++) { x += w / 11; const y = h * (0.25 + ((Math.sin(seed * 3.1 + i * 1.7) + 1) / 2) * 0.55); d += ` Q ${x - w / 22} ${h - y} ${x} ${y}`; }
  return `<svg viewBox="0 0 ${w} ${h}" class="sig" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
};

// ---------- 공통 틀: 휴대폰(상태 표시줄 + 아래 탭 바), PC(사이드바 또는 떠 있는 탭) ----------
const NAV = [["cal", "스케줄"], ["users", "고객"], ["bag", "판매"], ["won", "회계"], ["more", "더보기"]];
const PCNAV = [["cal", "스케줄"], ["users", "고객관리"], ["tag", "이용권 관리"], ["won", "회계관리"], ["chart", "통계분석"], ["bag", "상품판매"]];
const statusBar = `<div class="status"><b>9:41</b><span class="sbr"><i class="sig4"></i><i class="wifi"></i><i class="batt"></i></span></div>`;
const tabbar = (t, active) => t.mobileNav === "float"
  ? `<nav class="ftab">${NAV.map(([i, l]) => `<span class="${l === active ? "on" : ""}">${ico[i]}<em>${l}</em></span>`).join("")}</nav>`
  : `<nav class="tabbar">${NAV.map(([i, l]) => `<span class="${l === active ? "on" : ""}">${ico[i]}<em>${l}</em></span>`).join("")}</nav>`;
const phone = (t, active, inner, opts = {}) => `<div class="phone${opts.dim ? " dim" : ""}">${statusBar}<div class="pscreen">${inner}</div>${opts.noTab ? "" : tabbar(t, active)}<i class="homebar"></i>${opts.over || ""}</div>`;
const pcFrame = (t, active, inner, opts = {}) => t.pcNav === "sidebar"
  ? `<div class="pc side${opts.dim ? " dim" : ""}"><aside class="sidebar"><div class="sbrand"><b>DAWN</b> FITNESS<small>삼성점</small></div><div class="ssearch">${ico.search}검색</div>
      ${PCNAV.map(([i, l]) => `<span class="sitem${l === active ? " on" : ""}">${ico[i]}${l}</span>`).join("")}<span class="grow"></span>
      <span class="sitem small">${ico.sync}14:02 갱신</span><span class="sitem small">백업 받기</span><span class="sitem small">로그아웃</span></aside><main class="pmain">${inner}</main>${opts.over || ""}</div>`
  : `<div class="pc top${opts.dim ? " dim" : ""}"><header class="ptop"><div class="sbrand"><b>DAWN</b> FITNESS</div><nav class="pseg">${PCNAV.map(([i, l]) => `<span class="${l === active ? "on" : ""}">${ico[i]}${l}</span>`).join("")}</nav><span class="syncchip">${ico.sync}14:02</span><span class="tbtn">로그아웃</span></header><main class="pmain">${inner}</main>${opts.over || ""}</div>`;
const navBar = (title, right = "", sub = "") => `<div class="navbar"><div><div class="sub">${sub}</div><h1>${title}</h1></div><div class="nright">${right}</div></div>`;
const chips = `<div class="chips"><span class="chip on">전체</span><span class="chip"><i class="dot owner"></i>대표</span><span class="chip"><i class="dot t0"></i>강사A</span><span class="chip"><i class="dot t1"></i>강사B</span></div>`;

// ---------- 화면 1: 스케줄 ----------
const lessons = [
  { t: "09:00", e: "09:50", n: "회원A", p: "PT 30회 이용권", s: "done", rem: "12/30 · 잔여 18" },
  { t: "10:00", e: "10:50", n: "회원B", p: "PT 50회 이용권", s: "noshow", rem: "31/50 · 잔여 19" },
  { t: "11:00", e: "11:50", n: "회원C", p: "PT 20회 이용권", s: "live", rem: "8/20 · 잔여 12", dlg: "강사A", tc: "t0" },
  { t: "13:00", e: "13:50", n: "회원D", p: "체험 PT", s: "new", rem: "1/1" },
  { t: "14:00", e: "14:50", n: "회원E", p: "PT 30회 이용권", s: "sched", rem: "5/30 · 잔여 25", dlg: "강사B", tc: "t1" },
  { t: "16:00", e: "16:50", n: "회원F", p: "PT 10회 이용권", s: "sched", rem: "9/10 · 잔여 1" },
];
const stTag = (s) => s === "done" ? `<span class="st done">${ico.check}완료 · 서명</span>` : s === "noshow" ? `<span class="st noshow">NO SHOW</span>` : s === "live" ? `<span class="st live">진행 중</span>` : s === "new" ? `<span class="st new">NEW</span>` : `<span class="st sched">예약</span>`;
const tl = (l, top) => `<div class="tl ${l.s}${l.tc ? " dl " + l.tc : ""}" style="top:${top}px"><div class="tl1"><b>${l.n}</b>${l.dlg ? `<span class="dtag ${l.tc}">${l.dlg}</span>` : ""}<span class="tm">${l.t}–${l.e}</span></div><div class="tl2">${stTag(l.s)}<span class="pn">${l.p}</span><span class="rm">${l.rem}</span></div></div>`;
const monthCells = () => {
  const out = []; const lead = 2;
  for (let i = 0; i < lead; i++) out.push(`<span class="mc empty"></span>`);
  for (let d = 1; d <= 31; d++) { const dow = (lead + d - 1) % 7; const n = (d * 7) % 5; out.push(`<span class="mc${d === 8 ? " today" : ""}${dow === 0 ? " sun" : dow === 6 ? " sat" : ""}"><b>${d}</b><i class="bar n${d % 6 === 0 ? 0 : n}"></i></span>`); }
  while (out.length % 7) out.push(`<span class="mc empty"></span>`);
  return out.join("");
};
const mobileSchedule = (t) => phone(t, "스케줄", `
  ${navBar("12월", `<span class="ib">${ico.left}</span><span class="pillbtn">오늘</span><span class="ib">${ico.right}</span><span class="ib fill">${ico.plus}</span>`, `2026년 <span class="syncchip">${ico.sync}14:02</span>`)}
  ${chips}
  <section class="group cal">
    <div class="wk">${WD.map((w) => `<span>${w}</span>`).join("")}</div>
    <div class="mgrid">${monthCells()}</div>
  </section>
  <div class="dayhead">12월 8일 화요일<span>수업 6</span></div>
  <section class="group tlgroup"><div class="tlwrap">
    ${[9, 10, 11, 12, 13, 14, 15].map((h, i) => `<div class="hr" style="top:${i * 60}px"><span>${h}시</span></div>`).join("")}
    <div class="now" style="top:${2 * 60 + 25}px"><span>11:25</span></div>
    ${lessons.map((l) => tl(l, (parseInt(l.t) - 9) * 60 + 1)).join("")}
  </div></section>`);
const weekDays = [7, 8, 9, 10, 11, 12, 13];
const pcSchedule = (t) => pcFrame(t, "스케줄", `
  <div class="phead"><div><div class="sub">2026년 12월</div><h1>스케줄</h1></div><span class="grow"></span>${chips}<span class="seg sm"><span>일</span><span class="on">주</span><span>월</span></span><span class="ib">${ico.left}</span><span class="pillbtn">오늘</span><span class="ib">${ico.right}</span><span class="btn fill">${ico.plus}예약</span></div>
  <div class="kpis"><div class="kpi"><span>오늘 수업</span><b>6</b><em>완료 1 · 예정 4</em></div><div class="kpi"><span>이번 주</span><b>38</b><em>지난주보다 +4</em></div><div class="kpi warn"><span>처리 전</span><b>2</b><em>완료/노쇼 처리 필요</em></div><div class="kpi"><span>잔여 3회 이하</span><b>5명</b><em>재등록 안내</em></div></div>
  <section class="group week">
    <div class="wh"><span></span>${weekDays.map((d, i) => `<span class="${d === 8 ? "today" : ""}">${WD[(i + 1) % 7]} <b>${d}</b></span>`).join("")}</div>
    <div class="wbody"><div class="hcol">${[9, 10, 11, 12, 13, 14, 15, 16].map((h) => `<span>${h}:00</span>`).join("")}</div>
      ${weekDays.map((d, di) => `<div class="dcol${d === 8 ? " today" : ""}">${(d === 8 ? lessons : lessons.slice(0, 3 + (di % 3)).map((l, k) => ({ ...l, s: d < 8 ? (k === 1 ? "noshow" : "done") : "sched", n: `회원${String.fromCharCode(71 + ((di + k) % 6))}` })))
        .map((l) => `<div class="wb ${l.s}${l.tc ? " dl " + l.tc : ""}" style="top:${(parseInt(l.t) - 9) * 52 + 1}px"><b>${l.n}</b><span>${l.t} · ${l.p.replace(" 이용권", "")}</span><span class="rm">${l.rem}</span></div>`).join("")}${d === 8 ? `<div class="now" style="top:${2 * 52 + 22}px"></div>` : ""}</div>`).join("")}
    </div></section>`);

// ---------- 화면 2: 고객 상세(이용권) — 아이폰 시트 ----------
const tickets = `
  <div class="glabel">이용권</div>
  <section class="group list">
    <div class="row tk"><div class="tkm"><div class="tk1"><b>PT 30회 이용권</b><span class="badge ok">사용 중</span></div><div class="prog"><i style="width:40%"></i></div><div class="tk3">사용 12회 · 2026.10.02 등록</div></div><div class="tkr"><b>18</b><small>/30 남음</small></div>${ico.chev}</div>
    <div class="row tk ended"><div class="tkm"><div class="tk1"><b>PT 10회 이용권</b><span class="badge gray">사용완료</span></div><div class="prog"><i style="width:100%"></i></div><div class="tk3">사용 10회 · 2026.07.15 등록</div></div><div class="tkr"><b>0</b><small>/10 남음</small></div>${ico.chev}</div>
    <div class="row tk ended"><div class="tkm"><div class="tk1"><b>PT 20회 이용권</b><span class="badge gray">사용완료</span></div><div class="prog"><i style="width:100%"></i></div><div class="tk3">사용 20회 · 2026.03.03 등록</div></div><div class="tkr"><b>0</b><small>/20 남음</small></div>${ico.chev}</div>
    <div class="row link">${ico.plus}상품(이용권) 추가</div>
  </section>
  <div class="glabel">바로가기</div>
  <section class="group list"><div class="row">서명 시트<span class="grow"></span><span class="rv">20칸</span>${ico.chev}</div><div class="row">예약 내역<span class="grow"></span><span class="rv">이번 달 7회</span>${ico.chev}</div><div class="row">문자 보내기<span class="grow"></span>${ico.chev}</div></section>`;
const custHead = `<div class="chead"><div class="avatar">A</div><div><div class="cname">회원A</div><div class="muted">010-0000-0000 · 첫 등록 2026.03.03</div></div></div>
  <div class="seg full"><span>홈</span><span class="on">이용권</span><span>판매</span><span>일지</span><span>서명</span></div>
  <div class="sumrow"><div><span>남은 횟수</span><b>18회</b></div><div><span>이번 달 출석</span><b>7회</b></div><div><span>최근 방문</span><b>12/05</b></div></div>`;
const mobileCustomer = (t) => phone(t, "고객", `${navBar("고객", `<span class="ib">${ico.search}</span>`)}`, { dim: true, noTab: false,
  over: `<div class="sheet"><i class="grab"></i><div class="sheetbar"><span class="tbtn">닫기</span><b>회원 정보</b><span class="tbtn strong">편집</span></div><div class="sheetbody">${custHead}${tickets}</div></div>` });
const pcCustomer = (t) => pcFrame(t, "고객관리", `<div class="phead"><div><div class="sub">회원 61명</div><h1>고객관리</h1></div></div>`, { dim: true,
  over: `<div class="pmodal"><div class="sheetbar"><span class="tbtn">닫기</span><b>회원 정보</b><span class="tbtn strong">편집</span></div><div class="pmodal-body"><div class="pm-left">${custHead}</div><div class="pm-right">${tickets}</div></div></div>` });

// ---------- 화면 3: 상품판매 3단계 ----------
const steps = (on) => `<div class="steps">${["고객", "상품 · 결제", "계약서 · 서명"].map((s, i) => `<span class="${i + 1 === on ? "on" : i + 1 < on ? "ok" : ""}"><i>${i + 1 < on ? "✓" : i + 1}</i>${s}</span>`).join(`<b class="sl"></b>`)}</div>`;
const saleStep2 = `${steps(2)}
  <div class="glabel">회원A님 · 이용권 판매</div>
  <section class="group list"><div class="row radio on"><i class="rd"></i><b>PT 30회</b><span class="grow"></span><span class="rv">3,000,000원</span></div><div class="row radio"><i class="rd"></i><b>PT 20회</b><span class="grow"></span><span class="rv">2,000,000원</span></div><div class="row radio"><i class="rd"></i><b>PT 10회</b><span class="grow"></span><span class="rv">1,100,000원</span></div></section>
  <div class="glabel">결제</div>
  <section class="group list"><div class="row">판매가<span class="grow"></span><b class="num">3,000,000원</b></div><div class="row">결제(입금) 금액<span class="grow"></span><b class="num">3,000,000원</b></div><div class="row">미수금<span class="grow"></span><span class="rv ok">없음</span></div></section>
  <div class="seg full"><span class="on">카드</span><span>현금</span><span>계좌이체</span></div>
  <span class="btn fill big">다음 · 계약서 확인</span>`;
const saleStep3 = `${steps(3)}
  <section class="group pad"><b>PT 이용 계약서 (요약)</b><p>1. 이용권은 등록일부터 사용할 수 있어요.</p><p>2. 예약 변경은 하루 전까지 가능해요.</p><p>3. 노쇼는 1회 사용으로 계산돼요.</p></section>
  <section class="group list"><div class="row">계약 내용 확인·동의<span class="grow"></span><i class="toggle on"></i></div></section>
  <div class="glabel">회원 서명</div><div class="sigpad">${sig(3, 220, 60)}<span>이 칸에 서명해 주세요</span></div>
  <div class="two"><span class="btn tint big">지우기</span><span class="btn fill big">서명 완료 · 등록</span></div>`;
const mobileSale = (t) => phone(t, "판매", `${navBar("상품판매")}<div class="scrollish">${saleStep3}</div>`);
const pcSale = (t) => pcFrame(t, "상품판매", `<div class="phead"><div><div class="sub">새 판매</div><h1>상품판매</h1></div></div><div class="salegrid"><div class="col">${saleStep2}</div><div class="col preview"><div class="glabel">다음 단계 미리보기</div><div class="mini">${saleStep3}</div></div></div>`);

// ---------- 화면 4: 회계·통계 ----------
const money = [["이번 달 등록 매출", "12,340,000원", "신규 4건 · 재등록 6건", ""], ["세션 매출", "9,870,000원", "완료 142회 · 노쇼 6회", ""], ["미수금", "1,200,000원", "2건 · 받을 돈", "warn"], ["지난달 대비", "▲ 8.4%", "등록 매출 기준", "up"]];
const statsBody = (m) => `
  <div class="seg ${m ? "full" : "sm"}"><span class="on">회계</span><span>통계</span><span>PT 단가</span></div>
  <div class="kgrid${m ? " m" : ""}">${money.map(([l, v, s, k]) => `<div class="kpi big ${k}"><span>${l}</span><b>${v}</b><em>${s}</em></div>`).join("")}</div>
  <section class="group chart"><div class="gtitle">월별 등록 매출</div><div class="bars">${[38, 52, 44, 61, 57, 72, 66, 80, 69, 74, 88, 92].map((h, i) => `<span style="height:${h}%" class="${i === 11 ? "on" : ""}"><i>${i + 1}</i></span>`).join("")}</div></section>
  <div class="glabel">최근 결제</div>
  <section class="group list">${["회원A · PT 30회 · 카드", "회원B · PT 20회 · 계좌이체", "회원C · 미수금 결제 · 현금"].map((tx, i) => `<div class="row">${tx}<span class="grow"></span><b class="num">${["3,000,000", "2,000,000", "600,000"][i]}원</b></div>`).join("")}</section>`;
const mobileStats = (t) => phone(t, "회계", `${navBar("회계", "", "2026년 12월")}${statsBody(true)}`);
const pcStats = (t) => pcFrame(t, "회계관리", `<div class="phead"><div><div class="sub">2026년 12월</div><h1>회계관리</h1></div></div>${statsBody(false)}`);

// ---------- 화면 5: 서명 시트(종이 느낌은 모든 시안에서 흰 종이) ----------
const sheetRows = (from, n) => Array.from({ length: n }, (_, k) => { const i = from + k; const st = i === 4 ? "noshow" : i > 14 ? "plan" : "done";
  return `<div class="srow ${st}"><span class="no">${i}</span><span class="dt">${i <= 17 ? `26.${9 + Math.floor(i / 8)}.${(i * 3) % 28 + 1}` : ""}<small>${i <= 17 ? "10:00" : ""}</small></span><span class="sg">${st === "noshow" ? `<em class="ns">NO SHOW</em>` : st === "plan" ? `<em class="pl">예정</em>` : sig(i)}</span></div>`; }).join("");
const sheetPage = `<div class="a4"><div class="a4e">DAWN FITNESS · 레슨 서명 시트</div><div class="a4t"><b>회원A</b> 님 · PT 20회 이용권</div><div class="a4s"><span>사용 <b class="pri">14</b>회</span><span>남은 <b>6</b>회</span><span>총 <b>20</b>회</span></div><div class="a4m">첫 수업 2026.09.01 ~ 최근 수업 2026.12.05</div><div class="a4c"><div>${sheetRows(1, 10)}</div><div>${sheetRows(11, 10)}</div></div></div>`;
const mobileSheet = (t) => phone(t, "고객", navBar("고객"), { dim: true, over: `<div class="sheet"><i class="grab"></i><div class="sheetbar"><span class="tbtn">닫기</span><b>서명 시트</b><span class="tbtn strong">${ico.share}</span></div><div class="sheetbody"><div class="a4scale">${sheetPage}</div><div class="two"><span class="btn tint big">이미지로 저장</span><span class="btn tint big">인쇄 · PDF</span></div></div></div>` });
const pcSheet = (t) => pcFrame(t, "고객관리", `<div class="phead"><div><div class="sub">회원 61명</div><h1>고객관리</h1></div></div>`, { dim: true, over: `<div class="pmodal sheetm"><div class="sheetbar"><span class="tbtn">닫기</span><b>서명 시트</b><span class="tbtn strong">이미지로 저장</span></div><div class="pmodal-body one">${sheetPage}</div></div>` });

// ---------- 화면 6: 로그인 ----------
const login = `<div class="login"><div class="appicon"><b>D</b></div><div class="lt">DAWN FITNESS</div><div class="muted">삼성점 회원 관리</div>
  <section class="group list form"><div class="row"><span class="fl">이메일</span><span class="fv">trainer@example.com</span></div><div class="row"><span class="fl">비밀번호</span><span class="fv">••••••••</span></div></section>
  <span class="btn fill big">로그인</span><span class="tbtn">비밀번호를 잊으셨나요?</span></div>`;
const mobileLogin = (t) => phone(t, "", `<div class="center">${login}</div>`, { noTab: true });
const pcLogin = (t) => `<div class="pc loginbg"><div class="center">${login}</div></div>`;

const SCREENS = [
  ["schedule", "스케줄 (PC 주간표 · 휴대폰 월 달력 + 하루 시간표)", pcSchedule, mobileSchedule],
  ["customer", "고객 상세창 · 이용권 (아래에서 올라오는 시트, 사용완료 표시)", pcCustomer, mobileCustomer],
  ["sale", "상품판매 (PC: 2단계 + 3단계 미리보기 / 휴대폰: 3단계 계약서·서명)", pcSale, mobileSale],
  ["stats", "회계관리 · 통계분석 숫자 카드", pcStats, mobileStats],
  ["sheet", "서명 시트", pcSheet, mobileSheet],
  ["login", "로그인", pcLogin, mobileLogin],
];

const css = (t) => `
${fontCss}
:root{${Object.entries(t.c).map(([k, v]) => `--${k}:${v};`).join("")}--r-sm:${t.radius.sm}px;--r-md:${t.radius.md}px;--r-lg:${t.radius.lg}px;--sh-card:${t.shadow.card};--sh-pop:${t.shadow.pop};--wall:${t.wallpaper || t.c.bg};--glass:${t.glass ? "blur(22px) saturate(180%)" : "none"};}
*{box-sizing:border-box}body{margin:0;background:#e6e8ee;color:#1d2433;font-family:${FONT};-webkit-font-smoothing:antialiased}
.doc{max-width:1400px;margin:0 auto;padding:28px 20px 60px}.doc h1{font-size:26px;margin:0 0 6px}.doc .lead{color:#556;margin:0 0 18px;line-height:1.6}.doc h2{font-size:18px;margin:36px 0 12px}
.frames{display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap}.fwrap{display:flex;flex-direction:column;gap:6px}.fcap{font-size:12px;color:#667}
.pcbox{width:min(100%,960px);aspect-ratio:1280/800;overflow:hidden;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.15)}.pcbox>div>.pc{transform:scale(var(--k,.75));transform-origin:top left}
.rules{background:#fff;border-radius:12px;padding:14px 18px;font-size:14px}.rules th,.rules td{padding:4px 10px;border-bottom:1px solid #eef;text-align:left;font-size:13px}
.tokens{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0}.tok{border-radius:10px;overflow:hidden;border:1px solid #dde;background:#fff;font-size:12px}.tok i{display:block;height:40px}.tok div{padding:6px 8px}
.pc,.phone{font-family:${FONT};color:var(--ink);font-size:15px;letter-spacing:-0.015em;position:relative;overflow:hidden;background:var(--wall)}
.pc{width:1280px;height:800px}.phone{width:390px;height:844px;border-radius:46px;box-shadow:0 0 0 11px #0c0c0e,0 0 0 12px #3a3a3c,0 20px 50px rgba(0,0,0,.3);margin:14px;display:flex;flex-direction:column}
.i{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}
.grow{flex:1}.muted{color:var(--inkDim);font-size:13px}.num{font-variant-numeric:tabular-nums}
.dim::after{content:"";position:absolute;inset:0;background:rgba(0,0,0,.32);z-index:20}
/* 상태 표시줄·홈 바 */
.status{height:47px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;padding:6px 30px 0 36px;font-size:16px;font-weight:600;color:var(--ink);position:relative;z-index:5}
.status::after{content:"";position:absolute;left:50%;top:11px;width:122px;height:35px;margin-left:-61px;border-radius:20px;background:#000}
.sbr{display:flex;gap:6px;align-items:center}.sig4{width:18px;height:11px;background:linear-gradient(90deg,currentColor 0 3px,transparent 3px 5px,currentColor 5px 8px,transparent 8px 10px,currentColor 10px 13px,transparent 13px 15px,currentColor 15px 18px);clip-path:polygon(0 100%,100% 0,100% 100%)}
.wifi{width:16px;height:11px;border-radius:16px 16px 0 0;background:currentColor;clip-path:polygon(50% 100%,0 0,100% 0)}.batt{width:26px;height:12px;border:1.5px solid currentColor;border-radius:4px;opacity:.9;position:relative}.batt::after{content:"";position:absolute;inset:1.5px;right:5px;background:currentColor;border-radius:1.5px}
.homebar{position:absolute;bottom:8px;left:50%;width:134px;height:5px;margin-left:-67px;border-radius:3px;background:var(--ink);opacity:.85;z-index:40}
.pscreen{flex:1;display:flex;flex-direction:column;gap:8px;padding:2px 14px 92px;overflow:hidden}
/* 큰 제목 내비게이션 */
.navbar{display:flex;align-items:flex-end;justify-content:space-between;gap:8px;padding:2px 2px 2px}.navbar h1{font-size:32px;line-height:1.1;margin:0;font-weight:800;letter-spacing:-.03em}.navbar .sub{white-space:nowrap;font-size:12.5px;color:var(--inkDim);font-weight:600;display:flex;gap:6px;align-items:center}
.nright{display:flex;gap:6px;align-items:center;padding-bottom:3px}.ib{width:36px;height:36px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--fill);color:var(--primaryText)}.ib.fill{background:var(--primary);color:var(--primaryInk)}
.pillbtn{white-space:nowrap;height:36px;padding:0 14px;border-radius:999px;background:var(--fill);color:var(--primaryText);font-weight:600;font-size:15px;display:inline-flex;align-items:center}
.syncchip{display:inline-flex;align-items:center;gap:3px;font-size:11.5px;font-weight:600;color:var(--inkDim);background:var(--fill);border-radius:999px;padding:1px 7px}.syncchip .i{width:12px;height:12px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 12px;border-radius:999px;background:var(--fill);color:var(--ink);font-size:13.5px;font-weight:600}.chip.on{background:var(--ink);color:var(--surfaceSolid,var(--surface))}
.dot{width:9px;height:9px;border-radius:50%;display:inline-block}.dot.owner{border:1.5px solid var(--inkFaint)}.dot.t0{background:var(--t0)}.dot.t1{background:var(--t1)}
/* 그룹(아이폰 그룹 목록) */
.group{background:var(--surface);border-radius:var(--r-md);box-shadow:var(--sh-card);backdrop-filter:var(--glass);-webkit-backdrop-filter:var(--glass);${t.glass ? "border:1px solid rgba(255,255,255,.7);" : ""}}
.glabel{font-size:13px;color:var(--inkDim);padding:10px 16px 0;text-transform:none;font-weight:500}.gtitle{font-size:15px;font-weight:700;padding:12px 16px 0}
.list .row{min-height:46px;display:flex;align-items:center;gap:10px;padding:8px 16px;position:relative;font-size:15.5px}.list .row+.row::before{content:"";position:absolute;top:0;left:16px;right:0;border-top:.5px solid var(--line)}
.list .row .i{width:16px;height:16px;color:var(--inkFaint)}.rv{color:var(--inkDim)}.rv.ok{color:var(--success);font-weight:600}.row.link{color:var(--primaryText);font-weight:600}.row.link .i{color:var(--primaryText)}
.pad{padding:12px 16px;font-size:13.5px;line-height:1.6}.pad p{margin:2px 0;color:var(--inkDim)}
/* 휴대폰 달력 — 지금 앱과 같은 높이(날짜 줄 32px, 1시간 60px, 50분 카드 48px) */
.cal{padding:4px 6px 4px}.wk,.mgrid{display:grid;grid-template-columns:repeat(7,1fr)}.wk span{text-align:center;font-size:11px;color:var(--inkFaint);font-weight:600;padding:2px 0}
.mc{height:32px;display:flex;flex-direction:column;align-items:center;gap:2px;padding-top:1px}.mc b{width:24px;height:24px;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:15px;font-weight:500}
.mc.sun b{color:var(--danger)}.mc.sat b{color:var(--inkFaint)}.mc.today b{background:var(--primary);color:var(--primaryInk);font-weight:700}.mc .bar{height:3px;border-radius:2px;background:var(--sched);width:0;opacity:.85}.mc .bar.n1{width:5px}.mc .bar.n2,.mc .bar.n3{width:42%}.mc .bar.n4{width:72%}
.dayhead{display:flex;justify-content:space-between;font-size:15px;font-weight:700;padding:2px 4px 0}.dayhead span{color:var(--inkDim);font-weight:500;font-size:13px}
.tlgroup{flex:1;overflow:hidden;padding:8px 8px 0}.tlwrap{position:relative;height:100%}.hr{position:absolute;left:0;right:0;border-top:.5px solid var(--line)}.hr span{position:absolute;left:0;top:-8px;font-size:11px;color:var(--inkFaint);background:var(--surfaceSolid,var(--surface));padding-right:4px}
.tl{position:absolute;left:38px;right:2px;height:48px;border-radius:10px;padding:4px 8px 4px 10px;background:var(--schedWeak);display:flex;flex-direction:column;gap:2px;overflow:hidden;--lc:var(--sched)}.tl::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:4px;border-radius:2px;background:var(--lc)}
.tl1{display:flex;align-items:center;gap:5px;font-size:14px}.tl1 .tm{margin-left:auto;font-size:11.5px;color:var(--inkDim);font-weight:600;font-variant-numeric:tabular-nums}.tl2{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--inkDim);white-space:nowrap;overflow:hidden}.tl2 .pn{overflow:hidden;text-overflow:ellipsis}.tl2 .rm{margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums}
.tl.done,.wb.done{background:var(--doneWeak);--lc:var(--done)}.tl.noshow,.wb.noshow{background:var(--dangerWeak);--lc:var(--danger)}.tl.new,.wb.new{background:var(--successWeak);--lc:var(--success)}.tl.dl.t0,.wb.dl.t0{--lc:var(--t0);background:color-mix(in srgb,var(--t0) 18%,var(--surfaceSolid,var(--surface)))}.tl.dl.t1,.wb.dl.t1{--lc:var(--t1);background:color-mix(in srgb,var(--t1) 16%,var(--surfaceSolid,var(--surface)))}
.tl.live,.wb.live{box-shadow:inset 0 0 0 2px var(--sched)}
.dtag{font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:999px;color:#111}.dtag.t0{background:var(--t0)}.dtag.t1{background:var(--t1)}
.st{display:inline-flex;align-items:center;gap:2px;font-weight:700;flex-shrink:0}.st .i{width:12px;height:12px}.st.done{color:var(--done)}.st.noshow{color:var(--danger)}.st.live{color:var(--primaryText)}.st.new{color:var(--newInk);background:var(--success);padding:0 5px;border-radius:5px;font-size:10.5px}.st.sched{color:var(--inkFaint)}
.now{position:absolute;left:38px;right:0;border-top:2px solid var(--nowLine);z-index:3}.now::before{content:"";position:absolute;left:-5px;top:-5px;width:8px;height:8px;border-radius:50%;background:var(--nowLine)}.now span{position:absolute;left:-38px;top:-9px;font-size:10.5px;font-weight:700;color:var(--nowLine);background:var(--surfaceSolid,var(--surface))}
/* 아래 탭 바 */
.tabbar{position:absolute;left:0;right:0;bottom:0;height:84px;padding:7px 8px 0;display:flex;justify-content:space-around;align-items:flex-start;background:var(--bar);backdrop-filter:blur(20px) saturate(180%);-webkit-backdrop-filter:blur(20px) saturate(180%);border-top:.5px solid var(--line);z-index:30}
.tabbar span,.ftab span{display:flex;flex-direction:column;align-items:center;gap:2px;color:var(--inkFaint);min-width:60px}.tabbar em,.ftab em{font-style:normal;font-size:10.5px;font-weight:600}.tabbar .i{width:24px;height:24px}.tabbar .on,.ftab .on{color:var(--primaryText)}
.ftab{position:absolute;left:14px;right:14px;bottom:26px;height:62px;border-radius:31px;display:flex;justify-content:space-around;align-items:center;background:var(--bar);backdrop-filter:blur(24px) saturate(190%);-webkit-backdrop-filter:blur(24px) saturate(190%);border:1px solid rgba(255,255,255,.75);box-shadow:0 10px 30px rgba(31,52,120,.18);z-index:30}
.ftab .on{background:var(--primaryWeak);border-radius:24px;padding:6px 0;margin:0 -2px}.ftab .i{width:22px;height:22px}
/* 세그먼트·버튼·토글 */
.seg{display:flex;background:var(--fill);border-radius:10px;padding:2px;gap:0}.seg span{flex:1;text-align:center;height:32px;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:14px;font-weight:600;color:var(--ink);padding:0 12px}.seg .on{background:var(--surfaceSolid,var(--surface));box-shadow:0 3px 8px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.04)}.seg.full{width:100%}.seg.sm{width:auto}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 16px;border-radius:var(--r-md);font-weight:600;font-size:15px}.btn.fill{background:var(--primary);color:var(--primaryInk)}.btn.tint{background:var(--primaryWeak);color:var(--primaryText)}.btn.big{height:50px;font-size:17px;width:100%}
.two{display:flex;gap:10px}.two .btn{flex:1}.tbtn{color:var(--primaryText);font-size:16px}.tbtn.strong{font-weight:700}
.toggle{width:51px;height:31px;border-radius:16px;background:var(--fill);position:relative;display:inline-block}.toggle.on{background:${t.code === "C" ? "#30D158" : "#34C759"}}.toggle::after{content:"";position:absolute;top:2px;left:2px;width:27px;height:27px;border-radius:50%;background:#fff;box-shadow:0 3px 8px rgba(0,0,0,.15)}.toggle.on::after{left:22px}
.radio .rd{width:22px;height:22px;border-radius:50%;border:2px solid var(--inkFaint)}.radio.on .rd{border:7px solid var(--primary)}.radio b{font-weight:600}
/* 고객 상세·시트 */
.sheet{position:absolute;left:0;right:0;top:58px;bottom:0;background:var(--wall);border-radius:14px 14px 0 0;z-index:32;display:flex;flex-direction:column;box-shadow:var(--sh-pop);overflow:hidden}
.grab{display:block;width:36px;height:5px;border-radius:3px;background:var(--inkFaint);opacity:.5;margin:6px auto 0;flex-shrink:0}
.sheetbar{display:flex;align-items:center;justify-content:space-between;padding:8px 16px 6px;min-height:48px}.sheetbar b{font-size:17px}
.sheetbody{flex:1;overflow:hidden;padding:4px 14px 40px;display:flex;flex-direction:column;gap:8px}
.chead{display:flex;gap:12px;align-items:center;padding:4px 2px}.avatar{width:54px;height:54px;border-radius:50%;background:linear-gradient(180deg,#8FB8FF,var(--primary));color:#fff;font-size:22px;font-weight:700;display:flex;align-items:center;justify-content:center}.cname{font-size:22px;font-weight:800}
.sumrow{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.sumrow div{background:var(--surface);border-radius:var(--r-md);padding:10px 12px;display:flex;flex-direction:column;box-shadow:var(--sh-card);backdrop-filter:var(--glass)}.sumrow span{font-size:12px;color:var(--inkDim)}.sumrow b{font-size:19px;font-variant-numeric:tabular-nums}
.tk{align-items:center}.tkm{flex:1;display:flex;flex-direction:column;gap:6px;padding:4px 0}.tk1{display:flex;gap:8px;align-items:center}.tk1 b{font-size:15.5px}.tk3{font-size:12.5px;color:var(--inkDim)}.tkr{text-align:right;min-width:62px}.tkr b{font-size:20px;font-variant-numeric:tabular-nums}.tkr small{display:block;font-size:11.5px;color:var(--inkDim)}
.prog{height:6px;border-radius:3px;background:var(--fill);overflow:hidden}.prog i{display:block;height:100%;background:var(--primary);border-radius:3px}.ended .prog i{background:var(--inkFaint)}.ended b{color:var(--inkDim)}
.badge{font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px}.badge.ok{background:var(--successWeak);color:var(--success)}.badge.gray{background:var(--fill);color:var(--inkDim)}
/* 상품판매 */
.steps{display:flex;align-items:center;gap:6px;padding:2px 2px}.steps span{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;color:var(--inkFaint);white-space:nowrap}.steps i{width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-style:normal;font-size:12px;background:var(--fill)}.steps .on{color:var(--primaryText)}.steps .on i{background:var(--primary);color:var(--primaryInk)}.steps .ok{color:var(--ink)}.steps .ok i{background:var(--success);color:#fff}.steps .sl{flex:1;height:1px;background:var(--line);min-width:10px}
.sigpad{height:150px;border-radius:var(--r-md);background:#fff;color:#111;display:flex;align-items:center;justify-content:center;position:relative;border:1px solid var(--line)}.sigpad .sig{width:230px;height:66px}.sigpad span{position:absolute;bottom:8px;font-size:11.5px;color:#8e8e93}
.scrollish{display:flex;flex-direction:column;gap:9px;overflow:hidden}
/* PC 틀 */
.pc.side{display:grid;grid-template-columns:232px 1fr}.sidebar{background:${t.code === "C" ? "#1C1C1E" : t.glass ? "rgba(255,255,255,.45)" : "#F7F7FA"};border-right:.5px solid var(--line);padding:18px 12px;display:flex;flex-direction:column;gap:2px}
.sbrand{font-size:15px;letter-spacing:.06em;padding:4px 10px 12px}.sbrand b{color:var(--primaryText)}.sbrand small{display:block;letter-spacing:0;font-size:12px;color:var(--inkDim)}
.ssearch{display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;border-radius:10px;background:var(--fill);color:var(--inkFaint);font-size:14px;margin-bottom:8px}.ssearch .i{width:16px;height:16px}
.sitem{display:flex;align-items:center;gap:10px;height:38px;padding:0 10px;border-radius:10px;font-size:15px;font-weight:500;color:var(--ink)}.sitem .i{color:var(--primary)}.sitem.on{background:var(--primary);color:var(--primaryInk)}.sitem.on .i{color:var(--primaryInk)}.sitem.small{height:30px;font-size:13px;color:var(--inkDim)}.sitem.small .i{width:15px;height:15px;color:var(--inkDim)}
.pmain{padding:22px 26px;display:flex;flex-direction:column;gap:14px;overflow:hidden;height:100%}
.pc.top{display:flex;flex-direction:column}.ptop{display:flex;align-items:center;gap:14px;padding:14px 24px 0}.ptop .sbrand{padding:0}
.pseg{display:flex;gap:2px;padding:4px;border-radius:999px;background:var(--surface);backdrop-filter:var(--glass);border:1px solid rgba(255,255,255,.7);box-shadow:var(--sh-card);margin:0 auto}.pseg span{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:999px;font-size:14px;font-weight:600;color:var(--ink)}.pseg .i{width:17px;height:17px}.pseg .on{background:var(--primary);color:var(--primaryInk)}
.phead{display:flex;align-items:flex-end;gap:10px}.phead h1{font-size:30px;margin:0;letter-spacing:-.03em}.phead .sub{font-size:13px;color:var(--inkDim);font-weight:600}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.kpi{background:var(--surface);border-radius:var(--r-md);padding:12px 16px;display:flex;flex-direction:column;gap:2px;box-shadow:var(--sh-card);backdrop-filter:var(--glass);${t.glass ? "border:1px solid rgba(255,255,255,.7);" : ""}}
.kpi span{font-size:13px;color:var(--inkDim);font-weight:600}.kpi b{font-size:26px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums}.kpi em{font-style:normal;font-size:12px;color:var(--inkFaint)}.kpi.warn b{color:var(--warning)}
.week{flex:1;display:flex;flex-direction:column;overflow:hidden}.wh{display:grid;grid-template-columns:56px repeat(7,1fr);border-bottom:.5px solid var(--line)}.wh span{padding:10px 8px;font-size:13px;color:var(--inkDim);font-weight:600}.wh b{font-size:16px;color:var(--ink);margin-left:3px}.wh .today b{background:var(--primary);color:var(--primaryInk);border-radius:999px;padding:1px 8px}
.wbody{flex:1;display:grid;grid-template-columns:56px repeat(7,1fr)}.hcol span{display:block;height:52px;font-size:11.5px;color:var(--inkFaint);padding:3px 8px;border-top:.5px solid var(--line)}
.dcol{position:relative;border-left:.5px solid var(--line);background:repeating-linear-gradient(transparent 0 51.5px,var(--line) 51.5px 52px)}.dcol.today{background:repeating-linear-gradient(color-mix(in srgb,var(--primary) 5%,transparent) 0 51.5px,var(--line) 51.5px 52px)}
.wb{position:absolute;left:4px;right:4px;height:46px;border-radius:9px;padding:5px 8px 5px 10px;display:flex;flex-direction:column;font-size:11.5px;line-height:1.3;background:var(--schedWeak);overflow:hidden;--lc:var(--sched)}.wb::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:3px;border-radius:2px;background:var(--lc)}
.wb b{font-size:13px}.wb span{color:var(--inkDim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wb .rm{position:absolute;right:7px;top:5px;font-weight:700}.wbody .now{left:0}.wbody .now span{display:none}
.pmodal{position:absolute;z-index:25;left:120px;right:120px;top:50px;bottom:30px;background:var(--wall);border-radius:16px;box-shadow:var(--sh-pop);display:flex;flex-direction:column;overflow:hidden}.pmodal .sheetbar{border-bottom:.5px solid var(--line);background:var(--bar);backdrop-filter:blur(20px)}
.pmodal-body{flex:1;display:grid;grid-template-columns:330px 1fr;gap:18px;padding:16px 22px;overflow:hidden}.pmodal-body.one{display:block}.pm-left,.pm-right{display:flex;flex-direction:column;gap:10px;overflow:hidden}
.pmodal.sheetm{left:170px;right:170px}
.salegrid{flex:1;display:grid;grid-template-columns:1fr 360px;gap:22px;overflow:hidden}.col{display:flex;flex-direction:column;gap:10px;overflow:hidden}.mini{transform:scale(.7);transform-origin:top left;width:143%}
.kgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.kgrid.m{grid-template-columns:1fr 1fr;gap:8px}.kgrid.m .kpi b{font-size:20px}.kgrid.m .kpi{padding:10px 12px}
.chart{padding-bottom:20px;display:flex;flex-direction:column;min-height:170px;flex:1}.bars{flex:1;display:flex;align-items:flex-end;gap:8px;padding:12px 16px 0}.bars span{flex:1;background:color-mix(in srgb,var(--primary) 25%,transparent);border-radius:6px;position:relative}.bars span.on{background:var(--primary)}.bars i{position:absolute;bottom:-17px;left:0;right:0;text-align:center;font-style:normal;font-size:10.5px;color:var(--inkFaint)}
/* 서명 시트(흰 종이) */
.a4{background:#fff;color:#1c1c1e;border-radius:10px;padding:20px 24px;border:.5px solid #d1d1d6}.a4e{font-size:11px;letter-spacing:.14em;color:#0062CC;font-weight:700}.a4t{font-size:19px;margin:4px 0}.a4s{display:flex;gap:16px;font-size:13px}.a4s b{font-size:24px}.a4s .pri{color:#0062CC}.a4m{font-size:12px;color:#6c6c70}
.a4c{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px;border-top:2px solid #1c1c1e;padding-top:8px}.srow{display:grid;grid-template-columns:28px 86px 1fr;align-items:center;height:34px;border-bottom:.5px solid #e5e5ea;font-size:12px}.srow .no{font-weight:800;text-align:center}.srow .dt small{display:block;font-size:9.5px;color:#8e8e93}.srow.plan .no,.srow.plan .dt{color:#aeaeb2}.srow .sig{width:94px;height:26px;color:#1c2b4a}.ns{font-style:normal;font-weight:800;color:#d70015}.pl{font-style:normal;color:#aeaeb2}
.a4scale{overflow:hidden;height:330px}.a4scale .a4{transform:scale(.47);transform-origin:top left;width:213%}
/* 로그인 */
.center{display:flex;align-items:center;justify-content:center;height:100%;width:100%}.loginbg{display:flex}.login{width:360px;display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center}.login .group{width:100%;text-align:left}
.appicon{width:76px;height:76px;border-radius:18px;background:linear-gradient(160deg,#5AA2FF,#0A5BD6);color:#fff;display:flex;align-items:center;justify-content:center;font-size:36px;box-shadow:0 10px 24px rgba(10,91,214,.35)}.lt{font-size:22px;font-weight:800;letter-spacing:.06em}
.form .row{gap:14px}.fl{width:70px;font-weight:600;flex-shrink:0}.fv{color:var(--inkDim)}
.phone .login{width:100%;padding:0 6px}
${t.code === "C" ? ".chip.on{background:#fff;color:#000}.sigpad{border-color:#38383A}" : ""}
${t.final ? `/* 최종: 글자 많은 카드는 흐림 없이(가볍고 또렷), 유리 느낌은 메뉴 막대·숫자 카드만 */
.group,.sumrow div{backdrop-filter:none;-webkit-backdrop-filter:none}
.kpi{background:rgba(255,255,255,.66)}
/* 보이는 모양은 그대로, 눌리는 범위만 44px로 넓힘 */
.chip,.ib,.pillbtn,.tbtn,.mc,.seg span{position:relative}.chip::after,.ib::after,.pillbtn::after,.tbtn::after,.mc::after{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:max(100%,44px);transform:translate(-50%,-50%)}
@media (prefers-reduced-transparency: reduce){.group,.kpi,.sumrow div,.tabbar,.ftab,.pseg,.pmodal .sheetbar{background:#FFFFFF;backdrop-filter:none;-webkit-backdrop-filter:none}}` : ""}
@media (max-width:700px){.doc{padding:16px 10px}.phone{transform:scale(.82);transform-origin:top left;margin:0 -60px -150px 0}}
`;

const page = (key) => {
  const t = THEMES[key];
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>아이폰 감성 시안 ${t.code} ${t.name}</title><style>${css(t)}</style></head><body><div class="doc">
  <h1>아이폰 감성 시안 ${t.code} · ${t.name}</h1><p class="lead">${t.tagline}<br>모든 이름·전화번호·금액은 가짜예요. 기능 없이 보이기만 해요. <a href="index.html">← 비교로</a></p>
  <h2>디자인 규칙</h2><div class="rules"><table>
    <tr><th>글꼴</th><td>아이폰·맥: 시스템 글꼴(SF·애플 SD 고딕) / 그 밖: Pretendard — 크기 11 · 12.5 · 13.5 · 15 · 17 · 22 · 32px(큰 제목)</td></tr>
    <tr><th>모서리</th><td>작은 것 ${t.radius.sm}px · 목록·카드 ${t.radius.md}px · 큰 카드 ${t.radius.lg}px · 칩·탭 알약 모양</td></tr>
    <tr><th>구분</th><td>${t.glass ? "반투명 유리(뒤가 흐리게 비침) + 흰 테두리 + 은은한 그림자" : "그림자 없이 회색 바탕 위 흰 그룹, 0.5px 얇은 구분선"}</td></tr>
    <tr><th>이동</th><td>휴대폰: ${t.mobileNav === "float" ? "아래 떠 있는 알약 탭 바" : "아래 탭 바(반투명)"} · PC: ${t.pcNav === "sidebar" ? "왼쪽 사이드바(아이패드 느낌)" : "위 가운데 떠 있는 알약 탭"}</td></tr>
    <tr><th>버튼·입력</th><td>큰 버튼 50px, 기본 40px, 목록 한 줄 46px 이상(손가락 기준 44px 넘김), 고르는 버튼은 회색 칸 안의 세그먼트, 켜고 끄기는 토글</td></tr></table></div>
  <div class="tokens">${Object.entries(t.c).map(([k, v]) => `<div class="tok"><i style="background:${v}"></i><div><b>${k}</b><br><code>${v}</code></div></div>`).join("")}</div>
  ${SCREENS.map(([id, title, pc, m]) => `<h2>${title}</h2><div class="frames"><div class="fwrap"><div class="fcap">PC (1280×800)</div><div class="pcbox" style="--k:.75"><div id="pc-${id}">${pc(t)}</div></div></div><div class="fwrap"><div class="fcap">휴대폰 (390×844)</div><div id="m-${id}">${m(t)}</div></div></div>`).join("")}
</div></body></html>`;
};
const indexPage = () => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>아이폰 감성 시안</title><style>body{margin:0;font-family:${FONT};background:#F2F2F7;color:#000}.doc{max-width:1000px;margin:0 auto;padding:28px 18px}a{display:block;background:#fff;border-radius:12px;padding:16px;margin:10px 0;color:inherit;text-decoration:none}a b{color:#0062CC}</style></head><body><div class="doc"><h1>아이폰 감성 디자인 시안</h1>
${Object.entries(THEMES).map(([k, t]) => `<a href="${k}.html"><b>시안 ${t.code} · ${t.name}</b><br>${t.tagline}</a>`).join("")}</div></body></html>`;

fs.mkdirSync(outDir, { recursive: true });
for (const k of Object.keys(THEMES)) fs.writeFileSync(path.join(outDir, `${k}.html`), page(k));
fs.writeFileSync(path.join(outDir, "index.html"), indexPage());
console.log("written to", outDir);
