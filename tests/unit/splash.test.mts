// 로딩 화면 회귀 시험(파일 내용 검사, 가짜 데이터 없음).
// - 검은 화면 대신 DAWN 주황 로고 화면이 뜨는지: 로고 그림이 공개 폴더에 있고, 로딩 파일·관리 화면이 그 화면을 쓰는지.
// - 로고 그림 주소가 로그인 검사(미들웨어)를 거치지 않는 .png 인지(로그인 전에도 그림이 보여야 함).
// - 데이터를 다 불러오면(또는 15초가 지나면) 로고 화면이 걷히는지.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

const splash = read("src/components/DawnSplash.tsx");
const src = (splash.match(/src="([^"]+)"/) || [])[1] || "";
show("로고 그림 파일이 공개 폴더에 있음", !!src && existsSync(root + "public" + src), src);
show("로고 주소가 .png(로그인 검사 제외 대상)", /\.png$/.test(src));
const matcher = read("src/proxy.ts");
show("미들웨어가 .png 를 건너뜀", /png/.test(matcher));

const css = read("src/app/globals.css");
const block = css.slice(css.indexOf(".dawn-splash {"));
show("로고 화면이 화면 전체를 덮음", /position:\s*fixed/.test(block) && /inset:\s*0/.test(block));
show("배경이 주황(검정 아님)", /background:\s*#FF5F11/i.test(block));

show("페이지 준비 중(loading)에 로고 화면", /DawnSplash/.test(read("src/app/loading.tsx")));
const ptm = read("src/components/PTMemberManager.tsx");
show("처음 데이터 불러오는 동안 로고 화면", /\{!loaded && !splashTimedOut && <DawnSplash \/>\}/.test(ptm));
show("15초 뒤에는 로고 화면을 걷음", /setSplashTimedOut\(true\), 15000/.test(ptm));
show("홈 화면 아이콘 지정", /dawn-apple-icon\.png/.test(read("src/app/layout.tsx")) && existsSync(root + "public/dawn-apple-icon.png"));

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
console.log("\n모두 통과");
