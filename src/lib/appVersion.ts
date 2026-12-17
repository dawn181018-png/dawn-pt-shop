// 앱 새 버전 감지 — 휴대폰 홈 화면 앱은 며칠씩 다시 불러오지 않고 켜 둔 채 쓰기 때문에, 그 사이 새 버전이
// 배포되면 화면은 옛 버전 그대로다. 이때 옛 화면이 서버 기능(판매 서명 저장 등)을 부르면 서버가 그 기능을
// 찾지 못해 "판매 처리 실패"가 반복된다. 그래서 새 버전이 나왔는지 확인해 새로고침을 안내한다.

export const CURRENT_BUILD_ID: string = process.env.APP_BUILD_ID ?? "dev";

// 서버가 알려준 버전과 이 화면의 버전이 다르면 새로고침이 필요하다(값을 못 받았으면 판단하지 않는다).
export function isNewerBuild(local: string, remote: unknown): boolean {
  return typeof remote === "string" && remote.length > 0 && remote !== local;
}

// 옛 화면이 새 서버에 없는 서버 기능을 불렀을 때 Next.js가 내는 오류인지.
export function isStaleAppError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return /Server Action|older or newer deployment|failed-to-find-server-action/i.test(msg);
}

export async function fetchServerBuildId(): Promise<string | null> {
  try {
    const res = await fetch(`/api/version?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { v?: unknown };
    return typeof body.v === "string" ? body.v : null;
  } catch {
    return null;
  }
}

export async function hasNewerBuild(): Promise<boolean> {
  return isNewerBuild(CURRENT_BUILD_ID, await fetchServerBuildId());
}
