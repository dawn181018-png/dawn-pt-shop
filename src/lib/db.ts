import { createClient } from "@/lib/supabase/client";
import { toSnake, toCamel, withEpochCreatedAt } from "@/lib/caseConvert";
import type { DelegateSettlementRecord, ReservationStatusLog, SettlementAction, SettlementSnapshot } from "@/lib/delegateSettlement";
import type { ReservationCancelLog } from "@/lib/cancelLogs";
import type { SignatureAdminEntry } from "@/lib/adminSignature";
import type { RefundRecord, RefundEventAction } from "@/lib/refundTypes";
import type { Customer, Product, Reservation, CatalogItem, PayrollSettings, RenewalForecast, ContractSignature, PaymentEditLog, PaymentReceipt, PaymentCollection, PassTransfer, TransferRecipientInput, PendingSale, LessonDelegation, ReservationSeries } from "@/lib/types";
import type { PayrollRate } from "@/lib/payroll";

const supabase = createClient();

function mapCustomer(row: Record<string, unknown>): Customer {
  return withEpochCreatedAt(toCamel<Customer>(row));
}
function mapProduct(row: Record<string, unknown>): Product {
  return withEpochCreatedAt(toCamel<Product>(row));
}
function mapReservation(row: Record<string, unknown>): Reservation {
  return toCamel<Reservation>(row);
}
function mapCatalogItem(row: Record<string, unknown>): CatalogItem {
  return withEpochCreatedAt(toCamel<CatalogItem>(row));
}
function mapSettings(row: Record<string, unknown>): PayrollSettings {
  return toCamel<PayrollSettings>(row);
}
function mapForecast(row: Record<string, unknown>): RenewalForecast {
  return withEpochCreatedAt(toCamel<RenewalForecast>(row));
}
function mapContractSignature(row: Record<string, unknown>): ContractSignature {
  return withEpochCreatedAt(toCamel<ContractSignature>(row));
}
function mapPassTransfer(row: Record<string, unknown>): PassTransfer {
  return withEpochCreatedAt(toCamel<PassTransfer>(row));
}

function must<T>(data: T | null, error: { message: string } | null): T {
  if (error) throw new Error(error.message);
  return data as T;
}

// ---------- customers ----------
export async function listCustomers(): Promise<Customer[]> {
  const { data, error } = await supabase.from("customers").select("*").order("created_at", { ascending: true });
  return must(data, error).map(mapCustomer);
}
export async function getCustomer(id: string): Promise<Customer> {
  const { data: row, error } = await supabase.from("customers").select("*").eq("id", id).single();
  return mapCustomer(must(row, error));
}
export async function insertCustomer(data: Partial<Customer>): Promise<Customer> {
  const { data: row, error } = await supabase.from("customers").insert(toSnake(data)).select().single();
  return mapCustomer(must(row, error));
}
export async function insertCustomers(rows: Partial<Customer>[]): Promise<Customer[]> {
  const { data, error } = await supabase.from("customers").insert(rows.map(toSnake)).select();
  return must(data, error).map(mapCustomer);
}
export async function updateCustomer(id: string, data: Partial<Customer>): Promise<Customer> {
  const { data: row, error } = await supabase.from("customers").update(toSnake(data)).eq("id", id).select().single();
  return mapCustomer(must(row, error));
}
// 보관/복원: 행을 지우지 않고 archived_at만 바꾼다(고객의 예약·서명·운동일지·양도 이력이 모두 그대로 남음).
export async function setCustomerArchived(id: string, archived: boolean): Promise<Customer> {
  const { data: row, error } = await supabase.from("customers").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id).select().single();
  return mapCustomer(must(row, error));
}

// ---------- products ----------
export async function listProducts(): Promise<Product[]> {
  const { data, error } = await supabase.from("products").select("*").order("created_at", { ascending: true });
  return must(data, error).map(mapProduct);
}
export async function getProduct(id: string): Promise<Product> {
  const { data: row, error } = await supabase.from("products").select("*").eq("id", id).single();
  return mapProduct(must(row, error));
}
export async function insertProduct(customerId: string, data: Partial<Product>): Promise<Product> {
  const { data: row, error } = await supabase
    .from("products")
    .insert({ ...toSnake(data), customer_id: customerId })
    .select()
    .single();
  return mapProduct(must(row, error));
}
export async function updateProduct(id: string, data: Partial<Product>): Promise<Product> {
  const { data: row, error } = await supabase.from("products").update(toSnake(data)).eq("id", id).select().single();
  return mapProduct(must(row, error));
}
export async function setProductArchived(id: string, archived: boolean): Promise<Product> {
  const { data: row, error } = await supabase.from("products").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id).select().single();
  return mapProduct(must(row, error));
}
// 세션 사용횟수 원자적 증감(DB에서 현재값+delta 계산) — 동시에 여러 건을 처리해도 누락되지 않는다.
export async function adjustUsedSessions(productId: string, delta: number): Promise<Product> {
  const { data, error } = await supabase.rpc("adjust_used_sessions", { p_product_id: productId, p_delta: delta });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return mapProduct(row);
}

