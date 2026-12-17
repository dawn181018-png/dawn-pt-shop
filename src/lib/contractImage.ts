// 서명된 계약서를 한 장의 그림(PNG)으로 만든다 — 고객에게 계약서를 보내줘야 할 때 영수증·계약서 창에서 받는다.
// 문구는 판매할 때 고객에게 보여준 것(CONTRACT_SECTIONS)과 같고, 아래에 그때 받은 서명 그림을 그대로 붙인다.
// DB는 읽기만 한다(계약서 서명 기록·서명 그림). 새로 저장하거나 바꾸는 것은 없다.
import { CONTRACT_SECTIONS } from "@/lib/contract";
import { PAYMENT_LABELS } from "@/lib/pendingSale";
import type { Product } from "@/lib/types";

export const CONTRACT_TITLE = "DAWN FITNESS 개인 트레이닝 계약서";
export const CONTRACT_SHOP = "던휘트니스 삼성점";

const pad2 = (n: number) => String(n).padStart(2, "0");
// 한국 시간 기준 "2026.12.17" / "2026.12.17 14:05"
export function koDateTime(v: string | number | Date, withTime = false): string {
  const d = new Date(new Date(v).getTime() + 9 * 3600 * 1000);
  const day = `${d.getUTCFullYear()}.${pad2(d.getUTCMonth() + 1)}.${pad2(d.getUTCDate())}`;
  return withTime ? `${day} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` : day;
}
const ymdDots = (s?: string | null) => (s ? s.replace(/-/g, ".") : "");

// 계약서 위쪽 "계약 내용" 표(항목명, 값). 이용권 기록에서 그대로 읽는다.
export function contractInfoRows(customerName: string, p: Product): [string, string][] {
  const rows: [string, string][] = [["회원 이름", customerName], ["상품명", p.name]];
  if (p.type === "session") rows.push(["횟수", `${p.totalSessions}회 (1회 ${p.sessionDuration}분)`]);
  const period = [ymdDots(p.startDate), ymdDots(p.endDate)].filter(Boolean).join(" ~ ");
  if (period) rows.push(["이용 기간", period]);
  const list = Number(p.listPrice || 0), price = Number(p.price || 0);
  rows.push(["판매가", `${price.toLocaleString("ko-KR")}원${list > price ? ` (정가 ${list.toLocaleString("ko-KR")}원)` : ""}`]);
  rows.push(["결제 수단", PAYMENT_LABELS[p.paymentMethod] ?? String(p.paymentMethod)]);
  if (p.createdAt) rows.push(["등록일", koDateTime(p.createdAt)]);
  return rows;
}

// 글자 폭(measure)에 맞춰 줄을 나눈다. 줄바꿈 문자는 그대로 지키고, 한 줄이 넘치면 글자 단위로 자른다
// (한국어는 띄어쓰기가 적어 단어 단위로만 자르면 넘친다). 가능하면 띄어쓰기 자리에서 자른다.
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const ch of Array.from(para)) {
      const next = line + ch;
      if (measure(next) <= maxWidth || line === "") { line = next; continue; }
      const cut = line.lastIndexOf(" ");
      if (cut > 0 && cut > line.length * 0.6) {
        out.push(line.slice(0, cut));
        line = line.slice(cut + 1) + ch;
      } else {
        out.push(line);
        line = ch === " " ? "" : ch;
      }
    }
    out.push(line);
  }
  return out;
}

// 저장할 파일 이름: DAWN_contract_서명일_서명시각.png — 영어·숫자만 쓴다(한글 파일 이름은 일부 브라우저가
// "download"처럼 엉뚱한 이름으로 바꿔 버려서). 고객 이름은 그림 안에 들어 있다.
export function contractFileName(signedAt: string | number): string {
  return `DAWN_contract_${koDateTime(signedAt, true).replace(/[.:]/g, "").replace(" ", "_")}.png`;
}

export type ContractImageInput = {
  customerName: string;
  product: Product;
  signedAt: string;
  contractVersion: string;
  signature: CanvasImageSource & { width: number; height: number };
};

