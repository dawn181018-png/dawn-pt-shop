// 메뉴(탭) 순서 시험(파일 내용 검사, 가짜 데이터 없음).
// - PC 위쪽 메뉴 9개가 정한 순서인지, 휴대폰 더보기 목록이 같은 상대 순서인지.
// - 탭은 "몇 번째"가 아니라 화면 이름(키)으로 구분하는지 — 순서를 바꿔도 누른 탭과 다른 화면이 열리지 않게.
// - 첫 화면은 스케줄, 다른 화면에서 특정 탭으로 보내는 버튼도 이름으로 이동하는지.
// - 대리 트레이너 메뉴는 스케줄 하나 그대로인지.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const ptm = readFileSync(root + "src/components/PTMemberManager.tsx", "utf8");
let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

const first = ptm.indexOf('<div className="ptm-tabs ptm-mainnav">');
const second = ptm.indexOf('<div className="ptm-tabs ptm-mainnav">', first + 1);
const ownerNav = ptm.slice(second, ptm.indexOf("</div>", second));
const tabs = [...ownerNav.matchAll(/view === "(\w+)" \? "active" : ""\}`\} onClick=\{\(\) => setView\("(\w+)"\)\}>[^>]*\/> ([^<]+)<\/button>/g)];
const ORDER = ["schedule", "members", "forecast", "catalog", "accounting", "stats", "payroll", "delegation", "sale"];
const LABELS = ["스케줄", "고객관리", "매출 계획", "이용권 관리", "회계관리", "통계분석", "페이롤", "대리 레슨", "상품판매"];
show("PC 메뉴 순서(화면 키)", tabs.map((m) => m[2]).join() === ORDER.join(), tabs.map((m) => m[2]).join());
show("PC 메뉴 순서(이름)", tabs.map((m) => m[3].trim()).join() === LABELS.join(), tabs.map((m) => m[3].trim()).join());
show("각 탭의 강조 표시와 누르면 여는 화면이 같은 키", tabs.length === 9 && tabs.every((m) => m[1] === m[2]));

const moreList = (ptm.match(/const moreViews = \[([^\]]*)\]/) || [])[1] || "";
const moreViews = [...moreList.matchAll(/"(\w+)"/g)].map((m) => m[1]);
const moreBox = ptm.slice(ptm.indexOf('className="ptm-ftab-more"'));
const moreBtns = [...moreBox.slice(0, moreBox.indexOf("</div>")).matchAll(/go\("(\w+)"\)/g)].map((m) => m[1]);
const rel = (list: string[]) => ORDER.filter((v) => list.includes(v)).join();
show("더보기 목록이 같은 상대 순서", moreViews.join() === rel(moreViews) && moreBtns.join() === rel(moreBtns), moreBtns.join());

show("탭을 번호(몇 번째)로 고르는 코드 없음", !/setView\(\s*[\w.]+\[\s*\w+\s*\]\s*\)|tabIndex\s*===|activeTab(Index)?\s*===\s*\d/.test(ptm));
show("첫 화면은 스케줄", /const \[view, setView\] = useState\("schedule"\)/.test(ptm));
show("다른 화면에서 보내는 이동도 이름으로", [...ptm.matchAll(/setView\(([^)]*)\)/g)].every((m) => /^"\w+"$|^v$/.test(m[1].trim())));
const delegateNav = ptm.slice(first, second);
show("대리 트레이너 메뉴는 스케줄 하나 그대로", (delegateNav.match(/className="ptm-tab /g) || []).length === 1 && /스케줄/.test(delegateNav));

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
console.log("\n모두 통과");