// ---------- reservations ----------
// PostgREST는 요청 1건당 최대 1000행까지만 반환한다(기본 db-max-rows).
// 예약이 1000건을 넘으면 정렬 없는 select("*") 한 번으로는 어떤 행이 잘려나갈지 보장이 없어서,
// 방금 새로 만든 예약이 새로고침 후 감쪽같이 사라져 보이는 문제가 있었다. range()로 전부 페이징해서 가져온다.
export async function listReservations(): Promise<Reservation[]> {
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("reservations")
      .select("*")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    const page = must(data, error);
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows.map(mapReservation);
}
// 담당자 칸(trainer_email)을 추가하는 SQL을 적용하기 전이면 그 칸만 빼고 예전처럼 저장한다(예약 저장이 막히지 않게).
const isMissingTrainerColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === "PGRST204" || error.code === "42703") && (error.message || "").includes("trainer_email");
const withoutTrainer = <T extends Record<string, unknown>>(row: T): T => { const { trainer_email: _t, ...rest } = row; return rest as unknown as T; }; // eslint-disable-line @typescript-eslint/no-unused-vars
export async function insertReservations(rows: Partial<Reservation>[]): Promise<Reservation[]> {
  const payload = rows.map(toSnake);
  let { data, error } = await supabase.from("reservations").insert(payload).select();
  if (isMissingTrainerColumn(error)) ({ data, error } = await supabase.from("reservations").insert(payload.map(withoutTrainer)).select());
  return must(data, error).map(mapReservation);
}
export async function updateReservation(id: string, data: Partial<Reservation>): Promise<Reservation> {
  const payload = toSnake(data);
  let { data: row, error } = await supabase.from("reservations").update(payload).eq("id", id).select().single();
  if (isMissingTrainerColumn(error)) ({ data: row, error } = await supabase.from("reservations").update(withoutTrainer(payload)).eq("id", id).select().single());
  return mapReservation(must(row, error));
}
export async function deleteReservation(id: string): Promise<void> {
  const { error } = await supabase.from("reservations").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// 예약 상태 변경/삭제와 세션 차감을 DB 함수(set_reservation_status / delete_reservation) 안에서 한 트랜잭션으로
// 처리한다 — 중간에 끊겨도 "예약만 바뀌고 차감은 빠진" 반쪽 저장이 생기지 않는다. 그 함수가 아직 DB에
// 설치되지 않았으면(PostgREST 오류 PGRST202) null을 돌려주고, 호출한 쪽은 예전 방식(두 번 요청)으로 처리한다.
const isMissingFunction = (error: { code?: string }) => error.code === "PGRST202";
export async function setReservationStatusAtomic(
  reservationId: string, status: string, productId: string | null, extra: Partial<Reservation> = {},
): Promise<{ reservation: Reservation; product: Product | null } | null> {
  const { data, error } = await supabase.rpc("set_reservation_status", {
    p_reservation_id: reservationId, p_status: status, p_product_id: productId, p_extra: toSnake(extra),
  });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const result = data as { reservation: Record<string, unknown>; product: Record<string, unknown> | null };
  return { reservation: mapReservation(result.reservation), product: result.product ? mapProduct(result.product) : null };
}
export async function deleteReservationAtomic(reservationId: string): Promise<{ product: Product | null } | null> {
  const { data, error } = await supabase.rpc("delete_reservation", { p_reservation_id: reservationId });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const result = data as { product: Record<string, unknown> | null };
  return { product: result.product ? mapProduct(result.product) : null };
}

// 지난 시간 출석/결석 등록(예약 여러 건 + 차감)과 반복 "이후 전체" 취소/삭제(+복구)를 DB 함수 하나로 처리한다.
// 함수가 아직 설치되지 않았으면(PGRST202) null — 호출한 쪽은 예전 방식(여러 번 요청)으로 처리한다.
export async function registerUsedReservations(
  customerId: string, productId: string, status: "done" | "noshow",
  rows: { date: string; time: string; duration: number; memo: string }[],
): Promise<{ reservations: Reservation[]; product: Product } | null> {
  const { data, error } = await supabase.rpc("register_used_reservations", {
    p_customer_id: customerId, p_product_id: productId, p_status: status, p_rows: rows,
  });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const result = data as { reservations: Record<string, unknown>[]; product: Record<string, unknown> };
  return { reservations: result.reservations.map(mapReservation), product: mapProduct(result.product) };
}
export async function closeSeriesFrom(seriesId: string, fromDate: string, del: boolean): Promise<{ products: Product[] } | null> {
  const { data, error } = await supabase.rpc("close_series_from", { p_series_id: seriesId, p_from: fromDate, p_delete: del });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const result = data as { products: Record<string, unknown>[] };
  return { products: (result.products || []).map(mapProduct) };
}

// 취소 내역을 남기며 취소 — DB의 cancel_reservation_logged / close_series_from_logged가 "취소 방식·사유"를 알려 준 뒤
// 기존 함수(set_reservation_status / close_series_from)를 그대로 부른다(차감·잔여 규칙 동일). 기록은 DB 트리거가
// 같은 처리 안에서 남기고, 기록이 실패하면 취소도 실패한다. 이 함수들이 아직 설치되지 않았으면(SQL 실행 전) null —
// 호출한 쪽은 예전 함수로 취소한다(그때는 기록 장치도 없으므로 동작은 예전과 같다).
export async function cancelReservationLogged(
  reservationId: string, productId: string | null, memo: string | null,
): Promise<{ reservation: Reservation; product: Product | null } | null> {
  const { data, error } = await supabase.rpc("cancel_reservation_logged", {
    p_reservation_id: reservationId, p_product_id: productId, p_memo: memo || null,
  });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const result = data as { reservation: Record<string, unknown>; product: Record<string, unknown> | null };
  return { reservation: mapReservation(result.reservation), product: result.product ? mapProduct(result.product) : null };
}
export async function closeSeriesFromLogged(seriesId: string, fromDate: string, del: boolean, memo: string | null): Promise<{ products: Product[] } | null> {
  const { data, error } = await supabase.rpc("close_series_from_logged", { p_series_id: seriesId, p_from: fromDate, p_delete: del, p_memo: memo || null });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const result = data as { products: Record<string, unknown>[] };
  return { products: (result.products || []).map(mapProduct) };
}

// 꽉 찬 반복예약에 추가 레슨: 반복 묶음의 마지막 앞으로의 회차를 취소하고 새 레슨을 등록 — DB 함수 하나(한 트랜잭션).
export async function addLessonReplacingLast(
  customerId: string, productId: string, date: string, time: string, duration: number, memo: string, replaceId: string,
): Promise<{ created: Reservation; cancelled: Reservation }> {
  const { data, error } = await supabase.rpc("add_lesson_replacing_last", {
    p_customer_id: customerId, p_product_id: productId, p_date: date, p_time: time, p_duration: duration, p_memo: memo, p_replace_id: replaceId,
  });
  if (error) {
    if (isMissingFunction(error)) throw new Error("이 기능은 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  const result = data as { created: Record<string, unknown>; cancelled: Record<string, unknown> };
  return { created: mapReservation(result.created), cancelled: mapReservation(result.cancelled) };
}

// 출석(완료) 서명 이미지 업로드 → signature_url 컬럼에 저장할 스토리지 경로를 반환.
// signatures 버킷은 private이라, 조회 시엔 getSignatureUrl로 그때그때 signed URL을 새로 발급받는다.
export async function uploadSignature(reservationId: string, blob: Blob): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");
  const path = `${user.id}/${reservationId}-${Date.now()}.png`;
  const { error } = await supabase.storage.from("signatures").upload(path, blob, {
    contentType: "image/png",
    upsert: true,
  });
  if (error) throw new Error(error.message);
  return path;
}
export async function getSignatureUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from("signatures").createSignedUrl(path, 3600);
  if (error) return null;
  return data.signedUrl;
}
// 서명 파일을 로그인한 관리자 권한으로 직접 받아 브라우저 안에서만 쓰는 임시 주소(blob:)로 바꾼다(서명 시트).
// 공개 주소를 만들지 않고, 이미지로 저장할 때 다른 주소를 다시 읽지 않아도 돼서 그림 합치기가 막히지 않는다.
export async function getSignatureBlobUrls(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const unique = [...new Set(paths.filter(Boolean))];
  await Promise.all(unique.map(async (path) => {
    const { data, error } = await supabase.storage.from("signatures").download(path);
    if (!error && data) out[path] = URL.createObjectURL(data);
  }));
  return out;
}
// 여러 서명을 한 번에(서명 모음 화면) — 공개 링크가 아니라 1시간 동안만 열리는 비공개 주소를 받는다.
export async function getSignatureUrls(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const unique = [...new Set(paths.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 100) {
    const { data, error } = await supabase.storage.from("signatures").createSignedUrls(unique.slice(i, i + 100), 3600);
    if (error) continue;
    (data || []).forEach((d) => { if (d.path && d.signedUrl) out[d.path] = d.signedUrl; });
  }
  return out;
}
export async function cancelReservationSeriesFrom(seriesId: string, fromDate: string): Promise<void> {
  const { error } = await supabase
    .from("reservations")
    .update({ status: "cancelled" })
    .eq("series_id", seriesId)
    .gte("date", fromDate)
    .neq("status", "cancelled");
  if (error) throw new Error(error.message);
}
export async function deleteReservationSeriesFrom(seriesId: string, fromDate: string): Promise<void> {
  const { error } = await supabase.from("reservations").delete().eq("series_id", seriesId).gte("date", fromDate);
  if (error) throw new Error(error.message);
}

// ---------- catalog_items ----------
export async function listCatalog(): Promise<CatalogItem[]> {
  const { data, error } = await supabase.from("catalog_items").select("*").order("created_at", { ascending: true });
  return must(data, error).map(mapCatalogItem);
}
export async function insertCatalogItem(data: Partial<CatalogItem>): Promise<CatalogItem> {
  const { data: row, error } = await supabase.from("catalog_items").insert(toSnake(data)).select().single();
  return mapCatalogItem(must(row, error));
}
export async function updateCatalogItem(id: string, data: Partial<CatalogItem>): Promise<CatalogItem> {
  const { data: row, error } = await supabase.from("catalog_items").update(toSnake(data)).eq("id", id).select().single();
  return mapCatalogItem(must(row, error));
}
export async function deleteCatalogItem(id: string): Promise<void> {
  const { error } = await supabase.from("catalog_items").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- payroll_settings ----------
export async function getSettings(): Promise<PayrollSettings | null> {
  const { data, error } = await supabase.from("payroll_settings").select("*").maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapSettings(data) : null;
}
export async function upsertSettings(data: PayrollSettings): Promise<PayrollSettings> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: row, error } = await supabase
    .from("payroll_settings")
    .upsert({ ...toSnake(data), owner_id: user?.id }, { onConflict: "owner_id" })
    .select()
    .single();
  return mapSettings(must(row, error));
}

// ---------- renewal_forecasts ----------
export async function listRenewalForecasts(): Promise<RenewalForecast[]> {
  const { data, error } = await supabase.from("renewal_forecasts").select("*").order("created_at", { ascending: true });
  return must(data, error).map(mapForecast);
}
export async function insertRenewalForecast(data: Partial<RenewalForecast>): Promise<RenewalForecast> {
  const { data: row, error } = await supabase.from("renewal_forecasts").insert(toSnake(data)).select().single();
  return mapForecast(must(row, error));
}
export async function updateRenewalForecast(id: string, data: Partial<RenewalForecast>): Promise<RenewalForecast> {
  const { data: row, error } = await supabase.from("renewal_forecasts").update(toSnake(data)).eq("id", id).select().single();
  return mapForecast(must(row, error));
}
// 다음달로 미루기: 원본을 'postponed'로 바꾸고 다음달에 같은 내용의 'pending' 항목을 만드는 것을
// DB 함수(postpone_forecast) 안에서 한 트랜잭션으로 처리한다.
export async function postponeRenewalForecast(id: string): Promise<{ original: RenewalForecast; created: RenewalForecast }> {
  const { data, error } = await supabase.rpc("postpone_forecast", { p_forecast_id: id });
  if (error) throw new Error(error.message);
  const result = data as { original: Record<string, unknown>; created: Record<string, unknown> };
  return { original: mapForecast(result.original), created: mapForecast(result.created) };
}
export async function deleteRenewalForecast(id: string): Promise<void> {
  const { error } = await supabase.from("renewal_forecasts").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- contract_signatures (상품판매 계약서 서명) ----------
// 서명 이미지는 출석 서명과 같은 'signatures' 버킷의 contracts/ 하위 경로에 저장하고,
// signed_url 발급은 기존 getSignatureUrl을 그대로 재사용한다(경로만 다를 뿐 버킷/정책은 동일).
export async function uploadContractSignature(customerId: string, blob: Blob): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");
  const path = `${user.id}/contracts/${customerId}-${Date.now()}.png`;
  const { error } = await supabase.storage.from("signatures").upload(path, blob, {
    contentType: "image/png",
    upsert: true,
  });
  if (error) throw new Error(error.message);
  return path;
}
export async function insertContractSignature(data: Partial<ContractSignature>): Promise<ContractSignature> {
  const { data: row, error } = await supabase.from("contract_signatures").insert(toSnake(data)).select().single();
  return mapContractSignature(must(row, error));
}

// 이 판매 건(이용권)의 계약서 서명 기록 — 여러 개면 가장 최근 서명. 없으면 null. (읽기만 함)
export async function getContractSignatureForProduct(productId: string): Promise<ContractSignature | null> {
  const { data, error } = await supabase
    .from("contract_signatures")
    .select("*")
    .eq("product_id", productId)
    .order("signed_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const row = (data || [])[0];
  return row ? mapContractSignature(row as Record<string, unknown>) : null;
}
// 서명 그림 파일을 직접 받아온다(계약서 그림에 붙이기용 — 주소로 불러오면 그림을 합칠 수 없는 경우가 있어 파일로 받는다).
export async function downloadSignatureBlob(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from("signatures").download(path);
  if (error || !data) throw new Error(error?.message || "서명 그림을 불러오지 못했어요");
  return data;
}

// 서명된 계약서가 있는 이용권 id 목록 — 회계관리에서 결제금액을 고칠 때 "계약서 금액과 달라집니다" 경고용.
export async function listSignedProductIds(): Promise<string[]> {
  const { data, error } = await supabase.from("contract_signatures").select("product_id");
  if (error) throw new Error(error.message);
  return (data || []).map((r) => r.product_id as string | null).filter((id): id is string => !!id);
}

// 판매내역 상품 삭제/복구 — DB 함수(delete_product / restore_product)가 사용 여부·양도 연결을 다시 검사하고
// 삭제·복구 이력을 같은 트랜잭션에 남긴다. 행은 지우지 않고 보관 표시(archived_at)만 켜고 끈다.
export async function deleteProductSoft(id: string, reason: string): Promise<Product> {
  const { data, error } = await supabase.rpc("delete_product", { p_product_id: id, p_reason: reason });
  if (error) {
    if (isMissingFunction(error)) throw new Error("삭제 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  return mapProduct(data as Record<string, unknown>);
}
export async function restoreProduct(id: string): Promise<Product> {
  const { data, error } = await supabase.rpc("restore_product", { p_product_id: id });
  if (error) {
    if (isMissingFunction(error)) throw new Error("복구 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  return mapProduct(data as Record<string, unknown>);
}

// ---------- refund_requests (환불·다운그레이드 정산 안내서 — 서류 단계, 이용권·결제는 건드리지 않음) ----------
// 표가 아직 없으면(SQL 실행 전) null — 화면은 환불·다운그레이드 버튼 대신 "SQL 실행 필요" 안내를 보여준다.
// 계좌번호 암호문(account_cipher)은 여기서 읽지 않는다(뒤 4자리만). 전체 보기는 서버 함수(revealRefundAccount)에서만.
export async function listRefundRecords(): Promise<RefundRecord[] | null> {
  const [req, ev, sub] = await Promise.all([
    supabase.from("refund_requests").select("id, product_id, customer_id, kind, snapshot, token, expires_at, created_at").order("created_at", { ascending: true }),
    supabase.from("refund_request_events").select("id, request_id, action, reason, detail, created_at").order("created_at", { ascending: true }),
    supabase.from("refund_submissions").select("request_id, bank, account_last4, account_holder, privacy_agreed_at, content_agreed_at, signature_path, client_ip, user_agent, submitted_at"),
  ]);
  const err = req.error || ev.error || sub.error;
  if (err) {
    if (["PGRST205", "42P01"].includes(err.code || "")) return null;
    throw new Error(err.message);
  }
  const events = (ev.data || []) as Record<string, unknown>[];
  const subs = (sub.data || []) as Record<string, unknown>[];
  return ((req.data || []) as Record<string, unknown>[]).map((r) => {
    const s = subs.find((x) => x.request_id === r.id);
    return {
      id: r.id as string, productId: r.product_id as string, customerId: r.customer_id as string, kind: r.kind as RefundRecord["kind"],
      snapshot: r.snapshot as RefundRecord["snapshot"], token: r.token as string, expiresAt: r.expires_at as string, createdAt: r.created_at as string,
      events: events.filter((e) => e.request_id === r.id).map((e) => ({ id: e.id as string, action: e.action as RefundEventAction, reason: (e.reason as string | null) ?? null, detail: (e.detail as Record<string, unknown> | null) ?? null, createdAt: e.created_at as string })),
      submission: s ? {
        bank: s.bank as string, accountLast4: s.account_last4 as string, accountHolder: s.account_holder as string,
        privacyAgreedAt: s.privacy_agreed_at as string, contentAgreedAt: s.content_agreed_at as string, signaturePath: s.signature_path as string,
        clientIp: (s.client_ip as string | null) ?? null, userAgent: (s.user_agent as string | null) ?? null, submittedAt: s.submitted_at as string,
      } : null,
    };
  });
}
export async function issueRefundRequest(productId: string, kind: RefundRecord["kind"], snapshot: RefundRecord["snapshot"], expiresDays: number, exceptions: { type: string; reason: string }[]): Promise<void> {
  const { error } = await supabase.rpc("issue_refund_request", { p_product_id: productId, p_kind: kind, p_snapshot: snapshot, p_expires_days: expiresDays, p_exceptions: exceptions });
  if (error) throw new Error(error.message);
}
export async function cancelRefundRequest(id: string, reason: string | null): Promise<void> {
  const { error } = await supabase.rpc("cancel_refund_request", { p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
}

// ---------- payment_receipts (결제 영수증 사진) ----------
// 표가 아직 없으면(SQL 실행 전) null — 화면은 영수증 버튼을 숨긴다.
export async function listPaymentReceipts(): Promise<PaymentReceipt[] | null> {
  const { data, error } = await supabase.from("payment_receipts").select("*").order("created_at", { ascending: true });
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) return null;
    throw new Error(error.message);
  }
  return (data || []).map((row) => toCamel<PaymentReceipt>(row));
}
// 사진은 서명과 같은 저장소의 본인 폴더(트레이너 uid/receipts/)에 올리고, 어느 판매에 붙었는지 표에 남긴다.
export async function addPaymentReceipt(productId: string, image: Blob): Promise<PaymentReceipt> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");
  const ext = image.type === "image/png" ? "png" : "jpg";
  const path = `${user.id}/receipts/${productId}-${Date.now()}.${ext}`;
  const { error: upErr } = await supabase.storage.from("signatures").upload(path, image, { contentType: image.type || "image/jpeg", upsert: false });
  if (upErr) throw new Error(upErr.message);
  const { data: row, error } = await supabase.from("payment_receipts").insert({ product_id: productId, path }).select().single();
  return toCamel<PaymentReceipt>(must(row, error));
}
// 잘못 붙인 사진은 연결(표의 행)만 지운다 — 사진 파일 자체는 저장소에 남겨 둔다.
export async function removePaymentReceipt(id: string): Promise<void> {
  const { error } = await supabase.from("payment_receipts").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

// ---------- payment_edit_logs (회계관리 결제 건 수정 이력, 추가만 가능) ----------
// 표가 아직 설치되지 않았으면(SQL 미실행) null — 화면은 수정 버튼을 숨기고 예전처럼 보기만 한다.
export async function listPaymentEditLogs(): Promise<PaymentEditLog[] | null> {
  const { data, error } = await supabase.from("payment_edit_logs").select("*").order("edited_at", { ascending: false });
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) return null;
    throw new Error(error.message);
  }
  return (data || []).map((row) => toCamel<PaymentEditLog>(row));
}
// 결제금액·결제일·결제수단만 바꾸고 같은 트랜잭션에서 이력을 남기는 DB 함수(edit_product_payment).
export async function editProductPayment(
  productId: string, paidAmount: number, paidDate: string, paymentMethod: string, reason: string,
): Promise<{ product: Product; log: PaymentEditLog }> {
  const { data, error } = await supabase.rpc("edit_product_payment", {
    p_product_id: productId, p_paid_amount: paidAmount, p_paid_date: paidDate, p_payment_method: paymentMethod, p_reason: reason,
  });
  if (error) {
    if (isMissingFunction(error)) throw new Error("수정 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  const result = data as { product: Record<string, unknown>; log: Record<string, unknown> };
  return { product: mapProduct(result.product), log: toCamel<PaymentEditLog>(result.log) };
}

// ---------- payment_collections (미수금 결제 = 잔금, 받은 날 매출) ----------
// 표가 아직 없으면(SQL 실행 전) null — 화면은 "미수금 결제" 버튼을 숨기고 예전처럼 보기만 한다.
function mapCollection(row: Record<string, unknown>): PaymentCollection {
  const c = toCamel<PaymentCollection>(row);
  return { ...c, amount: Number(c.amount) || 0 };
}
export async function listPaymentCollections(): Promise<PaymentCollection[] | null> {
  const { data, error } = await supabase.from("payment_collections").select("*").order("paid_date", { ascending: true }).order("created_at", { ascending: true });
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) return null;
    throw new Error(error.message);
  }
  return (data || []).map(mapCollection);
}
// 잔금 받기 — 남은 미수금 검사와 기록을 DB 함수 하나(collect_unpaid_payment)에서 한 번에 처리한다.
// requestId는 결제창을 열 때 한 번 만든 값이라, 같은 결제를 두 번 보내도 기록은 하나만 생긴다.
export async function collectUnpaidPayment(
  productId: string, amount: number, paidDate: string, paymentMethod: string, requestId: string,
): Promise<PaymentCollection> {
  const { data, error } = await supabase.rpc("collect_unpaid_payment", {
    p_product_id: productId, p_amount: amount, p_paid_date: paidDate, p_payment_method: paymentMethod, p_request_id: requestId,
  });
  if (error) {
    if (isMissingFunction(error)) throw new Error("미수금 결제 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  return mapCollection(data as Record<string, unknown>);
}
export async function cancelPaymentCollection(collectionId: string, reason: string): Promise<PaymentCollection> {
  const { data, error } = await supabase.rpc("cancel_payment_collection", { p_collection_id: collectionId, p_reason: reason });
  if (error) {
    if (isMissingFunction(error)) throw new Error("결제 취소 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  return mapCollection(data as Record<string, unknown>);
}
export async function editPaymentCollection(
  collectionId: string, amount: number, paidDate: string, paymentMethod: string, reason: string,
): Promise<{ collection: PaymentCollection; log: PaymentEditLog }> {
  const { data, error } = await supabase.rpc("edit_payment_collection", {
    p_collection_id: collectionId, p_amount: amount, p_paid_date: paidDate, p_payment_method: paymentMethod, p_reason: reason,
  });
  if (error) {
    if (isMissingFunction(error)) throw new Error("수정 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  const result = data as { collection: Record<string, unknown>; log: Record<string, unknown> };
  return { collection: mapCollection(result.collection), log: toCamel<PaymentEditLog>(result.log) };
}

// ---------- delegate_settlements (대리 레슨 월 정산 기록, 추가만 가능) ----------
// 표가 아직 없으면(SQL 실행 전) null — 화면은 정산을 계산해 보여주기만 하고 "정산 확정" 버튼을 숨긴다.
function mapSettlement(row: Record<string, unknown>): DelegateSettlementRecord {
  const r = toCamel<DelegateSettlementRecord>(row);
  return { ...r, lessonCount: Number(r.lessonCount) || 0, totalAmount: Number(r.totalAmount) || 0 };
}
export async function listDelegateSettlements(): Promise<DelegateSettlementRecord[] | null> {
  const { data, error } = await supabase.from("delegate_settlements").select("*").order("created_at", { ascending: true });
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) return null;
    throw new Error(error.message);
  }
  return (data || []).map(mapSettlement);
}
export async function insertDelegateSettlement(data: {
  month: string; delegateEmail: string; delegateName: string; action: SettlementAction;
  lessonCount?: number; totalAmount?: number; snapshot?: SettlementSnapshot | null; paidOn?: string | null; memo?: string | null;
}): Promise<DelegateSettlementRecord> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");
  const { data: row, error } = await supabase.from("delegate_settlements").insert({
    owner_id: user.id, created_by: user.id,
    month: data.month, delegate_email: data.delegateEmail, delegate_name: data.delegateName, action: data.action,
    lesson_count: data.lessonCount ?? 0, total_amount: data.totalAmount ?? 0, snapshot: data.snapshot ?? null,
    paid_on: data.paidOn ?? null, memo: data.memo?.trim() || null,
  }).select().single();
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) throw new Error("정산 기록 기능이 아직 설치되지 않았어요(SQL 실행 필요)");
    throw new Error(error.message);
  }
  return mapSettlement(row as Record<string, unknown>);
}

// ---------- payroll_rates (페이롤 수업료 비율 이력, 추가만 가능 — 2026-12-09) ----------
// 표가 아직 없으면(SQL 실행 전) null — 화면은 기본 비율(대표 100%)로 보여 주고 저장 버튼 대신 안내를 띄운다.
export async function listPayrollRates(): Promise<PayrollRate[] | null> {
  const { data, error } = await supabase.from("payroll_rates").select("trainer_key, rate_pct, effective_month, created_at").order("created_at", { ascending: true });
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) return null;
    throw new Error(error.message);
  }
  return (data || []).map((r) => ({ trainerKey: String(r.trainer_key), ratePct: Number(r.rate_pct) || 0, effectiveMonth: String(r.effective_month), createdAt: String(r.created_at) }));
}
export async function insertPayrollRate(data: { trainerKey: string; ratePct: number; effectiveMonth: string }): Promise<PayrollRate> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");
  const { data: row, error } = await supabase.from("payroll_rates").insert({
    owner_id: user.id, created_by: user.id, trainer_key: data.trainerKey, rate_pct: data.ratePct, effective_month: data.effectiveMonth,
  }).select("trainer_key, rate_pct, effective_month, created_at").single();
  if (error) {
    if (["PGRST205", "42P01"].includes(error.code || "")) throw new Error("수업료 비율 기능이 아직 설치되지 않았어요(DB 변경 파일 실행 필요)");
    throw new Error(error.message);
  }
  return { trainerKey: String(row.trainer_key), ratePct: Number(row.rate_pct) || 0, effectiveMonth: String(row.effective_month), createdAt: String(row.created_at) };
}

// ---------- reservation_status_logs (레슨 처리자 기록, 트리거가 자동으로 남김) ----------
// 표가 아직 없으면(SQL 실행 전) null — 화면은 예전 기준(대리 이름·서명 위치)으로만 판단한다. 1000줄씩 끝까지 읽는다.
export async function listReservationStatusLogs(): Promise<ReservationStatusLog[] | null> {
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("reservation_status_logs")
      .select("id, reservation_id, old_status, new_status, actor_role, actor_name, delegation_id, changed_at")
      .order("changed_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) {
      if (["PGRST205", "42P01"].includes(error.code || "")) return null;
      throw new Error(error.message);
    }
    rows.push(...(data || []));
    if ((data || []).length < pageSize) break;
  }
  return rows.map((row) => toCamel<ReservationStatusLog>(row));
}

// ---------- pass_transfers (이용권 양도) ----------
export async function listPassTransfers(): Promise<PassTransfer[]> {
  const { data, error } = await supabase.from("pass_transfers").select("*").order("created_at", { ascending: true });
  return must(data, error).map(mapPassTransfer);
}
// 잔여 횟수 검증 + 수령인별 고객/이용권 생성 + 이력 기록 + 원본 차감을 DB 함수(transfer_pass) 안에서
// 하나의 트랜잭션으로 처리한다 — 중간에 실패하면 전부 롤백되고, 잔여 횟수 재검증도 서버(DB)에서 다시 한다.
export async function transferPass(sourceProductId: string, recipients: TransferRecipientInput[]): Promise<{ totalTransferred: number }> {
  const { data, error } = await supabase.rpc("transfer_pass", {
    p_source_product_id: sourceProductId,
    p_recipients: recipients.map((r) => ({
      customer_id: r.customerId ?? null,
      new_customer_name: r.newCustomerName ?? null,
      new_customer_phone: r.newCustomerPhone ?? null,
      sessions: r.sessions,
      amount: r.amount,
      payment_method: r.paymentMethod,
    })),
  });
  if (error) throw new Error(error.message);
  return data as { totalTransferred: number };
}

// ---------- pending_sales (고객 링크 서명 대기) ----------
function mapPendingSale(row: Record<string, unknown>): PendingSale {
  return withEpochCreatedAt(toCamel<PendingSale>(row));
}
export async function listPendingSales(): Promise<PendingSale[]> {
  const { data, error } = await supabase
    .from("pending_sales")
    .select("id, customer_id, new_customer, product, contract_version, token, expires_at, status, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  return must(data, error).map(mapPendingSale);
}
// 토큰/만료일은 DB 기본값으로 생성된다(64자 랜덤, 7일).
export async function insertPendingSale(data: Pick<PendingSale, "customerId" | "newCustomer" | "product" | "contractVersion">): Promise<PendingSale> {
  const { data: row, error } = await supabase.from("pending_sales").insert(toSnake(data)).select().single();
  return mapPendingSale(must(row, error));
}
// 대기 상태일 때만 취소된다 — 이미 고객이 서명했다면 0건이 바뀌므로 그 사실을 알려준다.
export async function cancelPendingSale(id: string): Promise<void> {
  const { data, error } = await supabase
    .from("pending_sales")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error("이미 고객이 서명했거나 취소된 건이에요");
}
// 새 토큰/만료일로 바꿔 옛 링크를 즉시 무효화한다(product를 주면 판매 입력값도 교체).
export async function reissuePendingSale(id: string, product?: PendingSale["product"]): Promise<PendingSale> {
  const { data, error } = await supabase.rpc("reissue_pending_sale", { p_id: id, p_product: product ?? null });
  if (error) throw new Error(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return mapPendingSale(row as Record<string, unknown>);
}

// ---------- lesson_delegations (대리 레슨 지정) ----------
function mapDelegation(row: Record<string, unknown>): LessonDelegation {
  return withEpochCreatedAt(toCamel<LessonDelegation>(row));
}
export async function listDelegations(): Promise<LessonDelegation[]> {
  const { data, error } = await supabase.from("lesson_delegations").select("*").order("created_at", { ascending: false });
  return must(data, error).map(mapDelegation);
}
export async function insertDelegation(data: Pick<LessonDelegation, "delegateName" | "delegateEmail" | "customerIds" | "startsOn" | "endsOn">): Promise<LessonDelegation> {
  const { data: row, error } = await supabase.from("lesson_delegations").insert(toSnake(data)).select().single();
  return mapDelegation(must(row, error));
}
// 이메일이 바뀌면 예전 이메일로 연결돼 있던 대리 계정 연결(delegate_user_id)을 끊는다 — 그 순간부터 예전 계정은
// proxy_* 함수에서 이 지정을 쓸 수 없고, 새 이메일로 "로그인 링크 복사"를 다시 해야 새 계정이 연결된다.
export async function updateDelegation(
  id: string,
  data: Pick<LessonDelegation, "delegateName" | "delegateEmail" | "customerIds" | "startsOn" | "endsOn">,
  emailChanged: boolean,
): Promise<LessonDelegation> {
  const payload = emailChanged ? { ...toSnake(data), delegate_user_id: null } : toSnake(data);
  const { data: row, error } = await supabase.from("lesson_delegations").update(payload).eq("id", id).select().single();
  return mapDelegation(must(row, error));
}
// 즉시 해제: revoked_at이 찍히는 순간부터 DB의 proxy_* 함수가 이 지정을 더 이상 인정하지 않는다.
export async function revokeDelegation(id: string): Promise<LessonDelegation> {
  const { data: row, error } = await supabase
    .from("lesson_delegations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  return mapDelegation(must(row, error));
}

// ---------- reservation_series (잔여 횟수 기준 반복예약 규칙) ----------
function mapSeries(row: Record<string, unknown>): ReservationSeries {
  return withEpochCreatedAt(toCamel<ReservationSeries>(row));
}
export async function listReservationSeries(): Promise<ReservationSeries[]> {
  const { data, error } = await supabase.from("reservation_series").select("*").order("created_at", { ascending: true });
  return must(data, error).map(mapSeries);
}
export async function insertReservationSeries(data: Omit<ReservationSeries, "id" | "createdAt">): Promise<ReservationSeries> {
  const { data: row, error } = await supabase.from("reservation_series").insert(toSnake(data)).select().single();
  return mapSeries(must(row, error));
}
export async function updateReservationSeries(id: string, data: Partial<Pick<ReservationSeries, "weekdays" | "time" | "duration">>): Promise<ReservationSeries> {
  const { data: row, error } = await supabase.from("reservation_series").update(toSnake(data)).eq("id", id).select().single();
  return mapSeries(must(row, error));
}

// ---------- reservation_cancel_logs (예약 취소 내역 — 관리자만 조회, 추가는 DB 트리거만) ----------
// 표가 아직 없으면(SQL 실행 전) null.
export async function listReservationCancelLogs(): Promise<ReservationCancelLog[] | null> {
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("reservation_cancel_logs")
      .select("id, reservation_id, customer_id, customer_name, product_id, product_name, reservation_type, reservation_date, reservation_time, duration, trainer_email, trainer_name, series_id, from_series, old_status, cancel_kind, memo, actor_role, actor_name, cancelled_at")
      .order("cancelled_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) {
      if (["PGRST205", "42P01"].includes(error.code || "")) return null;
      throw new Error(error.message);
    }
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows.map((r) => toCamel<ReservationCancelLog>(r));
}

// ---------- 서명 시트 관리자 서명 입력 (signature_admin_entries — 관리자만 조회, 추가는 DB 함수만) ----------
const ADMIN_SIGNATURE_ERRORS: Record<string, string> = {
  not_allowed: "대표 계정만 서명을 넣을 수 있어요",
  not_found: "예약을 찾지 못했어요",
  not_done: "완료 처리된 회차에만 서명을 넣을 수 있어요",
  already_signed: "이미 서명이 있는 회차예요(덮어쓸 수 없어요)",
  bad_path: "서명 그림 저장 위치가 올바르지 않아요",
  bad_method: "넣는 방식이 올바르지 않아요",
  not_admin_signature: "관리자가 넣은 서명만 지울 수 있어요",
};
const adminSignatureError = (message: string) => {
  const key = Object.keys(ADMIN_SIGNATURE_ERRORS).find((k) => message.includes(k));
  return new Error(key ? ADMIN_SIGNATURE_ERRORS[key] : message);
};
// 관리자 입력 서명 그림은 관리자 폴더 아래 admin/ 에 따로 둔다(고객 서명 파일과 섞이지 않게, 덮어쓰지 않음).
export async function uploadAdminSignature(reservationId: string, blob: Blob): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");
  const path = `${user.id}/admin/${reservationId}-${Date.now()}.png`;
  const { error } = await supabase.storage.from("signatures").upload(path, blob, { contentType: "image/png", upsert: false });
  if (error) throw new Error(error.message);
  return path;
}
export async function attachAdminSignature(reservationId: string, path: string, method: "paste" | "file"): Promise<Reservation> {
  const { data, error } = await supabase.rpc("admin_attach_signature", { p_reservation_id: reservationId, p_path: path, p_method: method });
  if (error) {
    if (isMissingFunction(error)) throw new Error("이 기능은 아직 설치되지 않았어요(SQL 실행 필요)");
    throw adminSignatureError(error.message);
  }
  return mapReservation(data as Record<string, unknown>);
}
export async function removeAdminSignature(reservationId: string): Promise<Reservation> {
  const { data, error } = await supabase.rpc("admin_remove_signature", { p_reservation_id: reservationId });
  if (error) {
    if (isMissingFunction(error)) throw new Error("이 기능은 아직 설치되지 않았어요(SQL 실행 필요)");
    throw adminSignatureError(error.message);
  }
  return mapReservation(data as Record<string, unknown>);
}
// 표가 아직 없으면(SQL 실행 전) null.
export async function listSignatureAdminEntries(): Promise<SignatureAdminEntry[] | null> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("signature_admin_entries")
      .select("id, reservation_id, action, signature_path, method, actor_id, created_at")
      .order("created_at", { ascending: true }).order("id", { ascending: true })
      .range(from, from + 999);
    if (error) {
      if (["PGRST205", "42P01"].includes(error.code || "")) return null;
      throw new Error(error.message);
    }
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows.map((r) => toCamel<SignatureAdminEntry>(r));
}

// ---------- 다른 기기 변경 반영(자동 갱신) ----------
// 날짜 범위(양 끝 포함)의 예약만 다시 받는다 — 가벼운 자동 갱신용(권한 RLS 그대로).
export async function listReservationsInRange(from: string, to: string): Promise<Reservation[]> {
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase
      .from("reservations")
      .select("*")
      .gte("date", from)
      .lte("date", to)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(start, start + pageSize - 1);
    const page = must(data, error);
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows.map(mapReservation);
}
// Supabase 실시간: 예약·이용권·잔금·회원이 바뀌었다는 "신호"만 받는다(알림 내용은 쓰지 않고, 화면이 평소처럼 다시 불러온다).
// 실시간이 꺼져 있거나 연결이 안 돼도 앱은 그대로 동작한다(창 복귀·일정 간격 갱신이 대신한다). 돌려준 함수로 구독을 끊는다.
export function subscribeDataChanges(onChange: (table: string) => void): () => void {
  const tables = ["reservations", "products", "payment_collections", "customers"];
  let channel: ReturnType<typeof supabase.channel> | null = null;
  try {
    channel = supabase.channel(`ptm-sync-${Math.random().toString(36).slice(2)}`);
    for (const table of tables) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => onChange(table));
    }
    channel.subscribe();
  } catch {
    channel = null;
  }
  return () => { if (channel) supabase.removeChannel(channel).catch(() => {}); };
}
