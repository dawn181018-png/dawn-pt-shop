// 디자인 시안 3가지의 "디자인 규칙 값"(토큰). 2단계에서 앱의 한곳(공통 변수)에 그대로 옮겨 쓸 값이다.
// 모든 시안은 가짜 데이터만 쓴다.
export const THEMES = {
  a: {
    code: "A", name: "클린 블루", tagline: "미니멀 모던 — 흰 배경, 얇은 선, 넉넉한 여백, 지금 쓰는 파란색을 더 또렷하게 이어감",
    font: "Pretendard", fontNote: "본문·숫자 모두 Pretendard(무료·상업 사용 가능, OFL)",
    radius: { sm: 6, md: 10, lg: 14, pill: 999 }, shadow: { card: "none", pop: "0 12px 32px rgba(16,24,40,0.12)" }, cardBorder: true,
    c: {
      bg: "#F7F8FA", surface: "#FFFFFF", surface2: "#F2F4F7", line: "#E4E7EC", ink: "#101828", inkDim: "#5B6472", inkFaint: "#6B7383",
      primary: "#2F5BEA", primaryInk: "#FFFFFF", primaryWeak: "#EEF3FF", primaryText: "#2348C9",
      success: "#12805C", newInk: "#FFFFFF", successWeak: "#E7F6EF", warning: "#A15C00", warningWeak: "#FFF4E0", danger: "#C4261A", dangerWeak: "#FEEDEC",
      sched: "#2F5BEA", schedWeak: "#EEF3FF", done: "#6D5BD0", doneWeak: "#F1EEFD", cancelled: "#98A2B3", nowLine: "#D92D20",
      t0: "#E8B500", t1: "#3B8FD6", t2: "#8E62CC", t3: "#3E9E44",
    },
  },
  b: {
    code: "B", name: "소프트 카드", tagline: "부드러운 둥근 카드와 은은한 그림자, 파스텔 톤 상태 색 — 파란 계열(페리윙클)로 브랜드 연속성 유지",
    font: "Pretendard", fontNote: "Pretendard, 제목은 한 단계 굵게(700)",
    extra: ".tabs,.tab,.dtabs,.dtabs span,.seg,.seg span{border-radius:999px}.wb,.tl{border-left:0!important;border-radius:12px;padding-left:10px}.wb b::before,.tl1 b::before{content:\"\";display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--lc);margin-right:5px;vertical-align:1px}.kpis .kpi:nth-child(1),.mgrid4 .kpi:nth-child(1){background:var(--schedWeak)}.kpis .kpi:nth-child(2),.mgrid4 .kpi:nth-child(2){background:var(--doneWeak)}.kpis .kpi:nth-child(3),.mgrid4 .kpi:nth-child(3){background:var(--warningWeak)}.kpis .kpi:nth-child(4),.mgrid4 .kpi:nth-child(4){background:var(--successWeak)}.ticket{border:0;box-shadow:var(--sh-card)}.btn.primary{box-shadow:0 6px 16px rgba(79,95,232,.28)}",
    radius: { sm: 10, md: 14, lg: 20, pill: 999 }, shadow: { card: "0 4px 18px rgba(36,42,92,0.07)", pop: "0 16px 40px rgba(36,42,92,0.16)" }, cardBorder: false,
    c: {
      bg: "#F3F4FA", surface: "#FFFFFF", surface2: "#F6F7FC", line: "#E8EAF4", ink: "#1D2136", inkDim: "#5E6582", inkFaint: "#6E7590",
      primary: "#4F5FE8", primaryInk: "#FFFFFF", primaryWeak: "#ECEEFE", primaryText: "#3B48C4",
      success: "#13805A", newInk: "#FFFFFF", successWeak: "#E3F5EC", warning: "#9A5B00", warningWeak: "#FFF2DC", danger: "#BF2E24", dangerWeak: "#FDEBEA",
      sched: "#4F5FE8", schedWeak: "#ECEEFE", done: "#6650D2", doneWeak: "#EFEBFE", cancelled: "#A0A6BD", nowLine: "#E0504A",
      t0: "#E6B000", t1: "#4A97DD", t2: "#9466D6", t3: "#43A24A",
    },
  },
  c: {
    code: "C", name: "프리미엄 나이트", tagline: "짙은 네이비 바탕에 샴페인 골드 포인트 — 센터 브랜드 느낌이 강한 고급스러운 다크 톤",
    font: "Pretendard", fontNote: "Pretendard, 숫자·제목은 자간을 살짝 좁혀 단단하게",
    extra: ".brand,.logo{font-weight:600}.mtitle,.wlabel,.kpi b,.ym,.mhead b{letter-spacing:-.03em}.tab.on,.btn.primary{background:linear-gradient(180deg,#E3C68C,#C9A462)}.screen.hero{background:radial-gradient(900px 500px at 50% -10%,#2A2416,transparent),var(--bg)}",
    radius: { sm: 8, md: 12, lg: 16, pill: 999 }, shadow: { card: "0 1px 0 rgba(255,255,255,0.04) inset", pop: "0 20px 48px rgba(0,0,0,0.5)" }, cardBorder: true,
    c: {
      bg: "#0D1117", surface: "#151A22", surface2: "#1B212B", line: "#29303C", ink: "#EEF1F5", inkDim: "#A6AEBB", inkFaint: "#8C95A5",
      primary: "#D6B676", primaryInk: "#1A1408", primaryWeak: "#2A2518", primaryText: "#E5C98F",
      success: "#4CC594", newInk: "#0D1117", successWeak: "#14291F", warning: "#F0B44C", warningWeak: "#2C2312", danger: "#FF6B5E", dangerWeak: "#2E1716",
      sched: "#86A8FF", schedWeak: "#182238", done: "#B5A2FF", doneWeak: "#221D36", cancelled: "#6E7787", nowLine: "#FF6B5E",
      t0: "#F2C94C", t1: "#6BB3F0", t2: "#B78BF0", t3: "#6BCB6F",
    },
  },
};
