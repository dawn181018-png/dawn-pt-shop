import type { Metadata } from "next";
import { loadRefundView } from "@/lib/supabase/refundServer";
import RefundView from "./RefundView";

// 고객이 로그인 없이 여는 환불·다운그레이드 정산 안내 화면. 검색엔진 수집 대상에서 제외한다.
export const metadata: Metadata = {
  title: "DAWN FITNESS 정산 안내",
  robots: { index: false, follow: false },
};

export default async function RefundPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await loadRefundView(token);
  return <RefundView token={token} initialView={view} />;
}
