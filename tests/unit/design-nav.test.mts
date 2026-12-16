// 디자인 2단계(B안 iOS 글래스) 회귀 시험(파일 내용 검사, 가짜 데이터 없음).
// - 메뉴: PC 위 메뉴의 화면 9개가 휴대폰 아래 탭 바(4개) + 더보기(5개)에 빠짐없이 들어 있는지.
// - 휴대폰 탭 바가 창(시트)·예약 메뉴보다 아래층인지(창을 가리지 않게).
// - 글꼴: 외부(구글) 글꼴을 첫 화면에서 기다리지 않고, 앱 안에 포함된 Pretendard 조각 글꼴을 쓰는지.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

const ptm = read("src/components/PTMemberManager.tsx");
const navAt = ptm.indexOf('<div className="ptm-tabs ptm-mainnav">', ptm.indexOf('<div className="ptm-tabs ptm-mainnav">') + 1); // 두 번째 = 관리자 메뉴(첫 번째는 대리 레슨용)
const nav = ptm.slice(navAt);
const pcViews = [...nav.slice(0, nav.indexOf("</div>")).matchAll(/setView\("(\w+)"\)/g)].map((m) => m[1]);
const ftab = ptm.slice(ptm.indexOf('<nav className="ptm-ftab"'), ptm.indexOf("</nav>"));
const barViews = [...ftab.matchAll(/go\("(\w+)"\)/g)].map((m) => m[1]);
const moreList = (ptm.match(/const moreViews = \[([^\]]*)\]/) || [])[1] || "";
const moreViews = [...moreList.matchAll(/"(\w+)"/g)].map((m) => m[1]);
const moreBox = ptm.slice(ptm.indexOf('className="ptm-ftab-more"'));
const moreBtns = [...moreBox.slice(0, moreBox.indexOf("</div>")).matchAll(/go\("(\w+)"\)/g)].map((m) => m[1]);
show("PC 메뉴 화면 9개", pcViews.length === 9, pcViews.join(","));
show("휴대폰 탭 바 4개(스케줄·고객·판매·회계)", barViews.join(",") === "schedule,members,sale,accounting", barViews.join(","));
show("더보기 버튼 = 더보기 목록", moreBtns.slice().sort().join() === moreViews.slice().sort().join(), moreBtns.join(","));
const missing = pcViews.filter((v) => !barViews.includes(v) && !moreViews.includes(v));
show("PC 메뉴의 모든 화면이 휴대폰에서도 갈 수 있다", missing.length === 0, missing.join(","));
show("대리 레슨 모드에서는 아래 탭 바를 만들지 않는다", /\{!isDelegate && \(\(\) => \{\s*const moreViews/.test(ptm));

const css = read("src/components/ptm.css");
const z = (sel: string) => { const all = [...css.matchAll(new RegExp(`\\${sel}\\s*\\{[^}]*z-index:(\\d+)`, "g"))].map((m) => Number(m[1])); return all.length ? Math.max(...all) : NaN; };
show("탭 바가 창(시트)보다 아래층", z(".ptm-ftab") < z(".ptm-overlay"), `${z(".ptm-ftab")} < ${z(".ptm-overlay")}`);
show("탭 바가 예약 메뉴보다 아래층", z(".ptm-ftab") < z(".ptm-ctx-overlay"), `${z(".ptm-ftab")} < ${z(".ptm-ctx-overlay")}`);
show("PC에서는 탭 바를 숨긴다", /\.ptm-ftab, \.ptm-ftab-more-back \{ display:none; \}/.test(css));
show("외부 구글 글꼴을 불러오지 않는다", !/fonts\.googleapis\.com/.test(css));
show("Oswald·Inter 이름이 남아 있지 않다", !/'Oswald'|'Inter'/.test(css));
const layout = read("src/app/layout.tsx");
show("앱 안에 포함된 Pretendard 조각 글꼴을 쓴다", /pretendard\/dist\/web\/variable\/pretendardvariable-dynamic-subset\.css/.test(layout));

// 휴대폰 회계 결제 내역: 표 대신 카드, 누르면 PC와 같은 수정 창
const payCards = ptm.slice(ptm.indexOf('<div className="pay-cards">'), ptm.indexOf('<div className="ptm-table-wrap">', ptm.indexOf('<div className="pay-cards">')));
show("휴대폰 결제 내역은 카드로", /\{isMobileSchedule \? \(\s*\/\/[^\n]*\n\s*<div className="pay-cards">/.test(ptm));
show("카드를 누르면 기존 수정 창(잔금/판매)", /openCollectionEdit\(r\.collection\) : openPayEdit\(r\)/.test(payCards) && /setPayHistoryRow\(r\)/.test(payCards) && /setReceiptView/.test(payCards));

// 휴대폰 스케줄 달력 납작하게(2026-12-09): 날짜 줄 간격을 줄여 시간표가 더 보이게 — 휴대폰 폭에서만, 막대는 숫자 바로 아래
const cssAll = read("src/components/ptm.css");
const calAt = cssAll.lastIndexOf("달력을 위아래로 납작하게");
const cal = calAt > 0 ? cssAll.slice(calAt, cssAll.indexOf("\n}\n", calAt)) : "";
show("휴대폰 달력 압축 규칙이 있음", calAt > 0);
show("휴대폰 폭에서만 적용", /@media \(max-width: 640px\)/.test(cal) && /\.ptm-root\.ptm-msched \.ptm-mcal-cell \{[^}]*height:20px/.test(cal));
show("날짜 줄 사이 간격(막대가 위 날짜에 붙어 보이게)", /\.ptm-mcal-grid \{ row-gap:4px; \}/.test(cal));

// 스케줄 명령 칸 X(모두 지우기) 버튼(2026-12-09): 글자가 있을 때만 보이고, 누르면 글자·틀린 명령 안내를 지우고 다시 입력칸에 커서
const scb = read("src/components/ScheduleCommandBox.tsx");
show("명령 칸에 X 버튼(글자 있을 때만)", /\{text && \(\s*<button type="button" className="scb-clear" onClick=\{clearText\}/.test(scb));
show("X 누르면 글자·안내 지우고 다시 입력", /const clearText = \(\) => \{ setText\(""\); setMsg\(null\); inputRef\.current\?\.focus\(\); \};/.test(scb));
show("X 자리만큼 글자 칸 오른쪽 여백", /\.scb-input \{[^}]*padding:0 40px 0 12px/.test(cssAll) && /\.scb-clear \{[^}]*width:36px; height:36px/.test(cssAll));

// 페이롤(2026-12-09): 관리자 화면에서만, 규칙 안내 글, 숫자 카드 2열(휴대폰), 빈 달 안내, 비율 변경 전 확인 창
const pr = read("src/components/PayrollView.tsx");
show("페이롤은 관리자 화면에서만", /\{view === "payroll" && !isDelegate && \(\s*<PayrollView/.test(ptm));
show("대리 메뉴에 페이롤 없음", !/setView\("payroll"\)/.test(ptm.slice(ptm.indexOf('<div className="ptm-tabs ptm-mainnav">'), ptm.indexOf('<div className="ptm-tabs ptm-mainnav">', ptm.indexOf('<div className="ptm-tabs ptm-mainnav">') + 1))));
show("규칙 안내(완료 기준·NO SHOW 별도)", pr.includes("완료 처리된 레슨 기준") && pr.includes("NO SHOW는 금액에 넣지 않고 따로 표시"));
show("빈 달 안내", pr.includes("해당 월에 완료된 레슨이 없습니다"));
show("비율 변경 전 확인 창", /setConfirm\(\{ key: edit\.key, pct, from: edit\.from \}\)/.test(pr) && pr.includes("그 전 달 급여는 그대로예요"));
show("휴대폰 숫자 카드 2열", /@media \(max-width: 640px\) \{\s*\.pr-cards \{ grid-template-columns:repeat\(2, minmax\(0, 1fr\)\)/.test(cssAll));

// 휴대폰 예약 메뉴(2026-12-16): 화면 아래 시트 + 안에서 스크롤, PC는 남은 화면 높이까지만
show("휴대폰 예약 메뉴는 아래 시트", /className=\{`ptm-ctx-menu\$\{isMobileSchedule \? " sheet" : ""\}`\}/.test(ptm));
show("PC 예약 메뉴 높이 = 남은 화면 높이", /maxHeight: Math\.max\(160, window\.innerHeight - Math\.max\(8, ctxMenu\.y\) - 8\)/.test(ptm));
show("시트 메뉴 안에서 스크롤", /\.ptm-ctx-menu\.sheet \{[^}]*overflow-y:auto;[^}]*touch-action:pan-y;/.test(cssAll) && /\.ptm-ctx-menu\.sheet \{[^}]*max-height:calc\(100dvh/.test(cssAll));

if (fail) { console.log(`\n실패 ${fail}건`); process.exit(1); }
console.log("\n디자인 메뉴·글꼴 시험 통과");
