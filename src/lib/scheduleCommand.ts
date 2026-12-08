// 스케줄 "명령 입력창"의 문장 해석기(규칙 기반, 외부 서비스 없음).
// 이 파일은 "의도"만 만든다: 누구 / 어느 예약(날짜·시간) / 변경·취소 / 새 날짜·시간.
// 실제 저장은 화면이 쓰던 기존 함수(예약 옮기기, 예약 취소)가 그대로 한다 — 여기서는 아무것도 저장하지 않는다.
// 애매한 것(오전/오후 없는 "7시", 오늘과 같은 요일 등)은 후보를 여러 개 돌려주고, 화면이 사장님께 고르게 한다.
// 날짜 계산은 모두 한국 시간(KST) 달력 날짜 기준 — 기기 시간대와 상관없이 하루가 밀리지 않게 문자열로만 계산한다.

export type Ymd = string; // "YYYY-MM-DD"
export type DateOpt = { date: Ymd; label: string };
export type TimeOpt = { time: string; label: string }; // "HH:MM"
export type Slot = { dates: DateOpt[]; times: TimeOpt[]; dateText: string | null; timeText: string | null };

export type ParsedCommand = {
  action: "move" | "cancel" | null;
  nameText: string | null; // 문장 속 이름(“님” 뺀 것)
  exactNames: string[]; // 회원 명단과 정확히 같은 이름
  similarNames: string[]; // 비슷한 이름(정확히 같은 이름이 없을 때 후보)
  source: Slot; // 대상 예약
  target: Slot | null; // 옮길 곳(변경일 때만)
  targetDateFromSource: boolean; // 옮길 곳에 날짜가 없어서 원래 날짜를 그대로 쓴 경우
  targetTimeFromSource: boolean; // 옮길 곳에 시간이 없어서("목요일로") 원래 시간을 그대로 쓰는 경우
  unsupported: string | null; // 지원하지 않는 표현 안내
};

const pad = (n: number) => String(n).padStart(2, "0");
const WD = ["일", "월", "화", "수", "목", "금", "토"];

