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

// 앱을 여는 순간(서버가 첫 화면을 보내기 전)의 검은 화면 대책: 홈 화면 앱 정보 + 아이폰 기종별 시작 그림
const layout = read("src/app/layout.tsx");
const sizes = [...layout.matchAll(/\[(\d+), (\d+), (\d)\],/g)].map((m) => [+m[1], +m[2], +m[3]]);
show("아이폰 시작 그림 기종 목록 10개 이상", sizes.length >= 10, String(sizes.length));
const missing = sizes.filter(([w, h, r]) => !existsSync(`${root}public/startup/dawn-${w * r}x${h * r}.png`));
show("기종별 시작 그림 파일이 모두 있음", missing.length === 0, JSON.stringify(missing));
show("홈 화면 앱으로 열기 + 시작 그림 등록", /appleWebApp:\s*\{[\s\S]*capable: true[\s\S]*startupImage/.test(layout));
show("예전 아이폰용 앱 표시", /name="apple-mobile-web-app-capable" content="yes"/.test(layout));
const mf = read("src/app/manifest.ts");
show("앱 정보 배경색이 주황", /background_color: "#FF5F11"/.test(mf));
const icons = [...mf.matchAll(/src: "([^"]+)"/g)].map((m) => m[1]);
show("앱 정보 아이콘 파일이 있음", icons.length >= 2 && icons.every((i) => existsSync(root + "public" + i)), icons.join(","));
show("앱 정보 파일은 로그인 검사 없이 열림", /manifest\.webmanifest\|/.test(matcher));

// 시작 그림 → 앱 안 로고 화면에서 로고 자리가 같게(2026-12-14): 시작 그림을 만든 기종마다 홈 화면 앱에서만 상태 표시줄 절반만큼 올림
const heights = [...new Set(sizes.map(([, h]) => h))];
const miss = heights.filter((h) => !css.includes(`@media (display-mode: standalone) and (device-height: ${h}px) { .dawn-splash-logo { transform: translateY(calc((100vh - ${h}px) / 2)); } }`));
show("기종별 로고 자리 맞춤 규칙(홈 화면 앱에서만)", heights.length >= 10 && miss.length === 0, JSON.stringify(miss));
show("로고 크기는 시작 그림과 같음(화면 폭 70%, 최대 320)", /\.dawn-splash-logo \{\s*width: min\(70vw, 320px\);/.test(css)));

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
console.log("\n모두 통과");
