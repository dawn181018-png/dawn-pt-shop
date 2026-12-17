// 새 버전 감지 회귀 시험(가짜 값만 사용, DB 없음).
// 문제: 홈 화면 앱을 켜 둔 사이 새 버전이 배포되면, 옛 화면의 판매 서명 저장(서버 기능)이 매번 실패했다.
// - 버전 비교·오류 판별이 맞는지, 판매 화면이 저장 전에 새 버전을 확인하고 실패 이유를 보여주는지,
//   관리 화면이 새로고침 안내 띠를 띄우는지, 대리 계정도 버전 확인 주소를 쓸 수 있는지 확인한다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isNewerBuild, isStaleAppError } from "@/lib/appVersion";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

show("같은 버전이면 새로고침 필요 없음", !isNewerBuild("dpl_a", "dpl_a"));
show("다른 버전이면 새로고침 필요", isNewerBuild("dpl_a", "dpl_b"));
show("버전을 못 받으면 판단 안 함(null)", !isNewerBuild("dpl_a", null));
show("버전을 못 받으면 판단 안 함(빈 값)", !isNewerBuild("dpl_a", ""));
show("버전이 문자가 아니면 판단 안 함", !isNewerBuild("dpl_a", 123));

const nextMsg = "Failed to find Server Action. This request might be from an older or newer deployment.\nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action";
show("옛 화면 서버 기능 오류를 알아봄", isStaleAppError(new Error(nextMsg)));
show("Server Action \"abc\" was not found 도 알아봄", isStaleAppError(new Error('Server Action "abc" was not found on the server.')));
show("일반 오류는 옛 화면 오류 아님", !isStaleAppError(new Error("invalid_customer")));
show("빈 값은 옛 화면 오류 아님", !isStaleAppError(undefined));

const wizard = read("src/components/ProductSaleWizard.tsx");
const complete = wizard.slice(wizard.indexOf("const completeSale"), wizard.indexOf("return (", wizard.indexOf("const completeSale")));
show("판매 저장 전에 새 버전 확인", complete.indexOf("hasNewerBuild()") > -1 && complete.indexOf("hasNewerBuild()") < complete.indexOf("insertPendingSale"));
show("판매 실패 시 실제 이유를 보여줌", /saleFailReason\(e\)/.test(complete));
show("옛 화면 오류면 새로고침 안내", /isStaleAppError\(e\)/.test(complete) && /onStaleApp\?\.\(\)/.test(complete));
show("판매 실패 시 서명 대기 건 취소는 그대로", /cancelPendingSale\(pendingId\)/.test(complete));

const mgr = read("src/components/PTMemberManager.tsx");
show("관리 화면이 새 버전 안내 띠를 띄움", /ptm-update-bar/.test(mgr) && /window\.location\.reload\(\)/.test(mgr));
show("판매 화면 두 곳 모두 안내 연결", (mgr.match(/onStaleApp=\{\(\) => setNewVersion\(true\)\}/g) || []).length === 2);
show("다시 돌아올 때 버전 확인", /visibilitychange/.test(mgr) && /hasNewerBuild\(\)/.test(mgr));

const route = read("src/app/api/version/route.ts");
show("버전 주소는 저장(캐시) 안 함", /no-store/.test(route) && /force-dynamic/.test(route));
show("대리 계정도 버전 주소 사용 가능", /\/api\/version/.test(read("src/lib/supabase/middleware.ts")));
show("배포마다 바뀌는 버전 값 사용", /VERCEL_DEPLOYMENT_ID/.test(read("next.config.ts")));

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
console.log("\n모두 통과");
