// 아이폰 감성 시안 3가지(2차)의 디자인 규칙 값. 모두 파란색(아이폰 기본 파랑 계열)으로 브랜드를 이어간다.
// 글자 색은 아이폰의 "고대비(접근성) 색"을 써서 흰/검정 바탕에서 읽기 기준을 맞춘다.
export const THEMES = {
  a: {
    code: "A", name: "iOS 라이트", tagline: "아이폰 '설정' 앱 같은 회색 바탕 + 흰 둥근 그룹 목록, 얇은 구분선, 큰 제목, 아래 탭 바",
    mobileNav: "tabbar", pcNav: "sidebar", glass: false, wallpaper: null,
    radius: { sm: 8, md: 12, lg: 14 }, shadow: { card: "none", pop: "0 18px 50px rgba(0,0,0,0.18)" },
    c: {
      bg: "#F2F2F7", surface: "#FFFFFF", surface2: "#F2F2F7", fill: "rgba(118,118,128,0.12)", line: "#E3E3E8", ink: "#000000", inkDim: "#6C6C70", inkFaint: "#6E6E73",
      primary: "#0071E3", primaryInk: "#FFFFFF", primaryWeak: "#E6F0FF", primaryText: "#0062CC",
      sched: "#0071E3", schedWeak: "#E9F2FF", done: "#8944AB", doneWeak: "#F5EDFA", danger: "#D70015", dangerWeak: "#FFECEE", success: "#1F7A36", successWeak: "#E8F6EC", newInk: "#FFFFFF",
      warning: "#C93400", warningWeak: "#FFF1E5", nowLine: "#FF3B30", t0: "#FFCC00", t1: "#32ADE6", t2: "#AF52DE", t3: "#34C759", bar: "rgba(249,249,249,0.86)",
    },
  },
  b: {
    code: "B", name: "iOS 글래스", tagline: "은은한 파란 그라데이션 배경 위에 반투명 유리 카드(위젯 느낌), 크게 둥근 모서리, 떠 있는 알약 모양 탭 바",
    mobileNav: "float", pcNav: "floatTop", glass: true,
    wallpaper: "radial-gradient(900px 520px at 10% -5%,#CFE1FF 0%,transparent 60%),radial-gradient(800px 600px at 105% 30%,#E5DDFF 0%,transparent 55%),radial-gradient(700px 500px at 30% 110%,#D6F1FF 0%,transparent 60%),#EEF2FA",
    radius: { sm: 12, md: 18, lg: 24 }, shadow: { card: "0 8px 30px rgba(31,52,120,0.10)", pop: "0 24px 60px rgba(31,52,120,0.22)" },
    c: {
      bg: "#EEF2FA", surface: "rgba(255,255,255,0.62)", surfaceSolid: "#F4F7FD", surface2: "rgba(255,255,255,0.55)", fill: "rgba(118,118,128,0.12)", line: "rgba(60,60,67,0.14)", ink: "#0B0D12", inkDim: "#575B66", inkFaint: "#5F636E",
      primary: "#0A66DC", primaryInk: "#FFFFFF", primaryWeak: "rgba(10,102,220,0.12)", primaryText: "#0050C7",
      sched: "#0A6CFF", schedWeak: "rgba(10,108,255,0.12)", done: "#7A3FA6", doneWeak: "rgba(175,82,222,0.14)", danger: "#C9001C", dangerWeak: "rgba(255,59,48,0.13)", success: "#1F7A36", successWeak: "rgba(52,199,89,0.16)", newInk: "#FFFFFF",
      warning: "#B83000", warningWeak: "rgba(255,149,0,0.16)", nowLine: "#FF3B30", t0: "#FFCC00", t1: "#32ADE6", t2: "#AF52DE", t3: "#34C759", bar: "rgba(255,255,255,0.55)",
    },
  },
  c: {
    code: "C", name: "iOS 다크", tagline: "아이폰 다크 모드 그대로 — 완전 검정 바탕에 짙은 회색 카드, 밝은 파랑 포인트, 저녁·실내에서 눈이 편함",
    mobileNav: "tabbar", pcNav: "sidebar", glass: false, wallpaper: null,
    radius: { sm: 8, md: 12, lg: 14 }, shadow: { card: "none", pop: "0 18px 50px rgba(0,0,0,0.6)" },
    c: {
      bg: "#000000", surface: "#1C1C1E", surface2: "#2C2C2E", fill: "rgba(118,118,128,0.24)", line: "#38383A", ink: "#FFFFFF", inkDim: "#AEAEB2", inkFaint: "#98989F",
      primary: "#0A6CFF", primaryInk: "#FFFFFF", primaryWeak: "#0B2A4D", primaryText: "#5AB0FF",
      sched: "#0A84FF", schedWeak: "#10243C", done: "#DA8FFF", doneWeak: "#2B1C36", danger: "#FF6961", dangerWeak: "#3A1715", success: "#30D158", successWeak: "#10301B", newInk: "#000000",
      warning: "#FFB340", warningWeak: "#3A2A0E", nowLine: "#FF453A", t0: "#FFD60A", t1: "#64D2FF", t2: "#BF5AF2", t3: "#30D158", bar: "rgba(22,22,24,0.86)",
    },
  },
};

// 최종 시안(B 확정 · 2026-12-08): B와 같은 모양에, 지적된 두 가지를 보완한다.
//  1) 또렷함 — 시간표·목록·표처럼 글자가 많은 카드는 덜 투명하게(흰색 80%), 숫자 카드·메뉴만 유리 느낌 유지
//  2) 가벼움 — 흐림(블러) 효과는 메뉴 막대·숫자 카드에만, "투명도 줄이기"를 켠 기기에서는 불투명 카드로
THEMES.final = {
  ...THEMES.b, code: "B 최종", name: "iOS 글래스 (최종)", final: true,
  tagline: "B안 확정 — 표·시간표·목록은 더 또렷하게(흰색 80%), 유리 효과는 메뉴 막대와 숫자 카드에만, 손가락 영역 44px",
  c: { ...THEMES.b.c, surface: "rgba(255,255,255,0.80)", surfaceSolid: "#F8FAFE", bar: "rgba(255,255,255,0.62)" },
};
