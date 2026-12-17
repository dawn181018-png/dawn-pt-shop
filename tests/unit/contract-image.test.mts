// 계약서 그림 받기 시험(가짜 데이터, DB 없음).
// - 계약 내용 표가 이용권 기록과 같은 값을 쓰는지, 줄 나누기가 폭을 넘지 않고 글자를 잃지 않는지,
//   파일 이름이 영어·숫자만 쓰는지, 화면이 서명된 판매 건에만 계약서 버튼을 보이는지, DB는 읽기만 하는지.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { contractInfoRows, wrapLines, contractFileName, koDateTime } from "@/lib/contractImage";
import { CONTRACT_SECTIONS } from "@/lib/contract";
import type { Product } from "@/lib/types";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (p: string) => readFileSync(root + p, "utf8");
let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };

const p = {
  id: "p1", customerId: "c1", name: "PT 20회", type: "session", totalSessions: 20, usedSessions: 3,
  startDate: "2026-12-01", endDate: "2027-02-19", sessionDuration: 50, listPrice: 1200000, price: 990000,
  paidAmount: 990000, paymentMethod: "transfer", createdAt: new Date("2026-12-01T00:00:00+09:00").getTime(),
} as unknown as Product;
const rows = Object.fromEntries(contractInfoRows("시험회원", p));
show("회원 이름", rows["회원 이름"] === "시험회원");
show("횟수·시간", rows["횟수"] === "20회 (1회 50분)", rows["횟수"]);
show("이용 기간", rows["이용 기간"] === "2026.12.01 ~ 2027.02.19", rows["이용 기간"]);
show("판매가(정가 함께)", rows["판매가"] === "990,000원 (정가 1,200,000원)", rows["판매가"]);
show("결제 수단 한글", rows["결제 수단"] === "계좌이체");
show("등록일(한국 날짜)", rows["등록일"] === "2026.12.01", rows["등록일"]);
const period = Object.fromEntries(contractInfoRows("시험회원", { ...p, type: "period", listPrice: 0 } as Product));
show("기간권은 횟수 줄 없음", !("횟수" in period));
show("정가가 같거나 없으면 판매가만", period["판매가"] === "990,000원");

const measure = (s: string) => Array.from(s).length * 10; // 글자당 10
for (const s of CONTRACT_SECTIONS) {
  const lines = wrapLines(s.body, 300, measure);
  const tooWide = lines.filter((l) => measure(l) > 300);
  const lost = s.body.replace(/[\s\n]/g, "") !== lines.join("").replace(/\s/g, "");
  show(`${s.title} 줄 나누기(폭 안·글자 그대로)`, tooWide.length === 0 && !lost, `${lines.length}줄`);
}
show("줄바꿈 문자 유지", wrapLines("가\n나", 300, measure).length === 2);

show("서명일시 한국 시간", koDateTime("2026-09-01T05:12:00Z", true) === "2026.09.01 14:12");
const fn = contractFileName("2026-09-01T05:12:00Z");
show("파일 이름 영어·숫자만", fn === "DAWN_contract_20260901_1412.png" && /^[\x20-\x7e]+$/.test(fn), fn);

const mgr = read("src/components/PTMemberManager.tsx");
show("영수증 창에 계약서 칸", /<ContractDownload product=/.test(mgr));
show("서명된 판매 건에만 계약서 버튼", (mgr.match(/signedProductIds\.has\([pr]\.id\) && /g) || []).length >= 3);
show("판매 직후에도 계약서 버튼", /setSignedProductIds\(\(cur\) => new Set\(cur\)\.add\(product\.id\)\)/.test(mgr));
show("판매 후속 정리 실패해도 판매 실패로 안 보임", /판매는 저장됐어요\. 예약 연결 정리만 실패했어요/.test(mgr));
const dbsrc = read("src/lib/db.ts");
const fnSrc = dbsrc.slice(dbsrc.indexOf("export async function getContractSignatureForProduct"), dbsrc.indexOf("// 서명된 계약서가 있는 이용권 id 목록"));
show("계약서 불러오기는 읽기만", !/\.(insert|update|delete|upsert|upload|remove)\(/.test(fnSrc));

if (fail) { console.log(`\n${fail}개 실패`); process.exit(1); }
console.log("\n모두 통과");
