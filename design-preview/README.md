# 디자인 시안 (1단계 · 보기 전용)

- 앱 코드와 분리된 시안이에요. 가짜 데이터만 쓰고, 로그인·DB 연결·기능이 없어요.
- `a.html`(클린 블루) · `b.html`(소프트 카드) · `c.html`(프리미엄 나이트) · `index.html`(비교)
- 디자인 규칙 값: `themes.mjs` — 2단계에서 앱의 공통 변수로 그대로 옮겨 쓸 값이에요.
- 다시 만들기: `node design-preview/build.mjs` (글꼴은 Pretendard CDN을 불러와요. 인터넷 연결 필요)
- 화면 이미지: `png/overview-*.png`(한눈에 비교), `png/screens/*.png`(화면별, PC 1280×800 · 휴대폰 390×844)
- 글꼴: Pretendard (SIL Open Font License — 무료·상업 사용 가능)
