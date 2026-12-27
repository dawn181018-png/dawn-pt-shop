"use server";

// 대표(관리자) 전용: 고객이 제출한 계좌번호 전체 보기. 로그인한 대표 본인의 권한(RLS)으로 암호문을 읽고 서버에서만 푼다.
// 대리 트레이너·회원 계정은 RLS에서 0건이라 읽을 수 없고, 여기서도 한 번 더 막는다. 로그에는 계좌번호를 남기지 않는다.
import { createClient } from "@/lib/supabase/server";
import { decryptAccount, MissingRefundKeyError } from "@/lib/refundCrypto";

export async function revealRefundAccount(requestId: string): Promise<{ ok: true; account: string } | { ok: false; error: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.app_metadata?.role) return { ok: false, error: "권한이 없어요" };
    const { data, error } = await supabase.from("refund_submissions").select("account_cipher").eq("request_id", requestId).maybeSingle();
    if (error || !data) return { ok: false, error: "제출 내용을 찾을 수 없어요" };
    return { ok: true, account: decryptAccount(data.account_cipher as string) };
  } catch (err) {
    if (err instanceof MissingRefundKeyError) return { ok: false, error: "계좌번호 열쇠(REFUND_ACCOUNT_KEY) 설정이 없어요" };
    console.error("[refund] 계좌번호 보기 실패");
    return { ok: false, error: "계좌번호를 불러오지 못했어요" };
  }
}

// 발행 전 확인: 계좌번호 암호화 열쇠가 서버에 설정돼 있는지(없으면 고객이 제출할 수 없으므로 발행을 막는다). 값은 돌려주지 않는다.
export async function refundKeyReady(): Promise<boolean> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.app_metadata?.role) return false;
  return (process.env.REFUND_ACCOUNT_KEY || "").length >= 16;
}
