"use server";

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { findRefundByToken, loadRefundView, type RefundViewData } from "@/lib/supabase/refundServer";
import { accountLast4, BANKS, isValidAccountNumber, isValidRefundToken, onlyDigits } from "@/lib/refund";
import { encryptAccount, MissingRefundKeyError } from "@/lib/refundCrypto";

const MAX_SIGNATURE_DATA_URL_LENGTH = 700_000;
const PNG_PREFIX = "data:image/png;base64,";
const ERRORS: Record<string, string> = {
  invalid_token: "유효하지 않은 링크예요. 센터에 문의해주세요",
  cancelled: "센터에서 취소한 안내예요. 새로 받은 링크로 진행해주세요",
  already_submitted: "이미 제출이 끝난 안내예요",
  expired: "링크 유효기간이 지났어요. 센터에 새 링크를 요청해주세요",
};
const GENERIC = "제출에 실패했어요. 잠시 후 다시 시도해주세요";

export type RefundSubmitInput = { bank: string; accountNumber: string; accountHolder: string; privacyAgreed: boolean; contentAgreed: boolean; signatureDataUrl: string };

// 고객이 정산 내역 확인 → 계좌 입력 → 동의 → 서명 → 최종 확인 뒤 "제출"을 누르면 호출된다.
// 계좌번호는 여기서 암호화한 값만 DB로 보내고, 로그·오류 문구에는 어떤 경우에도 넣지 않는다.
export async function submitRefund(token: string, input: RefundSubmitInput): Promise<{ ok: true; view: RefundViewData } | { ok: false; error: string }> {
  try {
    if (!isValidRefundToken(token)) return { ok: false, error: ERRORS.invalid_token };
    const digits = onlyDigits(input.accountNumber || "");
    const holder = (input.accountHolder || "").trim();
    if (!(BANKS as readonly string[]).includes(input.bank)) return { ok: false, error: "은행을 선택해주세요" };
    if (!isValidAccountNumber(digits)) return { ok: false, error: "계좌번호를 숫자로 정확히 입력해주세요(8~16자리)" };
    if (!holder || holder.length > 40) return { ok: false, error: "예금주를 입력해주세요" };
    if (!input.privacyAgreed || !input.contentAgreed) return { ok: false, error: "동의 항목에 모두 체크해주세요" };
    const sig = input.signatureDataUrl || "";
    if (!sig.startsWith(PNG_PREFIX) || sig.length > MAX_SIGNATURE_DATA_URL_LENGTH) return { ok: false, error: "서명을 확인할 수 없어요. 다시 서명해주세요" };
    const bytes = Buffer.from(sig.slice(PNG_PREFIX.length), "base64");
    if (bytes.length < 100) return { ok: false, error: "서명을 확인할 수 없어요. 다시 서명해주세요" };

    const row = await findRefundByToken(token);
    if (!row) return { ok: false, error: ERRORS.invalid_token };
    // 서명 사진을 올리기 전에 지금도 받을 수 있는 상태인지 먼저 확인(최종 확인은 DB 함수가 한 번 더 한다)
    const current = await loadRefundView(token);
    if (current.state !== "issued") {
      const map: Record<string, string> = { cancelled: ERRORS.cancelled, expired: ERRORS.expired, submitted: ERRORS.already_submitted, invalid: ERRORS.invalid_token };
      return { ok: false, error: map[current.state] || GENERIC };
    }
    const cipher = encryptAccount(digits); // 열쇠가 없으면 저장하지 않는다(평문 저장 금지)

    const h = await headers();
    const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || null;
    const ua = h.get("user-agent");

    const admin = createAdminClient();
    const path = `${row.owner_id}/refunds/${row.id}-${Date.now()}.png`;
    const { error: upErr } = await admin.storage.from("signatures").upload(path, bytes, { contentType: "image/png", upsert: false });
    if (upErr) { console.error("[refund] 서명 업로드 실패:", upErr.message); return { ok: false, error: GENERIC }; }

    const now = new Date().toISOString();
    const { error } = await admin.rpc("submit_refund_request", {
      p_token: token, p_bank: input.bank, p_account_cipher: cipher, p_account_last4: accountLast4(digits), p_account_holder: holder,
      p_signature_path: path, p_privacy_agreed_at: now, p_content_agreed_at: now, p_client_ip: ip, p_user_agent: ua,
    });
    if (error) {
      const known = Object.keys(ERRORS).find((k) => error.message.includes(k));
      if (!known) console.error("[refund] 제출 저장 실패:", error.code || "db_error");
      return { ok: false, error: known ? ERRORS[known] : GENERIC };
    }
    return { ok: true, view: await loadRefundView(token) };
  } catch (err) {
    if (err instanceof MissingRefundKeyError) console.error("[refund] REFUND_ACCOUNT_KEY 설정이 없어 제출을 받지 않음");
    else console.error("[refund] 예상치 못한 오류");
    return { ok: false, error: GENERIC };
  }
}