// ---- 한국 시간 ----
export function kstNow(now: Date = new Date()): { date: Ymd; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "0";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

// 달력 날짜 계산(UTC 정오 기준 Date로만 계산해서 시간대 영향 없음)
const toUtc = (d: Ymd) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)), 12);
const fromUtc = (t: number): Ymd => { const x = new Date(t); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
export const plusDays = (d: Ymd, n: number): Ymd => fromUtc(toUtc(d) + n * 86400000);
export const weekdayOfYmd = (d: Ymd): number => new Date(toUtc(d)).getUTCDay();
export const dayDiff = (a: Ymd, b: Ymd): number => Math.round((toUtc(a) - toUtc(b)) / 86400000);
const validYmd = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

// "12/10(목)" 같은 짧은 표시
export const shortDate = (d: Ymd): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${WD[weekdayOfYmd(d)]})`;

// ---- 날짜 ----
export function parseDate(seg: string, today: Ymd): { dates: DateOpt[]; text: string | null } {
  const ty = Number(today.slice(0, 4)), tm = Number(today.slice(5, 7));
  const yearFor = (m: number) => (m < tm - 6 ? ty + 1 : m > tm + 6 ? ty - 1 : ty); // 연말·연초 넘김
  let m = seg.match(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const mo = Number(m[2]), d = Number(m[3]), y = m[1] ? Number(m[1]) : yearFor(mo);
    return validYmd(y, mo, d) ? { dates: [{ date: `${y}-${pad(mo)}-${pad(d)}`, label: "" }], text: m[0] } : { dates: [], text: m[0] };
  }
  m = seg.match(/(?<![\d:])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d:])/);
  if (m) {
    const mo = Number(m[1]), d = Number(m[2]), y = yearFor(mo);
    return validYmd(y, mo, d) ? { dates: [{ date: `${y}-${pad(mo)}-${pad(d)}`, label: "" }], text: m[0] } : { dates: [], text: m[0] };
  }
  m = seg.match(/(오늘|금일|내일|명일|모레|글피)/);
  if (m) {
    const n = { 오늘: 0, 금일: 0, 내일: 1, 명일: 1, 모레: 2, 글피: 3 }[m[1]] as number;
    return { dates: [{ date: plusDays(today, n), label: m[1] }], text: m[0] };
  }
  m = seg.match(/(이번\s*주|이번주|금주|다음\s*주|담주|다다음\s*주)?\s*([월화수목금토일])\s*요일/);
  if (m) {
    const target = WD.indexOf(m[2]);
    const tw = weekdayOfYmd(today);
    const monday = plusDays(today, tw === 0 ? -6 : 1 - tw);
    const idx = target === 0 ? 6 : target - 1; // 월=0 … 일=6
    const which = (m[1] || "").replace(/\s/g, "");
    if (which === "이번주" || which === "금주") return { dates: [{ date: plusDays(monday, idx), label: `이번 주 ${m[2]}요일` }], text: m[0] };
    if (which === "다음주" || which === "담주") return { dates: [{ date: plusDays(monday, 7 + idx), label: `다음 주 ${m[2]}요일` }], text: m[0] };
    if (which === "다다음주") return { dates: [{ date: plusDays(monday, 14 + idx), label: `다다음 주 ${m[2]}요일` }], text: m[0] };
    // 그냥 "목요일": 다가오는 그 요일. 오늘이 그 요일이면 오늘인지 다음 주인지 애매 → 둘 다 후보
    const ahead = ((target - tw) + 7) % 7;
    if (ahead === 0) return { dates: [{ date: today, label: `오늘(${m[2]})` }, { date: plusDays(today, 7), label: `다음 주 ${m[2]}요일` }], text: m[0] };
    return { dates: [{ date: plusDays(today, ahead), label: `${m[2]}요일` }], text: m[0] };
  }
  return { dates: [], text: null };
}

// ---- 시간 ----
export function parseTime(seg: string): { times: TimeOpt[]; text: string | null } {
  if (/정오/.test(seg)) return { times: [{ time: "12:00", label: "정오" }], text: "정오" };
  const m = seg.match(/(오전|오후|아침|새벽|저녁|밤|낮)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분|\s*(반))?)/);
  if (!m) return { times: [], text: null };
  const period = m[1] || "";
  let h = Number(m[2]);
  const min = m[3] ? Number(m[3]) : m[4] ? Number(m[4]) : m[5] ? 30 : 0;
  if (h > 24 || min > 59) return { times: [], text: m[0] };
  if (h === 24) h = 0;
  const fmt = (hh: number) => `${pad(hh)}:${pad(min)}`;
  const am = /오전|아침|새벽/.test(period), pm = /오후|저녁|밤/.test(period);
  if (am) return { times: [{ time: fmt(h === 12 ? 0 : h), label: "" }], text: m[0] };
  if (pm) return { times: [{ time: fmt(h < 12 ? h + 12 : h), label: "" }], text: m[0] };
  if (period === "낮") return { times: [{ time: fmt(h >= 1 && h <= 6 ? h + 12 : h), label: "" }], text: m[0] };
  // 표시 없음: 13시 이상·0시·12시는 하나로 정해짐, 1~11시는 오전/오후 둘 다 가능 → 두 후보
  if (h >= 13 || h === 0 || h === 12) return { times: [{ time: fmt(h), label: "" }], text: m[0] };
  return { times: [{ time: fmt(h), label: `오전 ${h}시${min ? ` ${min}분` : ""}` }, { time: fmt(h + 12), label: `오후 ${h}시${min ? ` ${min}분` : ""}` }], text: m[0] };
}

// ---- 이름 ----
// 회원 명단과 정확히 같은 이름을 문장에서 찾는다(긴 이름 우선). 없으면 "○○ 님" 또는 예약/스케줄 앞 단어를 이름으로 보고
// 비슷한 이름(한 글자 차이, 포함)을 후보로 돌려준다.
const STOP = new Set(["오늘", "내일", "모레", "글피", "오전", "오후", "아침", "저녁", "새벽", "정오", "이번", "다음", "예약", "스케줄", "일정", "수업", "레슨", "변경", "취소", "해줘", "주세요"]);
function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
export function findName(text: string, names: string[]): { nameText: string | null; exact: string[]; similar: string[]; index: number; length: number } {
  const uniq = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const n of uniq) {
    const i = text.indexOf(n);
    if (i >= 0) {
      // 더 긴 다른 이름의 일부가 아닌지(예: "김민"과 "김민지") — 정렬상 긴 이름이 먼저 걸리므로 그대로 사용
      return { nameText: n, exact: [n], similar: [], index: i, length: n.length };
    }
  }
  const m = text.match(/([가-힣A-Za-z]{2,10})\s*님/) || text.match(/([가-힣]{2,4})\s*(?:회원)?\s*(?:의\s*)?(?:예약|스케줄|일정|수업|레슨)/);
  let nameText = m ? m[1] : null;
  if (nameText && STOP.has(nameText)) nameText = null;
  if (!nameText) return { nameText: null, exact: [], similar: [], index: -1, length: 0 };
  const similar = uniq.filter((n) => n !== nameText && (editDistance(n, nameText as string) <= 1 || n.includes(nameText as string) || (nameText as string).includes(n)));
  return { nameText, exact: [], similar, index: text.indexOf(nameText), length: nameText.length };
}

// ---- 문장 전체 ----
export function parseCommand(input: string, today: Ymd, names: string[]): ParsedCommand {
  const text = input.replace(/\s+/g, " ").trim();
  const isCancel = /취소/.test(text);
  const isMove = /(변경|옮겨|옮기|옮겨|바꿔|바꾸|이동|미뤄|당겨)/.test(text);
  let unsupported: string | null = null;
  if (/삭제|지워/.test(text) && !isCancel) unsupported = "삭제는 지원하지 않아요. 취소만 할 수 있어요(취소 내역이 남아요).";
  if (/매주|매일|격주|반복|전부|모두|전체/.test(text)) unsupported = "반복 예약 전체를 한꺼번에 바꾸거나 취소하는 건 지원하지 않아요. 한 회차씩 말해주세요.";
  const action: ParsedCommand["action"] = isCancel ? "cancel" : isMove ? "move" : null;

  const nm = findName(text, names);
  // 이름을 뺀 나머지에서 날짜·시간을 찾는다(이름 속 숫자/글자와 섞이지 않게)
  const rest = nm.index >= 0 ? `${text.slice(0, nm.index)} ⟂ ${text.slice(nm.index + nm.length)}` : text;

  let sourceSeg = rest, targetSeg = "";
  if (action === "move") {
    // 옮길 곳 = "⟨날짜·시간⟩로/으로" 덩어리(문장 어디에 있든, 뒤에 "스케줄 변경" 같은 말이 붙어도).
    // 여러 개면 마지막 것. 그 덩어리를 뺀 나머지가 대상 예약.
    const DATE = String.raw`(?:\d{4}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*\/\s*\d{1,2}|오늘|금일|내일|명일|모레|글피|(?:(?:이번|다음|다다음)\s*주|담주|금주)?\s*[월화수목금토일]\s*요일`;
    const TIME = String.raw`(?:오전|오후|아침|새벽|저녁|밤|낮)?\s*\d{1,2}\s*(?::\s*\d{2}|시(?:\s*\d{1,2}\s*분|\s*반)?)|정오`;
    const CHUNK = new RegExp(String.raw`((?:${DATE})\s*(?:${TIME})?|(?:${TIME}))\s*(?:으로|로)(?=\s|$|[.!?,]|변경|옮|바꿔|바꾸|이동|미뤄|당겨|해)`, "g");
    const all = [...rest.matchAll(CHUNK)];
    const last = all[all.length - 1];
    if (last && last.index !== undefined) {
      targetSeg = last[1];
      sourceSeg = `${rest.slice(0, last.index)} ${rest.slice(last.index + last[0].length)}`;
    } else {
      // "…예약을 ⟨옮길 곳⟩ …" 처럼 "로"가 없으면 목적어 표시(을/를) 뒤를 옮길 곳으로
      const obj = rest.match(/^(.*?(?:예약|스케줄|일정|수업|레슨|님|⟂)\s*(?:을|를))\s+(.*)$/);
      if (obj) { sourceSeg = obj[1]; targetSeg = obj[2]; }
    }
  }
  const sd = parseDate(sourceSeg, today), st = parseTime(sourceSeg);
  const source: Slot = { dates: sd.dates, times: st.times, dateText: sd.text, timeText: st.text };
  let target: Slot | null = null;
  let targetDateFromSource = false;
  let targetTimeFromSource = false;
  if (action === "move") {
    const td = parseDate(targetSeg, today), tt = parseTime(targetSeg);
    target = { dates: td.dates, times: tt.times, dateText: td.text, timeText: tt.text };
    if (target.dates.length === 0 && target.timeText && source.dates.length > 0) { target.dates = source.dates; targetDateFromSource = true; }
    if (target.times.length === 0 && target.dateText) targetTimeFromSource = true; // "목요일로 옮겨줘" = 시간은 그대로
  }
  return { action, nameText: nm.nameText, exactNames: nm.exact, similarNames: nm.similar, source, target, targetDateFromSource, targetTimeFromSource, unsupported };
}

// ---- 예약 찾기(화면이 넘긴 예약 목록에서) ----
export type ResLite = { id: string; customerId: string | null; date: Ymd; time: string; duration: number; status: string; type: string; seriesId: string | null };
export const hhmm = (t: string) => t.slice(0, 5);
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// 이름(회원 id들) + 날짜 후보 + 시간 후보에 맞는 예약(취소된 것은 제외하고 찾고, 없으면 취소된 것도 알려준다)
export function matchReservations(list: ResLite[], customerIds: string[], dates: Ymd[], times: string[]): ResLite[] {
  return list.filter((r) => r.type !== "misc" && r.customerId && customerIds.includes(r.customerId)
    && (dates.length === 0 || dates.includes(r.date)) && (times.length === 0 || times.includes(hhmm(r.time))));
}
// 못 찾았을 때 보여줄 "가까운 날짜" 예약 후보(그 회원의 예약 중 기준 날짜와 가까운 순, 취소 제외)
export function nearbyReservations(list: ResLite[], customerIds: string[], around: Ymd, limit = 5): ResLite[] {
  return list.filter((r) => r.type !== "misc" && r.customerId && customerIds.includes(r.customerId) && r.status !== "cancelled")
    .sort((a, b) => Math.abs(dayDiff(a.date, around)) - Math.abs(dayDiff(b.date, around)) || (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, limit);
}
// 옮길 시간대에 겹치는 다른 예약 수(취소 제외, 자기 자신 제외, 담당자·고객 상관없이)
export function overlapCount(list: ResLite[], selfId: string, date: Ymd, time: string, duration: number): number {
  const s = toMin(time), e = s + (duration || 50);
  return list.filter((r) => r.id !== selfId && r.status !== "cancelled" && r.date === date && toMin(hhmm(r.time)) < e && s < toMin(hhmm(r.time)) + (r.duration || 50)).length;
}
export const endTime = (time: string, duration: number): string => { const t = toMin(time) + (duration || 50); return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; };
export const isPast = (date: Ymd, time: string, now: { date: Ymd; minutes: number }): boolean =>
  date < now.date || (date === now.date && toMin(time) < now.minutes);
