"use client";

// 영수증·계약서 창의 "계약서" 칸: 이 판매 건에 서명된 계약서가 있으면, 서명이 들어간 계약서를 그림(PNG)으로
// 받는다(휴대폰은 공유 창 → 카카오톡 보내기·사진 저장, PC는 파일 내려받기). DB는 읽기만 한다.
import { useEffect, useState } from "react";
import { FileDown } from "lucide-react";
import * as db from "@/lib/db";
import type { ContractSignature, Product } from "@/lib/types";
import { canvasToPngBlob, contractFileName, drawContractCanvas, koDateTime, saveOrShareImage } from "@/lib/contractImage";

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("서명 그림을 열 수 없어요")); };
    img.src = url;
  });
}

type Props = { product: Product | undefined; customerName: string; flash: (msg: string, ms?: number) => void };

export default function ContractDownload({ product, customerName, flash }: Props) {
  const productId = product?.id;
  const [sig, setSig] = useState<ContractSignature | null | undefined>(undefined); // undefined = 불러오는 중
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!productId) return;
    let alive = true;
    db.getContractSignatureForProduct(productId)
      .then((s) => { if (alive) { setSig(s); setFailed(false); } })
      .catch(() => { if (alive) { setSig(null); setFailed(true); } });
    return () => { alive = false; };
  }, [productId]);

  const download = async () => {
    if (!sig || !product || busy) return;
    setBusy(true);
    try {
      const signature = await loadImage(await db.downloadSignatureBlob(sig.signatureUrl));
      const canvas = drawContractCanvas({ customerName, product, signedAt: sig.signedAt, contractVersion: sig.contractVersion, signature });
      const blob = await canvasToPngBlob(canvas);
      const r = await saveOrShareImage(blob, contractFileName(sig.signedAt));
      if (r === "downloaded") flash("계약서 그림을 내려받았어요");
    } catch (e) {
      flash(`계약서 만들기 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ptm-contract-dl">
      <div className="ptm-contract-dl-title">계약서 (서명 포함)</div>
      {!product ? (
        <div className="ptm-no-product-msg">판매 건을 찾을 수 없어요</div>
      ) : sig === undefined ? (
        <div className="ptm-receipt-loading">계약서 확인 중…</div>
      ) : sig === null ? (
        <div className="ptm-no-product-msg">{failed ? "계약서 기록을 불러오지 못했어요. 잠시 후 다시 열어주세요" : "이 판매 건은 서명한 계약서가 없어요"}</div>
      ) : (
        <>
          <div className="ptm-contract-dl-meta">서명일시 {koDateTime(sig.signedAt, true)}</div>
          <button className="ptm-save-btn" style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }} disabled={busy} onClick={download}>
            {busy ? "계약서 만드는 중..." : <><FileDown size={15} /> 계약서 이미지 받기</>}
          </button>
        </>
      )}
    </div>
  );
}
