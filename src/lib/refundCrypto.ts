// 환불 계좌번호 암호화(서버 전용 — 브라우저 코드에서 import하지 않는다).
// AES-256-GCM. 열쇠는 DB가 아니라 서버 설정값 REFUND_ACCOUNT_KEY(Vercel 환경 변수)에만 있다 → DB가 새어 나가도 계좌번호는 읽을 수 없다.
// 저장 모양: "v1:<iv base64>:<tag base64>:<암호문 base64>"
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export class MissingRefundKeyError extends Error {
  constructor() { super("refund_key_missing"); }
}

function key(): Buffer {
  const raw = process.env.REFUND_ACCOUNT_KEY || "";
  if (raw.length < 16) throw new MissingRefundKeyError();
  return createHash("sha256").update(raw, "utf8").digest(); // 어떤 길이의 비밀 문구든 32바이트 열쇠로
}

export function encryptAccount(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}

export function decryptAccount(stored: string): string {
  const [v, iv, tag, ct] = stored.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("bad_cipher");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
