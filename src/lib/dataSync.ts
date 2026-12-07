// 다른 기기에서 바꾼 내용을 F5 없이 화면에 반영하기 위한 공용 계산(순수 함수).
// - 가벼운 자동 갱신은 "보고 있는 달 앞뒤 1개월" 예약만 다시 받아, 그 범위 안의 예약만 새것으로 바꾼다(범위 밖은 그대로).
// - 받은 데이터가 지금 화면과 같으면 화면을 다시 그리지 않는다(깜빡임·스크롤 튐 방지).
// 저장·차감·잔여·매출 계산은 여기서 하지 않는다 — 화면은 기존 계산 함수가 새 데이터로 다시 계산한다.
import { addMonths } from "@/lib/formatUtils";
import type { Reservation } from "@/lib/types";

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => {
  const next = addMonths(monthStart(d), 1);
  const x = new Date(`${next}T00:00:00`);
  x.setDate(x.getDate() - 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

// 오늘과 화면에서 보고 있는 날짜들을 모두 덮는 범위: 가장 이른 달의 전달 1일 ~ 가장 늦은 달의 다음 달 말일.
export function syncWindow(todayStr: string, viewed: (string | null | undefined)[] = []): { from: string; to: string } {
  const days = [todayStr, ...viewed.filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d))].sort();
  return { from: addMonths(monthStart(days[0]), -1), to: monthEnd(addMonths(monthStart(days[days.length - 1]), 1)) };
}

// 범위(양 끝 포함) 안의 예약은 새로 받은 것으로 바꾸고, 범위 밖은 지금 것을 그대로 둔다. 처음 불러오기와 같은 순서(등록순)로 정렬.
export function mergeReservationsInWindow(current: Reservation[], fetched: Reservation[], from: string, to: string): Reservation[] {
  const kept = current.filter((r) => r.date < from || r.date > to);
  const seen = new Set(kept.map((r) => r.id));
  const merged = [...kept, ...fetched.filter((r) => !seen.has(r.id))];
  return merged.sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || "") || a.id.localeCompare(b.id));
}

// 내용이 같은지(같으면 화면 상태를 바꾸지 않는다).
export const sameData = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// "14:02 갱신" 같은 짧은 표시
export const syncTimeLabel = (t: Date) => `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
