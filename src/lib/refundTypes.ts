// 환불·다운그레이드 정산 안내서 기록(관리자 화면용 모양). 계좌번호 전체는 들어 있지 않다(뒤 4자리만).
import type { RefundKind, RefundSnapshot } from "@/lib/refund";

export type RefundEventAction = "issued" | "exception_approved" | "cancelled" | "submitted";
export type RefundRecord = {
  id: string;
  productId: string;
  customerId: string;
  kind: RefundKind;
  snapshot: RefundSnapshot;
  token: string;
  expiresAt: string;
  createdAt: string;
  events: { id: string; action: RefundEventAction; reason: string | null; detail: Record<string, unknown> | null; createdAt: string }[];
  submission: {
    bank: string; accountLast4: string; accountHolder: string; privacyAgreedAt: string; contentAgreedAt: string;
    signaturePath: string; clientIp: string | null; userAgent: string | null; submittedAt: string;
  } | null;
};
