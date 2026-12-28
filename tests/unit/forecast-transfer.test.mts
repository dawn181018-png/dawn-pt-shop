// 매출 계획: 양도 금액이 입력된 양도 이용권도 실제 결제로 보고 받은 사람의 이번달 등록금액·"매출발생 · 양도"에 들어가는지(가짜 데이터).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildPaymentRows } from "@/lib/accounting";
import type { Product } from "@/lib/types";

let fail = 0;
const show = (label: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(ok ? "PASS" : "FAIL", label, detail); };
const at = new Date("2026-12-10T03:00:00Z").getTime();
const mk = (id: string, customerId: string, paid: number): Product => ({ id, customerId, name: "PT", type: "session", totalSessions: 10, usedSessions: 0, price: paid, paidAmount: paid, paymentMethod: "card", createdAt: at } as unknown as Product);
const rows = buildPaymentRows([mk("a", "c1", 1000000), mk("t", "c2", 300000)], [], { start: "2026-12-01", end: "2026-12-31" }, new Set(["t"]), { c1: at, c2: at }, []);
const byC = (c: string) => rows.filter((r) => r.customerId === c);
show("양도 이용권 줄 = 실제 결제 300,000원", byC("c2").reduce((s, r) => s + r.paid, 0) === 300000);
show("양도 줄 표시(isTransfer)", byC("c2").every((r) => r.isTransfer) && byC("c1").every((r) => !r.isTransfer));
show("합계는 그대로(1,300,000원)", rows.reduce((s, r) => s + r.paid, 0) === 1300000);

const ptm = readFileSync(fileURLToPath(new URL("../../src/components/PTMemberManager.tsx", import.meta.url)), "utf8");
show("매출 계획 계산이 양도 이용권을 구분해서 넘김", /buildPaymentRows\(products, \[\], monthRange\(forecastMonth\), transferIds,/.test(ptm));
show("PC 표에 '매출발생 · 양도' 배지", ptm.includes('매출발생{r.transferActual > 0 ? " · 양도" : ""}'));
show("휴대폰 카드에 '양도 매출' 표시", ptm.includes('r.transferActual > 0 ? "양도 매출" : "매출발생"'));
if (fail) process.exit(1);
