// 환불·다운그레이드 정산 안내 링크(/refund/[token])의 서버 전용 조회. 고객은 로그인하지 않으므로 표를 anon에게 열지 않고,
// 서버에서 service_role로 "토큰이 일치하는 한 건"만 읽어 화면에 필요한 값만 돌려준다. 브라우저 코드에서 import하지 않는다.
// 잘못된·만료된·취소된 링크는 개인정보 없이 상태만 돌려준다. 계좌번호는 어떤 경우에도 돌려주지 않는다(뒤 4자리만).
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidRefundToken, refundStatus, type RefundSnapshot } from "@/lib/refund";

export type RefundRow = { id: string; owner_id: string; snapshot: RefundSnapshot; expires_at: string; kind: string };

export type RefundViewData =
  | { state: "invalid" }
  | { state: "cancelled" }
  | { state: "expired" }
  | { state: "unavailable" }
  | { state: "issued"; snapshot: RefundSnapshot; expiresAt: string }
  | { state: "submitted"; snapshot: RefundSnapshot; submittedAt: string; bank: string; accountLast4: string; accountHolder: string };

export async function findRefundByToken(token: string): Promise<RefundRow | null> {
  if (!isValidRefundToken(token)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.from("refund_requests").select("id, owner_id, snapshot, expires_at, kind").eq("token", token).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as RefundRow | null) ?? null;
}

export async function loadRefundView(token: string): Promise<RefundViewData> {
  try {
    const row = await findRefundByToken(token);
    if (!row) return { state: "invalid" };
    const admin = createAdminClient();
    const [{ data: sub, error: e1 }, { data: ev, error: e2 }] = await Promise.all([
      admin.from("refund_submissions").select("submitted_at, bank, account_last4, account_holder").eq("request_id", row.id).maybeSingle(),
      admin.from("refund_request_events").select("id").eq("request_id", row.id).eq("action", "cancelled").limit(1),
    ]);
    if (e1 || e2) throw new Error((e1 || e2)!.message);
    const st = refundStatus({ submitted: !!sub, cancelled: (ev || []).length > 0, expiresAt: row.expires_at });
    if (st === "cancelled") return { state: "cancelled" };
    if (st === "expired") return { state: "expired" };
    if (st === "submitted" && sub) {
      return { state: "submitted", snapshot: row.snapshot, submittedAt: sub.submitted_at as string, bank: sub.bank as string, accountLast4: sub.account_last4 as string, accountHolder: sub.account_holder as string };
    }
    return { state: "issued", snapshot: row.snapshot, expiresAt: row.expires_at };
  } catch (err) {
    console.error("[refund] 정산 안내 조회 실패:", err instanceof Error ? err.message : "unknown");
    return { state: "unavailable" };
  }
}