const FONT = `-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;

// 계약서 그림을 그린다(브라우저 전용). 폭 1080px, 높이는 내용에 맞춘다.
export function drawContractCanvas(input: ContractImageInput): HTMLCanvasElement {
  const W = 1080, M = 72, inner = W - M * 2;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("그림을 만들 수 없어요");
  const font = (size: number, weight = 400) => `${weight} ${size}px ${FONT}`;
  const measureWith = (f: string) => (s: string) => { ctx.font = f; return ctx.measureText(s).width; };

  // 1) 먼저 그릴 목록을 만들며 높이를 잰다 → 2) 캔버스 크기를 정한 뒤 실제로 그린다.
  type Op = { y: number; draw: () => void };
  const ops: Op[] = [];
  let y = M;
  const text = (s: string, size: number, weight: number, color: string, x: number, align: CanvasTextAlign = "left") => {
    const yy = y;
    ops.push({ y: yy, draw: () => { ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "top"; ctx.fillText(s, x, yy); } });
  };

  text(CONTRACT_SHOP, 26, 600, "#FF5F11", W / 2, "center"); y += 44;
  text(CONTRACT_TITLE, 44, 800, "#111111", W / 2, "center"); y += 76;

  // 계약 내용 표
  const rows = contractInfoRows(input.customerName, input.product);
  const rowH = 52, labelW = 200, tableTop = y;
  rows.forEach(([k, v], i) => {
    const yy = tableTop + i * rowH;
    ops.push({ y: yy, draw: () => {
      ctx.fillStyle = i % 2 === 0 ? "#F6F6F7" : "#FFFFFF"; ctx.fillRect(M, yy, inner, rowH);
      ctx.textBaseline = "middle"; ctx.textAlign = "left";
      ctx.font = font(26, 600); ctx.fillStyle = "#555555"; ctx.fillText(k, M + 20, yy + rowH / 2);
      ctx.font = font(26, 500); ctx.fillStyle = "#111111"; ctx.fillText(v, M + labelW, yy + rowH / 2, inner - labelW - 20);
    } });
  });
  y = tableTop + rows.length * rowH;
  const tableBottom = y;
  ops.push({ y: tableTop, draw: () => { ctx.strokeStyle = "#DDDDDD"; ctx.lineWidth = 2; ctx.strokeRect(M, tableTop, inner, tableBottom - tableTop); } });
  y += 48;

  // 계약 조항
  const bodyFont = font(24, 400), bodyLine = 38;
  for (const s of CONTRACT_SECTIONS) {
    text(s.title, 27, 700, "#111111", M); y += 44;
    for (const line of wrapLines(s.body, inner, measureWith(bodyFont))) {
      if (line) text(line, 24, 400, "#333333", M);
      y += bodyLine;
    }
    y += 18;
  }

  // 동의 문구 + 서명
  y += 12;
  const sepY = y;
  ops.push({ y: sepY, draw: () => { ctx.strokeStyle = "#DDDDDD"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M, sepY); ctx.lineTo(W - M, sepY); ctx.stroke(); } });
  y += 32;
  text("위 내용을 모두 확인하고 숙지하였습니다.", 27, 600, "#111111", M); y += 52;
  text(`서명일시  ${koDateTime(input.signedAt, true)}`, 25, 500, "#333333", M); y += 40;
  text(`회원  ${input.customerName}  (서명)`, 25, 500, "#333333", M); y += 48;

  const sig = input.signature;
  const boxW = Math.min(620, inner), boxH = 260, boxX = M, boxY = y;
  ops.push({ y: boxY, draw: () => {
    ctx.strokeStyle = "#CCCCCC"; ctx.lineWidth = 2; ctx.strokeRect(boxX, boxY, boxW, boxH);
    const scale = Math.min((boxW - 24) / sig.width, (boxH - 24) / sig.height);
    const dw = sig.width * scale, dh = sig.height * scale;
    ctx.drawImage(sig, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
  } });
  y += boxH + 40;
  text(`계약서 문구 버전 ${input.contractVersion} · ${CONTRACT_SHOP}`, 20, 400, "#999999", W / 2, "center"); y += 30;

  canvas.width = W;
  canvas.height = y + M - 20;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const op of ops) op.draw();
  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("그림을 만들 수 없어요"))), "image/png"));
}

// 휴대폰: 공유 창(카카오톡으로 보내기·사진에 저장)을 띄운다. PC 또는 공유가 안 되면 파일로 내려받는다.
// 반환: "shared" | "downloaded" | "cancelled"
export async function saveOrShareImage(blob: Blob, fileName: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], fileName, { type: "image/png" });
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (touch && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: CONTRACT_TITLE });
      return "shared";
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return "cancelled";
      // 공유가 막히면 아래 내려받기로 넘어간다
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
