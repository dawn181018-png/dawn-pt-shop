// 기존 단일 파일 프로토타입(회원관리 시스템 코드.jsx)을 Next.js + Supabase 구조로 이식.
// 원본은 window.storage(로컬 key-value)에 JSON 블롭을 저장했고, 여기서는 Supabase 테이블에
// 행 단위로 저장한다.
"use client";

import { Fragment, useState, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  Plus, Search, Phone, Trash2, Pencil, X, Minus,
  CalendarClock, Check, UserX, Ban, Moon, ChevronLeft, ChevronRight, Users, CalendarDays,
  Wallet, Tag, Receipt, TrendingUp, Target, ShoppingBag, ArrowRightLeft, CircleX, Forward, Undo2, UserCog, Archive, ArchiveRestore,
  ChevronDown, ChevronUp, Ellipsis, FileText,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";
import * as db from "@/lib/db";
import SignatureModal from "./SignatureModal";
import ProductSaleWizard, { type SalePrefill } from "./ProductSaleWizard";
import PendingSalesPanel from "./PendingSalesPanel";
import DelegationManager, { type DelegationFormData } from "./DelegationManager";
import DelegateSettlement from "./DelegateSettlement";
import SignatureGallery from "./SignatureGallery";
import SignatureSheet from "./SignatureSheet";
import PtUnitPrice from "./PtUnitPrice";
import { CustomerCancelLogs, CancelLogsSheet } from "./CancelLogs";
import { syncWindow, mergeReservationsInWindow, sameData, syncTimeLabel } from "@/lib/dataSync";
import MobileSheetBehavior from "./MobileSheetBehavior";
import MobileSalesReport from "./MobileSalesReport";
import ScheduleCommandBox from "./ScheduleCommandBox";
import { sessionTotals, type ReportPeriod, type DateRange } from "@/lib/salesReport";
import type { ReservationCancelLog } from "@/lib/cancelLogs";
import { firstDelegationDay, latestStatusLogs, type ReservationStatusLog } from "@/lib/delegateSettlement";
import { OWNER_KEY, trainerOptions, delegationEmailMap, trainerKeyOf, trainerAssignment, trainerConflicts, type TrainerOption } from "@/lib/trainers";
import RecurringBookingSheet, { type RecurringRule } from "./RecurringBookingSheet";
import MobileMonthSchedule, { type MobileScheduleItem } from "./MobileMonthSchedule";
import { unbookedSessions, nextSeriesDate, shouldAutoAppend, weekdaysLabel } from "@/lib/recurring";
import { createDelegateLoginLink } from "@/app/delegationActions";
import { signLinkUrl } from "@/lib/pendingSale";
import { reportError } from "@/lib/reportError";
import PassTransferModal from "./PassTransferModal";
import ContractDownload from "./ContractDownload";
import RefundSheet, { recordStatus } from "./RefundSheet";
import UsagePatternCard from "./UsagePatternCard";
import { summarizeMember, cohortStats, paceLine, forecasts, monthlyBars, passRows } from "@/lib/usagePattern";
import type { RefundRecord } from "@/lib/refundTypes";
import { statusLabelOf as refundStatusLabelOf, autoUsedSessions, SESSION_VALID_DAYS, type RefundKind } from "@/lib/refund";
import { getCustomerWorkoutLogs, matchBodyPartTags } from "@/lib/workoutLog";
import { CATALOG_CATEGORIES, CATEGORY_LABELS, isCountBased, categoryToProductType, formatCatalogSummary } from "@/lib/catalogCategory";
import { toLocalDateStr, today, addDays, addMonths, fmtNum, parseNum, formatPhone, emptyToNull } from "@/lib/formatUtils";
import { loadHolidays, isWeekend, type HolidayMap } from "@/lib/holidays";
import { daysBetween, remainingSessions, urgency, remainLabel, shortRemain, progressPct, isDepleted, isNewCustomer, nameSessionMismatch, earliestUsableProduct } from "@/lib/productUtils";
import type { Customer, Product, ProductType, PaymentMethod, Reservation, ReservationStatus, CatalogItem, CatalogCategory, PeriodUnit, RenewalForecast, ForecastStatus, PassTransfer, PendingSale, LessonDelegation, ReservationSeries, PaymentEditLog, PaymentReceipt, PaymentCollection } from "@/lib/types";
import { shrinkImage } from "@/lib/imageUtils";
import {
  loadDelegateState, delegateAddReservations, delegateAddLessonReplacingLast, delegateSetStatus, delegateMove, delegateSaveNote, isBusyId,
  type DelegateState,
} from "@/lib/delegateData";
import { proxyCompleteWithSignature } from "@/app/proxy/actions";
import { buildPaymentRows, summarizePayments, dailyTotals, firstPurchaseMap, collectedByProduct, paidOf, paidTotalOf, unpaidOf, monthRange, type PaymentRow } from "@/lib/accounting";
import "./ptm.css";
import PayrollView from "./PayrollView";
import type { PayrollRate } from "@/lib/payroll";
import DawnSplash from "./DawnSplash";
import { hasNewerBuild } from "@/lib/appVersion";

function SignatureThumb({ path }: { path?: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (path) db.getSignatureUrl(path).then((u) => { if (!cancelled) setUrl(u); });
    return () => { cancelled = true; };
  }, [path]);
  if (!url) return null;
  return <img src={url} alt="서명" className="ptm-signature-thumb" onClick={() => window.open(url, "_blank")} />;
}

// 결제 영수증 사진 — 저장소의 비공개 경로를 잠깐 쓸 수 있는 주소로 바꿔 크게 보여준다(눌러서 새 창으로 원본 보기).
function ReceiptImage({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    db.getSignatureUrl(path).then((u) => { if (!cancelled) setUrl(u); });
    return () => { cancelled = true; };
  }, [path]);
  if (!url) return <div className="ptm-receipt-loading">사진 불러오는 중…</div>;
  return <img src={url} alt="결제 영수증" className="ptm-receipt-img" onClick={() => window.open(url, "_blank")} />;
}

// 폼 상태는 실제 엔티티 타입(Customer/Product 등)과는 다르게, id/customerId 같은 필드가 없거나
// 날짜가 문자열(입력용)인 등 조금씩 모양이 다르다. 그래서 엔티티 타입을 그대로 쓰지 않고 폼 전용
// 타입을 따로 둔다 — "새 폼"과 "기존 항목 불러와서 수정" 양쪽 다 이 타입 하나로 받을 수 있게,
// 엔티티 쪽에서 없을 수 있는 필드는 optional로 둔다.
type CustomerFormData = { name: string; phone?: string; birthdate?: string | null; email?: string; memo?: string };
const emptyCustomer: CustomerFormData = { name: "", phone: "", birthdate: "", email: "", memo: "" };
type ProductFormData = {
  name: string; type: ProductType;
  totalSessions: number; usedSessions: number;
  startDate: string; endDate?: string | null;
  sessionDuration: number; listPrice: number; price: number; paidAmount: number; paymentMethod: PaymentMethod;
  createdAt?: string;
  memo?: string | null;
};
const emptyProduct: ProductFormData = {
  name: "", type: "session",
  totalSessions: 10, usedSessions: 0,
  startDate: toLocalDateStr(new Date()), endDate: "",
  sessionDuration: 50, listPrice: 0, price: 0, paidAmount: 0, paymentMethod: "card",
  createdAt: toLocalDateStr(new Date()),
};
type CatalogFormData = { name: string; category: CatalogCategory; sessions: number; months: number; periodUnit: PeriodUnit; price: number; sessionDuration?: number };
const emptyCatalogItem: CatalogFormData = { name: "", category: "daily_pt", sessions: 10, months: 1, periodUnit: "month", price: 0, sessionDuration: 50 };
// 숫자 입력칸(분/반복횟수)은 입력 중엔 문자열로 들어왔다가 실제로 쓸 때 Number()로 변환하는 방식이라
// number | string 양쪽을 다 허용한다 — 이건 폼 입력의 자연스러운 특성이라 굳이 강제 변환하지 않는다.
type ReservationFormData = { date: string; time: string; duration: number | string; memo?: string; repeat: string; repeatCount?: number | string };
const defaultSettings = { baseSalary: 300000, commissionRate: 10, deductionRate: 3.3 };
type PayrollFormData = { baseSalary: number; commissionRate: number | string; deductionRate: number | string };

const nowTime = () => new Date().toTimeString().slice(0, 5);
const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const repeatLabel: Record<string, string> = { none: "안함", daily: "매일", weekly: "매주", biweekly: "2주마다", monthly: "매월", yearly: "매년" };
// 반복 선택 시 "취소 전까지 계속" 느낌을 주기 위해 기본으로 넉넉히 생성해두는 횟수 (나중에 직접 줄이거나 늘릴 수 있음)
const defaultRepeatCount = { none: 1, daily: 90, weekly: 52, biweekly: 26, monthly: 24, yearly: 5 };
// "매주"를 고르면 다음 달까지 쭉 뻗어나가지 않도록, 시작일이 속한 달 안에서만 반복되는 횟수로 기본값을 잡는다.
// (그 이후 반복은 다음 달 초에 다시 등록하는 방식 — 예약이 무한정 쌓여 조회 성능/1000행 제한에 영향을 주는 걸 방지)
const getDefaultRepeatCount = (repeatType: string, dateStr: string): number => {
  if (repeatType === "weekly") {
    const startMonth = new Date(dateStr).getMonth();
    let n = 0;
    while (new Date(addDays(dateStr, 7 * n)).getMonth() === startMonth) n++;
    return Math.max(1, n);
  }
  return (defaultRepeatCount as Record<string, number>)[repeatType];
};
const addRepeatInterval = (dateStr: string, repeatType: string, n: number): string => {
  if (repeatType === "daily") return addDays(dateStr, n);
  if (repeatType === "weekly") return addDays(dateStr, 7 * n);
  if (repeatType === "biweekly") return addDays(dateStr, 14 * n);
  if (repeatType === "monthly") return addMonths(dateStr, n);
  if (repeatType === "yearly") return addMonths(dateStr, 12 * n);
  return dateStr;
};
const mondayOf = (dateStr: string): string => { const d = new Date(dateStr); const day = d.getDay(); return addDays(dateStr, day === 0 ? -6 : 1 - day); };
const koDate = (dateStr: string): string => { const d = new Date(dateStr); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
// 올해가 아니면 연도까지 붙인다 (예: "2025년 11월 10일") — 판매내역처럼 여러 해에 걸친 날짜를 비교할 때 헷갈리지 않게.
const koDateY = (dateStr: string): string => { const d = new Date(dateStr); return d.getFullYear() === new Date().getFullYear() ? koDate(dateStr) : `${d.getFullYear()}년 ${koDate(dateStr)}`; };
// 휴대폰 매출 계획 한 줄 목록용 표시 헬퍼(값 계산은 그대로, 보여주는 글자만 줄인다)
// 보유 이용권: "PT 50회 이용권" → "PT 50회", 여러 개면 "PT 30회+1"
const shortHoldLabel = (names: string[]): string => {
  if (names.length === 0) return "-";
  const first = names[0].replace(/\s*이용권\s*$/, "").trim();
  return names.length > 1 ? `${first}+${names.length - 1}` : first;
};
// 예상금액: 1만 미만은 그대로, 1만 이상은 "144만"/"83.3만", 1억 이상은 "1.2억", 0은 "-"
const formatManwon = (n: number): string => {
  if (!n) return "-";
  if (n >= 100000000) return `${Math.round(n / 10000000) / 10}억`;
  if (n >= 10000) return `${Math.round(n / 1000) / 10}만`;
  return n.toLocaleString();
};
const parseBulkLine = (line: string) => {
  const sep = line.includes("\t") ? "\t" : ",";
  const parts = line.split(sep).map((s) => s.trim());
  return { name: parts[0] || "", phone: parts[1] || "", birthdate: parts[2] || "", email: parts[3] || "", memo: parts[4] || "" };
};
const dayLabels = ["월", "화", "수", "목", "금", "토", "일"];
const weekdayFull = ["일", "월", "화", "수", "목", "금", "토"];
const firstOfMonth = (y: number, m: number): string => `${y}-${String(m).padStart(2, "0")}-01`;
const lastOfMonth = (y: number, m: number): string => { const { y: ny, m: nm } = shiftMonthYM(y, m, 1); return addDays(firstOfMonth(ny, nm), -1); };
const shiftMonthYM = (y: number, m: number, delta: number): { y: number; m: number } => {
  const total = y * 12 + (m - 1) + delta;
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 + 1 };
};

const countsAsUsed = (status: string): boolean => status === "done" || status === "noshow";
const getPaidAmount = (p: Partial<Product> & { paid?: boolean }): number => (p.paidAmount !== undefined ? Number(p.paidAmount) || 0 : (p.paid ? Number(p.price || 0) : 0));
const statusLabel: Record<string, string> = { scheduled: "예약됨", done: "완료", noshow: "노쇼", cancelled: "취소" };

// ---- 이름 초성(첫 자음) 그룹핑 — "가나다순" 정렬 시 전화번호부처럼 구간 헤더를 보여주기 위함 ----
const CHOSUNG_LIST = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const CHOSUNG_MERGE: Record<string, string> = { "ㄲ": "ㄱ", "ㄸ": "ㄷ", "ㅃ": "ㅂ", "ㅆ": "ㅅ", "ㅉ": "ㅈ" };
const OTHER_GROUP = "기타";
function isHangulSyllable(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0xac00 && code <= 0xd7a3;
}
function nameGroup(name: string): string {
  const ch = (name || "").trim().charAt(0);
  if (!ch || !isHangulSyllable(ch)) return OTHER_GROUP;
  const chosung = CHOSUNG_LIST[Math.floor((ch.charCodeAt(0) - 0xac00) / 588)];
  return CHOSUNG_MERGE[chosung] || chosung;
}
// 그래프 금액 눈금을 짧게: 12,000,000 → "1,200만" (긴 숫자가 왼쪽에서 잘려 보이지 않게)
const fmtWonShort = (v: number): string => (Math.abs(v) >= 10000 ? `${Math.round(v / 10000).toLocaleString()}만` : String(v));
const paymentMethodLabel: Record<string, string> = { card: "카드", cash: "현금", transfer: "계좌이체" };
const urgencyRank: Record<string, number> = { critical: 0, warn: 1, ok: 2 };

// 매출 계획(재등록 관리) 화면의 "주요 운동시간대" / "주당 평균 횟수" 계산용.
// 자정~새벽(0-5시)은 밤 늦게 이어지는 활동으로 보고 "야간" 구간에 포함시킨다(hour+24 트릭).
const TIME_SLOTS = [
  { label: "아침 (6-9시)", start: 6, end: 9 },
  { label: "오전 (9-12시)", start: 9, end: 12 },
  { label: "오후 (12-17시)", start: 12, end: 17 },
  { label: "저녁 (17-21시)", start: 17, end: 21 },
  { label: "야간 (21시 이후)", start: 21, end: 30 },
];
const getTimeSlotLabel = (time?: string | null): string | null => {
  const h = Number((time || "").split(":")[0]);
  if (Number.isNaN(h)) return null;
  const hour = h < 6 ? h + 24 : h;
  return (TIME_SLOTS.find((s) => hour >= s.start && hour < s.end) || TIME_SLOTS[TIME_SLOTS.length - 1]).label;
};
// doneReservations: 이미 status === "done"으로 필터링된, 특정 고객의 예약 목록
function computeAttendanceStats(doneReservations?: Reservation[] | null) {
  if (!doneReservations || doneReservations.length === 0) {
    return { timeSlotLabel: "-", weeklyAvgLabel: "-", recentVisits: [] as string[] };
  }
  const sorted = [...doneReservations].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const slotCounts: Record<string, number> = {};
  sorted.forEach((r) => {
    const label = getTimeSlotLabel(r.time);
    if (label) slotCounts[label] = (slotCounts[label] || 0) + 1;
  });
  let timeSlotLabel = "-", maxCount = 0;
  TIME_SLOTS.forEach((s) => {
    const c = slotCounts[s.label] || 0;
    if (c > maxCount) { maxCount = c; timeSlotLabel = s.label; }
  });

  // 기간: 최근 12주(84일). 다만 첫 완료 예약일이 그보다 최근이면(=등록 12주 미만) 첫 완료일부터 오늘까지로 좁힌다.
  const firstDoneDate = sorted[0].date;
  const windowStart = addDays(today(), -84);
  const periodStart = firstDoneDate > windowStart ? firstDoneDate : windowStart;
  const periodWeeks = Math.max(1, daysBetween(today(), periodStart) / 7);
  const countInPeriod = sorted.filter((r) => r.date >= periodStart).length;
  const weeklyAvgLabel = `주 ${(countInPeriod / periodWeeks).toFixed(1)}회`;

  const recentVisits = sorted.slice(-5).reverse().map((r) => r.date);
  return { timeSlotLabel, weeklyAvgLabel, recentVisits };
}

const HOUR_START = 6, HOUR_END = 23, HOUR_PX = 36;
const timeTopPx = (time: string): number => { const [h, m] = time.split(":").map(Number); return ((h - HOUR_START) * 60 + m) * (HOUR_PX / 60); };
const durHeightPx = (duration: number): number => Math.max(22, duration * (HOUR_PX / 60));
// 그리드 클릭/드래그로 시간을 잡을 땐 정각·30분 단위로만 스냅한다.
// 15분/20분처럼 세밀한 시간은 예약 등록 후 "날짜·시간 수정"에서 5분 단위로 조정하면 된다.
const pxToTime = (offsetY: number): string => {
  let totalMin = HOUR_START * 60 + offsetY / (HOUR_PX / 60);
  totalMin = Math.round(totalMin / 30) * 30;
  totalMin = Math.max(HOUR_START * 60, Math.min(HOUR_END * 60 - 30, totalMin));
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};
const shiftMonth = (y: number, m: number, delta: number): { y: number; m: number } => {
  const total = y * 12 + (m - 1) + delta;
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 + 1 };
};
const monthKey = (y: number, m: number): string => `${y}-${String(m).padStart(2, "0")}`;
const timeToMin = (t: string): number => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const isPastDateTime = (date: string, time: string): boolean => new Date(`${date}T${time}:00`).getTime() < Date.now();
const minToTime = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// allReservations useMemo가 예약(Reservation)에 화면 표시용 필드를 덧붙인 것. 스케줄 화면 대부분이
// 이 확장된 모양을 다룬다 (예약 상세 시트 등 일부는 여전히 원본 Reservation을 그대로 다룬다).
type DisplayReservation = Reservation & {
  customerName: string;
  productName: string;
  unitPrice: number;
  remainCount: number | null;
  totalSessions: number | null;
};
// 예약 액션 함수들(취소/삭제/완료 요청)은 원본 Reservation과 DisplayReservation 양쪽에서 다 호출되므로,
// customerName/productName은 있을 수도 없을 수도 있는 걸로 느슨하게 받는다.
type ReservationLike = Reservation & { customerName?: string; productName?: string };
type LaidOutReservation = DisplayReservation & { start: number; end: number; col?: number; columnCount?: number };

// 같은 시간대에 겹치는 예약을 나란히 배치하기 위한 열(column) 계산
function layoutDayReservations(dayRes: DisplayReservation[]): LaidOutReservation[] {
  const events: LaidOutReservation[] = dayRes
    .map((r) => ({ ...r, start: timeToMin(r.time), end: timeToMin(r.time) + (r.duration || 50) }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const result: { events: LaidOutReservation[]; maxEnd: number }[] = [];
  let cluster: { events: LaidOutReservation[]; maxEnd: number } | null = null;
  events.forEach((ev) => {
    if (cluster && ev.start < cluster.maxEnd) {
      cluster.events.push(ev);
      cluster.maxEnd = Math.max(cluster.maxEnd, ev.end);
    } else {
      cluster = { events: [ev], maxEnd: ev.end };
      result.push(cluster);
    }
  });
  const laidOut: LaidOutReservation[] = [];
  result.forEach((c) => {
    const colEnds: number[] = [];
    c.events.forEach((ev) => {
      let placed = false;
      for (let i = 0; i < colEnds.length; i++) {
        if (colEnds[i] <= ev.start) { colEnds[i] = ev.end; ev.col = i; placed = true; break; }
      }
      if (!placed) { ev.col = colEnds.length; colEnds.push(ev.end); }
    });
    const columnCount = colEnds.length;
    c.events.forEach((ev) => laidOut.push({ ...ev, columnCount }));
  });
  return laidOut;
}

// mode="delegate": 대리 트레이너가 같은 스케줄 화면을 쓴다(/proxy). 메뉴는 스케줄만, 데이터와 동작은 전부 DB의
// 대리 전용 함수(proxy_*)를 거친다 — 지정 고객 외 정보·금액은 서버에서 아예 내려오지 않는다. 기본값 "owner"는
// 관리자 화면이고, 아래 isDelegate 분기 밖의 동작은 관리자 화면 그대로다.
export default function PTMemberManager({ mode = "owner" }: { mode?: "owner" | "delegate" } = {}) {
  const isDelegate = mode === "delegate";
  const [delegateInfo, setDelegateInfo] = useState<DelegateState["info"] | null>(null);
  const [delegateNewIds, setDelegateNewIds] = useState<Set<string>>(new Set());
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  // 보관(삭제 대신)된 고객/이용권. 화면 목록·계산은 위의 customers/products(보관 안 된 것)만 쓰고, 보관된 것은
  // 이름 표시와 "보관함 → 복원"에만 쓴다. 고객 보관은 결제 기록을 그대로 두지만(실제로 받은 돈), 이용권 보관은
  // 잘못 등록/환불 같은 경우라 예전 "삭제"처럼 잔여·매출 계산에서 빠진다(행은 남아 있어 복원 가능).
  const [archivedCustomers, setArchivedCustomers] = useState<Customer[]>([]);
  const [archivedProducts, setArchivedProducts] = useState<Product[]>([]);
  const applyCustomers = (list: Customer[]) => {
    setCustomers(list.filter((c) => !c.archivedAt));
    setArchivedCustomers(list.filter((c) => !!c.archivedAt));
  };
  const applyProducts = (list: Product[]) => {
    setProducts(list.filter((p) => !p.archivedAt));
    setArchivedProducts(list.filter((p) => !!p.archivedAt));
  };
  // 미수금 결제(잔금) 기록 — 취소된 것도 포함(이력 표시용). null = 표가 아직 없음(SQL 실행 전) → 잔금 기능을 숨긴다.
  const [collections, setCollections] = useState<PaymentCollection[] | null>(null);
  // 미수금·받은 금액은 잔금(취소 안 된 미수금 결제)까지 반영한 "지금" 기준 — 계산은 lib/accounting 공용 함수.
  const collected = useMemo(() => collectedByProduct(collections), [collections]);
  const paidNow = (p: Product) => paidTotalOf(p, collected);
  const unpaidNow = (p: Product) => unpaidOf(p, collected);
  const fullyPaidNow = (p: Product) => unpaidNow(p) <= 0;
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loaded, setLoaded] = useState(false);
  // 처음 데이터 불러오기가 실패하면 목록이 전부 비어 "등록된 고객이 없어요"처럼 보여 데이터가 사라진 것으로
  // 오해하기 쉽다. 실패 사실을 화면 위에 계속 띄워두고 새로고침을 안내한다(2초 뒤 사라지는 알림 대신).
  const [loadError, setLoadError] = useState(false);
  // 로고 로딩 화면은 처음 데이터를 다 불러오면 사라진다. 인터넷이 아주 느려도 15초 뒤에는 걷어서 화면을 막지 않는다.
  const [splashTimedOut, setSplashTimedOut] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSplashTimedOut(true), 15000);
    return () => window.clearTimeout(t);
  }, []);
  // 새 버전 배포 감지: 홈 화면 앱을 켜 둔 채 새 버전이 나오면 옛 화면으로는 판매 서명 저장이 실패한다.
  // 앱을 열 때·다시 돌아올 때·10분마다 확인해서, 새 버전이면 화면 위에 "새로고침" 안내를 띄운다(자동으로 새로고침하진 않음 — 입력 중인 내용 보호).
  const [newVersion, setNewVersion] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = () => { void hasNewerBuild().then((stale) => { if (alive && stale) setNewVersion(true); }); };
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(check, 10 * 60 * 1000);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); window.clearInterval(timer); };
  }, []);
  const [view, setView] = useState("schedule");
  // 휴대폰 아래 탭 바의 "더보기" 메뉴 열림 여부(화면 표시만, 데이터와 무관)
  const [moreOpen, setMoreOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState("urgent");
  const [quickFilter, setQuickFilter] = useState<string | null>(null); // remain5 | remain10 | inactive10 | inactive20 | dormant | urgent | unpaid | null
  const [toast, setToast] = useState("");

  const [showCustomerForm, setShowCustomerForm] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [customerForm, setCustomerForm] = useState<CustomerFormData>(emptyCustomer);

  const [showProductForm, setShowProductForm] = useState(false);
  const [productFormCustomerId, setProductFormCustomerId] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState<ProductFormData>(emptyProduct);

  const [passTransfers, setPassTransfers] = useState<PassTransfer[]>([]);
  const [transferSourceProductId, setTransferSourceProductId] = useState<string | null>(null);

  const [customerDetailId, setCustomerDetailId] = useState<string | null>(null);
  const [customerDetailTab, setCustomerDetailTab] = useState("home");
  const [expandedWorkoutNotes, setExpandedWorkoutNotes] = useState<Record<string, boolean>>({});

  // ---- 공용 삭제 확인 다이얼로그 ----
  const [confirmState, setConfirmState] = useState<{ message: string; onConfirm: () => void; confirmLabel: string } | null>(null);
  const askConfirm = (message: string, onConfirm: () => void, confirmLabel = "삭제") => setConfirmState({ message, onConfirm, confirmLabel });

  const [resSheetProductId, setResSheetProductId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; reservation: LaidOutReservation } | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ x: number; y: number; reservation: LaidOutReservation } | null>(null);
  const hoverHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showHoverInfo = (r: LaidOutReservation, x: number, y: number) => {
    if (hoverHideTimer.current) clearTimeout(hoverHideTimer.current);
    setHoverInfo({ x, y, reservation: r });
  };
  const scheduleHideHoverInfo = () => {
    hoverHideTimer.current = setTimeout(() => setHoverInfo(null), 180);
  };
  const cancelHideHoverInfo = () => {
    if (hoverHideTimer.current) clearTimeout(hoverHideTimer.current);
  };
  const [hasHoverPointer, setHasHoverPointer] = useState(() =>
    typeof window === "undefined" || !window.matchMedia
      ? true
      : window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setHasHoverPointer(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  const [resForm, setResForm] = useState<ReservationFormData>({ date: today(), time: nowTime(), duration: 50, memo: "", repeat: "none", repeatCount: 4 });

  const [weekStart, setWeekStart] = useState(mondayOf(today()));
  const [nowClock, setNowClock] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNowClock(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickForm, setQuickForm] = useState<ReservationFormData & { customerId: string; productId: string }>({ customerId: "", productId: "", date: today(), time: "18:00", duration: 50, memo: "", repeat: "none", repeatCount: 4 });
  const [quickSearch, setQuickSearch] = useState("");
  const [quickIsNew, setQuickIsNew] = useState(false);
  const [quickIsMisc, setQuickIsMisc] = useState(false);
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");

  const now = new Date();
  const [settings, setSettings] = useState<PayrollFormData>(defaultSettings);

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [showCatalogForm, setShowCatalogForm] = useState(false);
  const [editingCatalogId, setEditingCatalogId] = useState<string | null>(null);
  const [catalogForm, setCatalogForm] = useState<CatalogFormData>(emptyCatalogItem);
  const [catalogCategoryTab, setCatalogCategoryTab] = useState("all");
  const [productCatalogPick, setProductCatalogPick] = useState("");

  const [acctPeriod, setAcctPeriod] = useState("day"); // day | week | month
  const [acctDate, setAcctDate] = useState(today());
  const [acctMethodFilter, setAcctMethodFilter] = useState("all");
  const [acctQuery, setAcctQuery] = useState("");
  const [acctKindFilter, setAcctKindFilter] = useState("all"); // all | new | renew | transfer | collection
  const [acctUnpaidOnly, setAcctUnpaidOnly] = useState(false);
  const [acctPageSize, setAcctPageSize] = useState(20);
  const [acctPage, setAcctPage] = useState(0);
  // 결제 건 수정 이력(추가만 가능). null = 수정 기능 SQL이 아직 설치되지 않음 → 수정 버튼을 숨긴다.
  const [paymentLogs, setPaymentLogs] = useState<PaymentEditLog[] | null>(null);
  const [signedProductIds, setSignedProductIds] = useState<Set<string>>(new Set());
  const [payEdit, setPayEdit] = useState<{ row: PaymentRow; paid: number; date: string; method: PaymentMethod; reason: string; confirming: boolean } | null>(null);
  const [payEditSaving, setPayEditSaving] = useState(false);
  const [payHistoryRow, setPayHistoryRow] = useState<PaymentRow | null>(null);

  // ---- 재등록 예정(파이프라인) ----
  const emptyForecast: { customerId: string; targetMonth: string; expectedSessions: number | string; expectedAmount: number; note: string } =
    { customerId: "", targetMonth: today().slice(0, 7), expectedSessions: "", expectedAmount: 0, note: "" };
  const [renewalForecasts, setRenewalForecasts] = useState<RenewalForecast[]>([]);
  const [showForecastForm, setShowForecastForm] = useState(false);
  const [editingForecastId, setEditingForecastId] = useState<string | null>(null);
  const [forecastForm, setForecastForm] = useState(emptyForecast);
  const [forecastMonth, setForecastMonth] = useState(today().slice(0, 7));
  const [forecastQuery, setForecastQuery] = useState("");
  const emptyProspect = { name: "", expectedAmount: 0, note: "" };
  const [newProspectForm, setNewProspectForm] = useState(emptyProspect);

  // 안내를 띄울 때마다 이전 안내의 사라짐 타이머를 취소하고 새로 건다 — 그렇지 않으면 앞선 짧은 안내의
  // 타이머가 방금 띄운 (더 긴) 안내까지 일찍 지워버린다.
  const [toastTick, setToastTick] = useState<{ seq: number; ms: number }>({ seq: 0, ms: 1800 });
  const flash = (msg: string, ms = 1800) => {
    // 저장/처리 실패 안내는 사장님이 나중에라도 알 수 있게 서버에 기록하고 이메일로 알린다(5단계 오류 알림).
    if (msg.includes("실패")) reportError(`관리자 화면 · ${view}`, msg);
    setToast(msg);
    setToastTick((prev) => ({ seq: prev.seq + 1, ms }));
  };
  useEffect(() => {
    if (toastTick.seq === 0) return;
    const timer = setTimeout(() => setToast(""), toastTick.ms);
    return () => clearTimeout(timer);
  }, [toastTick]);

  // 모바일에서 같은 버튼을 빠르게 두 번 누르면, 첫 요청이 끝나 화면 상태가 갱신되기 전에 두 번째
  // 요청이 옛 상태(예: 아직 "예약됨")를 보고 한 번 더 실행돼 세션이 두 번 차감/복구되거나 예약이
  // 두 건 생길 수 있다. 같은 키의 작업이 처리 중이면 두 번째 실행은 조용히 무시한다.
  const inFlightRef = useRef<Set<string>>(new Set());
  const localWriteSeqRef = useRef(0); // 이 기기에서 저장할 때마다 늘어남 — 그 사이 받은 옛 데이터로 덮지 않게
  const lastFullSyncRef = useRef(0); // 마지막으로 전부 다시 불러온 시각(처음 불러오기 끝날 때도 기록)
  const runExclusive = async (key: string, fn: () => Promise<void>): Promise<void> => {
    if (inFlightRef.current.has(key)) return;
    inFlightRef.current.add(key);
    localWriteSeqRef.current++;
    try { await fn(); } finally { inFlightRef.current.delete(key); localWriteSeqRef.current++; }
  };

  // ---- 잔여 횟수 기준 반복예약 ----
  // 규칙(reservation_series)은 기존 데이터 불러오기와 분리해서 읽는다(못 읽어도 다른 기능엔 영향 없음).
  const [seriesRules, setSeriesRules] = useState<ReservationSeries[]>([]);
  const [recurringSheet, setRecurringSheet] = useState<{
    mode: "new" | "extend"; customerId: string; seriesId?: string; startDate: string; rule: RecurringRule; intro?: string;
  } | null>(null);
  // 예약 취소 내역(관리자만): 고객 상세나 전체 목록을 열었을 때, 그리고 예약이 바뀔 때마다 다시 읽는다. null = 아직 표가 없음(SQL 실행 전).
  const [cancelLogs, setCancelLogs] = useState<ReservationCancelLog[] | null>([]);
  const [showCancelLogs, setShowCancelLogs] = useState(false);
  // "사유 적고 취소"(선택): 평소 취소는 그대로 한 번에 되고, 사유를 남기고 싶을 때만 이 작은 창을 쓴다.
  const [cancelMemoRes, setCancelMemoRes] = useState<{ id: string; label: string; memo: string } | null>(null);
  const [seriesMemo, setSeriesMemo] = useState("");
  const seriesLastDate = (seriesId: string) =>
    reservations.filter((r) => r.seriesId === seriesId).reduce((max, r) => (r.date > max ? r.date : max), "");
  // 재등록 등으로 새 이용권이 생겼을 때: 그 고객에게 새 방식 반복이 있고 아직 예약 안 된 횟수가 생겼으면,
  // 같은 규칙으로 이어서 잡을지 확인 창을 띄운다(자동으로 몰래 연장하지 않는다).
  const offerSeriesExtension = (customerId: string, productList: Product[]) => {
    const rule = [...seriesRules].reverse().find((s) => s.customerId === customerId);
    if (!rule) return;
    const { unbooked } = unbookedSessions(customerId, productList, reservations);
    if (unbooked <= 0) return;
    const last = seriesLastDate(rule.id);
    const start = last && addDays(last, 1) > today() ? addDays(last, 1) : today();
    setRecurringSheet({
      mode: "extend", customerId, seriesId: rule.id, startDate: start,
      rule: { weekdays: rule.weekdays, time: rule.time, duration: rule.duration, skipHolidays: rule.skipHolidays },
      intro: `재등록으로 잔여가 늘었어요. 기존 반복(매주 ${weekdaysLabel(rule.weekdays)} ${rule.time})을 이어서 잡을까요?`,
    });
  };
  const offerExtensionForNewProducts = (before: Product[], after: Product[]) => {
    const added = after.find((p) => !before.some((b) => b.id === p.id));
    if (added) offerSeriesExtension(added.customerId, after);
  };

  // 소진된 이용권을 대신할, 그 고객의 등록순으로 가장 먼저 등록된 유효한(잔여 있는) 이용권을 찾는다.
  // pickActiveProductId(자동 선택용)와 동일한 규칙 — 재등록으로 이용권이 여러 개여도 등록한 순서대로 사용.
  // 같은 날 등록한 이용권끼리는 지금 묶여 있는 이용권(preferId)을 먼저, 그다음 id 순으로 순서를 고정한다.
  const findAlternativeProduct = earliestUsableProduct; // 규칙은 lib/productUtils 한 곳(자동 점검 시험 있음)
  // 완료 처리를 기다리지 않고, 예약됨(scheduled) 상태인 예약이 이미 소진된 이용권을 물고 있으면
  // 그 고객의 다른 유효한 이용권으로 조용히 재연결한다 — 새 이용권을 등록하는 시점과 앱을 새로
  // 불러올 때(자동 새로고침) 둘 다에서 호출해, 재등록 후 남은 반복예약이 계속 옛 이용권에
  // 묶여 있는 채로 방치되지 않게 한다.
  const reconnectScheduledReservations = async (reservationList: Reservation[], productList: Product[]) => {
    const fixes = reservationList
      .filter((r) => r.status === "scheduled")
      .map((r) => {
        // 이용권 없이 잡혀 있던 PT 예약(신규 고객이 등록 전에 잡은 스케줄): 예약을 잡은 "뒤에" 산 이용권이 있고
        // 레슨 날짜가 그 구매일 이후면 그 이용권에 연결해 차감이 시작되게 한다. 구매일 전 레슨(체험)과
        // 이용권이 이미 있는데 일부러 연결 없이 잡은 예약은 그대로 단발로 둔다.
        if (!r.productId) {
          if (r.type !== "pt" || !r.customerId || !r.createdAt) return null;
          const alt = findAlternativeProduct(r.customerId, productList);
          if (!alt || !alt.createdAt) return null;
          // 이용권의 createdAt은 등록일(그날 0시)로 저장되므로 시각이 아니라 날짜로 비교한다 —
          // 같은 날 구매 전에 잡은 예약도 "구매 전 예약"으로 본다.
          const purchaseDate = toLocalDateStr(new Date(alt.createdAt));
          const bookedBeforePurchase = toLocalDateStr(new Date(r.createdAt)) <= purchaseDate;
          const onOrAfterPurchase = r.date >= purchaseDate;
          return bookedBeforePurchase && onOrAfterPurchase ? { id: r.id, productId: alt.id } : null;
        }
        const linked = productList.find((p) => p.id === r.productId);
        // 묶인 이용권이 소진됐거나 보관됐으면 다른 유효 이용권으로 옮긴다.
        if (!linked || (!linked.archivedAt && (linked.type !== "session" || remainingSessions(linked) > 0))) return null;
        const alt = findAlternativeProduct(r.customerId, productList);
        return alt ? { id: r.id, productId: alt.id } : null;
      })
      .filter((f): f is { id: string; productId: string } => f !== null);
    if (fixes.length === 0) return;
    const updated = await Promise.all(fixes.map((f) => db.updateReservation(f.id, { productId: f.productId })));
    setReservations((prev) => prev.map((r) => updated.find((u) => u.id === r.id) || r));
  };

  // 대리 화면: 대리 전용 함수에서 받은 최신 상태로 고객/이용권/예약을 통째로 바꾼다(동작할 때마다 다시 받음).
  const applyDelegateState = (st: DelegateState) => {
    setCustomers(st.customers);
    setProducts(st.products);
    setReservations(st.reservations);
    setDelegateNewIds(new Set(st.newCustomerIds));
    setDelegateInfo(st.info);
  };
  useEffect(() => {
    (async () => {
      if (isDelegate) {
        try { applyDelegateState(await loadDelegateState()); } catch (e) {
          setLoadError(true);
          reportError("대리 화면 · 처음 불러오기", e instanceof Error ? e.message : "데이터를 불러오지 못했어요");
        }
        lastFullSyncRef.current = Date.now();
        setLoaded(true);
        return;
      }
      try {
        // 잔금 기록도 처음에 함께 불러온다 — 못 불러온 채로 화면을 열면 미수금·매출이 틀린 숫자로 보이기 때문이다.
        const [customersData, productsData, reservationsData, catalogData, settingsData, forecastsData, passTransfersData, collectionsData] = await Promise.all([
          db.listCustomers(),
          db.listProducts(),
          db.listReservations(),
          db.listCatalog(),
          db.getSettings(),
          db.listRenewalForecasts(),
          db.listPassTransfers(),
          db.listPaymentCollections(),
        ]);
        applyCustomers(customersData);
        applyProducts(productsData);
        setCollections(collectionsData);
        setReservations(reservationsData);
        setCatalog(catalogData);
        setRenewalForecasts(forecastsData);
        setPassTransfers(passTransfersData);
        if (settingsData) setSettings({ ...defaultSettings, ...settingsData });
        // 아래 자동 재연결은 데이터 불러오기와 별개라, 실패해도 "불러오기 실패" 안내를 띄우지 않는다
        // (다음에 앱을 열 때 다시 시도된다).
        reconnectScheduledReservations(reservationsData, productsData).catch(() => {});
      } catch (e) {
        setLoadError(true);
        reportError("관리자 화면 · 처음 불러오기", e instanceof Error ? e.message : "데이터를 불러오지 못했어요");
      }
      lastFullSyncRef.current = Date.now();
      setLoaded(true);
    })();
  }, []);

  // ---- 다른 기기에서 바꾼 내용 반영(F5 없이) ----
  // 겹쳐서 쓰는 4가지: ① Supabase 실시간 "바뀜" 신호(관리자 화면) ② 창으로 돌아올 때·탭을 옮길 때 다시 불러오기
  // ③ 화면이 보이는 동안 45초마다 가볍게(보는 달 앞뒤 1개월 예약 + 이용권 + 잔금) ④ 맨 위 "새로고침" 버튼.
  // 받은 데이터가 지금과 같으면 화면을 다시 그리지 않고, 실패해도 기존 화면은 그대로 둔다(작은 "재시도" 표시만).
  // 입력·서명 중인 창이 열려 있으면 자동 갱신은 미뤘다가 나중에 한다. 저장·차감·잔여·매출 계산 로직은 바꾸지 않는다.
  const [syncState, setSyncState] = useState<{ at: Date | null; error: boolean; busy: boolean }>({ at: null, error: false, busy: false });
  const viewedMonthRef = useRef<string | null>(null); // 휴대폰 달력에서 보고 있는 달(YYYY-MM)
  const weekStartRef = useRef(weekStart);
  useEffect(() => { weekStartRef.current = weekStart; }, [weekStart]);
  const syncingRef = useRef(false);
  const pendingSyncRef = useRef<"light" | "full" | null>(null);
  const replaceIfChanged = <T,>(setter: (fn: (prev: T) => T) => void, next: T) => setter((prev) => (sameData(prev, next) ? prev : next));
  const userIsEditing = () => {
    if (typeof document === "undefined") return false;
    if (inFlightRef.current.size > 0) return true; // 이 기기에서 저장 중
    if (document.querySelector('.ptm-overlay .ptm-sheet[data-dirty], .ptm-overlay .ptm-sheet[data-lock="1"], .ptm-overlay canvas')) return true; // 입력·서명 중인 창
    const a = document.activeElement as HTMLElement | null;
    return !!a && !!a.closest?.(".ptm-overlay") && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  };
  const runSync = async (kind: "light" | "full", manual = false) => {
    if (!loaded) return;
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    if (syncingRef.current || (!manual && (hidden || userIsEditing()))) {
      pendingSyncRef.current = pendingSyncRef.current === "full" || kind === "full" ? "full" : "light";
      return;
    }
    syncingRef.current = true;
    if (kind === "full") lastFullSyncRef.current = Date.now();
    setSyncState((st) => ({ ...st, busy: true }));
    const seq = localWriteSeqRef.current;
    try {
      if (isDelegate) {
        const st = await loadDelegateState();
        if (seq === localWriteSeqRef.current && inFlightRef.current.size === 0) {
          replaceIfChanged(setCustomers, st.customers);
          replaceIfChanged(setProducts, st.products);
          replaceIfChanged(setReservations, st.reservations);
          setDelegateNewIds((prev) => (sameData([...prev].sort(), [...st.newCustomerIds].sort()) ? prev : new Set(st.newCustomerIds)));
          replaceIfChanged(setDelegateInfo, st.info);
        } else pendingSyncRef.current = "light";
      } else if (kind === "full") {
        const [cs, ps, rs, cat, fs, ts, cols, series] = await Promise.all([
          db.listCustomers(), db.listProducts(), db.listReservations(), db.listCatalog(),
          db.listRenewalForecasts(), db.listPassTransfers(), db.listPaymentCollections(), db.listReservationSeries().catch(() => null),
        ]);
        if (seq === localWriteSeqRef.current && inFlightRef.current.size === 0) {
          replaceIfChanged(setCustomers, cs.filter((c) => !c.archivedAt));
          replaceIfChanged(setArchivedCustomers, cs.filter((c) => !!c.archivedAt));
          replaceIfChanged(setProducts, ps.filter((p) => !p.archivedAt));
          replaceIfChanged(setArchivedProducts, ps.filter((p) => !!p.archivedAt));
          replaceIfChanged(setReservations, rs);
          replaceIfChanged(setCatalog, cat);
          replaceIfChanged(setRenewalForecasts, fs);
          replaceIfChanged(setPassTransfers, ts);
          replaceIfChanged(setCollections, cols);
          if (series) replaceIfChanged(setSeriesRules, series);
        } else pendingSyncRef.current = "full";
      } else {
        const ws = weekStartRef.current;
        const win = syncWindow(today(), [ws, addDays(ws, 6), viewedMonthRef.current ? `${viewedMonthRef.current}-01` : null]);
        const [rs, ps, cols] = await Promise.all([db.listReservationsInRange(win.from, win.to), db.listProducts(), db.listPaymentCollections()]);
        if (seq === localWriteSeqRef.current && inFlightRef.current.size === 0) {
          setReservations((prev) => { const next = mergeReservationsInWindow(prev, rs, win.from, win.to); return sameData(prev, next) ? prev : next; });
          replaceIfChanged(setProducts, ps.filter((p) => !p.archivedAt));
          replaceIfChanged(setArchivedProducts, ps.filter((p) => !!p.archivedAt));
          replaceIfChanged(setCollections, cols);
        } else pendingSyncRef.current = pendingSyncRef.current === "full" ? "full" : "light";
      }
      setSyncState({ at: new Date(), error: false, busy: false });
    } catch {
      setSyncState((st) => ({ ...st, error: true, busy: false })); // 기존 화면은 그대로, 다음 차례에 다시 시도
      pendingSyncRef.current = pendingSyncRef.current === "full" || kind === "full" ? "full" : "light";
    } finally {
      syncingRef.current = false;
    }
  };
  const runSyncRef = useRef(runSync);
  useEffect(() => { runSyncRef.current = runSync; });
  useEffect(() => {
    if (!loaded) return;
    const sync = (kind: "light" | "full") => runSyncRef.current(kind);
    // ② 창으로 돌아오면(다른 창·앱에 갔다 옴) 다시 불러오기 — 30초 안에 이미 다 불렀으면 가볍게만
    const onBack = () => {
      if (document.visibilityState !== "visible") return;
      sync(Date.now() - lastFullSyncRef.current > 30000 ? "full" : "light");
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    window.addEventListener("online", onBack);
    // ③ 화면이 보이는 동안 45초마다 가볍게, 미뤄 둔 갱신은 5초마다 다시 시도
    const tick = window.setInterval(() => { if (document.visibilityState === "visible") sync("light"); }, 45000);
    const retry = window.setInterval(() => {
      const p = pendingSyncRef.current;
      if (p && document.visibilityState === "visible") { pendingSyncRef.current = null; sync(p); }
    }, 5000);
    // ① 실시간 신호(관리자 화면만) — 여러 개가 몰려 와도 1.5초 모아서 한 번
    let debounce: number | undefined;
    let wantFull = false;
    const unsubscribe = isDelegate ? () => {} : db.subscribeDataChanges((table) => {
      if (table === "customers") wantFull = true;
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => { sync(wantFull ? "full" : "light"); wantFull = false; }, 1500);
    });
    return () => {
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
      window.removeEventListener("online", onBack);
      window.clearInterval(tick);
      window.clearInterval(retry);
      window.clearTimeout(debounce);
      unsubscribe();
    };
  }, [loaded, isDelegate]);
  // ② 탭(스케줄·고객관리·이용권·회계·매출 계획·통계 등)을 옮길 때 그 화면용 데이터 다시 불러오기(15초 안에 이미 다 불렀으면 생략)
  useEffect(() => {
    if (!loaded) return;
    if (Date.now() - lastFullSyncRef.current > 15000) runSyncRef.current("full");
  }, [view, loaded]);

  // ---- Catalog ----
  const openNewCatalog = () => { setCatalogForm(emptyCatalogItem); setEditingCatalogId(null); setShowCatalogForm(true); };
  const openEditCatalog = (item: CatalogItem) => { setCatalogForm(item); setEditingCatalogId(item.id); setShowCatalogForm(true); };
  const saveCatalogItem = async (confirmed = false) => {
    if (!catalogForm.name.trim()) { flash("이용권 이름을 입력해주세요"); return; }
    const nameNum = isCountBased(catalogForm.category) ? nameSessionMismatch(catalogForm.name, catalogForm.sessions) : null;
    if (nameNum !== null && !confirmed) {
      askConfirm(`이름은 ${nameNum}회인데 횟수는 ${catalogForm.sessions}회로 되어 있어요. 이대로 저장하면 판매할 때마다 ${catalogForm.sessions}회로 등록돼요. 그래도 저장할까요?`, () => saveCatalogItem(true), "그래도 저장");
      return;
    }
    // 수정 시 catalogForm에는 openEditCatalog(item)에서 넘어온 id/createdAt(epoch ms 숫자)이
    // 그대로 남아있는데, DB의 created_at은 timestamptz라서 숫자를 그대로 보내면 저장이 거부된다.
    // 화면에서 실제로 입력받는 필드만 골라 보내서 이 문제를 피한다.
    const payload: CatalogFormData = {
      name: catalogForm.name,
      category: catalogForm.category,
      sessions: catalogForm.sessions,
      months: catalogForm.months,
      periodUnit: catalogForm.periodUnit,
      price: catalogForm.price,
      sessionDuration: catalogForm.sessionDuration,
    };
    try {
      if (editingCatalogId) {
        const updated = await db.updateCatalogItem(editingCatalogId, payload);
        setCatalog(catalog.map((i) => (i.id === editingCatalogId ? updated : i)));
        flash("이용권 수정됨");
      } else {
        const created = await db.insertCatalogItem(payload);
        setCatalog([...catalog, created]);
        flash("이용권 등록됨");
      }
      setShowCatalogForm(false);
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  const removeCatalogItem = async (id: string) => {
    try {
      await db.deleteCatalogItem(id);
      setCatalog(catalog.filter((i) => i.id !== id));
      flash("이용권 삭제됨");
    } catch { flash("삭제 실패, 다시 시도해주세요"); }
  };

  // ---- 재등록 예정(파이프라인) ----
  const openNewForecast = (customerId?: string | null) => {
    setForecastForm({ ...emptyForecast, customerId: customerId || "", targetMonth: forecastMonth });
    setEditingForecastId(null);
    setShowForecastForm(true);
  };
  const openEditForecast = (f: RenewalForecast) => {
    setForecastForm({
      customerId: f.customerId ?? "", targetMonth: f.targetMonth,
      expectedSessions: f.expectedSessions ?? "", expectedAmount: f.expectedAmount, note: f.note || "",
    });
    setEditingForecastId(f.id);
    setShowForecastForm(true);
  };
  // 재등록 예정 표의 한 행(row)을 편집 — 그 고객이 이 달 예정이 아직 없으면 새로 만들고, 있으면 수정한다.
  const openForecastFor = (row: { customerId: string; forecastId?: string | null; expectedSessions?: number | null; expectedAmount?: number; note?: string }) => {
    setForecastForm({
      customerId: row.customerId, targetMonth: forecastMonth,
      expectedSessions: row.expectedSessions ?? "", expectedAmount: row.expectedAmount || 0, note: row.note || "",
    });
    setEditingForecastId(row.forecastId || null);
    setShowForecastForm(true);
  };
  const saveForecast = async () => {
    if (!forecastForm.customerId) { flash("고객을 선택해주세요"); return; }
    if (!forecastForm.targetMonth) { flash("목표 월을 선택해주세요"); return; }
    const payload = {
      customerId: forecastForm.customerId,
      targetMonth: forecastForm.targetMonth,
      expectedSessions: forecastForm.expectedSessions === "" ? null : Number(forecastForm.expectedSessions),
      expectedAmount: Number(forecastForm.expectedAmount) || 0,
      note: forecastForm.note,
    };
    try {
      if (editingForecastId) {
        const updated = await db.updateRenewalForecast(editingForecastId, payload);
        setRenewalForecasts(renewalForecasts.map((f) => (f.id === editingForecastId ? updated : f)));
        flash("재등록 예정 수정됨");
      } else {
        const created = await db.insertRenewalForecast(payload);
        setRenewalForecasts([...renewalForecasts, created]);
        flash("재등록 예정 등록됨");
      }
      setShowForecastForm(false);
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  const removeForecast = async (id: string) => {
    try {
      await db.deleteRenewalForecast(id);
      setRenewalForecasts(renewalForecasts.filter((f) => f.id !== id));
      flash("재등록 예정 삭제됨");
    } catch { flash("삭제 실패, 다시 시도해주세요"); }
  };
  const requestRemoveForecast = (id: string, message: string) => askConfirm(message, () => removeForecast(id));

  // 휴대폰 매출 계획 카드를 눌렀을 때 여는 메뉴(예상 입력/실패/미루기/되돌리기/삭제/고객 정보)
  const [forecastMenuRow, setForecastMenuRow] = useState<{
    customerId: string; customerName: string; forecastId: string | null; status: ForecastStatus; expectedAmount: number; achieved: boolean;
    expectedSessions?: number | null; note?: string; holdFull?: string; totalRemain?: number | null;
  } | null>(null);

  // ---- 매출 계획 상태: 실패 / 다음달로 미루기(연기) ----
  // 매출 계획(renewal_forecasts) 안의 기록만 바꾼다 — 이용권/잔여횟수/결제 데이터는 전혀 건드리지 않는다.
  // 원래 입력한 예상세션/예상금액/메모는 그대로 보존돼 지난달 화면에서 이력으로 볼 수 있다.
  const forecastMonthLabel = (ym: string) => `${Number(ym.slice(5, 7))}월`;
  const nextForecastMonth = (ym: string) => {
    const { y, m } = shiftMonthYM(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1);
    return monthKey(y, m);
  };
  const forecastName = (f: RenewalForecast) =>
    f.customerId ? customers.find((c) => c.id === f.customerId)?.name || "고객" : f.prospectName || "이름 없음";
  const setForecastStatus = async (id: string, status: ForecastStatus, doneMsg: string) => {
    try {
      const updated = await db.updateRenewalForecast(id, { status });
      setRenewalForecasts((cur) => cur.map((f) => (f.id === id ? updated : f)));
      flash(doneMsg);
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  const requestMarkForecastFailed = (id: string) => {
    const f = renewalForecasts.find((x) => x.id === id);
    if (!f) return;
    askConfirm(
      `"${forecastName(f)}"의 ${forecastMonthLabel(f.targetMonth)} 계획을 실패로 표시할까요? 입력한 예상금액은 이력으로 남고, 이번달 달성률에서는 달성하지 못한 계획으로 계산돼요.`,
      () => setForecastStatus(id, "missed", "실패로 표시됨"),
      "실패로 표시",
    );
  };
  const revertForecastToPending = (id: string) => setForecastStatus(id, "pending", "대기중으로 되돌림");
  const requestPostponeForecast = (id: string) => {
    const f = renewalForecasts.find((x) => x.id === id);
    if (!f) return;
    const next = forecastMonthLabel(nextForecastMonth(f.targetMonth));
    askConfirm(
      `"${forecastName(f)}"의 계획을 다음달(${next}) 계획으로 넘길까요? 같은 예상세션·예상금액으로 ${next}에 새 항목이 만들어지고, 이번달 항목은 "연기"로 남아 이번달 달성률 계산에서 빠져요.`,
      async () => {
        try {
          const { original, created } = await db.postponeRenewalForecast(id);
          setRenewalForecasts((cur) => [...cur.map((x) => (x.id === id ? original : x)), created]);
          flash(`${next} 계획으로 넘겼어요`);
        } catch (e) {
          flash(e instanceof Error && e.message.includes("다음달에 이미") ? e.message : "처리 실패, 다시 시도해주세요", 4000);
        }
      },
      "다음달로 미루기",
    );
  };
  // "10월에서 이월" 배지용: 이월된 항목이면 원본 항목의 달을 찾는다.
  const carriedFromLabel = (f?: RenewalForecast | null) => {
    if (!f || !f.carriedFromId) return null;
    const src = renewalForecasts.find((x) => x.id === f.carriedFromId);
    return src ? forecastMonthLabel(src.targetMonth) : "지난달";
  };

  // ---- 신규 고객 명단(아직 등록 안 된 예정 고객) ----
  const addProspect = async () => {
    if (!newProspectForm.name.trim()) { flash("이름을 입력해주세요"); return; }
    const payload = {
      prospectName: newProspectForm.name.trim(),
      targetMonth: forecastMonth,
      expectedAmount: Number(newProspectForm.expectedAmount) || 0,
      note: newProspectForm.note,
    };
    try {
      const created = await db.insertRenewalForecast(payload);
      setRenewalForecasts([...renewalForecasts, created]);
      setNewProspectForm(emptyProspect);
      flash("신규 고객 예정 등록됨");
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  const updateProspectField = (id: string, field: string, value: string | number) => {
    setRenewalForecasts((cur) => cur.map((f) => (f.id === id ? ({ ...f, [field]: value } as RenewalForecast) : f)));
  };
  const persistProspect = async (id: string) => {
    const f = renewalForecasts.find((x) => x.id === id);
    if (!f) return;
    try {
      const updated = await db.updateRenewalForecast(id, {
        prospectName: f.prospectName, expectedAmount: Number(f.expectedAmount) || 0, note: f.note,
      });
      setRenewalForecasts((cur) => cur.map((x) => (x.id === id ? updated : x)));
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  const handleProspectKeyDown = (e: React.KeyboardEvent) => { if (e.key === "Enter") addProspect(); };

  // ---- Customers ----
  const openNewCustomer = () => { setCustomerForm(emptyCustomer); setEditingCustomerId(null); setShowCustomerForm(true); };
  const openEditCustomer = (c: Customer) => { setCustomerForm(c); setEditingCustomerId(c.id); setShowCustomerForm(true); };
  const saveCustomer = async () => {
    if (!customerForm.name.trim()) { flash("이름을 입력해주세요"); return; }
    // customerForm이 고객 목록(요약 데이터 포함)에서 채워졌을 수 있으므로, DB에 실제로 있는
    // 컬럼만 명시적으로 골라 보낸다 (products/hasUnpaid 같은 계산용 필드가 섞여 들어가면 저장이 거부됨).
    const payload = {
      name: customerForm.name,
      phone: customerForm.phone,
      birthdate: emptyToNull(customerForm.birthdate),
      email: customerForm.email,
      memo: customerForm.memo,
    };
    try {
      if (editingCustomerId) {
        const updated = await db.updateCustomer(editingCustomerId, payload);
        setCustomers(customers.map((c) => (c.id === editingCustomerId ? updated : c)));
        flash("고객 정보 수정됨");
        setShowCustomerForm(false);
      } else {
        const created = await db.insertCustomer(payload);
        setCustomers([...customers, created]);
        // 신규 가입은 고객 정보만 등록한다 — 이용권 판매는 계약서 서명(현장/링크)이 있는 "상품판매" 탭에서 한다.
        flash("고객 등록됨 · 이용권은 상품판매 탭에서 판매해주세요", 3000);
        setShowCustomerForm(false);
      }
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  const toggleDormant = async (c: Customer) => {
    try {
      const updated = await db.updateCustomer(c.id, { isDormant: !c.isDormant });
      setCustomers(customers.map((x) => (x.id === c.id ? updated : x)));
      flash(updated.isDormant ? "휴면 상태로 변경됨 · 매출 계획에서 제외돼요" : "휴면 상태 해제됨");
    } catch { flash("변경 실패, 다시 시도해주세요"); }
  };
  // 고객 "삭제" 대신 "보관": 행을 지우지 않아 이용권·예약·서명·운동일지·양도 이력이 모두 그대로 남는다.
  const setCustomerArchived = async (c: Customer, archived: boolean) => {
    try {
      const updated = await db.setCustomerArchived(c.id, archived);
      setCustomers((cur) => (archived ? cur.filter((x) => x.id !== c.id) : [...cur, updated]));
      setArchivedCustomers((cur) => (archived ? [...cur, updated] : cur.filter((x) => x.id !== c.id)));
      if (archived) setCustomerDetailId(null);
      // 마지막 보관 고객을 복원하면 "보관된 고객" 버튼이 사라지므로, 빈 보관 목록에 갇히지 않게 필터를 푼다.
      if (!archived && quickFilter === "archived" && !archivedCustomers.some((x) => x.id !== c.id)) setQuickFilter(null);
      flash(archived ? "보관됨 · 고객관리의 '보관된 고객'에서 복원할 수 있어요" : `"${c.name}" 고객을 복원했어요`, 3000);
    } catch { flash(archived ? "보관 실패, 다시 시도해주세요" : "복원 실패, 다시 시도해주세요"); }
  };
  const requestArchiveCustomer = (c: Customer) => {
    const upcoming = reservations.filter((r) => r.customerId === c.id && r.status === "scheduled" && r.date >= today()).length;
    askConfirm(
      `"${c.name}" 고객을 보관할까요? 고객 목록에서만 숨겨지고 이용권·결제·예약·서명·운동일지 기록은 모두 그대로 남아요. 언제든 '보관된 고객'에서 복원할 수 있어요.${upcoming > 0 ? ` 앞으로 예정된 예약 ${upcoming}건은 스케줄에 그대로 남아요(필요하면 취소해주세요).` : ""}`,
      () => setCustomerArchived(c, true),
      "보관",
    );
  };

  const bulkRows = useMemo(() => {
    return bulkText.split("\n").map((l) => l.trim()).filter(Boolean).map(parseBulkLine).filter((r) => r.name);
  }, [bulkText]);
  const bulkDuplicatePhones = useMemo(() => {
    const existingPhones = new Set(customers.map((c) => c.phone).filter(Boolean));
    return bulkRows.filter((r) => r.phone && existingPhones.has(r.phone)).length;
  }, [bulkRows, customers]);
  const runBulkImport = async () => {
    if (bulkRows.length === 0) { flash("등록할 내용이 없어요"); return; }
    const existingPhones = new Set(customers.map((c) => c.phone).filter(Boolean));
    const seenInBatch = new Set<string>();
    const toAdd: Partial<Customer>[] = [];
    bulkRows.forEach((r) => {
      if (r.phone && (existingPhones.has(r.phone) || seenInBatch.has(r.phone))) return; // 이미 있는 전화번호는 건너뜀
      if (r.phone) seenInBatch.add(r.phone);
      toAdd.push({ name: r.name, phone: r.phone, birthdate: emptyToNull(r.birthdate), email: r.email, memo: r.memo });
    });
    try {
      const created = toAdd.length > 0 ? await db.insertCustomers(toAdd) : [];
      setCustomers([...customers, ...created]);
      const skipped = bulkRows.length - toAdd.length;
      setShowBulkImport(false);
      setBulkText("");
      flash(skipped > 0 ? `${created.length}명 등록됨 · 중복 ${skipped}건 건너뜀` : `${created.length}명 등록됨`);
    } catch { flash("등록 실패, 다시 시도해주세요"); }
  };

  // ---- Products ----
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 예전 "바로 추가" 경로. 화면 연결만 끊고 되돌릴 수 있게 남겨 둔다.
  const openNewProduct = (customerId: string) => { setProductForm(emptyProduct); setProductFormCustomerId(customerId); setEditingProductId(null); setProductCatalogPick(""); setShowProductForm(true); };
  // 수정 폼을 연 시점의 "사용한 횟수". 폼이 열려 있는 동안 다른 기기에서 출석 처리 등으로 차감되면,
  // 이 값을 그대로 다시 저장할 경우 그 차감이 되돌려진다. 그래서 사용자가 이 칸을 직접 바꿨을 때만 저장한다.
  const [editOriginalUsed, setEditOriginalUsed] = useState<number | null>(null);
  const openEditProduct = (p: Product) => {
    setEditOriginalUsed(p.usedSessions);
    setProductForm({
      ...emptyProduct, ...p,
      listPrice: p.listPrice ?? p.price ?? 0,
      paidAmount: getPaidAmount(p),
      createdAt: p.createdAt ? toLocalDateStr(new Date(p.createdAt)) : toLocalDateStr(new Date()),
    });
    setProductFormCustomerId(p.customerId); setEditingProductId(p.id); setProductCatalogPick(""); setShowProductForm(true);
  };
  const formCollected = editingProductId ? collected[editingProductId] || 0 : 0; // 수정 중인 판매 건의 잔금 합계
  const saveProduct = async (confirmed = false) => {
    if (!productForm.name.trim()) { flash("상품명을 입력해주세요"); return; }
    const nameNum = productForm.type === "session" ? nameSessionMismatch(productForm.name, productForm.totalSessions) : null;
    if (nameNum !== null && !confirmed) {
      askConfirm(`이름은 ${nameNum}회인데 총 횟수는 ${productForm.totalSessions}회로 되어 있어요. 그래도 저장할까요?`, () => saveProduct(true), "그래도 저장");
      return;
    }
    // createdAt은 화면(폼)에선 날짜 문자열이지만 DB 쓰기 시점엔 timestamptz 문자열(ISO)로 보낸다 —
    // 읽어올 때(Product.createdAt: number, epoch ms)와는 다른 "쓰기 전용" 모양이라 여기서만 캐스팅한다.
    const payload = {
      ...productForm,
      endDate: emptyToNull(productForm.endDate),
      createdAt: productForm.createdAt ? new Date(`${productForm.createdAt}T00:00:00`).toISOString() : new Date().toISOString(),
    } as unknown as Partial<Product>;
    // 메모가 비어 있고 원래도 없던 경우엔 보내지 않는다(메모 칸 추가 SQL 실행 전에도 저장이 깨지지 않게).
    if (!(productForm.memo || "").trim() && !(editingProductId && products.find((x) => x.id === editingProductId)?.memo)) delete payload.memo;
    else payload.memo = (productForm.memo || "").trim() || null;
    try {
      if (editingProductId) {
        if (Number(productForm.usedSessions) === editOriginalUsed) delete payload.usedSessions;
        else if (productForm.type === "session") {
          const below = usedBelowRecordMessage(editingProductId, Number(productForm.usedSessions) || 0);
          if (below) { flash(below, 5000); return; }
        }
        const updated = await db.updateProduct(editingProductId, payload);
        setProducts(products.map((p) => (p.id === editingProductId ? updated : p)));
        const after = products.map((x) => (x.id === editingProductId ? updated : x));
        const over = unbookedSessions(updated.customerId, after, reservations);
        flash(over.scheduled > over.remaining
          ? `상품 정보 수정됨 · 잡힌 예약이 남은 횟수보다 ${over.scheduled - over.remaining}건 많아요 — 이용권 탭 위에서 정리할 수 있어요`
          : "상품 정보 수정됨", over.scheduled > over.remaining ? 5000 : 1800);
      } else {
        const created = await db.insertProduct(productFormCustomerId as string, payload);
        setProducts([...products, created]);
        // "재등록 예정" 탭의 실제 등록금액은 그 달 등록된 상품 금액을 바로 합산해서 보여주므로
        // 별도로 예정 레코드를 갱신할 필요가 없다 — 상품을 등록하는 순간 자동으로 반영된다.
        // 이 고객이 이전 이용권 소진으로 예약됨 상태에 발이 묶여 있었다면, 방금 등록한 이 이용권으로 바로 이어준다.
        await reconnectScheduledReservations(reservations, [...products, created]);
        offerSeriesExtension(created.customerId, [...products, created]);
        flash("상품 등록됨");
      }
      setShowProductForm(false);
    } catch (e) {
      // 잔금 기록이 있는 판매 건의 판매가·판매일을 맞지 않게 바꾸면 DB가 막는다 — 그 이유는 그대로 보여준다.
      const msg = e instanceof Error ? e.message : "";
      flash(msg.includes("미수금 결제") ? msg : "저장 실패, 다시 시도해주세요", msg.includes("미수금 결제") ? 5000 : 1800);
    }
  };
  // 양도는 고객/이용권을 여러 개 한 번에 만들 수 있어 낙관적 상태 갱신 대신 통째로 다시 불러온다.
  // 양도 자체는 이미 DB에 저장된 뒤 호출되므로 여기서 에러를 던지면 안 된다 — 모달이 그 에러를
  // "양도 실패"로 보여줘서 다시 누르면 양도가 한 번 더 일어날 수 있다. 다시 불러오기만 실패하면 새로고침 안내만 한다.
  // ---- 고객 링크 서명 (서명 대기 판매) ----
  // 서명 대기 건은 이용권이 아니라 별도 목록(pending_sales)이라, 기존 데이터 불러오기와 분리해서 다룬다.
  // (이 목록을 못 불러와도 앱의 다른 화면에는 영향이 없도록 실패는 조용히 넘긴다.)
  const [pendingSales, setPendingSales] = useState<PendingSale[]>([]);
  const [salePrefill, setSalePrefill] = useState<{ key: number; prefill: SalePrefill } | null>(null);
  // 판매 확정 뒤 공통 처리(상품판매 화면과 고객 상세 "상품(이용권) 추가"가 똑같이 쓴다).
  const afterSaleComplete = async (customer: Customer, product: Product) => {
    setCustomers((cur) => (cur.some((c) => c.id === customer.id) ? cur.map((c) => (c.id === customer.id ? customer : c)) : [...cur, customer]));
    setProducts((cur) => [...cur, product]);
    setSignedProductIds((cur) => new Set(cur).add(product.id)); // 방금 서명한 판매 건 → 계약서 받기 버튼
    // 재등록으로 새 이용권이 생겼으니, 이전 이용권 소진으로 발 묶여 있던 예약됨 상태의 예약을 바로 이어준다.
    // 판매는 이미 저장됐으므로, 이 후속 정리가 실패해도 "판매 실패"로 보이면 안 된다(다시 눌러 중복 판매 방지).
    try {
      await reconnectScheduledReservations(reservations, [...products, product]);
    } catch {
      flash("판매는 저장됐어요. 예약 연결 정리만 실패했어요 — 새로고침하면 다시 맞춰져요", 5000);
    }
    offerSeriesExtension(customer.id, [...products, product]);
  };
  // 고객 상세 > 이용권 탭 "상품(이용권) 추가": 상품판매와 같은 단계 창(계약서·동의·서명)을 이 고객으로 연다. 닫으면 아무것도 저장 안 됨.
  const [detailSale, setDetailSale] = useState<{ key: number; customerId: string } | null>(null);
  const [linkSheet, setLinkSheet] = useState<{ url: string; title: string; copied: boolean; note?: string } | null>(null);
  const pendingIdsRef = useRef<Set<string>>(new Set());
  // 목록에서 빠진 건(고객이 서명했거나 다른 기기에서 취소)이 있으면, 서명으로 새 고객/이용권이 생겼을 수
  // 있으니 고객·이용권을 다시 불러와 화면에 반영한다.
  const refreshPendingSales = async () => {
    try {
      const list = await db.listPendingSales();
      const gone = [...pendingIdsRef.current].some((id) => !list.some((s) => s.id === id));
      pendingIdsRef.current = new Set(list.map((s) => s.id));
      setPendingSales(list);
      if (gone) {
        const [customersData, productsData] = await Promise.all([db.listCustomers(), db.listProducts()]);
        applyCustomers(customersData);
        applyProducts(productsData);
        await reconnectScheduledReservations(reservations, productsData);
        offerExtensionForNewProducts(products, productsData);
      }
    } catch { /* 서명 대기 목록만 못 불러온 경우 — 다른 기능엔 영향 없음 */ }
  };
  const replacePendingSale = (sale: PendingSale) => setPendingSales((cur) => cur.map((s) => (s.id === sale.id ? sale : s)));
  const removePendingSale = (id: string) => {
    pendingIdsRef.current.delete(id);
    setPendingSales((cur) => cur.filter((s) => s.id !== id));
  };
  // 링크는 자동으로 복사를 시도하되, 휴대폰 브라우저가 자동 복사를 막는 경우가 있어 링크와 "복사" 버튼이 있는
  // 창을 함께 띄운다(버튼을 직접 누르면 대부분의 브라우저에서 복사가 된다).
  const showSignLink = async (sale: PendingSale, title: string) => {
    const url = signLinkUrl(window.location.origin, sale.token);
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* 아래 창의 복사 버튼으로 */ }
    setLinkSheet({ url, title, copied });
  };
  const copyLinkSheetUrl = async () => {
    if (!linkSheet) return;
    try { await navigator.clipboard.writeText(linkSheet.url); setLinkSheet({ ...linkSheet, copied: true }); }
    catch { flash("복사가 막혀 있어요. 링크를 길게 눌러 직접 복사해주세요", 4000); }
  };
  const pendingSaleName = (s: PendingSale) =>
    s.customerId ? customers.find((c) => c.id === s.customerId)?.name || "고객" : s.newCustomer?.name || "신규 고객";
  const handleLinkCreated = (sale: PendingSale) => {
    pendingIdsRef.current.add(sale.id);
    setPendingSales((cur) => [...cur, sale]);
    showSignLink(sale, `${pendingSaleName(sale)}님 서명 링크`);
  };
  // 이미 고객이 서명했거나 다른 곳에서 취소된 건을 건드리면, 목록을 새로 불러와 실제 상태를 보여준다.
  const handlePendingError = (e: unknown) => {
    flash(e instanceof Error && e.message.includes("이미") ? e.message : "처리 실패, 다시 시도해주세요", 4000);
    refreshPendingSales();
  };
  const copyPendingLink = async (sale: PendingSale) => {
    try {
      // 만료된 링크는 그대로 복사하면 고객이 열 수 없으므로 새 링크로 재발급한다.
      const current = new Date(sale.expiresAt).getTime() < Date.now() ? await db.reissuePendingSale(sale.id) : sale;
      if (current !== sale) replacePendingSale(current);
      await showSignLink(current, `${pendingSaleName(current)}님 서명 링크`);
    } catch (e) { handlePendingError(e); }
  };
  const editPendingSale = async (sale: PendingSale, product: PendingSale["product"]) => {
    try {
      const updated = await db.reissuePendingSale(sale.id, product);
      replacePendingSale(updated);
      await showSignLink(updated, "수정됨 · 새 링크 (이전 링크는 무효)");
    } catch (e) { handlePendingError(e); }
  };
  const convertPendingToOnsite = (sale: PendingSale) => askConfirm(
    `${pendingSaleName(sale)}님 서명 링크를 취소하고 지금 이 화면에서 서명받을까요? 보낸 링크는 바로 무효가 돼요.`,
    async () => {
      const customer = sale.customerId ? customers.find((c) => c.id === sale.customerId) ?? null : null;
      if (sale.customerId && !customer) { flash("고객 정보를 찾을 수 없어요. 새로고침 후 다시 시도해주세요"); return; }
      try {
        await db.cancelPendingSale(sale.id);
        removePendingSale(sale.id);
        setSalePrefill({
          key: Date.now(),
          prefill: { customer, newCustomer: sale.newCustomer, product: { ...sale.product, usedSessions: 0 } },
        });
        setCustomerDetailId(null);
        setView("sale");
      } catch (e) { handlePendingError(e); }
    },
    "현장 서명으로 전환",
  );
  const cancelPendingSaleLink = (sale: PendingSale) => askConfirm(
    `${pendingSaleName(sale)}님 서명 링크를 취소할까요? 보낸 링크는 바로 무효가 되고, 등록되지 않아요.`,
    async () => {
      try {
        await db.cancelPendingSale(sale.id);
        removePendingSale(sale.id);
        flash("서명 링크를 취소했어요");
      } catch (e) { handlePendingError(e); }
    },
    "링크 취소",
  );
  // 앱을 열 때, 상품판매 탭이나 고객 판매내역을 열 때 서명 대기 목록(과 고객 서명 여부)을 새로 확인한다.
  useEffect(() => {
    if (!loaded || isDelegate) return;
    if (view === "sale" || customerDetailTab === "sales" || pendingIdsRef.current.size === 0) refreshPendingSales();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 화면 전환 시점에만 다시 확인한다
  }, [loaded, view, customerDetailTab, customerDetailId]);
  const renderPendingSales = (sales: PendingSale[]) => (
    <PendingSalesPanel
      sales={sales}
      customers={customers}
      onCopyLink={copyPendingLink}
      onEdit={editPendingSale}
      onConvertToOnsite={convertPendingToOnsite}
      onCancel={cancelPendingSaleLink}
      onRefresh={refreshPendingSales}
    />
  );

  // ---- 대리 레슨 지정 (관리자) ----
  // 기존 데이터 불러오기와 분리 — 이 목록을 못 불러와도(예: DB 함수 설치 전) 다른 화면엔 영향이 없다.
  const [delegations, setDelegations] = useState<LessonDelegation[]>([]);
  // 관리자 스케줄에서 대리 트레이너가 예약(또는 처리)한 레슨만 노란색으로 구분한다 — 대리 화면에서 예약·시간 변경·완료하면
  // DB가 그 레슨에 대리 트레이너 이름을 남긴다. 사장님이 직접 잡은 예약은 대리 지정 고객이라도 원래 색 그대로다.
  // 관리자 화면에서 대리 트레이너 담당 레슨의 강사 이름(담당자 값 → 없으면 예전 대리 기록). 대표 레슨은 null.
  const delegateNameFor = (r: Pick<Reservation, "type" | "trainerEmail" | "delegationId">): string | null => {
    if (isDelegate || r.type !== "pt") return null;
    const key = trainerOfRes(r);
    return key === OWNER_KEY ? null : trainerOptOf(key).name;
  };
  const trainerColorFor = (r: Pick<Reservation, "type" | "trainerEmail" | "delegationId">): number | null =>
    isDelegate || r.type !== "pt" ? null : trainerOptOf(trainerOfRes(r)).colorIdx;
  const [delegationPreset, setDelegationPreset] = useState<{ key: number; customerId: string } | null>(null);

  // ---- 예약 담당자(강사) ---- 규칙은 lib/trainers 한 곳. 담당자 값이 없는 예전 예약은 대표로(대리 기록이 있으면 그 트레이너로) 본다.
  // 대리 화면에서는 담당자를 고르지 않는다(서버가 본인으로 고정).
  const trainerOpts = useMemo(() => trainerOptions(delegations), [delegations]);
  const delegEmailById = useMemo(() => delegationEmailMap(delegations), [delegations]);
  const trainerOptOf = (key: string): TrainerOption => trainerOpts.find((o) => o.key === key) || trainerOpts[0];
  const trainerOfRes = (r: Pick<Reservation, "trainerEmail" | "delegationId" | "type">) => (r.type === "misc" ? OWNER_KEY : trainerKeyOf(r, delegEmailById));
  const [quickTrainer, setQuickTrainer] = useState(OWNER_KEY); // 새 예약 창(빈 시간 누르기 등)
  const [resTrainer, setResTrainer] = useState<{ pid: string | null; key: string }>({ pid: null, key: OWNER_KEY }); // 고객 이용권의 예약 창
  const [recTrainer, setRecTrainer] = useState<string | null>(null); // 반복 예약 창(null = 기본값)
  const [scheduleTrainer, setScheduleTrainer] = useState("all"); // 스케줄 보기: 전체 / 강사별

  // 담당자 관련 확인 창(예/아니오를 기다리는 방식). 닫으면 항상 "아니오"로 끝난다.
  const [trainerAsk, setTrainerAsk] = useState<{ title: string; message: string; label: string; resolve: (ok: boolean) => void } | null>(null);
  const askTrainer = (title: string, message: string, label: string) => new Promise<boolean>((resolve) => setTrainerAsk({ title, message, label, resolve }));
  const closeTrainerAsk = (ok: boolean) => { if (trainerAsk) trainerAsk.resolve(ok); setTrainerAsk(null); };

  // 고른 담당자로 저장할 값. 그 트레이너의 대리 대상이 아닌 고객이면 대상에 추가할지 묻는다(트레이너 화면에도 보이게).
  const resolveTrainerFields = async (customerId: string | null, key: string): Promise<Pick<Reservation, "trainerEmail" | "delegationId" | "delegateName"> | null> => {
    const opt = trainerOptOf(key);
    const a = trainerAssignment(opt, customerId);
    if (a.kind === "ok") return a.fields;
    if (a.kind === "unavailable") { flash(`${opt.name} 트레이너의 대리 지정이 해제돼 있어요. 대리 레슨에서 다시 지정해주세요`, 4000); return null; }
    const custName = customers.find((c) => c.id === customerId)?.name || "이 고객";
    const ok = await askTrainer("대리 대상에 추가", `${custName} 님은 ${opt.name} 트레이너의 대리 대상이 아니에요. 대상에 추가하면 ${opt.name} 트레이너 화면에도 이 레슨이 보여요. 추가하고 예약할까요?`, "추가하고 예약");
    if (!ok || !customerId) return null;
    try {
      const d = a.delegation;
      const updated = await db.updateDelegation(d.id, { delegateName: d.delegateName, delegateEmail: d.delegateEmail, customerIds: [...d.customerIds, customerId], startsOn: d.startsOn, endsOn: d.endsOn }, false);
      setDelegations((cur) => cur.map((x) => (x.id === updated.id ? updated : x)));
      return { trainerEmail: opt.key, delegationId: updated.id, delegateName: updated.delegateName };
    } catch { flash("대리 대상 추가 실패, 다시 시도해주세요"); return null; }
  };
  // 같은 시간에 같은 강사의 다른 예약이 있으면 경고(그래도 등록 가능). 다른 강사끼리는 겹쳐도 괜찮다.
  const confirmTrainerFree = async (rows: { date: string; time: string; duration: number | string }[], key: string, excludeIds: Set<string> = new Set()): Promise<boolean> => {
    const hits = trainerConflicts(rows, key, reservations, delegEmailById, excludeIds);
    if (hits.length === 0) return true;
    const first = hits.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    const who = first.type === "misc" ? (first.memo || "기타 일정") : (customers.find((c) => c.id === first.customerId)?.name || "다른 고객");
    return askTrainer("시간이 겹쳐요",
      `${trainerOptOf(key).name} 담당 예약이 같은 시간에 ${hits.length}건 있어요 (예: ${koDate(first.date)} ${first.time} ${who}). 그래도 등록할까요?`, "그래도 등록");
  };
  // 반복 설정까지 펼친 예약 날짜들(겹침 확인용 — 실제 저장은 pushReservation이 같은 규칙으로 만든다)
  const plannedRows = (data: ReservationFormData) => {
    const repeat = data.repeat && data.repeat !== "none" ? data.repeat : "none";
    const count = repeat !== "none" ? Math.max(1, Number(data.repeatCount) || 1) : 1;
    return Array.from({ length: count }, (_, i) => ({ date: i === 0 ? data.date : addRepeatInterval(data.date, repeat, i), time: data.time, duration: data.duration }));
  };
  const trainerEmoji = (o: TrainerOption) => (o.colorIdx === null ? "⚪" : ["🟡", "🔵", "🟣", "🟢"][o.colorIdx]);
  const renderTrainerSelect = (value: string, onChange: (key: string) => void, note?: string) => {
    const cur = trainerOptOf(value);
    return (
      <div className="ptm-field"><label>담당자{note ? ` — ${note}` : ""}</label>
        <div className="ptm-trainer-select">
          <i className={`ptm-tdot ${cur.colorIdx === null ? "owner" : `t${cur.colorIdx}`}`} />
          <select value={cur.key} onChange={(e) => onChange(e.target.value)}>
            {trainerOpts.filter((o) => o.active || o.key === cur.key).map((o) => <option key={o.key} value={o.key}>{trainerEmoji(o)} {o.name}</option>)}
          </select>
        </div>
      </div>
    );
  };
  const [delegationSubTab, setDelegationSubTab] = useState<"manage" | "settle">("manage"); // 대리 레슨 탭 안: 지정 관리 / 월 정산
  // 레슨 처리자 기록(관리자/대리 중 누가 상태를 바꿨는지). 월 정산·서명 탭을 열 때마다 새로 읽어 방금 처리한 레슨도 반영한다.
  // null = 표가 아직 없음(SQL 실행 전) → 두 화면은 예전 기준(대리 이름·서명 위치)으로만 판단한다.
  const [statusLogs, setStatusLogs] = useState<ReservationStatusLog[] | null>(null);
  const [sigView, setSigView] = useState<"sheet" | "list">("sheet");
  // 휴대폰 통계분석 리포트: 기간 종류·기준 날짜, 예전 12개월 그래프·표 펼침 여부(화면 표시만)
  const [statsPeriod, setStatsPeriod] = useState<ReportPeriod>("month");
  const [statsDate, setStatsDate] = useState(today());
  const [statsShowDetail, setStatsShowDetail] = useState(false);
  const [statsSubTab, setStatsSubTab] = useState<"sales" | "unit">("sales"); // 통계분석 안: 매출 통계 / PT 단가 분석(조회 전용) // 고객 상세 > 서명 탭: 서명 시트(기본) / 예전 목록
  const statusLogMap = useMemo(() => latestStatusLogs(statusLogs), [statusLogs]);
  // 페이롤 수업료 비율 이력(관리자 전용). null = 표가 아직 없음(DB 변경 파일 실행 전) → 기본 비율(대표 100%)로만 보여 준다.
  const [payrollRates, setPayrollRates] = useState<PayrollRate[] | null>([]);
  useEffect(() => {
    if (isDelegate || view !== "payroll") return;
    db.listPayrollRates().then(setPayrollRates).catch(() => flash("수업료 비율을 불러오지 못했어요. 기본 비율로 보여드려요"));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 페이롤 화면을 열 때마다 새로 읽는다
  }, [view, isDelegate]);
  const savePayrollRate = async (trainerKey: string, ratePct: number, effectiveMonth: string): Promise<boolean> => {
    try {
      const row = await db.insertPayrollRate({ trainerKey, ratePct, effectiveMonth });
      setPayrollRates((cur) => [...(cur || []), row]);
      flash(`수업료 비율 ${ratePct}% 저장됨 · ${Number(effectiveMonth.slice(5, 7))}월부터 적용`);
      return true;
    } catch (e) {
      flash(e instanceof Error ? e.message : "저장 실패, 다시 시도해주세요", 3500);
      return false;
    }
  };
  const payrollCustomerNames = useMemo(() => new Map([...customers, ...archivedCustomers].map((c) => [c.id, c.name])), [customers, archivedCustomers]);
  const payrollOpenableIds = useMemo(() => new Set(customers.map((c) => c.id)), [customers]);
  const needStatusLogs = !isDelegate && (view === "payroll" || (view === "delegation" && delegationSubTab === "settle") || (!!customerDetailId && customerDetailTab === "signatures"));
  useEffect(() => {
    if (!needStatusLogs) return;
    db.listReservationStatusLogs().then(setStatusLogs).catch(() => {});
  }, [needStatusLogs, customerDetailId]);
  useEffect(() => {
    if (!loaded || isDelegate) return;
    db.listDelegations().then(setDelegations).catch(() => {});
  }, [loaded, isDelegate]);
  const createDelegation = async (data: DelegationFormData): Promise<boolean> => {
    try {
      const created = await db.insertDelegation(data);
      setDelegations((cur) => [created, ...cur]);
      flash("대리 레슨이 지정됐어요 · 로그인 링크를 복사해 보내주세요", 3500);
      return true;
    } catch { flash("저장 실패, 다시 시도해주세요"); return false; }
  };
  const updateDelegationScope = async (id: string, data: DelegationFormData): Promise<boolean> => {
    try {
      const before = delegations.find((d) => d.id === id);
      const emailChanged = !!before && before.delegateEmail.toLowerCase() !== data.delegateEmail.toLowerCase();
      const updated = await db.updateDelegation(id, data, emailChanged);
      setDelegations((cur) => cur.map((d) => (d.id === id ? updated : d)));
      flash(emailChanged ? "변경됐어요 · 새 이메일로 로그인 링크를 다시 복사해 보내주세요" : "대리 레슨 지정이 변경됐어요", emailChanged ? 4500 : 1800);
      return true;
    } catch { flash("저장 실패, 다시 시도해주세요"); return false; }
  };
  const revokeDelegationNow = (d: LessonDelegation) => askConfirm(
    `${d.delegateName} 트레이너의 대리 레슨 권한을 지금 해제할까요? 해제하는 즉시 대리 화면에서 고객 정보와 예약을 볼 수 없게 돼요.`,
    async () => {
      try {
        const updated = await db.revokeDelegation(d.id);
        setDelegations((cur) => cur.map((x) => (x.id === d.id ? updated : x)));
        flash("대리 레슨 권한을 해제했어요");
      } catch { flash("처리 실패, 다시 시도해주세요"); }
    },
    "즉시 해제",
  );
  const copyDelegateLoginLink = async (d: LessonDelegation) => {
    const result = await createDelegateLoginLink(d.id);
    if (!result.ok) { flash(result.error, 5000); return; }
    let copied = false;
    try { await navigator.clipboard.writeText(result.url); copied = true; } catch { /* 아래 창의 복사 버튼으로 */ }
    setLinkSheet({
      url: result.url, title: `${d.delegateName} 트레이너 로그인 링크`, copied,
      note: "카카오톡 등으로 대리 트레이너에게 보내주세요. 이 링크는 1시간 안에 한 번만 열 수 있어요(다시 필요하면 새로 복사).",
    });
  };
  const openDelegationFor = (customerId: string) => {
    // key가 바뀌어야 지정 폼이 그 고객이 선택된 채로 새로 열린다.
    setDelegationPreset((prev) => ({ key: (prev?.key ?? 0) + 1, customerId }));
    setCustomerDetailId(null);
    setDelegationSubTab("manage");
    setView("delegation");
  };

  const refetchAfterTransfer = async () => {
    try {
      const [customersData, productsData, passTransfersData] = await Promise.all([
        db.listCustomers(), db.listProducts(), db.listPassTransfers(),
      ]);
      applyCustomers(customersData);
      applyProducts(productsData);
      setPassTransfers(passTransfersData);
      // 잔여를 전부 넘겨 소진된 원본 이용권에 묶인 예약, 새 이용권을 받은 수령인의 멈춰 있던 예약을
      // 상품 등록 때와 똑같이 유효한 이용권으로 바로 이어준다(예전엔 앱을 다시 열어야 반영됐다).
      await reconnectScheduledReservations(reservations, productsData);
      offerExtensionForNewProducts(products, productsData);
    } catch {
      flash("양도는 완료됐어요. 화면이 갱신되지 않았다면 새로고침해주세요", 5000);
    }
  };
  // 판매내역 상품 "삭제"(복구 가능): 행은 지우지 않고 보관 표시(archived_at)를 켠다 — 보관된 이용권은 이미 모든
  // 화면(잔여·회계·통계·매출 계획·마이페이지·대리 화면·반복예약)에서 빠지므로 제외 조건은 그 한 곳이다.
  // 누르면 먼저 검사: 사용된 상품·양도 관련 상품은 막고, 연결된 미래 예약/잔여 초과/서명 계약은 경고만 한다.
  // (같은 검사를 DB 함수 delete_product도 다시 한다.) 예약은 자동으로 지우거나 바꾸지 않는다.
  const [prodDelete, setProdDelete] = useState<{
    product: Product; customerName: string; step: 1 | 2; blocked: string | null;
    linkedRes: Reservation[]; overflow: number; signed: boolean;
    reasonKind: string; reasonText: string; nameInput: string; saving: boolean;
  } | null>(null);
  const [showDeletedSales, setShowDeletedSales] = useState(false);

  // ---- 결제 영수증 사진 (카드 영수증 등) ----
  // 판매(이용권)마다 사진을 여러 장 붙일 수 있다. null = 표가 아직 없음(SQL 실행 전) → 버튼을 숨긴다.
  const [receipts, setReceipts] = useState<PaymentReceipt[] | null>(null);
  const [receiptView, setReceiptView] = useState<{ productId: string; title: string } | null>(null);
  // 환불·다운그레이드 정산 안내서(대표 전용, 서류 단계) — 고객 상세의 판매내역을 열 때 불러온다. 표가 없으면(SQL 실행 전) null.
  const [refundRecords, setRefundRecords] = useState<RefundRecord[] | null>(null);
  const [refundSheet, setRefundSheet] = useState<{ productId: string; kind: RefundKind } | null>(null);
  const reloadRefunds = () => { if (!isDelegate) db.listRefundRecords().then(setRefundRecords).catch(() => setRefundRecords(null)); };
  useEffect(() => {
    if (isDelegate || !(customerDetailId && customerDetailTab === "sales")) return;
    reloadRefunds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDelegate, customerDetailId, customerDetailTab]);
  const refundsByProduct = useMemo(() => {
    const map: Record<string, RefundRecord[]> = {};
    (refundRecords || []).forEach((r) => { (map[r.productId] = map[r.productId] || []).push(r); });
    return map;
  }, [refundRecords]);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<{ productId: string; title: string } | null>(null);
  useEffect(() => {
    if (!loaded || isDelegate) return;
    db.listPaymentReceipts().then(setReceipts).catch(() => setReceipts(null));
  }, [loaded, isDelegate]);
  const receiptsByProduct = useMemo(() => {
    const map: Record<string, PaymentReceipt[]> = {};
    (receipts || []).forEach((r) => { if (r.productId) (map[r.productId] = map[r.productId] || []).push(r); });
    return map;
  }, [receipts]);
  const pickReceiptPhoto = (productId: string, title: string) => {
    setReceiptTarget({ productId, title });
    document.getElementById("ptm-receipt-input")?.click();
  };
  const onReceiptFileChosen = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    const target = receiptTarget;
    input.value = "";
    if (!file || !target) return;
    if (!file.type.startsWith("image/")) { flash("사진 파일만 올릴 수 있어요"); return; }
    setReceiptUploading(true);
    try {
      const image = await shrinkImage(file);
      const saved = await db.addPaymentReceipt(target.productId, image);
      setReceipts((cur) => [...(cur || []), saved]);
      setReceiptView(target);
      flash("영수증 사진이 저장됐어요");
    } catch (e) {
      flash(`영수증 저장 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000);
    } finally {
      setReceiptUploading(false);
    }
  };
  const requestRemoveReceipt = (r: PaymentReceipt) => {
    askConfirm("이 영수증 사진 연결을 지울까요? (판매 기록과 결제 금액은 그대로예요)", async () => {
      try {
        await db.removePaymentReceipt(r.id);
        setReceipts((cur) => (cur || []).filter((x) => x.id !== r.id));
        flash("영수증 사진을 지웠어요");
      } catch { flash("삭제 실패, 다시 시도해주세요"); }
    }, "지우기");
  };
  const requestDeleteProduct = async (p: Product) => {
    const cust = customers.find((c) => c.id === p.customerId);
    const doneCount = reservations.filter((r) => r.productId === p.id && countsAsUsed(r.status)).length;
    const used = Math.max(p.usedSessions || 0, doneCount);
    let blocked: string | null = null;
    // 사용 횟수가 0인데 완료 레슨이 연결된 경우(숫자가 어긋난 이용권)는 실제 이유를 따로 알려준다.
    if ((p.usedSessions || 0) === 0 && doneCount > 0) blocked = `사용 횟수는 0회지만 완료·노쇼 레슨 ${doneCount}개가 이 이용권에 연결돼 있어서 삭제할 수 없어요. 레슨이 다른 이용권으로 한 수업이면 연결을 먼저 바로잡아야 해요(담당자에게 문의).`;
    else if (used > 0) blocked = `이미 ${used}회 사용된 상품이라 삭제할 수 없습니다. 금액이나 정보 수정이 필요하면 수정 기능을 이용해주세요.`;
    else if (passTransfers.some((t) => t.sourceProductId === p.id || t.recipientProductId === p.id)) blocked = "양도와 연결된 상품(양도받은 이용권 또는 양도한 원본)은 삭제할 수 없어요.";
    const linkedRes = reservations
      .filter((r) => r.productId === p.id && r.status === "scheduled" && r.date >= today())
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    // 삭제하면 이 고객의 남은 횟수보다 앞으로 잡힌 PT 예약이 많아지는지
    const remainAfter = products
      .filter((x) => x.customerId === p.customerId && x.id !== p.id && x.type === "session")
      .reduce((s, x) => s + Math.max(0, remainingSessions(x)), 0);
    const futureBookings = reservations.filter((r) => r.customerId === p.customerId && r.type === "pt" && r.status === "scheduled" && r.date >= today()).length;
    let signed = false;
    try { signed = (await db.listSignedProductIds()).includes(p.id); } catch { /* 경고용 조회라 실패해도 진행 */ }
    setProdDelete({
      product: p, customerName: cust?.name || "", step: 1, blocked, linkedRes,
      overflow: p.type === "session" ? Math.max(0, futureBookings - remainAfter) : 0, signed,
      reasonKind: "", reasonText: "", nameInput: "", saving: false,
    });
  };
  const deleteReasonOf = (d: { reasonKind: string; reasonText: string }) =>
    d.reasonKind === "기타" ? d.reasonText.trim() ? `기타: ${d.reasonText.trim()}` : "" : d.reasonKind;
  const confirmDeleteProduct = async () => {
    if (!prodDelete || prodDelete.saving) return;
    setProdDelete({ ...prodDelete, saving: true });
    try {
      const updated = await db.deleteProductSoft(prodDelete.product.id, deleteReasonOf(prodDelete));
      setProducts((cur) => cur.filter((x) => x.id !== updated.id));
      setArchivedProducts((cur) => [...cur.filter((x) => x.id !== updated.id), updated]);
      setProdDelete(null);
      flash("삭제 완료. 되돌리려면 삭제된 내역에서 복구하세요", 3500);
    } catch (e) {
      setProdDelete((cur) => (cur ? { ...cur, saving: false } : cur));
      flash(`삭제 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4500);
    }
  };
  const restoreDeletedProduct = (p: Product) => {
    askConfirm(`"${p.name}"을(를) 복구할까요? 잔여 횟수와 매출 집계에 다시 포함돼요.`, async () => {
      try {
        const updated = await db.restoreProduct(p.id);
        setArchivedProducts((cur) => cur.filter((x) => x.id !== updated.id));
        setProducts((cur) => [...cur.filter((x) => x.id !== updated.id), updated]);
        flash(`"${p.name}" 복구됨`, 2500);
      } catch (e) { flash(`복구 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000); }
    }, "복구");
  };
  // 이용권 횟수를 줄였거나 수동으로 사용 처리해서, 앞으로 잡힌 예약이 남은 횟수보다 많아진 경우를 찾는다.
  const bookingExcess = (customerId: string) => {
    const { remaining, scheduled } = unbookedSessions(customerId, products, reservations);
    return { remaining, scheduled, excess: Math.max(0, scheduled - remaining) };
  };
  const requestTrimExcessBookings = (customerId: string) => {
    const { remaining, scheduled, excess } = bookingExcess(customerId);
    if (excess <= 0) return;
    const victims = reservations
      .filter((r) => r.customerId === customerId && r.type !== "misc" && r.status === "scheduled" && !!r.productId && r.date >= today())
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
      .slice(0, excess);
    if (victims.length === 0) { flash("정리할 앞으로의 예약이 없어요. 지난 날짜의 '예약됨'을 완료/노쇼/취소로 처리해주세요", 4500); return; }
    const first = victims[victims.length - 1], last = victims[0];
    askConfirm(
      `앞으로 잡힌 예약 ${scheduled}건이 남은 횟수(${remaining}회)보다 ${excess}건 많아요. 가장 나중 예약 ${victims.length}건(${koDateY(first.date)} ~ ${koDateY(last.date)})을 삭제할까요? 지난 레슨·완료 기록과 이용권 횟수는 그대로예요.`,
      async () => {
        let done = 0;
        try {
          for (const r of victims) {
            const atomic = await db.deleteReservationAtomic(r.id);
            if (!atomic) await db.deleteReservation(r.id);
            done++;
          }
          flash(`남은 횟수에 맞춰 예약 ${done}건을 정리했어요`, 3000);
        } catch {
          flash(`정리 중 실패했어요 (${done}건 정리됨). 다시 눌러주세요`, 4000);
        }
        const removed = new Set(victims.slice(0, done).map((r) => r.id));
        setReservations((prev) => prev.filter((r) => !removed.has(r.id)));
      },
      "정리",
    );
  };
  // 이 이용권에 연결된 완료·노쇼 레슨 수 + 양도로 넘긴 횟수 = 사용 횟수의 "기록된 최소값".
  // 사용 횟수를 이보다 작게 손으로 줄이면 레슨 기록과 숫자가 어긋나서(예: 사용 0회인데 완료 레슨 22개 연결)
  // 나중에 판매 건 삭제·서명 시트·잔여 계산이 꼬인다 → 수동조정·수정창에서 막는다(늘리는 것은 그대로 가능).
  const recordedUseOf = (productId: string) =>
    reservations.filter((r) => r.productId === productId && countsAsUsed(r.status)).length
    + passTransfers.filter((t) => t.sourceProductId === productId).reduce((sum, t) => sum + (Number(t.sessionsTransferred) || 0), 0);
  const usedBelowRecordMessage = (productId: string, newUsed: number): string | null => {
    const rec = recordedUseOf(productId);
    return newUsed < rec
      ? `이 이용권에는 완료·노쇼 레슨(양도 포함) ${rec}회가 기록돼 있어서 사용 횟수를 ${rec}회보다 줄일 수 없어요. 잘못 연결된 레슨이 있으면 그 레슨부터 정리해주세요`
      : null;
  };
  const bumpSession = async (id: string, delta: number) => {
    const p = products.find((x) => x.id === id);
    if (!p || p.type !== "session") return;
    const below = delta < 0 ? usedBelowRecordMessage(id, (p.usedSessions || 0) + delta) : null;
    if (below) { flash(below, 5000); return; }
    try {
      const updated = await db.adjustUsedSessions(id, delta);
      setProducts(products.map((x) => (x.id === id ? updated : x)));
    } catch { flash("저장 실패, 다시 시도해주세요"); }
  };
  // 이용권 탭의 "미수 ○원" 배지: 예전엔 누르면 기록 없이 결제금액을 판매가로 채워서(완납) 받은 돈이 판매한 달 매출에
  // 들어갔다. 이제는 "미수금 결제" 창을 열어 받은 날짜로 기록한다. "완납" 배지는 눌러도 바뀌지 않는다.
  const togglePaid = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p || unpaidNow(p) <= 0) return;
    openCollect(p);
  };

  // ---- 미수금 결제(잔금) 받기 ----
  // 받은 금액은 입력한 결제일 매출로 잡힌다(처음 결제분은 원래 판매일 그대로). 저장은 DB 함수 하나가 남은 미수금
  // 검사와 기록을 한 번에 한다. requestId는 창을 열 때 한 번 만들어, 버튼을 여러 번 눌러도 기록은 하나만 생긴다.
  const [collect, setCollect] = useState<{
    product: Product; customerName: string; amount: number; date: string; method: PaymentMethod;
    requestId: string; step: "input" | "date" | "confirm"; saving: boolean;
  } | null>(null);
  const openCollect = (p: Product) => {
    if (collections === null) { flash("미수금 결제 기능이 아직 설치되지 않았어요(SQL 실행 필요)", 3500); return; }
    setCollect({
      product: p, customerName: customers.find((c) => c.id === p.customerId)?.name || "", amount: unpaidNow(p), date: today(),
      method: p.paymentMethod || "card", requestId: crypto.randomUUID(), step: "input", saving: false,
    });
  };
  const collectRemaining = collect ? unpaidNow(collect.product) : 0;
  const collectSaleDate = collect?.product.createdAt ? toLocalDateStr(new Date(collect.product.createdAt)) : "";
  const collectError = !collect ? null
    : collect.amount <= 0 ? "결제금액은 0원보다 커야 해요"
    : collect.amount > collectRemaining ? `남은 미수금(${collectRemaining.toLocaleString()}원)보다 많이 받을 수 없어요`
    : collect.date < collectSaleDate ? `결제일은 판매일(${koDateY(collectSaleDate)})보다 앞설 수 없어요`
    : null;
  // 결제일이 오늘이 아니면 그날 매출로 잡힌다는 안내를 보여주고, 다른 달이나 미래 날짜면 한 번 더 확인받는다.
  const collectDateNote = collect && collect.date !== today() ? `이 금액은 ${koDateY(collect.date)} 매출로 잡힙니다` : null;
  const collectNeedsDateConfirm = !!collect && (collect.date > today() || collect.date.slice(0, 7) !== today().slice(0, 7));
  const saveCollect = async () => {
    if (!collect || collect.saving || collectError) return;
    setCollect({ ...collect, saving: true });
    try {
      const row = await db.collectUnpaidPayment(collect.product.id, collect.amount, collect.date, collect.method, collect.requestId);
      setCollections((prev) => [...(prev || []).filter((c) => c.id !== row.id), row]);
      setCollect(null);
      flash(`미수금 ${row.amount.toLocaleString()}원 결제됨 · ${koDate(row.paidDate)} 매출로 잡혔어요`, 2500);
    } catch (e) {
      // requestId는 그대로 둔다 — 실제로는 저장됐는데 응답만 끊긴 경우 다시 눌러도 같은 기록이 돌아온다.
      setCollect((cur) => (cur ? { ...cur, saving: false } : cur));
      flash(`결제 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000);
    }
  };
  // 판매 건별 잔금 기록(취소된 것 포함, 받은 날 순) — 판매내역 "결제 이력"에 쓴다.
  const collectionsByProduct = useMemo(() => {
    const map: Record<string, PaymentCollection[]> = {};
    (collections || []).forEach((c) => { (map[c.productId] = map[c.productId] || []).push(c); });
    return map;
  }, [collections]);
  const [payHistoryOpenId, setPayHistoryOpenId] = useState<string | null>(null);

  // ---- 잔금 결제 취소: 지우지 않고 취소 표시 → 매출에서 빠지고 그만큼 미수금이 다시 생긴다(사유 필수) ----
  const [collectCancel, setCollectCancel] = useState<{ collection: PaymentCollection; product: Product; reason: string; saving: boolean } | null>(null);
  const saveCollectCancel = async () => {
    const cc = collectCancel;
    if (!cc || cc.saving || !cc.reason.trim()) return;
    setCollectCancel({ ...cc, saving: true });
    try {
      const row = await db.cancelPaymentCollection(cc.collection.id, cc.reason.trim());
      setCollections((prev) => (prev || []).map((c) => (c.id === row.id ? row : c)));
      setCollectCancel(null);
      flash(`결제 취소됨 · ${koDate(row.paidDate)} 매출에서 ${row.amount.toLocaleString()}원 빠지고 미수금이 다시 생겼어요`, 3500);
    } catch (e) {
      setCollectCancel((cur) => (cur ? { ...cur, saving: false } : cur));
      flash(`취소 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000);
    }
  };

  // ---- 잔금 결제 수정(금액·결제일·결제수단): 회계관리 결제 수정과 같은 규칙 — 전/후 값이 수정 이력에 남는다 ----
  const [collectEdit, setCollectEdit] = useState<{
    collection: PaymentCollection; product: Product; amount: number; date: string; method: PaymentMethod;
    reason: string; confirming: boolean; saving: boolean;
  } | null>(null);
  const openCollectionEdit = (c: PaymentCollection) => {
    if (c.cancelledAt) return;
    const p = products.find((x) => x.id === c.productId);
    if (!p) { flash("삭제된 판매 건의 결제는 복구한 뒤에 고칠 수 있어요", 3000); return; }
    setCollectEdit({ collection: c, product: p, amount: c.amount, date: c.paidDate, method: c.paymentMethod, reason: "", confirming: false, saving: false });
  };
  const collectEditInfo = useMemo(() => {
    if (!collectEdit) return null;
    const { collection: c, product: p } = collectEdit;
    const max = unpaidNow(p) + c.amount; // 이 잔금을 빼고 남는 미수금까지
    const saleDate = p.createdAt ? toLocalDateStr(new Date(p.createdAt)) : "";
    const error = collectEdit.amount <= 0 ? "결제금액은 0원보다 커야 해요"
      : collectEdit.amount > max ? `남은 미수금(${max.toLocaleString()}원)보다 많이 받을 수 없어요`
      : collectEdit.date < saleDate ? `결제일은 판매일(${koDateY(saleDate)})보다 앞설 수 없어요`
      : null;
    const lines: string[] = [];
    if (collectEdit.amount !== c.amount) lines.push(`결제금액 ${c.amount.toLocaleString()}원 → ${collectEdit.amount.toLocaleString()}원`);
    if (collectEdit.date !== c.paidDate) lines.push(`결제일 ${koDateY(c.paidDate)} → ${koDateY(collectEdit.date)}`);
    if (collectEdit.method !== c.paymentMethod) lines.push(`결제수단 ${paymentMethodLabel[c.paymentMethod]} → ${paymentMethodLabel[collectEdit.method]}`);
    const monthMove = collectEdit.date.slice(0, 7) !== c.paidDate.slice(0, 7)
      ? `이 잔금은 ${Number(c.paidDate.slice(5, 7))}월 매출에서 ${Number(collectEdit.date.slice(5, 7))}월 매출로 이동합니다${collectEdit.date.slice(0, 4) !== c.paidDate.slice(0, 4) ? ` (${c.paidDate.slice(0, 4)}년 → ${collectEdit.date.slice(0, 4)}년)` : ""}`
      : null;
    return { max, saleDate, error, lines, monthMove };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- unpaidNow는 collected만 읽는다
  }, [collectEdit, collected]);
  const saveCollectEdit = async () => {
    const ce = collectEdit;
    if (!ce || ce.saving || !collectEditInfo || collectEditInfo.error || collectEditInfo.lines.length === 0) return;
    setCollectEdit({ ...ce, saving: true });
    try {
      const { collection, log } = await db.editPaymentCollection(ce.collection.id, ce.amount, ce.date, ce.method, ce.reason);
      setCollections((prev) => (prev || []).map((c) => (c.id === collection.id ? collection : c)));
      setPaymentLogs((prev) => (prev === null ? prev : [log, ...prev]));
      setCollectEdit(null);
      flash("결제 내역 수정됨 · 수정 이력이 남았어요");
    } catch (e) {
      setCollectEdit((cur) => (cur ? { ...cur, saving: false } : cur));
      flash(`수정 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000);
    }
  };

  // ---- Reservations ----
  // 예약 저장과 세션 차감/복구는 서로 다른 두 번의 요청이라, 예약은 저장됐는데 차감만 실패할 수 있다
  // (특히 모바일 통신이 끊길 때). 예전엔 이때도 "처리 실패, 다시 시도"라고 떠서, 다시 누르면 이미 바뀐
  // 상태 때문에 차감이 영영 빠지거나 예약이 중복됐다. 차감 실패만 따로 잡아서 무엇을 손으로 맞춰야
  // 하는지 정확히 알려주고, false를 돌려 호출한 쪽이 "성공" 안내를 덮어쓰지 않게 한다.
  const adjustSessionsOrWarn = async (productId: string, delta: number): Promise<boolean> => {
    try {
      const updated = await db.adjustUsedSessions(productId, delta);
      setProducts((prev) => prev.map((x) => (x.id === productId ? updated : x)));
      return true;
    } catch {
      const name = products.find((x) => x.id === productId)?.name || "이용권";
      flash(`예약은 저장됐지만 세션 ${delta > 0 ? "차감" : "복구"}이 반영되지 않았어요. "${name}" 수동조정(${delta > 0 ? "+" : "-"})으로 ${Math.abs(delta)}회 맞춰주세요`, 8000);
      return false;
    }
  };
  // 반환값: 만든 예약 건수. 0 = 막혀서 아무것도 안 만듦(안내 표시됨), -1 = 예약은 만들었지만 세션 차감 실패(안내 표시됨).
  // 횟수권 고객의 "매주"는 고른 순서(반복 먼저/회원 먼저)와 상관없이, 저장을 누른 시점에도 남은 횟수 전부 잡는 반복 창으로 보낸다.
  const redirectWeekly = (customerId: string | null, productId: string | null, data: ReservationFormData): boolean => {
    if (data.repeat !== "weekly" || isDelegate || !customerId) return false;
    const hasSession = productId
      ? products.find((x) => x.id === productId)?.type === "session"
      : products.some((x) => x.customerId === customerId && x.type === "session" && !x.archivedAt);
    if (!hasSession) return false;
    openRecurringFor(customerId, data.date, data.time, Number(data.duration) || 50);
    setShowQuickAdd(false);
    setResForm((f) => ({ ...f, repeat: "none" }));
    flash("횟수권 회원의 매주 반복은 남은 횟수 전부를 잡는 창에서 정해요", 3500);
    return true;
  };
  const pushReservation = async (customerId: string | null, productId: string | null, data: ReservationFormData, statusOverride?: ReservationStatus, extra: Partial<Reservation> = {}) => {
    const status = statusOverride || "scheduled";
    const repeat = data.repeat && data.repeat !== "none" ? data.repeat : "none";
    if (status === "scheduled" && redirectWeekly(customerId, productId, data)) return -3;
    const count = repeat !== "none" ? Math.max(1, Number(data.repeatCount) || 1) : 1;
    // 횟수권 예약은 항상 "남은 횟수" 안에서만 잡는다 — 고객의 모든 횟수권 잔여 합계에서 이미 잡힌 예약(예약됨)을 뺀
    // 만큼만 더 잡을 수 있다(완료할 때 다른 이용권으로 자동 전환되므로 고객 단위 합계로 본다). 대리 화면도 같다.
    if (status === "scheduled" && customerId && productId && products.find((x) => x.id === productId)?.type === "session") {
      const { remaining, scheduled, unbooked } = unbookedSessions(customerId, products, reservations);
      if (count === 1 && unbooked <= 0) {
        // 반복예약으로 남은 횟수를 다 잡아둔 고객의 추가 레슨: 반복 묶음의 마지막 앞으로의 회차를 대신 취소할지 묻는다.
        const candidates = replaceCandidates(customerId);
        if (candidates.length === 0) { flash("잔여 횟수가 없습니다. 재등록이 필요합니다", 4500); return 0; }
        const offer = {
          customerId, productId, date: data.date, time: data.time, duration: Number(data.duration) || 50, memo: data.memo || "",
          candidates, chosenId: candidates[0].id, saving: false,
          trainer: extra.trainerEmail ? { trainerEmail: extra.trainerEmail, delegationId: extra.delegationId ?? null, delegateName: extra.delegateName ?? null } : undefined,
        };
        // 대표 화면: 묻지 않고 반복의 가장 마지막 회차를 자동으로 취소하고 새 레슨을 잡는다(남은 횟수 안에서 예약 유지).
        // 대리 화면은 예전처럼 확인 창을 띄운다.
        if (!isDelegate) return (await performReplace(offer)) ? -2 : 0;
        setReplaceOffer(offer);
        return 0;
      }
      if (count > unbooked) {
        flash(unbooked <= 0
          ? `남은 횟수 ${remaining}회만큼 이미 예약돼 있어서 더 잡을 수 없어요 (예약됨 ${scheduled}건)`
          : `남은 횟수 ${remaining}회 중 ${scheduled}회가 이미 예약돼 있어요. 더 잡을 수 있는 예약은 ${unbooked}회예요`, 5000);
        return 0;
      }
    }
    // 소진된 이용권으로 곧장 출석/결석 처리하며 예약을 만들면 세션이 초과 차감되므로 미리 막는다.
    // (정상 UI에서는 select 단계에서 이미 소진된 이용권을 고를 수 없어 도달하지 않는 2차 방어선)
    // 반복 설정을 켠 채 출석/결석으로 등록하면 여러 건을 한 번에 차감하는데, 남은 횟수보다 많으면
    // DB가 총 횟수에서 멈춰(초과분 무시) 기록 건수와 차감 횟수가 어긋나므로 이것도 막는다.
    if (countsAsUsed(status) && productId) {
      const p = products.find((x) => x.id === productId);
      const remain = p && p.type === "session" ? remainingSessions(p) : null;
      if (remain !== null && remain <= 0) {
        flash("차감할 수 있는 이용권이 없습니다. 재등록 또는 예약 유형 변경이 필요합니다");
        return 0;
      }
      if (remain !== null && count > remain) {
        flash(`남은 횟수(${remain}회)보다 많이 출석/결석으로 등록할 수 없어요. 반복 횟수를 줄여주세요`, 4000);
        return 0;
      }
    }
    const seriesId = count > 1 ? newId() : null;
    const rows = Array.from({ length: count }, (_, i) => ({
      customerId, productId, seriesId,
      date: i === 0 ? data.date : addRepeatInterval(data.date, repeat, i),
      time: data.time, duration: Number(data.duration) || 50, memo: data.memo || "", status,
      ...extra,
    }));
    // 대리 화면: 예약은 대리 전용 함수로만 만든다(지정 고객·기간·소진 이용권을 DB가 다시 확인). 대리는 지난 시간을
    // 바로 출석/결석으로 등록하지 않고, 이용권이 있는 지정 고객만 예약할 수 있다.
    if (isDelegate) {
      if (status !== "scheduled") { flash("대리 레슨에서는 예약으로 잡은 뒤 완료·노쇼 처리해주세요"); return 0; }
      if (!customerId || !productId) { flash("지정 고객의 이용권을 골라주세요"); return 0; }
      applyDelegateState(await delegateAddReservations(customerId, productId, rows.map((r) => r.date), data.time, Number(data.duration) || 50));
      return rows.length;
    }
    // 지난 시간을 출석/결석으로 바로 등록하는 경우(횟수권): 예약 저장과 차감을 DB 함수 하나로 한 번에 처리한다.
    if (countsAsUsed(status) && productId && customerId && status !== "scheduled") {
      const p = products.find((x) => x.id === productId);
      if (p && p.type === "session") {
        const atomic = await db.registerUsedReservations(customerId, productId, status as "done" | "noshow",
          rows.map((r) => ({ date: r.date, time: r.time, duration: r.duration, memo: r.memo })));
        if (atomic) {
          // 지난 레슨을 바로 출석/결석으로 등록할 때도 고른 담당자를 붙인다(차감은 위 DB 함수가 이미 끝냄 — 담당자 칸만 갱신).
          if (extra.trainerEmail) {
            const tf = { trainerEmail: extra.trainerEmail, delegationId: extra.delegationId ?? null, delegateName: extra.delegateName ?? null };
            atomic.reservations = await Promise.all(atomic.reservations.map((r) => db.updateReservation(r.id, tf)));
          }
          setReservations((prev) => [...prev, ...atomic.reservations]);
          setProducts((prev) => prev.map((x) => (x.id === productId ? atomic.product : x)));
          return atomic.reservations.length;
        }
      }
    }
    // (DB 함수가 아직 없거나 횟수권이 아닌 경우) 예전 방식: 예약 저장 → 차감
    const created = await db.insertReservations(rows);
    setReservations((prev) => [...prev, ...created]);
    // 지난 시간을 출석/결석으로 바로 등록한 경우, 그만큼 세션도 함께 차감한다.
    if (countsAsUsed(status) && productId) {
      const p = products.find((x) => x.id === productId);
      if (p && p.type === "session" && !(await adjustSessionsOrWarn(productId, created.length))) return -1;
    }
    return created.length;
  };
  // ---- 꽉 찬 반복예약에 추가 레슨: 마지막 회차 밀어내기 ----
  // 대상: 같은 고객의, 반복 묶음(seriesId) 안의, 앞으로 올(지금 이후) "예약됨" 회차 중 각 묶음의 가장 마지막 회차.
  // 완료·노쇼·지난 회차·단발 예약은 절대 대상이 아니다. 묶음이 여러 개면 가장 늦은 회차가 기본값.
  // 실제 처리(취소 + 등록)는 DB 함수 하나가 같은 조건을 다시 확인하며 한 번에 한다.
  const [replaceOffer, setReplaceOffer] = useState<{
    customerId: string; productId: string; date: string; time: string; duration: number; memo: string;
    candidates: Reservation[]; chosenId: string; saving: boolean;
    trainer?: Partial<Reservation>; // 예약 창에서 고른 담당자(관리자 화면) — 새 레슨에 그대로 붙인다
  } | null>(null);
  const replaceCandidates = (customerId: string): Reservation[] => {
    const nowKey = `${today()} ${nowTime()}`;
    const lastBySeries = new Map<string, Reservation>();
    reservations.forEach((r) => {
      if (r.customerId !== customerId || r.type !== "pt" || r.status !== "scheduled" || !r.seriesId || isBusyId(r.id)) return;
      const cur = lastBySeries.get(r.seriesId);
      if (!cur || (r.date + r.time) > (cur.date + cur.time)) lastBySeries.set(r.seriesId, r);
    });
    return [...lastBySeries.values()]
      .filter((r) => `${r.date} ${r.time}` > nowKey)
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  };
  type ReplaceOffer = NonNullable<typeof replaceOffer>;
  const performReplace = async (o: ReplaceOffer): Promise<boolean> => {
    try {
      if (isDelegate) {
        applyDelegateState(await delegateAddLessonReplacingLast(o.customerId, o.productId, o.date, o.time, o.duration, o.chosenId));
      } else {
        const { created, cancelled } = await db.addLessonReplacingLast(o.customerId, o.productId, o.date, o.time, o.duration, o.memo, o.chosenId);
        // 새 레슨에도 예약 창에서 고른 담당자를 붙인다(이 DB 함수는 담당자 값을 받지 않으므로 바로 이어서 저장).
        const withTrainer = o.trainer ? await db.updateReservation(created.id, o.trainer).catch(() => created) : created;
        setReservations((prev) => [...prev.map((r) => (r.id === cancelled.id ? cancelled : r)), withTrainer]);
      }
      const c = o.candidates.find((x) => x.id === o.chosenId);
      setReplaceOffer(null);
      setShowQuickAdd(false);
      resetQuickAddState();
      setResForm({ date: today(), time: nowTime(), duration: 50, memo: "", repeat: "none", repeatCount: 4 });
      flash(c ? `예약 등록됨 · 남은 횟수를 넘지 않게 반복 마지막 회차(${koDateY(c.date)} ${c.time})를 자동 취소했어요` : "예약 등록됨 · 반복 마지막 회차는 취소됐어요", 5000);
      return true;
    } catch (e) {
      flash(`등록 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"} (취소된 회차 없음)`, 5000);
      return false;
    }
  };
  const confirmReplaceOffer = async () => {
    if (!replaceOffer || replaceOffer.saving) return;
    const o = replaceOffer;
    setReplaceOffer({ ...o, saving: true });
    if (!(await performReplace(o))) setReplaceOffer((cur) => (cur ? { ...cur, saving: false } : cur));
  };
  const addReservation = (customerId: string, productId: string, statusOverride?: ReservationStatus) => runExclusive("add-reservation", async () => {
    if (!resForm.date || !resForm.time) { flash("날짜/시간을 입력해주세요"); return; }
    try {
      // 담당자(관리자 화면만): 고른 강사로 저장하고, 같은 강사가 같은 시간에 이미 예약돼 있으면 확인받는다.
      if (!statusOverride && redirectWeekly(customerId, productId, resForm)) return;
      let trainerExtra: Partial<Reservation> = {};
      if (!isDelegate) {
        const key = resTrainer.pid === productId ? resTrainer.key : OWNER_KEY;
        const fields = await resolveTrainerFields(customerId, key);
        if (!fields) return;
        if (!(await confirmTrainerFree(plannedRows(resForm), key))) return;
        trainerExtra = fields;
      }
      const n = await pushReservation(customerId, productId, resForm, statusOverride, trainerExtra);
      if (n === 0) return; // pushReservation이 이미 차단 안내를 띄웠음
      setResForm({ date: today(), time: nowTime(), duration: 50, memo: "", repeat: "none", repeatCount: 4 });
      if (n > 0) flash(statusOverride === "done" ? "출석으로 등록됨" : statusOverride === "noshow" ? "결석으로 등록됨" : (n > 1 ? `예약 ${n}건 등록됨` : "예약 등록됨"));
    } catch { flash("등록 실패, 다시 시도해주세요"); }
  });
  // 워크인(신규 고객 + 예약) 등록은 고객 저장 → 예약 저장 두 단계라, 예약 저장만 실패한 뒤 다시 누르면
  // 같은 고객이 한 번 더 만들어졌다. 이번 입력에서 이미 만든 고객을 기억해뒀다가 재시도 땐 재사용한다.
  const walkInCustomerRef = useRef<Customer | null>(null);
  const resetQuickAddState = () => {
    walkInCustomerRef.current = null;
    setQuickTrainer(OWNER_KEY);
    setQuickForm({ customerId: "", productId: "", date: today(), time: "18:00", duration: 50, memo: "", repeat: "none", repeatCount: 4 });
    setQuickSearch("");
    setQuickIsNew(false);
    setQuickIsMisc(false);
    setWalkInName("");
    setWalkInPhone("");
  };
  const addQuickReservation = (statusOverride?: ReservationStatus) => runExclusive("add-reservation", async () => {
    try {
      if (quickIsMisc) {
        const title = (quickForm.memo || "").trim();
        if (!title) { flash("제목을 입력해주세요"); return; }
        const n = await pushReservation(null, null, { ...quickForm, memo: title }, statusOverride, { type: "misc" });
        setShowQuickAdd(false);
        resetQuickAddState();
        flash(n > 1 ? `기타 일정 ${n}건 등록됨` : "기타 일정 등록됨");
        return;
      }
      if (quickIsNew) {
        if (!walkInName.trim()) { flash("이름을 입력해주세요"); return; }
        const newCustomer = walkInCustomerRef.current
          ? await db.updateCustomer(walkInCustomerRef.current.id, { name: walkInName.trim(), phone: walkInPhone.trim() })
          : await db.insertCustomer({ name: walkInName.trim(), phone: walkInPhone.trim(), birthdate: null, email: "", memo: "" });
        walkInCustomerRef.current = newCustomer;
        // 고객은 이미 DB에 저장됐으므로, 뒤이은 예약 저장이 실패해도 고객 목록에는 바로 보이게 한다.
        setCustomers((prev) => (prev.some((c) => c.id === newCustomer.id) ? prev.map((c) => (c.id === newCustomer.id ? newCustomer : c)) : [...prev, newCustomer]));
        const walkInTrainer = await resolveTrainerFields(newCustomer.id, quickTrainer);
        if (!walkInTrainer) return;
        if (!(await confirmTrainerFree([{ date: quickForm.date, time: quickForm.time, duration: Number(quickForm.duration) || 60 }], quickTrainer))) return;
        const [newRes] = await db.insertReservations([{
          customerId: newCustomer.id, productId: null, seriesId: null,
          date: quickForm.date, time: quickForm.time, duration: Number(quickForm.duration) || 60, memo: quickForm.memo || "", status: statusOverride || "scheduled",
          ...walkInTrainer,
        }]);
        setReservations((prev) => [...prev, newRes]);
        setShowQuickAdd(false);
        resetQuickAddState();
        flash("신규 고객 등록 및 예약됨");
        return;
      }
      if (!quickForm.customerId) { flash("고객을 선택해주세요"); return; }
      if (quickAvailableProducts.length > 0 && !quickForm.productId) { flash("이용권을 선택해주세요"); return; }
      if (!statusOverride && redirectWeekly(quickForm.customerId, emptyToNull(quickForm.productId), quickForm)) { resetQuickAddState(); return; }
      let trainerExtra: Partial<Reservation> = {};
      if (!isDelegate) {
        const fields = await resolveTrainerFields(quickForm.customerId, quickTrainer);
        if (!fields) return;
        if (!(await confirmTrainerFree(plannedRows(quickForm), quickTrainer))) return;
        trainerExtra = fields;
      }
      const n = await pushReservation(quickForm.customerId, emptyToNull(quickForm.productId), quickForm, statusOverride, trainerExtra);
      if (n === 0) return; // pushReservation이 이미 차단 안내를 띄웠음
      setShowQuickAdd(false);
      resetQuickAddState();
      if (n > 0) flash(statusOverride === "done" ? "출석으로 등록됨" : statusOverride === "noshow" ? "결석으로 등록됨" : (n > 1 ? `예약 ${n}건 등록됨` : "예약 등록됨"));
    } catch { flash("등록 실패, 다시 시도해주세요"); }
  });
  const handleGridClick = (e: React.MouseEvent<HTMLDivElement>, date: string) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const time = pxToTime(e.clientY - rect.top);
    setHoverInfo(null);
    walkInCustomerRef.current = null;
    setQuickTrainer(OWNER_KEY);
    setQuickForm({ customerId: "", productId: "", date, time, duration: 50, memo: "", repeat: "none", repeatCount: 4 });
    setQuickSearch("");
    setQuickIsNew(false);
    setQuickIsMisc(false);
    setWalkInName("");
    setWalkInPhone("");
    setShowQuickAdd(true);
  };
  const setReservationStatus = (resId: string, newStatus: ReservationStatus, extra: Partial<Reservation> = {}, cancelMemo: string | null = null) => runExclusive(`reservation:${resId}`, async () => {
    const r = reservations.find((x) => x.id === resId);
    if (!r) return;
    const was = countsAsUsed(r.status), will = countsAsUsed(newStatus);
    let delta = 0;
    if (will && !was) delta = 1;
    if (!will && was) delta = -1;

    // 세션을 새로 차감하는 전환(완료/노쇼)은 "먼저 등록한 이용권부터" 차감한다: 레슨이 어느 횟수권에 묶여 있든
    // 그 고객의 잔여 있는 횟수권 중 가장 먼저 등록한 것에서 차감하고, 그게 다 쓰이면 다음 이용권으로 넘어간다
    // (중복 등록·직접 고른 이용권 때문에 나중 이용권부터 줄어드는 일을 막는다). 잔여 있는 횟수권이 하나도 없으면 막는다.
    // 이용권 없이 잡은 단발 레슨(체험 등)과 기간권 레슨은 예전처럼 그대로 둔다.
    let targetProductId = r.productId;
    if (delta === 1 && r.productId) {
      const linked = products.find((x) => x.id === r.productId);
      const linkedArchived = !linked && archivedProducts.some((x) => x.id === r.productId);
      if (linkedArchived || (linked && linked.type === "session")) {
        const first = findAlternativeProduct(r.customerId, products, r.productId);
        if (!first) {
          flash("차감할 수 있는 이용권이 없습니다. 재등록 또는 예약 유형 변경이 필요합니다");
          return;
        }
        targetProductId = first.id;
      }
    }

    try {
      if (isDelegate) {
        // 이용권 자동 전환·소진 차단은 대리 전용 함수가 관리자와 같은 규칙으로 처리한다.
        applyDelegateState(await delegateSetStatus(resId, newStatus));
        flash(newStatus === "noshow" ? "노쇼 처리됨" : newStatus === "cancelled" ? "예약 취소됨" : newStatus === "done" ? "완료 처리됨" : "예약 상태로 되돌림");
        return;
      }
      // 취소는 "취소 내역"을 함께 남기는 DB 함수로(차감·잔여 규칙은 기존 함수 그대로). 그 함수가 아직 없으면 예전 함수로.
      const atomic = (newStatus === "cancelled" ? await db.cancelReservationLogged(resId, targetProductId, cancelMemo) : null)
        ?? await db.setReservationStatusAtomic(resId, newStatus, targetProductId, extra);
      if (atomic) {
        setReservations((prev) => prev.map((x) => (x.id === resId ? atomic.reservation : x)));
        const updatedProduct = atomic.product;
        if (updatedProduct) setProducts((prev) => prev.map((x) => (x.id === updatedProduct.id ? updatedProduct : x)));
      } else {
        // DB 함수가 아직 설치되지 않은 경우의 예전 방식(예약 저장 → 세션 차감, 두 번 요청)
        const updatedRes = await db.updateReservation(resId, { status: newStatus, productId: targetProductId, ...extra });
        setReservations((prev) => prev.map((x) => (x.id === resId ? updatedRes : x)));
        if (delta !== 0 && targetProductId) {
          const p = products.find((x) => x.id === targetProductId);
          if (p && p.type === "session" && !(await adjustSessionsOrWarn(p.id, delta))) return;
        }
      }
      const switched = targetProductId !== r.productId;
      if (newStatus === "done") flash(switched ? "완료 처리 · 다른 이용권으로 전환되어 차감됨" : "완료 처리 · 세션 1회 차감");
      else if (newStatus === "noshow") flash(switched ? "노쇼 처리 · 다른 이용권으로 전환되어 차감됨" : "노쇼 처리 · 세션 1회 차감");
      else if (newStatus === "cancelled") {
        flash("예약 취소됨");
        maybeAutoAppend(r);
      }
    } catch { flash("처리 실패, 다시 시도해주세요"); }
  });

  // ---- 출석(완료) 처리 전 서명 받기 ----
  const [signatureRes, setSignatureRes] = useState<ReservationLike | null>(null);
  const requestCompleteReservation = (r: ReservationLike) => setSignatureRes(r);
  // 서명 직후, 수기 PT 세션 카드를 대체하는 "몇 회 중 몇 회 사용" 요약을 한 번 보여준다.
  const [sessionCardResId, setSessionCardResId] = useState<string | null>(null);
  const submitSignatureAndComplete = async (blob: Blob, workoutNote: string) => {
    if (!signatureRes) return;
    if (isDelegate) {
      // 대리 계정은 서명 폴더에 직접 올릴 수 없어 서버 액션이 권한 확인 → 업로드 → 완료(차감)를 한 번에 한다.
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(new Error("서명 이미지를 읽지 못했어요"));
          fr.readAsDataURL(blob);
        });
        const result = await proxyCompleteWithSignature(signatureRes.id, dataUrl, workoutNote || "");
        if (!result.ok) { flash(result.error, 4000); return; }
        applyDelegateState(await loadDelegateState());
        flash(result.switched ? "완료 처리 · 다른 이용권으로 전환되어 차감됨" : "완료 처리 · 세션 1회 차감");
        setSessionCardResId(signatureRes.id);
        setSignatureRes(null);
      } catch { flash("서명 저장 실패, 다시 시도해주세요"); }
      return;
    }
    try {
      const path = await db.uploadSignature(signatureRes.id, blob);
      await setReservationStatus(signatureRes.id, "done", { signatureUrl: path, workoutNote: workoutNote || null });
      setSessionCardResId(signatureRes.id);
      setSignatureRes(null);
    } catch { flash("서명 저장 실패, 다시 시도해주세요"); }
  };
  const deleteReservation = (resId: string) => runExclusive(`reservation:${resId}`, async () => {
    const r = reservations.find((x) => x.id === resId);
    if (!r) return;
    try {
      const atomic = await db.deleteReservationAtomic(resId);
      if (atomic) {
        setReservations((prev) => prev.filter((x) => x.id !== resId));
        const updatedProduct = atomic.product;
        if (updatedProduct) setProducts((prev) => prev.map((x) => (x.id === updatedProduct.id ? updatedProduct : x)));
      } else {
        // DB 함수가 아직 설치되지 않은 경우의 예전 방식(예약 삭제 → 세션 복구, 두 번 요청)
        await db.deleteReservation(resId);
        setReservations((prev) => prev.filter((x) => x.id !== resId));
        if (countsAsUsed(r.status) && r.productId) {
          const p = products.find((x) => x.id === r.productId);
          if (p && p.type === "session" && !(await adjustSessionsOrWarn(p.id, -1))) return;
        }
      }
      flash("예약 삭제됨");
      maybeAutoAppend(r);
    } catch { flash("삭제 실패, 다시 시도해주세요"); }
  });

  // ---- 반복 예약: 이 예약만 / 이후 전체 선택 처리 ----
  const [seriesPrompt, setSeriesPrompt] = useState<{ reservation: Reservation; action: "cancel" | "delete" } | null>(null);
  const requestCancelReservation = (r: ReservationLike) => {
    if (r.seriesId) { setSeriesMemo(""); setSeriesPrompt({ reservation: r, action: "cancel" }); }
    else setReservationStatus(r.id, "cancelled");
  };
  // 사유를 적고 취소(선택 기능): 반복 예약은 원래 뜨는 "이 예약만/이후 전체" 창의 사유 칸에서, 그 밖은 작은 사유 창에서.
  const requestCancelWithMemo = (r: ReservationLike) => {
    if (r.seriesId) { setSeriesMemo(""); setSeriesPrompt({ reservation: r, action: "cancel" }); return; }
    setCancelMemoRes({ id: r.id, label: `${koDate(r.date)} ${r.time} ${r.customerName || ""}`, memo: "" });
  };
  const submitCancelWithMemo = () => {
    if (!cancelMemoRes) return;
    setReservationStatus(cancelMemoRes.id, "cancelled", {}, cancelMemoRes.memo.trim() || null);
    setCancelMemoRes(null);
  };
  useEffect(() => {
    if (!loaded || isDelegate || (!customerDetailId && !showCancelLogs)) return;
    let alive = true;
    db.listReservationCancelLogs().then((rows) => { if (alive) setCancelLogs(rows); }).catch(() => {});
    return () => { alive = false; };
  }, [loaded, isDelegate, customerDetailId, showCancelLogs, reservations]);
  const requestDeleteReservation = (r: ReservationLike) => {
    if (r.seriesId) { setSeriesMemo(""); setSeriesPrompt({ reservation: r, action: "delete" }); return; }
    const label = r.type === "misc" ? r.customerName : `${r.customerName} · ${r.productName}`;
    askConfirm(`${koDate(r.date)} ${r.time} "${label}" 예약을 삭제할까요?`, () => deleteReservation(r.id));
  };
  const cancelSeriesFuture = (seriesId: string, fromDate: string, memo: string | null = null) => runExclusive(`series:${seriesId}`, async () => {
    const deltaByProduct: Record<string, number> = {};
    reservations.forEach((r) => {
      if (r.seriesId === seriesId && r.date >= fromDate && r.status !== "cancelled" && countsAsUsed(r.status) && r.productId) {
        deltaByProduct[r.productId] = (deltaByProduct[r.productId] || 0) - 1;
      }
    });
    try {
      const atomic = (await db.closeSeriesFromLogged(seriesId, fromDate, false, memo)) ?? await db.closeSeriesFrom(seriesId, fromDate, false);
      if (atomic) {
        setReservations((prev) => prev.map((r) => (r.seriesId === seriesId && r.date >= fromDate && r.status !== "cancelled" ? { ...r, status: "cancelled" as const } : r)));
        setProducts((prev) => prev.map((x) => atomic.products.find((u) => u.id === x.id) || x));
        flash("이후 반복 예약 전체 취소됨");
        return;
      }
      await db.cancelReservationSeriesFrom(seriesId, fromDate);
      setReservations((prev) => prev.map((r) => (r.seriesId === seriesId && r.date >= fromDate && r.status !== "cancelled" ? { ...r, status: "cancelled" as const } : r)));
      let sessionsOk = true;
      for (const pid of Object.keys(deltaByProduct)) {
        if (!(await adjustSessionsOrWarn(pid, deltaByProduct[pid]))) sessionsOk = false;
      }
      if (sessionsOk) flash("이후 반복 예약 전체 취소됨");
    } catch { flash("처리 실패, 다시 시도해주세요"); }
  });
  const deleteSeriesFuture = (seriesId: string, fromDate: string) => runExclusive(`series:${seriesId}`, async () => {
    const deltaByProduct: Record<string, number> = {};
    reservations.forEach((r) => {
      if (r.seriesId === seriesId && r.date >= fromDate && countsAsUsed(r.status) && r.productId) deltaByProduct[r.productId] = (deltaByProduct[r.productId] || 0) - 1;
    });
    try {
      const atomic = (await db.closeSeriesFromLogged(seriesId, fromDate, true, null)) ?? await db.closeSeriesFrom(seriesId, fromDate, true);
      if (atomic) {
        setReservations((prev) => prev.filter((r) => !(r.seriesId === seriesId && r.date >= fromDate)));
        setProducts((prev) => prev.map((x) => atomic.products.find((u) => u.id === x.id) || x));
        flash("이후 반복 예약 전체 삭제됨");
        return;
      }
      await db.deleteReservationSeriesFrom(seriesId, fromDate);
      setReservations((prev) => prev.filter((r) => !(r.seriesId === seriesId && r.date >= fromDate)));
      let sessionsOk = true;
      for (const pid of Object.keys(deltaByProduct)) {
        if (!(await adjustSessionsOrWarn(pid, deltaByProduct[pid]))) sessionsOk = false;
      }
      if (sessionsOk) flash("이후 반복 예약 전체 삭제됨");
    } catch { flash("처리 실패, 다시 시도해주세요"); }
  });
  const applySeriesChoice = (scope: string) => {
    if (!seriesPrompt) return;
    const { reservation: r, action } = seriesPrompt;
    const memo = seriesMemo.trim() || null;
    if (scope === "this") {
      if (action === "cancel") setReservationStatus(r.id, "cancelled", {}, memo);
      else deleteReservation(r.id);
    } else {
      if (action === "cancel") cancelSeriesFuture(r.seriesId as string, r.date, memo);
      else deleteSeriesFuture(r.seriesId as string, r.date);
    }
    setSeriesPrompt(null);
  };

  // ---- 드래그로 예약 시간/요일 이동 ----
  const [dragResId, setDragResId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [gridHover, setGridHover] = useState<{ x: number; y: number; date: string; time: string } | null>(null);
  // skipTrainerCheck: 스케줄 명령 입력창에서 부를 때만 켠다 — 겹침 건수는 확인 카드에서 이미 보여줬으므로
  // "그래도 등록할까요?" 창을 다시 띄우지 않는다(겹침으로 막지 않음). 저장 방식은 드래그 이동과 똑같다.
  const moveReservation = async (resId: string, newDate: string, newTime: string, opts: { skipTrainerCheck?: boolean } = {}) => {
    if (isBusyId(resId)) return;
    if (isDelegate) {
      const r = reservations.find((x) => x.id === resId);
      try {
        applyDelegateState(await delegateMove(resId, newDate, newTime, r?.duration || 50));
        flash("예약 일정이 변경됨");
      } catch (e) { flash(e instanceof Error ? e.message : "변경 실패, 다시 시도해주세요", 4000); }
      return;
    }
    try {
      const moving = reservations.find((x) => x.id === resId);
      if (moving && !opts.skipTrainerCheck && !(await confirmTrainerFree([{ date: newDate, time: newTime, duration: moving.duration || 50 }], trainerOfRes(moving), new Set([resId])))) return;
      const updated = await db.updateReservation(resId, { date: newDate, time: newTime });
      setReservations((prev) => prev.map((r) => (r.id === resId ? updated : r)));
      flash("예약 일정이 변경됨");
    } catch { flash("변경 실패, 다시 시도해주세요"); }
  };

  // ---- 드롭다운으로 예약 시간 정확히 수정 ----
  // ---- 잔여 횟수 기준 반복예약: 생성 / 연장 / 취소 후 1회 추가 ----
  useEffect(() => {
    if (!loaded || isDelegate) return;
    db.listReservationSeries().then(setSeriesRules).catch(() => {});
  }, [loaded, isDelegate]);
  const openRecurringFor = (customerId: string, startDate: string, time: string, duration: number) => {
    setRecurringSheet({
      mode: "new", customerId, startDate,
      rule: { weekdays: [new Date(`${startDate}T00:00:00`).getDay()], time: time.slice(0, 5), duration: duration || 50, skipHolidays: true },
    });
  };
  // 회차 저장: 이용권은 지금처럼 "가장 먼저 등록한 유효 이용권"에 연결(완료 시점에 소진됐으면 다른 유효 이용권으로
  // 자동 전환되는 기존 규칙 그대로). 예약을 만드는 것만으로는 잔여가 줄지 않는다.
  // 반복 예약 창의 기본 담당자: 기존 반복을 이어 잡을 때는 그 반복의 마지막 회차 담당자, 새 반복은 대표.
  const seriesLastRes = (seriesId: string) => reservations.filter((r) => r.seriesId === seriesId).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
  const defaultRecTrainer = recurringSheet?.seriesId && seriesLastRes(recurringSheet.seriesId) ? trainerOfRes(seriesLastRes(recurringSheet.seriesId)) : OWNER_KEY;
  // 그 고객의 "이미 잡힌 앞으로의 예약"(옮길 수 있는 것)과 날짜 지났는데 처리 안 한 예약 수 — 반복 창에 보여준다.
  const bookedBreakdown = (customerId: string) => {
    const nowKey = `${today()} ${nowTime()}`;
    const mine = reservations.filter((r) => r.customerId === customerId && r.type !== "misc" && r.status === "scheduled" && !!r.productId);
    return {
      movable: mine.filter((r) => `${r.date} ${r.time}` >= nowKey && !isBusyId(r.id)).map((r) => ({ id: r.id, date: r.date, time: r.time })),
      pastPending: mine.filter((r) => `${r.date} ${r.time}` < nowKey).length,
    };
  };
  const confirmRecurring = async (rule: RecurringRule, dates: string[], moveIds: string[] = []): Promise<boolean> => {
    if (!recurringSheet) return false;
    const { customerId } = recurringSheet;
    try {
      let seriesId = recurringSheet.seriesId;
      if (!seriesId) {
        const created = await db.insertReservationSeries({ customerId, ...rule });
        setSeriesRules((cur) => [...cur, created]);
        seriesId = created.id;
      }
      const productId = emptyToNull(pickActiveProductId(customerId));
      // 반복 예약: 고른 담당자를 모든 회차에 똑같이 붙인다(한 회차만 바꾸는 건 예약 수정 창에서).
      const key = recTrainer ?? defaultRecTrainer;
      const tf = await resolveTrainerFields(customerId, key);
      if (!tf) return false;
      if (!(await confirmTrainerFree(dates.map((date) => ({ date, time: rule.time, duration: rule.duration })), key, new Set(moveIds)))) return false;
      // 이미 잡힌 앞으로의 예약을 옮기기로 했으면: 빠른 날짜부터 새 반복 날짜로 옮긴다(예약 줄은 그대로, 날짜·시간·반복 묶음만 바뀜).
      const moveList = moveIds.slice(0, dates.length);
      const moved: Reservation[] = [];
      for (let i = 0; i < moveList.length; i += 10) {
        const chunk = moveList.slice(i, i + 10);
        moved.push(...await Promise.all(chunk.map((id, j) => db.updateReservation(id, {
          date: dates[i + j], time: rule.time, duration: rule.duration, seriesId, ...tf,
        }))));
      }
      if (moved.length) setReservations((prev) => prev.map((r) => moved.find((m) => m.id === r.id) || r));
      const rows = dates.slice(moveList.length).map((date) => ({
        customerId, productId, seriesId, date, time: rule.time, duration: rule.duration, memo: "", status: "scheduled" as const, ...tf,
      }));
      const createdRows = rows.length ? await db.insertReservations(rows) : [];
      setReservations((prev) => [...prev, ...createdRows]);
      setRecTrainer(null);
      flash(moved.length ? `반복 예약 ${moved.length + createdRows.length}회 (기존 ${moved.length}회 옮김 + 새로 ${createdRows.length}회)` : `반복 예약 ${createdRows.length}회 등록됨`, 4000);
      return true;
    } catch {
      flash("저장 실패, 다시 시도해주세요");
      return false;
    }
  };
  // 반복 회차 하나를 취소한 뒤 "끝에 1회 추가": 그 반복의 마지막 회차 다음 날부터 같은 규칙으로 1회.
  // 반복 회차 하나를 취소·삭제한 뒤 끝에 자동으로 1회 이어 붙인다(남은 횟수만큼 예약이 유지되게).
  // 규칙이 저장된 반복은 같은 요일·공휴일 설정으로, 예전 방식 반복은 마지막 두 회차 간격으로 잡는다. 담당자는 마지막 회차 그대로.
  const appendOneToSeries = (seriesId: string, customerId: string) => runExclusive(`series-append:${seriesId}`, async () => {
    const rule = seriesRules.find((s) => s.id === seriesId);
    const slots = reservations.filter((r) => r.seriesId === seriesId);
    const last = seriesLastRes(seriesId);
    if (!last) return;
    try {
      const y = Number((seriesLastDate(seriesId) || today()).slice(0, 4));
      const holidays = rule ? await loadHolidays([String(y), String(y + 1)]) : {};
      const date = nextSeriesDate({ slotDates: slots.map((r) => r.date), rule: rule ? { weekdays: rule.weekdays, skipHolidays: rule.skipHolidays } : null, holidays });
      if (!date) return;
      const [created] = await db.insertReservations([{
        customerId, productId: emptyToNull(pickActiveProductId(customerId)), seriesId, date,
        time: rule?.time ?? last.time, duration: rule?.duration ?? (last.duration || 50), memo: "", status: "scheduled",
        ...(last.trainerEmail ? { trainerEmail: last.trainerEmail, delegationId: last.delegationId ?? null, delegateName: last.delegateName ?? null } : {}),
      }]);
      setReservations((prev) => [...prev, created]);
      flash(`취소한 만큼 반복 끝(${koDate(created.date)} ${created.time})에 1회 자동 추가됨`, 4000);
    } catch { flash("반복 끝에 1회 추가 실패 — 반복 예약 버튼으로 다시 잡아주세요", 4500); }
  });
  const maybeAutoAppend = (r: Reservation) => {
    if (isDelegate || !r.seriesId || !r.customerId) return;
    const pType = products.find((p) => p.id === r.productId)?.type ?? null;
    if (shouldAutoAppend({ status: r.status, type: r.type, seriesId: r.seriesId, productType: pType, seriesLastDate: seriesLastDate(r.seriesId), today: today() })) {
      appendOneToSeries(r.seriesId, r.customerId);
    }
  };

  const [timeEditRes, setTimeEditRes] = useState<ReservationLike | null>(null);
  // 반복 회차의 날짜/시간 변경 범위: 이 회차만 / 이 회차 이후 전체(같은 반복의 예약됨 회차를 같은 만큼 옮김)
  const [timeEditScope, setTimeEditScope] = useState<"one" | "following">("one");
  const [timeEditForm, setTimeEditForm] = useState<{ date: string; hour: string; minute: string; duration: number | string; title: string; trainer: string }>({ date: "", hour: "09", minute: "00", duration: 50, title: "", trainer: OWNER_KEY });
  const openTimeEdit = (r: ReservationLike) => {
    const [h, m] = r.time.split(":");
    setTimeEditRes(r);
    setTimeEditScope("one");
    setTimeEditForm({ date: r.date, hour: h, minute: m, duration: r.duration || 50, title: r.type === "misc" ? (r.memo || "") : "", trainer: trainerOfRes(r) });
  };
  const saveTimeEdit = async () => {
    if (!timeEditRes) return;
    try {
      const isMisc = timeEditRes.type === "misc";
      if (isMisc && !timeEditForm.title.trim()) { flash("제목을 입력해주세요"); return; }
      const newTime = `${timeEditForm.hour}:${timeEditForm.minute}`;
      const newDuration = Number(timeEditForm.duration) || 50;
      // 담당자(관리자 화면, PT만): 바뀌었으면 새 담당자 값을 함께 저장하고, 새 시간에 같은 강사 예약이 겹치면 확인받는다.
      let trainerFields: Partial<Reservation> = {};
      if (!isDelegate && !isMisc) {
        const key = timeEditForm.trainer;
        const following = timeEditScope === "following" && !!timeEditRes.seriesId;
        const targets = following
          ? reservations.filter((r) => r.seriesId === timeEditRes.seriesId && r.date >= timeEditRes.date && r.status === "scheduled")
          : [timeEditRes];
        const shift = daysBetween(timeEditForm.date, timeEditRes.date);
        const newRows = targets.map((r) => ({ date: following ? addDays(r.date, shift) : timeEditForm.date, time: newTime, duration: newDuration }));
        if (key !== trainerOfRes(timeEditRes)) {
          const tf = await resolveTrainerFields(timeEditRes.customerId, key);
          if (!tf) return;
          trainerFields = tf;
        }
        if (!(await confirmTrainerFree(newRows, key, new Set(targets.map((r) => r.id))))) return;
      }
      if (isDelegate) {
        // 대리 화면은 이 회차만 바꾼다(반복 규칙 수정은 관리자 전용).
        applyDelegateState(await delegateMove(timeEditRes.id, timeEditForm.date, newTime, newDuration));
        flash("예약 일정이 변경됨");
      } else if (!isMisc && timeEditScope === "following" && timeEditRes.seriesId) {
        // 이 회차 이후 전체: 같은 반복의 "예약됨" 회차들을 날짜 차이만큼 옮기고 시간/길이를 맞춘다(완료/노쇼/취소는 그대로).
        const shift = daysBetween(timeEditForm.date, timeEditRes.date);
        const targets = reservations.filter((r) => r.seriesId === timeEditRes.seriesId && r.date >= timeEditRes.date && r.status === "scheduled");
        const updatedRows = await Promise.all(targets.map((r) =>
          db.updateReservation(r.id, { date: addDays(r.date, shift), time: newTime, duration: newDuration, ...trainerFields })));
        setReservations((prev) => prev.map((r) => updatedRows.find((u) => u.id === r.id) || r));
        // 새 방식 반복이면 규칙도 맞춰 둔다(나중에 연장할 때 바뀐 요일/시간으로 이어지도록).
        const rule = seriesRules.find((s) => s.id === timeEditRes.seriesId);
        if (rule) {
          const weekdays = rule.weekdays.map((w) => (((w + shift) % 7) + 7) % 7);
          const updatedRule = await db.updateReservationSeries(rule.id, { weekdays, time: newTime, duration: newDuration });
          setSeriesRules((cur) => cur.map((s) => (s.id === rule.id ? updatedRule : s)));
        }
        flash(`이후 ${updatedRows.length}회차 일정이 변경됨`);
      } else {
        const updated = await db.updateReservation(timeEditRes.id, {
          date: timeEditForm.date,
          time: newTime,
          duration: newDuration,
          ...(isMisc ? { memo: timeEditForm.title.trim() } : {}),
          ...trainerFields,
        });
        setReservations((prev) => prev.map((r) => (r.id === timeEditRes.id ? updated : r)));
        flash("예약 일정이 변경됨");
      }
    } catch { flash("변경 실패, 다시 시도해주세요"); }
    setTimeEditRes(null);
  };
  const hourOptions = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const minuteOptions = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

  // ---- 운동일지 작성/수정 (세션 완료 처리와 분리된, 메모만 갱신하는 경로) ----
  const [workoutNoteEditRes, setWorkoutNoteEditRes] = useState<Reservation | null>(null);
  const [workoutNoteDraft, setWorkoutNoteDraft] = useState("");
  const openWorkoutNoteEditor = (r: Reservation) => {
    setWorkoutNoteEditRes(r);
    setWorkoutNoteDraft(r.workoutNote || "");
  };
  const saveWorkoutNote = async () => {
    if (!workoutNoteEditRes) return;
    if (isDelegate) {
      try {
        applyDelegateState(await delegateSaveNote(workoutNoteEditRes.id, workoutNoteDraft.trim()));
        flash("운동일지가 저장됨");
        setWorkoutNoteEditRes(null);
      } catch { flash("저장 실패, 다시 시도해주세요"); }
      return;
    }
    try {
      const updated = await db.updateReservation(workoutNoteEditRes.id, { workoutNote: workoutNoteDraft.trim() || null });
      setReservations((prev) => prev.map((r) => (r.id === workoutNoteEditRes.id ? updated : r)));
      flash("운동일지가 저장됨");
      setWorkoutNoteEditRes(null);
    } catch {
      // 실패 시 편집창을 닫지 않는다 — 닫으면 방금 적은 운동 내용이 통째로 사라진다.
      flash("저장 실패, 다시 시도해주세요");
    }
  };

  // ---- Derived ----
  // 자동 휴면: 이용권을 산 적은 있는데 쓸 수 있는 이용권(잔여 횟수가 남은 횟수권, 만료 안 된 기간권)이 하나도
  // 없는 고객. DB의 휴면 표시는 바꾸지 않고 화면에서만 휴면으로 분류한다 — 새 이용권을 사면 바로 풀린다.
  // (이용권을 한 번도 산 적 없는 신규·상담 고객은 휴면으로 보지 않는다.)
  const autoDormantIds = useMemo(() => {
    const ids = new Set<string>();
    customers.forEach((c) => {
      const own = products.filter((x) => x.customerId === c.id);
      if (!c.isDormant && own.length > 0 && own.every((x) => isDepleted(x))) ids.add(c.id);
    });
    return ids;
  }, [customers, products]);
  const isDormantNow = (c: { id: string; isDormant?: boolean }) => !!c.isDormant || autoDormantIds.has(c.id);
  const customerSummary = useMemo(() => {
    return customers.map((c) => {
      const prods = products.filter((p) => p.customerId === c.id);
      const hasUnpaid = prods.some((p) => !fullyPaidNow(p));
      const sessionProds = prods.filter((p) => p.type === "session");
      const periodProds = prods.filter((p) => p.type === "period");
      // "임박 상품" 판정은 이용권 하나하나가 아니라 고객 단위로 봐야 한다 — 재등록으로 이용권이
      // 여러 개면, 예전 이용권이 거의 소진됐어도 새 이용권이 넉넉하면 시급한 게 아니다. 그래서
      // 세션형은 잔여횟수를 전부 합산해서 판단하고(기간형은 이용권마다 만료일이 따로라 합산이
      // 의미 없으므로 기존처럼 이용권 하나하나 중 가장 임박한 걸로 판단), 둘 중 더 급한 쪽을 쓴다.
      const sessionRemainTotal = sessionProds.length ? sessionProds.reduce((s, p) => s + remainingSessions(p), 0) : null;
      const sessionUrgency = sessionRemainTotal === null ? "ok" : sessionRemainTotal <= 1 ? "critical" : sessionRemainTotal <= 3 ? "warn" : "ok";
      const periodUrgency = periodProds.length ? periodProds.reduce((acc, p) => (urgencyRank[urgency(p)] < urgencyRank[acc] ? urgency(p) : acc), "ok") : "ok";
      const worst = prods.length ? (urgencyRank[sessionUrgency] < urgencyRank[periodUrgency] ? sessionUrgency : periodUrgency) : "none";
      const minRemain = sessionProds.length ? Math.min(...sessionProds.map((p) => remainingSessions(p))) : null;
      const doneDates = reservations.filter((r) => r.customerId === c.id && r.status === "done").map((r) => r.date).sort();
      const lastVisit = doneDates.length ? doneDates[doneDates.length - 1] : null;
      const daysSinceVisit = lastVisit ? daysBetween(today(), lastVisit) : Infinity;
      const pendingForecast = renewalForecasts.find((f) => f.customerId === c.id && f.status === "pending");
      return { ...c, products: prods, hasUnpaid, worst, minRemain, lastVisit, daysSinceVisit, pendingForecast };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fullyPaidNow는 collected만 읽는다
  }, [customers, products, reservations, renewalForecasts, collected]);

  const filteredCustomers = useMemo(() => {
    let list = customerSummary.filter((c) => c.name.includes(query) || (c.phone || "").includes(query));
    if (quickFilter === "remain5") list = list.filter((c) => c.minRemain !== null && c.minRemain < 5);
    else if (quickFilter === "remain10") list = list.filter((c) => c.minRemain !== null && c.minRemain < 10);
    else if (quickFilter === "inactive10") list = list.filter((c) => c.daysSinceVisit >= 10);
    else if (quickFilter === "inactive20") list = list.filter((c) => c.daysSinceVisit >= 20);
    else if (quickFilter === "dormant") list = list.filter((c) => isDormantNow(c));
    else if (quickFilter === "urgent") list = list.filter((c) => c.worst !== "ok" && c.worst !== "none");
    else if (quickFilter === "unpaid") list = list.filter((c) => c.hasUnpaid);
    if (sortMode === "urgent") list = [...list].sort((a, b) => (urgencyRank[a.worst] ?? 3) - (urgencyRank[b.worst] ?? 3));
    else if (sortMode === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name, "ko"));
    else if (sortMode === "chosung") {
      const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, "ko"));
      // 초성이 없는(영문/숫자 등) 이름은 정렬 위치와 상관없이 "기타" 구간으로 맨 뒤에 모아준다.
      const withChosung = sorted.filter((c) => nameGroup(c.name) !== OTHER_GROUP);
      const others = sorted.filter((c) => nameGroup(c.name) === OTHER_GROUP);
      list = [...withChosung, ...others];
    }
    else list = [...list].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- isDormantNow는 autoDormantIds만 읽는다
  }, [customerSummary, query, sortMode, quickFilter, autoDormantIds]);

  // 초성 그룹 헤더 렌더링용 — 검색 중이 아닐 때만 "가나다순"에서 사용
  const chosungGroups = useMemo(() => {
    if (sortMode !== "chosung" || query.trim()) return null;
    const groups: { key: string; items: typeof filteredCustomers }[] = [];
    filteredCustomers.forEach((c) => {
      const key = nameGroup(c.name);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.items.push(c);
      else groups.push({ key, items: [c] });
    });
    return groups;
  }, [filteredCustomers, sortMode, query]);

  const renderCustomerCard = (c: (typeof filteredCustomers)[number]) => (
    <div className="ptm-card" key={c.id} onClick={() => { setCustomerDetailId(c.id); setCustomerDetailTab(quickFilter === "unpaid" && c.hasUnpaid ? "sales" : "home"); }} style={{ cursor: "pointer", opacity: isDormantNow(c) ? 0.55 : 1 }}>
      <div className="ptm-card-top">
        <div>
          <div className="ptm-name-row">
            <span className="ptm-name">{c.name}</span>
            {c.isDormant && <span className="ptm-badge dormant">휴면</span>}
            {!c.isDormant && autoDormantIds.has(c.id) && <span className="ptm-badge dormant" title="쓸 수 있는 이용권이 없어 자동으로 휴면으로 분류돼요. 새 이용권을 사면 풀려요">휴면(이용권 소진)</span>}
            {c.hasUnpaid && <span className="ptm-badge unpaid">미수금</span>}
            {c.pendingForecast && <span className="ptm-badge forecast">재등록예정 {c.pendingForecast.targetMonth.slice(5, 7)}월 · {Number(c.pendingForecast.expectedAmount || 0).toLocaleString()}원</span>}
          </div>
          {c.phone && <div className="ptm-phone"><Phone size={11} /> {c.phone}</div>}
          <div className="ptm-prod-count">
            {c.products.length === 0 ? "등록된 상품 없음" : c.products.map((p) => `${p.name} · 잔여${shortRemain(p)}`).join(" / ")}
            {(quickFilter === "inactive10" || quickFilter === "inactive20") && (
              <span> · {c.lastVisit ? `마지막 방문 ${c.daysSinceVisit}일 전 (${c.lastVisit})` : "방문 기록 없음"}</span>
            )}
          </div>
        </div>
        <div className="ptm-actions">
          <button className={`ptm-icon-btn ${c.isDormant ? "active" : ""}`} title={c.isDormant ? "휴면 해제" : "휴면 상태로 표시 (매출 계획에서 제외)"} onClick={(e) => { e.stopPropagation(); toggleDormant(c); }}><Moon size={14} /></button>
          <button className="ptm-icon-btn" onClick={(e) => { e.stopPropagation(); openEditCustomer(c); }}><Pencil size={14} /></button>
          <button className="ptm-icon-btn" title="보관 (기록은 남고 목록에서만 숨김)" onClick={(e) => { e.stopPropagation(); requestArchiveCustomer(c); }}><Archive size={14} /></button>
        </div>
      </div>
    </div>
  );

  const allReservations = useMemo(() => {
    return reservations.map((r) => {
      if (r.type === "misc") {
        return {
          ...r,
          customerName: r.memo || "제목 없음",
          productName: "기타 일정",
          unitPrice: 0,
          remainCount: null,
          totalSessions: null,
        };
      }
      const product = products.find((p) => p.id === r.productId) || archivedProducts.find((p) => p.id === r.productId);
      const customer = customers.find((c) => c.id === r.customerId) || archivedCustomers.find((c) => c.id === r.customerId);
      return {
        ...r,
        customerName: customer ? customer.name : "(삭제된 고객)",
        productName: product ? product.name : (r.productId ? "(삭제된 상품)" : "상담"),
        unitPrice: product && product.type === "session" && product.totalSessions ? Math.round(product.price / product.totalSessions) : 0,
        remainCount: product && product.type === "session" ? remainingSessions(product) : null,
        totalSessions: product && product.type === "session" ? product.totalSessions : null,
      };
    });
  }, [reservations, products, customers, archivedProducts, archivedCustomers]);

  // 스케줄 카드의 "회차/총 횟수 · 잔여" — 잔여는 고객관리·매출 계획과 같은 공용 remainingSessions(총 − 사용) 그대로 쓴다.
  // 기준 이용권: 완료·노쇼는 연결된 이용권, 예정은 연결된 이용권을 쓸 수 있으면 그것, 아니면 완료 때 실제로 넘어갈 이용권
  // (findAlternativeProduct — 차감 규칙과 같음). 회차: 완료는 실제로 몇 번째였는지(최근 완료 = 사용 횟수), 예정은 순서대로
  // 완료하면 몇 번째가 되는지(사용 횟수 + 앞선 예정 수 + 1). 이용권 없는 예약·기타 일정·대리 화면의 "예약됨" 칸은 표시 없음.
  const sessionInfoByRes = useMemo(() => {
    const map = new Map<string, { no: number; total: number; remain: number; productName: string }>();
    const byId = new Map([...products, ...archivedProducts].map((x) => [x.id, x]));
    const effective = (r: Reservation): Product | undefined => {
      const linked = r.productId ? byId.get(r.productId) : undefined;
      if (r.status !== "scheduled") return linked;
      // 예정 레슨은 완료할 때 차감될 이용권(먼저 등록한 잔여 있는 횟수권)으로 회차를 미리 보여준다.
      if (linked && !linked.archivedAt && linked.type !== "session") return linked;
      return findAlternativeProduct(r.customerId, products, r.productId) || linked;
    };
    const used: Record<string, Reservation[]> = {};
    const upcoming: Record<string, Reservation[]> = {};
    reservations.forEach((r) => {
      if (r.type === "misc" || !r.customerId || isBusyId(r.id) || r.status === "cancelled") return;
      const p = effective(r);
      if (!p || p.type !== "session") return;
      (countsAsUsed(r.status) ? used : upcoming)[p.id] = [...((countsAsUsed(r.status) ? used : upcoming)[p.id] || []), r];
    });
    Object.entries(used).forEach(([pid, list]) => {
      const p = byId.get(pid) as Product;
      list.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
        .forEach((r, i) => map.set(r.id, { no: Math.max(1, p.usedSessions - i), total: p.totalSessions, remain: remainingSessions(p), productName: p.name }));
    });
    Object.entries(upcoming).forEach(([pid, list]) => {
      const p = byId.get(pid) as Product;
      list.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
        .forEach((r, i) => map.set(r.id, { no: p.usedSessions + i + 1, total: p.totalSessions, remain: remainingSessions(p), productName: p.name }));
    });
    return map;
  }, [reservations, products, archivedProducts]);
  const sessionLabelOf = (id: string, short = false): string | null => {
    const info = sessionInfoByRes.get(id);
    if (!info) return null;
    return short ? `잔여 ${info.remain}` : `${info.no}/${info.total} · 잔여 ${info.remain}`;
  };

  // 모바일 시간표의 신규 고객 색 구분용 — 판단 기준은 productUtils.isNewCustomer 한 곳(보관된 이용권까지 포함해서 본다).
  const newCustomerIds = useMemo(() => {
    if (isDelegate) return delegateNewIds;
    const all = [...products, ...archivedProducts];
    return new Set([...customers, ...archivedCustomers].filter((c) => isNewCustomer(c.id, all)).map((c) => c.id));
  }, [customers, archivedCustomers, products, archivedProducts, isDelegate, delegateNewIds]);
  // 스케줄 "강사별 보기": 고른 강사의 레슨만(기타 일정은 대표 일정으로 본다). 전체면 그대로.
  const scheduleReservations = useMemo(
    () => (scheduleTrainer === "all" ? allReservations : allReservations.filter((r) => trainerOfRes(r) === scheduleTrainer)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- trainerOfRes는 delegations만 읽는다
    [allReservations, scheduleTrainer, delegations],
  );
  const mobileScheduleItems = useMemo<MobileScheduleItem[]>(() => scheduleReservations.map((r) => ({
    id: r.id, date: r.date, time: r.time, duration: r.duration || 50, status: r.status, type: r.type,
    title: r.customerName, subtitle: r.type === "misc" ? "" : r.productName,
    signed: !!r.signatureUrl, hasNote: !!(r.workoutNote || "").trim(),
    isNewCustomer: !!r.customerId && newCustomerIds.has(r.customerId),
    locked: isBusyId(r.id),
    delegateName: delegateNameFor(r),
    trainerColor: trainerColorFor(r),
    sessionLabel: sessionLabelOf(r.id),
    remainLabel: sessionLabelOf(r.id, true),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- delegateNameFor는 delegations/isDelegate만 읽는다
  })), [scheduleReservations, newCustomerIds, delegations, isDelegate, sessionInfoByRes]);
  // 모바일 목록에서 일정을 누르면 PC 그리드에서 블록을 누를 때와 똑같은 기존 예약 메뉴를 연다.
  const openReservationMenu = (id: string, x: number, y: number) => {
    const r = allReservations.find((x) => x.id === id);
    if (!r) return;
    const start = timeToMin(r.time);
    setCtxMenu({ x, y, reservation: { ...r, start, end: start + (r.duration || 50) } });
  };
  const todaySchedule = useMemo(() => allReservations.filter((r) => r.date === today()).sort((a, b) => a.time.localeCompare(b.time)), [allReservations]);
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  // 스케줄표 토/일/공휴일 강조용. 보고 있는 주에 걸친 연도의 공휴일만 그때그때 불러와 누적해둔다.
  const [holidays, setHolidays] = useState<HolidayMap>({});
  useEffect(() => {
    const years = [...new Set(weekDates.map((d) => d.slice(0, 4)))];
    loadHolidays(years).then((map) => setHolidays((prev) => ({ ...prev, ...map })));
  }, [weekDates]);
  const isOffDay = (d: string): boolean => isWeekend(d) || !!holidays[d];

  // ---- 휴대폰 너비(640px 이하)에서만 스케줄을 월 달력 + 일정 목록으로 보여준다 ----
  // 넓은 화면(태블릿/PC)은 기존 주간 그리드 그대로. 서버에서 처음 그릴 땐 넓은 화면으로 보고(false),
  // 브라우저에서 실제 너비를 확인한 뒤 바꾼다(화면 회전 시에도 자동 전환).
  const isMobileSchedule = useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mq = window.matchMedia("(max-width: 640px)");
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => !!window.matchMedia && window.matchMedia("(max-width: 640px)").matches,
    () => false,
  );
  const loadMonthHolidays = (ym: string) =>
    loadHolidays([ym.slice(0, 4)]).then((map) => setHolidays((prev) => ({ ...prev, ...map })));
  const weekStats = useMemo(() => {
    const weekRes = allReservations.filter((r) => weekDates.includes(r.date));
    return {
      total: weekRes.length,
      done: weekRes.filter((r) => r.status === "done").length,
      noshow: weekRes.filter((r) => r.status === "noshow").length,
      cancelled: weekRes.filter((r) => r.status === "cancelled").length,
    };
  }, [allReservations, weekDates]);

  const stats = useMemo(() => {
    const total = customers.length;
    const lowSessions = customerSummary.filter((c) => c.worst !== "ok" && c.worst !== "none").length;
    const unpaid = customerSummary.filter((c) => c.hasUnpaid).length;
    // 취소된 건은 오늘 일정이 아니므로 총 건수에서 제외하고, 그중 아직 예정(완료/노쇼 처리 전)인
    // 건수를 따로 세서 "총/예정"으로 함께 보여준다.
    const todayTotal = todaySchedule.filter((r) => r.status !== "cancelled").length;
    const todayCount = todaySchedule.filter((r) => r.status === "scheduled").length;
    const dormant = customers.filter((c) => c.isDormant || autoDormantIds.has(c.id)).length;
    return { total, lowSessions, unpaid, todayTotal, todayCount, dormant };
  }, [customers, customerSummary, todaySchedule, autoDormantIds]);

  const resSheetProduct = products.find((p) => p.id === resSheetProductId);
  const resSheetCustomer = resSheetProduct ? customers.find((c) => c.id === resSheetProduct.customerId) : null;

  const quickMatches = useMemo(() => {
    if (!quickSearch.trim()) return [];
    return customers.filter((c) => c.name.includes(quickSearch) || (c.phone || "").includes(quickSearch)).slice(0, 8);
  }, [customers, quickSearch]);
  const quickCustomer = customers.find((c) => c.id === quickForm.customerId);
  const quickCustomerProducts = products.filter((p) => p.customerId === quickForm.customerId);
  // 소진된(횟수 0/기간 만료) 이용권은 예약용으로 고를 수 없게 미리 걸러낸다.
  const quickAvailableProducts = quickCustomerProducts.filter((p) => !isDepleted(p));
  // 잔여횟수가 남은 이용권 중 가장 먼저 등록한 것을 우선 사용 (재등록으로 이용권이 여러 개여도
  // 등록한 순서대로 차감되도록 기본 선택 — 필요하면 드롭다운에서 직접 바꿀 수 있다).
  // 차감 규칙(먼저 등록한 잔여 있는 횟수권)과 똑같은 함수로 고른다.
  const pickActiveProductId = (customerId: string) => findAlternativeProduct(customerId, products)?.id || "";

  // ---- Payroll ----
  const revenueForMonth = (y: number, m: number) => {
    const key = monthKey(y, m);
    const done = allReservations.filter((r) => r.status === "done" && r.date.startsWith(key));
    const noshow = allReservations.filter((r) => r.status === "noshow" && r.date.startsWith(key));
    return { revenue: done.reduce((sum, r) => sum + (r.unitPrice || 0), 0), sessionCount: done.length, noshowCount: noshow.length, done };
  };

  // ---- 통계분석 ----
  // 고객별 "첫 상품"의 등록시각을 미리 구해두면, 그 시각과 같은 상품은 신규 등록, 다르면 재등록으로
  // 자동 판별할 수 있다 (사용자가 상품 등록할 때 신규/재등록을 직접 체크할 필요가 없음).
  const firstPurchaseAt = useMemo(() => firstPurchaseMap(products), [products]);

  // "세션 매출"(완료 처리된 레슨 기준, 페이롤과 동일한 산정 방식)과
  // "등록 매출"(회계관리와 동일한, 상품을 등록/결제한 금액 기준)은 서로 다른 지표라 둘 다 보여준다.
  // 등록 매출은 판매가가 아니라 실제로 받은(결제된) 금액 기준 — 미수금은 아직 들어온 돈이 아니므로
  // 매출에서 빼고 regUnpaid로 따로 보여준다. 계산은 회계관리와 같은 공용 함수(buildPaymentRows/summarizePayments)라
  // 같은 달이면 회계관리 월간·매출 계획과 같은 숫자다. 나중에 받은 잔금은 받은 달 매출(regRevenue)에만 더해지고
  // 신규/재등록 건수에는 들어가지 않는다.
  const registrationRevenueForMonth = (y: number, m: number) => {
    const sum = summarizePayments(buildPaymentRows(products, [], monthRange(monthKey(y, m)), new Set(), firstPurchaseAt, collections));
    return {
      regRevenue: sum.totalAmount,
      regCount: sum.totalCount,
      regUnpaid: sum.unpaidAmount,
      newRevenue: sum.newAmount,
      newCount: sum.newCount,
      renewRevenue: sum.renewAmount,
      renewCount: sum.renewCount,
      collectionRevenue: sum.collectionAmount,
      collectionCount: sum.collectionCount,
    };
  };
  const statsTrend = useMemo(() => {
    const cy = now.getFullYear(), cm = now.getMonth() + 1;
    const arr = [];
    for (let i = 11; i >= 0; i--) {
      const { y, m } = shiftMonth(cy, cm, -i);
      const r = revenueForMonth(y, m);
      const reg = registrationRevenueForMonth(y, m);
      arr.push({ label: `${m}월`, revenue: r.revenue, sessionCount: r.sessionCount, noshowCount: r.noshowCount, ...reg, y, m });
    }
    return arr;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- revenueForMonth/registrationRevenueForMonth가 읽는 값만 나열
  }, [allReservations, products, collections, firstPurchaseAt]);
  const statsCurrent = statsTrend[11];
  const statsPrevious = statsTrend[10];
  const statsAvg6 = useMemo(() => {
    const window = statsTrend.slice(5, 11); // 이번달 제외 직전 6개월
    const n = window.length || 1;
    const avgRevenue = window.reduce((s, x) => s + x.revenue, 0) / n;
    const avgSessions = window.reduce((s, x) => s + x.sessionCount, 0) / n;
    const avgRegRevenue = window.reduce((s, x) => s + x.regRevenue, 0) / n;
    return { avgRevenue, avgSessions, avgRegRevenue };
  }, [statsTrend]);
  const pctDiff = (cur: number, base: number): number | null => (base ? Math.round(((cur - base) / base) * 100) : null);
  const noshowRate = (r: { sessionCount: number; noshowCount: number }): number => (r.sessionCount + r.noshowCount > 0 ? Math.round((r.noshowCount / (r.sessionCount + r.noshowCount)) * 100) : 0);

  // ---- 재등록 예정(파이프라인) 파생 데이터 ----
  // 등록된 고객 전체를 기본으로 보여준다 (별도로 "추가"할 필요 없음). 잔여세션을 보고
  // 그 자리에서 재등록 계획(예상세션/예상금액)을 세울 수 있고, 이번달 실제 등록금액은
  // 해당 월에 새로 등록된 상품 금액을 합산해 자동으로 계산한다.
  const doneReservationsByCustomer = useMemo(() => {
    const map: Record<string, Reservation[]> = {};
    reservations.forEach((r) => {
      if (r.status === "done" && r.customerId) (map[r.customerId] || (map[r.customerId] = [])).push(r);
    });
    return map;
  }, [reservations]);

  // 이번달 실제 등록금액·미수금은 회계관리·통계분석과 같은 공용 함수로 그 달 결제 줄을 만든 뒤 고객별로 더한다
  // (판매 줄 = 처음 받은 금액, 잔금 줄 = 그 달에 받은 잔금). 계산 방식(고객 단위 합산, 달성 판정)은 그대로다.
  const forecastMonthByCustomer = useMemo(() => {
    // 양도로 생긴 이용권(양도 금액이 입력된 것)도 실제 결제로 보고 받은 사람(양수인)의 이번달 등록금액에 들어간다.
    // 금액 합계는 전과 같고, 그중 양도 금액이 얼마인지만 따로 세어 "매출발생 · 양도"로 표시한다.
    const map: Record<string, { actual: number; unpaid: number; transfer: number }> = {};
    const transferIds = new Set(passTransfers.map((t) => t.recipientProductId));
    buildPaymentRows(products, [], monthRange(forecastMonth), transferIds, firstPurchaseAt, collections).forEach((r) => {
      const cur = map[r.customerId] || (map[r.customerId] = { actual: 0, unpaid: 0, transfer: 0 });
      cur.actual += r.paid;
      cur.unpaid += r.unpaid;
      if (r.isTransfer) cur.transfer += r.paid;
    });
    return map;
  }, [products, forecastMonth, firstPurchaseAt, collections, passTransfers]);

  const forecastRows = useMemo(() => {
    return customers
      // 휴면(직접 표시 + 이용권 소진 자동 휴면)은 빼되, 이번 달 재등록 예정을 적어둔 고객은 남긴다.
      .filter((c) => products.some((p) => p.customerId === c.id)
        && (!isDormantNow(c) || renewalForecasts.some((x) => x.customerId === c.id && x.targetMonth === forecastMonth)))
      .map((c) => {
        const f = renewalForecasts.find((x) => x.customerId === c.id && x.targetMonth === forecastMonth);
        const sessionProducts = products.filter((p) => p.customerId === c.id && p.type === "session");
        // 매출 계획 화면은 "재등록 타이밍"을 보는 용도라, 이미 다 소진된(잔여 0) 이용권은
        // 보유세션/잔여세션 표시에서 제외한다 (합산 계산은 아래 sessionProducts 전체 기준 그대로 유지).
        const activeSessionProducts = sessionProducts.filter((p) => remainingSessions(p) > 0);
        const totalSummary = activeSessionProducts.length ? activeSessionProducts.map((p) => p.name).join(" / ") : "보유 이용권 없음";
        const ticketCount = sessionProducts.length;
        const activeTicketCount = activeSessionProducts.length;
        // 재등록 시급도는 이용권 개별이 아니라 고객 단위로 판단해야 하므로, 여러 이용권의
        // 잔여횟수를 모두 합산한다 (예전 이용권이 거의 소진돼도 새 이용권이 넉넉하면 시급하지 않음).
        const totalRemain = ticketCount ? sessionProducts.reduce((s, p) => s + remainingSessions(p), 0) : null;
        const remainDetail = activeTicketCount ? activeSessionProducts.map((p) => `${remainingSessions(p)}회`).join(" / ") : "-";
        const remainSessionsShort = activeTicketCount ? activeSessionProducts.map((p) => `${remainingSessions(p)}s`).join("/") : "";
        const remainSummary = totalRemain !== null ? `${totalRemain}회${activeTicketCount > 1 ? ` (${remainSessionsShort})` : ""}` : "-";
        // 이번달 등록금액은 판매가가 아니라 실제로 받은(결제된) 금액으로 계산한다 — 미수금이 있으면 그만큼은
        // 아직 들어온 돈이 아니므로 달성/부족액 계산에서 빠지고, 화면에는 미수금으로 따로 표시한다.
        // 지난 달 판매 건의 잔금을 이번 달에 받았으면 그 금액도 이번 달 등록금액에 들어간다(받은 날 기준).
        const actual = forecastMonthByCustomer[c.id]?.actual || 0;
        const unpaid = forecastMonthByCustomer[c.id]?.unpaid || 0;
        const transferActual = forecastMonthByCustomer[c.id]?.transfer || 0;
        const expectedSessions = f ? f.expectedSessions : null;
        const expectedAmount = f ? Number(f.expectedAmount || 0) : 0;
        const gap = Math.max(0, expectedAmount - actual);
        const status: ForecastStatus = f ? f.status : "pending";
        const isClosed = status === "missed" || status === "postponed"; // 실패/연기는 "달성"으로 치지 않는다
        const { timeSlotLabel, weeklyAvgLabel, recentVisits } = computeAttendanceStats(doneReservationsByCustomer[c.id]);
        return {
          forecastId: f ? f.id : null, customerId: c.id, customerName: c.name, customerPhone: c.phone,
          totalSummary, remainSummary, remainDetail, ticketCount, activeTicketCount, totalRemain, timeSlotLabel, weeklyAvgLabel, recentVisits,
          expectedSessions, expectedAmount, note: f ? f.note : "",
          actual, unpaid, transferActual, gap, achieved: !isClosed && expectedAmount > 0 && actual >= expectedAmount,
          status, carriedFrom: carriedFromLabel(f),
        };
      })
      .sort((a, b) => (a.totalRemain ?? 9999) - (b.totalRemain ?? 9999));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- isDormantNow는 autoDormantIds만 읽는다
  }, [customers, products, renewalForecasts, forecastMonth, doneReservationsByCustomer, autoDormantIds, forecastMonthByCustomer]);

  const filteredForecastRows = useMemo(() => {
    if (!forecastQuery.trim()) return forecastRows;
    return forecastRows.filter((r) => r.customerName.includes(forecastQuery) || (r.customerPhone || "").includes(forecastQuery));
  }, [forecastRows, forecastQuery]);

  // 아직 고객으로 등록되지 않은 신규 예정 고객 (customer_id 없이 이름만 직접 입력된 행)
  const prospectRows = useMemo(() => {
    return renewalForecasts
      .filter((f) => !f.customerId && f.targetMonth === forecastMonth)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }, [renewalForecasts, forecastMonth]);

  const forecastStats = useMemo(() => {
    // 연기(postponed)는 결론이 안 난 채 다음달로 넘어간 것이라 이번달 계획/예상금액/부족액/달성률에서 뺀다.
    // 실패(missed)는 계획했던 건 맞으므로 계획 건수·예상금액·부족액에 그대로 남고(달성률이 그만큼 내려감)
    // 달성 건수에만 들어가지 않는다(forecastRows의 achieved가 이미 false).
    const planned = forecastRows.filter((f) => f.expectedAmount > 0 && f.status !== "postponed");
    const totalActual = forecastRows.reduce((s, f) => s + f.actual, 0);
    const totalUnpaid = forecastRows.reduce((s, f) => s + f.unpaid, 0);
    const existingExpected = planned.reduce((s, f) => s + f.expectedAmount, 0);
    const existingGap = planned.reduce((s, f) => s + f.gap, 0);
    const achievedCount = planned.filter((f) => f.achieved).length;
    const plannedProspects = prospectRows.filter((f) => Number(f.expectedAmount || 0) > 0 && f.status !== "postponed");
    const prospectExpected = plannedProspects.reduce((s, f) => s + Number(f.expectedAmount || 0), 0);
    const failedCount = forecastRows.filter((f) => f.status === "missed").length + prospectRows.filter((f) => f.status === "missed").length;
    const postponedCount = forecastRows.filter((f) => f.status === "postponed").length + prospectRows.filter((f) => f.status === "postponed").length;
    return {
      plannedCount: planned.length + plannedProspects.length,
      achievedCount, failedCount, postponedCount,
      totalExpected: existingExpected + prospectExpected,
      totalActual, totalUnpaid,
      totalGap: existingGap + prospectExpected,
    };
  }, [forecastRows, prospectRows]);

  const shiftForecastMonth = (delta: number) => {
    const y = Number(forecastMonth.slice(0, 4)), m = Number(forecastMonth.slice(5, 7));
    const { y: ny, m: nm } = shiftMonthYM(y, m, delta);
    setForecastMonth(monthKey(ny, nm));
  };

  // ---- 회계관리 ----
  const acctRange = useMemo(() => {
    if (acctPeriod === "day") return { start: acctDate, end: acctDate };
    if (acctPeriod === "week") { const s = mondayOf(acctDate); return { start: s, end: addDays(s, 6) }; }
    const y = Number(acctDate.slice(0, 4)), m = Number(acctDate.slice(5, 7));
    return { start: firstOfMonth(y, m), end: lastOfMonth(y, m) };
  }, [acctPeriod, acctDate]);

  const acctLabel = useMemo(() => {
    if (acctPeriod === "day") return `${koDate(acctDate)} (${weekdayFull[new Date(acctDate).getDay()]})`;
    if (acctPeriod === "week") return `${koDate(acctRange.start)} - ${koDate(acctRange.end)}`;
    return `${acctDate.slice(0, 4)}년 ${Number(acctDate.slice(5, 7))}월`;
  }, [acctPeriod, acctDate, acctRange]);

  // 회계관리 숫자는 전부 lib/accounting의 공용 함수로 계산한다 — 일일/주간/월간이 같은 함수를 써서
  // 같은 기간이면 같은 숫자가 나오고, 통계분석·매출 계획과도 같은 기준(결제일 + 실제 결제금액)이다.
  // 요약 카드는 기간 전체 기준이고, 아래 필터(구분/결제수단/검색/미수금만)는 리스트에만 적용된다.
  const transferProductIds = useMemo(() => new Set(passTransfers.map((t) => t.recipientProductId)), [passTransfers]);

  // ---- 고객 상세 > 판매내역 "이용 패턴·재등록 제안"(대표 전용, 조회·계산만) ----
  // 레슨 금액은 세션 매출과 같은 allReservations.unitPrice를 그대로 쓴다. 비교 집단은 이미 불러온 예약으로 화면 안에서 한 번 계산하고,
  // 같은 데이터·같은 회원이면 다시 계산하지 않는다(useMemo). 레슨·이용권이 바뀌면 자동으로 새로 계산 → 오래된 숫자가 남지 않는다.
  const ptLessons = useMemo(() => allReservations.filter((r) => r.type !== "misc" && r.customerId)
    .map((r) => ({ customerId: r.customerId as string, productId: r.productId, date: r.date, status: r.status, unitPrice: r.unitPrice })), [allReservations]);
  // 회원별 요약은 데이터가 바뀔 때만 한 번에 계산(비교 집단용). 판매내역 탭을 열 때마다 다시 하지 않는다.
  const usageSummaries = useMemo(() => {
    if (isDelegate) return null;
    const t = today();
    const tOut: Record<string, number> = {};
    passTransfers.forEach((x) => { tOut[x.sourceProductId] = (tOut[x.sourceProductId] || 0) + (Number(x.sessionsTransferred) || 0); });
    const lessonsBy = new Map<string, typeof ptLessons>();
    ptLessons.forEach((l) => { const arr = lessonsBy.get(l.customerId); if (arr) arr.push(l); else lessonsBy.set(l.customerId, [l]); });
    const productsBy = new Map<string, Product[]>();
    products.forEach((p) => { const arr = productsBy.get(p.customerId); if (arr) arr.push(p); else productsBy.set(p.customerId, [p]); });
    const ids = new Set<string>([...lessonsBy.keys(), ...productsBy.keys()]);
    const map = new Map<string, ReturnType<typeof summarizeMember>>();
    ids.forEach((cid) => {
      const ps = productsBy.get(cid) || [];
      map.set(cid, summarizeMember({ lessons: lessonsBy.get(cid) || [], products: ps, collected, today: t, hasRemaining: ps.some((p) => !isDepleted(p)), transferredOut: tOut }));
    });
    return { map, tOut, today: t };
  }, [isDelegate, ptLessons, products, collected, passTransfers]);
  const usagePattern = useMemo(() => {
    if (!usageSummaries || !customerDetailId || customerDetailTab !== "sales") return null;
    const cid = customerDetailId;
    const cProducts = products.filter((p) => p.customerId === cid);
    const lessons = ptLessons.filter((l) => l.customerId === cid);
    const summary = usageSummaries.map.get(cid) ?? summarizeMember({ lessons, products: cProducts, collected, today: usageSummaries.today, hasRemaining: false });
    const cohort = cohortStats([...usageSummaries.map].filter(([id]) => id !== cid).map(([, v]) => v));
    return {
      summary, cohort, pace: paceLine(summary, cohort), forecasts: forecasts(summary), bars: monthlyBars(lessons, usageSummaries.today),
      passes: passRows({ products: cProducts, lessons, collected, transferIds: transferProductIds, transferredOut: usageSummaries.tOut }),
    };
  }, [usageSummaries, customerDetailId, customerDetailTab, products, ptLessons, collected, transferProductIds]);
  const acctPeriodRows = useMemo(
    () => buildPaymentRows(products, [...customers, ...archivedCustomers], acctRange, transferProductIds, firstPurchaseAt, collections),
    [products, customers, archivedCustomers, acctRange, transferProductIds, firstPurchaseAt, collections],
  );
  const acctStats = useMemo(() => summarizePayments(acctPeriodRows), [acctPeriodRows]);
  // 휴대폰 매출 리포트용: 아무 기간의 결제 줄 — 위 acctPeriodRows와 같은 함수·같은 재료(계산 동일)
  const reportRowsFor = useMemo(
    () => (range: DateRange) => buildPaymentRows(products, [...customers, ...archivedCustomers], range, transferProductIds, firstPurchaseAt, collections),
    [products, customers, archivedCustomers, transferProductIds, firstPurchaseAt, collections],
  );
  // 휴대폰 통계 리포트용 레슨(세션) 매출 — 완료 레슨 단가 합계(통계분석·페이롤과 같은 규칙)
  const reportSessionFor = useMemo(() => (range: DateRange) => sessionTotals(allReservations, range), [allReservations]);
  const acctDaily = useMemo(() => (acctPeriod === "week" ? dailyTotals(acctPeriodRows, acctRange.start, 7) : []), [acctPeriod, acctPeriodRows, acctRange]);
  const acctRows = useMemo(() => {
    let rows = acctPeriodRows;
    if (acctKindFilter === "new" || acctKindFilter === "renew") rows = rows.filter((r) => r.kind === acctKindFilter);
    if (acctKindFilter === "transfer") rows = rows.filter((r) => r.isTransfer);
    if (acctKindFilter === "collection") rows = rows.filter((r) => r.kind === "collection");
    if (acctMethodFilter !== "all") rows = rows.filter((r) => r.paymentMethod === acctMethodFilter);
    if (acctUnpaidOnly) rows = rows.filter((r) => r.unpaid > 0);
    if (acctQuery.trim()) rows = rows.filter((r) => r.customerName.includes(acctQuery) || r.phone.includes(acctQuery));
    return rows;
  }, [acctPeriodRows, acctKindFilter, acctMethodFilter, acctUnpaidOnly, acctQuery]);
  const acctPageCount = Math.max(1, Math.ceil(acctRows.length / acctPageSize));
  const acctPageSafe = Math.min(acctPage, acctPageCount - 1);
  const acctPageRows = acctRows.slice(acctPageSafe * acctPageSize, (acctPageSafe + 1) * acctPageSize);
  const paymentLogsByProduct = useMemo(() => {
    const map: Record<string, PaymentEditLog[]> = {};
    // 잔금(미수금 결제) 수정 이력은 그 잔금 줄에, 나머지는 판매 줄에 붙인다(PaymentRow.rowKey와 같은 키).
    (paymentLogs || []).forEach((l) => { const key = l.collectionId || l.productId; if (key) (map[key] = map[key] || []).push(l); });
    return map;
  }, [paymentLogs]);

  // 수정 이력/서명 목록은 회계관리를 처음 열 때 한 번 불러온다(실패해도 화면은 보기 전용으로 동작).
  const acctExtrasLoaded = useRef(false);
  // 판매내역의 결제 이력에도 "수정됨" 표시를 하므로, 고객 상세의 판매내역 탭을 처음 열 때도 불러온다.
  useEffect(() => {
    if ((view !== "accounting" && !(customerDetailId && customerDetailTab === "sales")) || isDelegate || acctExtrasLoaded.current) return;
    acctExtrasLoaded.current = true;
    db.listPaymentEditLogs().then(setPaymentLogs).catch(() => setPaymentLogs(null));
    db.listSignedProductIds().then((ids) => setSignedProductIds(new Set(ids))).catch(() => {});
  }, [view, customerDetailId, customerDetailTab, isDelegate]);

  const openPayEdit = (row: PaymentRow) => {
    if (paymentLogs === null) return;
    setPayEdit({ row, paid: row.paid, date: row.paidDate, method: row.paymentMethod, reason: "", confirming: false });
  };
  // 확인 단계에 보여줄 "전 → 후" 목록과 안내 문구
  const payEditDiff = useMemo(() => {
    if (!payEdit) return null;
    const { row } = payEdit;
    const lines: string[] = [];
    if (payEdit.paid !== row.paid) lines.push(`결제금액 ${row.paid.toLocaleString()}원 → ${payEdit.paid.toLocaleString()}원`);
    if (payEdit.date !== row.paidDate) lines.push(`결제일 ${koDate(row.paidDate)} → ${koDate(payEdit.date)}`);
    if (payEdit.method !== row.paymentMethod) lines.push(`결제수단 ${paymentMethodLabel[row.paymentMethod]} → ${paymentMethodLabel[payEdit.method]}`);
    const monthMove = payEdit.date.slice(0, 7) !== row.paidDate.slice(0, 7)
      ? `이 건은 ${Number(row.paidDate.slice(5, 7))}월 매출에서 ${Number(payEdit.date.slice(5, 7))}월 매출로 이동합니다${payEdit.date.slice(0, 4) !== row.paidDate.slice(0, 4) ? ` (${row.paidDate.slice(0, 4)}년 → ${payEdit.date.slice(0, 4)}년)` : ""}`
      : null;
    const signedWarn = payEdit.paid !== row.paid && signedProductIds.has(row.id);
    // 결제일이 그 고객의 다른 이용권 결제일을 넘어가면 차감 순서(먼저 산 이용권부터)와 신규/재등록 구분이 바뀔 수 있다.
    const lo = payEdit.date < row.paidDate ? payEdit.date : row.paidDate;
    const hi = payEdit.date < row.paidDate ? row.paidDate : payEdit.date;
    const orderWarn = payEdit.date !== row.paidDate && products.some((p) => {
      if (p.id === row.id || p.customerId !== row.customerId || !p.createdAt) return false;
      const d = toLocalDateStr(new Date(p.createdAt));
      return d >= lo && d <= hi;
    });
    return { lines, monthMove, signedWarn, orderWarn };
  }, [payEdit, signedProductIds, products]);
  const payEditCollected = payEdit ? collected[payEdit.row.id] || 0 : 0;
  const payEditMax = payEdit ? Math.max(0, Number(payEdit.row.price || 0) - payEditCollected) : 0;
  const savePayEdit = async () => {
    if (!payEdit || payEditSaving) return;
    setPayEditSaving(true);
    try {
      const { product, log } = await db.editProductPayment(payEdit.row.id, payEdit.paid, payEdit.date, payEdit.method, payEdit.reason);
      setProducts((prev) => prev.map((x) => (x.id === product.id ? product : x)));
      setPaymentLogs((prev) => [log, ...(prev || [])]);
      setPayEdit(null);
      flash("결제 내역 수정됨 · 수정 이력이 남았어요");
    } catch (e) {
      flash(`수정 실패: ${e instanceof Error ? e.message : "다시 시도해주세요"}`, 4000);
    } finally {
      setPayEditSaving(false);
    }
  };

  const shiftAcctDate = (delta: number) => {
    if (acctPeriod === "day") setAcctDate(addDays(acctDate, delta));
    else if (acctPeriod === "week") setAcctDate(addDays(acctDate, delta * 7));
    else {
      const y = Number(acctDate.slice(0, 4)), m = Number(acctDate.slice(5, 7));
      const { y: ny, m: nm } = shiftMonthYM(y, m, delta);
      setAcctDate(firstOfMonth(ny, nm));
    }
  };

  return (
    <div className={`ptm-root${view === "schedule" && isMobileSchedule ? " ptm-msched" : ""}`}>
      <MobileSheetBehavior />
      {!loaded && !splashTimedOut && <DawnSplash />}
      {newVersion && (
        <div className="ptm-update-bar" role="status">
          <span>새 버전이 나왔어요. 새로고침해야 판매 저장이 돼요</span>
          <button type="button" onClick={() => window.location.reload()}>새로고침</button>
        </div>
      )}
      <div className="ptm-eyebrow">던휘트니스 삼성점</div>
      <div className="ptm-title-row">
        <h1 className="ptm-title">회원 관리</h1>
        {loaded && (
          <button
            type="button"
            className={`ptm-sync-btn${syncState.error ? " bad" : ""}${syncState.busy ? " busy" : ""}`}
            onClick={() => runSync("full", true)}
            disabled={syncState.busy}
            title={syncState.error ? "연결이 불안정해요. 눌러서 다시 불러오기" : "F5 없이 최신 데이터 다시 불러오기"}
          >
            ↻ {syncState.error ? "재시도" : syncState.at ? syncTimeLabel(syncState.at) : "새로고침"}
          </button>
        )}
      </div>

      {loadError && (
        <div className="ptm-load-error">
          <span>데이터를 불러오지 못했어요. 저장된 데이터는 그대로 있으니 새로고침해주세요.</span>
          <button className="ptm-res-btn" onClick={() => window.location.reload()}>새로고침</button>
        </div>
      )}

      {isDelegate && delegateInfo && (
        <div className="ptm-delegate-band">
          대리 레슨 중{delegateInfo.name ? ` · ${delegateInfo.name}` : ""} · 지정 고객 {delegateInfo.customerCount}명
          {delegateInfo.active ? (delegateInfo.endsOn ? ` · ${koDate(delegateInfo.endsOn)}까지` : " · 세션을 다 쓸 때까지") : " · 지금은 대리 기간이 아니에요"}
        </div>
      )}
      {isDelegate ? (
        <div className="ptm-tabs ptm-mainnav">
          <button className="ptm-tab active"><CalendarDays size={15} /> 스케줄</button>
        </div>
      ) : (
      <div className="ptm-tabs ptm-mainnav">
        <button className={`ptm-tab ${view === "schedule" ? "active" : ""}`} onClick={() => setView("schedule")}><CalendarDays size={15} /> 스케줄</button>
        <button className={`ptm-tab ${view === "members" ? "active" : ""}`} onClick={() => setView("members")}><Users size={15} /> 고객관리</button>
        <button className={`ptm-tab ${view === "forecast" ? "active" : ""}`} onClick={() => setView("forecast")}><Target size={15} /> 매출 계획</button>
        <button className={`ptm-tab ${view === "catalog" ? "active" : ""}`} onClick={() => setView("catalog")}><Tag size={15} /> 이용권 관리</button>
        <button className={`ptm-tab ${view === "accounting" ? "active" : ""}`} onClick={() => setView("accounting")}><Receipt size={15} /> 회계관리</button>
        <button className={`ptm-tab ${view === "stats" ? "active" : ""}`} onClick={() => setView("stats")}><TrendingUp size={15} /> 통계분석</button>
        <button className={`ptm-tab ${view === "payroll" ? "active" : ""}`} onClick={() => setView("payroll")}><Wallet size={15} /> 페이롤</button>
        <button className={`ptm-tab ${view === "delegation" ? "active" : ""}`} onClick={() => setView("delegation")}><UserCog size={15} /> 대리 레슨</button>
        <button className={`ptm-tab ${view === "sale" ? "active" : ""}`} onClick={() => setView("sale")}><ShoppingBag size={15} /> 상품판매</button>
      </div>
      )}
      {/* 휴대폰 전용: 화면 아래 떠 있는 탭 바(자주 쓰는 4개 + 더보기). PC에서는 CSS로 숨김 */}
      {!isDelegate && (() => {
        const moreViews = ["forecast", "catalog", "stats", "payroll", "delegation"];
        const go = (v: string) => { setView(v); setMoreOpen(false); };
        return (
          <>
            <nav className="ptm-ftab" aria-label="메뉴">
              <button type="button" className={view === "schedule" ? "on" : ""} onClick={() => go("schedule")}><CalendarDays size={21} /><span>스케줄</span></button>
              <button type="button" className={view === "members" ? "on" : ""} onClick={() => go("members")}><Users size={21} /><span>고객</span></button>
              <button type="button" className={view === "sale" ? "on" : ""} onClick={() => go("sale")}><ShoppingBag size={21} /><span>판매</span></button>
              <button type="button" className={view === "accounting" ? "on" : ""} onClick={() => go("accounting")}><Receipt size={21} /><span>회계</span></button>
              <button type="button" className={moreViews.includes(view) || moreOpen ? "on" : ""} onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen}><Ellipsis size={21} /><span>더보기</span></button>
            </nav>
            {moreOpen && (
              <div className="ptm-ftab-more-back" onClick={() => setMoreOpen(false)}>
                <div className="ptm-ftab-more" onClick={(e) => e.stopPropagation()}>
                  <button type="button" className={view === "forecast" ? "on" : ""} onClick={() => go("forecast")}><Target size={18} /> 매출 계획</button>
                  <button type="button" className={view === "catalog" ? "on" : ""} onClick={() => go("catalog")}><Tag size={18} /> 이용권 관리</button>
                  <button type="button" className={view === "stats" ? "on" : ""} onClick={() => go("stats")}><TrendingUp size={18} /> 통계분석</button>
                  <button type="button" className={view === "payroll" ? "on" : ""} onClick={() => go("payroll")}><Wallet size={18} /> 페이롤</button>
                  <button type="button" className={view === "delegation" ? "on" : ""} onClick={() => go("delegation")}><UserCog size={18} /> 대리 레슨</button>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* 스케줄 보기: 전체 / 강사별(관리자 화면, 대리 트레이너가 있을 때만) */}
      {view === "schedule" && !isDelegate && trainerOpts.length > 1 && (
        <div className="ptm-trainer-filter">
          <button className={`ptm-tf-chip ${scheduleTrainer === "all" ? "active" : ""}`} onClick={() => setScheduleTrainer("all")}>전체</button>
          {trainerOpts.map((o) => (
            <button key={o.key} className={`ptm-tf-chip ${scheduleTrainer === o.key ? "active" : ""}`} onClick={() => setScheduleTrainer(o.key)}>
              <i className={`ptm-tdot ${o.colorIdx === null ? "owner" : `t${o.colorIdx}`}`} />{o.name}
            </button>
          ))}
        </div>
      )}

      {/* 스케줄 명령 입력창: 대표 화면에서만(대리 트레이너·회원 화면에는 없음). 실행은 기존 옮기기·취소 함수 그대로 */}
      {view === "schedule" && !isDelegate && loaded && (
        <ScheduleCommandBox
          reservations={reservations}
          customers={customers}
          onMove={(id, date, time) => moveReservation(id, date, time, { skipTrainerCheck: true })}
          onCancel={(id) => setReservationStatus(id, "cancelled")}
        />
      )}

      {view === "schedule" && isMobileSchedule && (
        <MobileMonthSchedule
          items={mobileScheduleItems}
          holidays={holidays}
          todayStr={today()}
          onMonthChange={(ym) => { viewedMonthRef.current = ym; loadMonthHolidays(ym); }}
          onSelect={(id, x, y) => { if (!isBusyId(id)) openReservationMenu(id, x, y); }}
          onAdd={(date, time) => { resetQuickAddState(); setQuickForm((f) => ({ ...f, date, ...(time ? { time } : {}) })); setShowQuickAdd(true); }}
        />
      )}

      {view === "schedule" && !isMobileSchedule && (
        <>
          <div className="ptm-week-toolbar">
            <div className="ptm-week-nav">
              <button className="ptm-nav-btn" onClick={() => setWeekStart(addDays(weekStart, -7))}><ChevronLeft size={16} /></button>
              <button className="ptm-nav-today" onClick={() => setWeekStart(mondayOf(today()))}>오늘</button>
              <button className="ptm-nav-btn" onClick={() => setWeekStart(addDays(weekStart, 7))}><ChevronRight size={16} /></button>
              <span className="ptm-week-range">{koDate(weekDates[0])} - {koDate(weekDates[6])}</span>
            </div>
            <div className="ptm-week-summary">
              <span>예약 <b>{weekStats.total}</b></span>
              <span>출석 <b>{weekStats.done}</b></span>
              <span>결석 <b>{weekStats.noshow}</b></span>
              <span>취소 <b>{weekStats.cancelled}</b></span>
            </div>
            <button className="ptm-quick-add" onClick={() => { resetQuickAddState(); setShowQuickAdd(true); }}><Plus size={16} /> 새 예약</button>
          </div>

          <div className="ptm-week-grid-wrap">
            <div style={{ width: "100%" }}>
              <div className="ptm-week-headrow">
                <div className="ptm-week-headtime" />
                {weekDates.map((d, i) => (
                  <div
                    key={d}
                    className={`ptm-week-headcell ${d === today() ? "today" : ""} ${isOffDay(d) ? "offday" : ""}`}
                    title={holidays[d] ? holidays[d].join(", ") : undefined}
                  >
                    <span className="ptm-week-headlabel">{dayLabels[i]} {koDate(d)}</span>
                  </div>
                ))}
              </div>
              <div className="ptm-week-body" style={{ height: (HOUR_END - HOUR_START) * HOUR_PX }}>
                <div className="ptm-week-timecol" style={{ height: (HOUR_END - HOUR_START) * HOUR_PX }}>
                  {Array.from({ length: HOUR_END - HOUR_START + 1 }, (_, i) => HOUR_START + i).map((h) => (
                    <div key={h} className="ptm-hour-label" style={{ top: (h - HOUR_START) * HOUR_PX }}>{h}시</div>
                  ))}
                </div>
                {weekDates.map((d) => {
                  const dayRes = layoutDayReservations(scheduleReservations.filter((r) => r.date === d));
                  return (
                    <div
                      key={d}
                      className={`ptm-week-daycol ptm-day-bg ${isOffDay(d) ? "offday" : ""} ${dragOverDate === d ? "drag-over" : ""}`}
                      style={{ height: (HOUR_END - HOUR_START) * HOUR_PX }}
                      onClick={(e) => handleGridClick(e, d)}
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const t = pxToTime(e.clientY - rect.top);
                        setGridHover({ x: e.clientX, y: e.clientY, date: d, time: t });
                      }}
                      onMouseLeave={() => setGridHover(null)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverDate !== d) setDragOverDate(d);
                        const rect = e.currentTarget.getBoundingClientRect();
                        const t = pxToTime(e.clientY - rect.top);
                        setGridHover({ x: e.clientX, y: e.clientY, date: d, time: t });
                      }}
                      onDragLeave={() => setDragOverDate((cur) => (cur === d ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverDate(null);
                        setGridHover(null);
                        if (!dragResId) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const newTime = pxToTime(e.clientY - rect.top);
                        moveReservation(dragResId, d, newTime);
                        setDragResId(null);
                      }}
                    >
                      {gridHover && gridHover.date === d && !hoverInfo && (
                        <div className="ptm-slot-preview" style={{ top: timeTopPx(gridHover.time), height: durHeightPx(50) }} />
                      )}
                      {d === today() && nowClock.getHours() >= HOUR_START && nowClock.getHours() < HOUR_END && (
                        <div className="ptm-now-line" style={{ top: timeTopPx(`${String(nowClock.getHours()).padStart(2, "0")}:${String(nowClock.getMinutes()).padStart(2, "0")}`) }} />
                      )}
                      {dayRes.map((r) => {
                        const widthPct = 100 / (r.columnCount ?? 1);
                        const leftPct = (r.col ?? 0) * widthPct;
                        // 신규 고객(아직 이용권을 산 적 없는 고객) 레슨 — 모바일 시간표와 같은 기준(productUtils.isNewCustomer)
                        const isNewLesson = r.type === "pt" && !!r.customerId && newCustomerIds.has(r.customerId);
                        const lessonDelegate = delegateNameFor(r);
                        const lessonColor = lessonDelegate ? trainerColorFor(r) : null;
                        return (
                          <div key={r.id} className={`ptm-block ${r.status} ${r.type === "misc" ? "misc" : ""} ${dragResId === r.id ? "dragging" : ""}${isNewLesson ? " new-customer" : ""}${isBusyId(r.id) ? " busy" : ""}${lessonDelegate ? ` delegated${lessonColor ? ` t${lessonColor}` : ""}` : ""}${(r.duration || 50) < 40 ? " short" : ""}`}
                            style={{
                              top: timeTopPx(r.time), height: durHeightPx(r.duration || 50),
                              left: `calc(${leftPct}% + 2px)`, width: `calc(${widthPct}% - 4px)`,
                            }}
                            draggable={r.status !== "cancelled" && !isBusyId(r.id)}
                            onDragStart={(e) => { e.stopPropagation(); setHoverInfo(null); setCtxMenu(null); setGridHover(null); setDragResId(r.id); }}
                            onDragEnd={() => { setDragResId(null); setDragOverDate(null); setGridHover(null); }}
                            onClick={(e) => { e.stopPropagation(); setHoverInfo(null); if (!isBusyId(r.id)) setCtxMenu({ x: e.clientX, y: e.clientY, reservation: r }); }}
                            onMouseMove={(e) => e.stopPropagation()}
                            {...(hasHoverPointer && !isBusyId(r.id) ? {
                              onMouseEnter: (e) => { setGridHover(null); showHoverInfo(r, e.clientX, e.clientY); },
                              onMouseLeave: scheduleHideHoverInfo,
                            } : {})}>
                            {sessionLabelOf(r.id) && (
                              <span className="ptm-block-badge">{sessionLabelOf(r.id, (r.duration || 50) < 40 || (r.columnCount ?? 1) > 1)}</span>
                            )}
                            <div className="ptm-block-time">{r.time}-{minToTime(timeToMin(r.time) + (r.duration || 50))}</div>
                            <div className="ptm-block-name">{isNewLesson && <span className="ptm-block-new">NEW</span>}{r.customerName}</div>
                            <div className="ptm-block-sub">{r.productName}{lessonDelegate ? ` · 대리 ${lessonDelegate}` : ""}</div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {view === "members" && (
        <>
          <div className="ptm-stats">
            <div className="ptm-stat"><div className="ptm-stat-num">{stats.total}</div><div className="ptm-stat-label">전체 고객</div></div>
            <div
              className={`ptm-stat clickable ${stats.lowSessions > 0 ? "warn" : ""} ${quickFilter === "urgent" ? "active" : ""}`}
              title="잔여 3회 이하(횟수제) 또는 종료 10일 이내(기간제) 이용권을 가진 고객"
              onClick={() => setQuickFilter(quickFilter === "urgent" ? null : "urgent")}
            >
              <div className="ptm-stat-num">{stats.lowSessions}</div><div className="ptm-stat-label">임박 상품</div>
            </div>
            <div
              className={`ptm-stat clickable ${stats.unpaid > 0 ? "bad" : ""} ${quickFilter === "unpaid" ? "active" : ""}`}
              title="이용권 대금을 다 못 받은 고객 — 고객을 누르면 판매내역이 열리고, 거기서 미수금 결제를 받을 수 있어요"
              onClick={() => setQuickFilter(quickFilter === "unpaid" ? null : "unpaid")}
            >
              <div className="ptm-stat-num">{stats.unpaid}</div><div className="ptm-stat-label">미수금</div>
            </div>
            <div
              className="ptm-stat clickable"
              title={`오늘 총 ${stats.todayTotal}건 중 ${stats.todayCount}건 예정(아직 완료/노쇼 처리 전) — 클릭하면 스케줄 화면으로 이동해요`}
              onClick={() => { setWeekStart(mondayOf(today())); setView("schedule"); }}
            >
              <div className="ptm-stat-num">{stats.todayTotal}/{stats.todayCount}</div><div className="ptm-stat-label">오늘 예약 (총/예정)</div>
            </div>
            <div className={`ptm-stat clickable ${quickFilter === "dormant" ? "active" : ""}`} title="트레이너가 직접 휴면으로 표시한 고객" onClick={() => setQuickFilter(quickFilter === "dormant" ? null : "dormant")}>
              <div className="ptm-stat-num">{stats.dormant}</div><div className="ptm-stat-label">휴면 고객</div>
            </div>
          </div>
          <div className="ptm-quickfilter-row">
            <button className={`ptm-quickfilter-btn ${quickFilter === "remain5" ? "active" : ""}`} onClick={() => setQuickFilter(quickFilter === "remain5" ? null : "remain5")}>#잔여 5회 미만</button>
            <button className={`ptm-quickfilter-btn ${quickFilter === "remain10" ? "active" : ""}`} onClick={() => setQuickFilter(quickFilter === "remain10" ? null : "remain10")}>#잔여 10회 미만</button>
            <button className={`ptm-quickfilter-btn ${quickFilter === "inactive10" ? "active" : ""}`} onClick={() => setQuickFilter(quickFilter === "inactive10" ? null : "inactive10")}>#미방문 10일 이상</button>
            <button className={`ptm-quickfilter-btn ${quickFilter === "inactive20" ? "active" : ""}`} onClick={() => setQuickFilter(quickFilter === "inactive20" ? null : "inactive20")}>#미방문 20일 이상</button>
            {archivedCustomers.length > 0 && (
              <button className={`ptm-quickfilter-btn ${quickFilter === "archived" ? "active" : ""}`} onClick={() => setQuickFilter(quickFilter === "archived" ? null : "archived")}>#보관된 고객 {archivedCustomers.length}명</button>
            )}
            {quickFilter && <button className="ptm-quickfilter-clear" onClick={() => setQuickFilter(null)}>필터 해제</button>}
            {!isDelegate && <button className="ptm-quickfilter-btn ptm-cl-open" onClick={() => setShowCancelLogs(true)}>취소 내역 보기</button>}
          </div>
          <div className="ptm-toolbar">
            <div className="ptm-search">
              <Search size={15} color="#8a94a6" />
              <input placeholder="이름 또는 전화번호 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <select className="ptm-sort" value={sortMode} onChange={(e) => setSortMode(e.target.value)}>
              <option value="urgent">임박순</option><option value="name">이름순</option><option value="recent">최근등록순</option><option value="chosung">가나다순</option>
            </select>
            <button className="ptm-add" onClick={openNewCustomer}><Plus size={16} /> 고객 등록</button>
            <button className="ptm-add ghost" onClick={() => { setBulkText(""); setShowBulkImport(true); }}><Users size={16} /> 일괄 등록</button>
          </div>

          {quickFilter === "archived" ? (
            <div className="ptm-list">
              <div className="ptm-no-product-msg" style={{ margin: 0 }}>보관된 고객이에요. 기록은 모두 그대로 있고, 복원하면 다시 고객 목록에 나타나요.</div>
              {archivedCustomers.filter((c) => c.name.includes(query) || (c.phone || "").includes(query)).map((c) => (
                <div className="ptm-card" key={c.id} style={{ opacity: 0.75 }}>
                  <div className="ptm-card-top">
                    <div>
                      <div className="ptm-name-row"><span className="ptm-name">{c.name}</span><span className="ptm-badge dormant">보관됨</span></div>
                      {c.phone && <div className="ptm-phone"><Phone size={11} /> {c.phone}</div>}
                    </div>
                    <div className="ptm-actions">
                      <button className="ptm-res-btn" onClick={() => setCustomerArchived(c, false)}><ArchiveRestore size={13} /> 복원</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : !loaded ? (
            <div className="ptm-empty">불러오는 중...</div>
          ) : filteredCustomers.length === 0 ? (
            <div className="ptm-empty">
              <div className="ptm-empty-title">{customers.length === 0 ? "등록된 고객이 없어요" : "검색 결과가 없어요"}</div>
              {customers.length === 0 && <div>고객 등록 버튼으로 첫 고객을 추가해보세요</div>}
            </div>
          ) : (
            <div className="ptm-list">
              {chosungGroups
                ? chosungGroups.map((g) => (
                    <div key={g.key} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div className="ptm-chosung-header">{g.key}</div>
                      {g.items.map((c) => renderCustomerCard(c))}
                    </div>
                  ))
                : filteredCustomers.map((c) => renderCustomerCard(c))}
            </div>
          )}
        </>
      )}

      {view === "catalog" && (
        <>
          <div className="ptm-week-toolbar">
            <div className="ptm-week-range">이용권 목록</div>
            <button className="ptm-quick-add" onClick={openNewCatalog}><Plus size={16} /> 이용권 만들기</button>
          </div>

          <div className="ptm-tabs" style={{ marginBottom: 14 }}>
            <button className={`ptm-tab ${catalogCategoryTab === "all" ? "active" : ""}`} onClick={() => setCatalogCategoryTab("all")}>전체</button>
            {CATALOG_CATEGORIES.map((cat) => (
              <button key={cat} className={`ptm-tab ${catalogCategoryTab === cat ? "active" : ""}`} onClick={() => setCatalogCategoryTab(cat)}>{CATEGORY_LABELS[cat]}</button>
            ))}
          </div>

          {catalog.length === 0 ? (
            <div className="ptm-empty">
              <div className="ptm-empty-title">등록된 이용권이 없어요</div>
              <div>자주 판매하는 PT 커리큘럼을 미리 등록해두면 고객 상품 등록할 때 바로 불러올 수 있어요</div>
            </div>
          ) : catalogCategoryTab === "all" ? (
            // "전체" 탭에서는 카테고리별로 섹션을 나눠서 보여줘, 데일리PT/프리미엄/회원권/사물함이
            // 한 목록에 뒤섞이지 않고 한눈에 구분되도록 한다.
            <div className="ptm-list">
              {CATALOG_CATEGORIES.map((cat) => {
                const items = [...catalog]
                  .filter((item) => item.category === cat)
                  .sort((a, b) => a.sessions - b.sessions || a.months - b.months);
                if (items.length === 0) return null;
                return (
                  <div key={cat} className="ptm-catalog-group">
                    <div className="ptm-detail-section-title">{CATEGORY_LABELS[cat]}</div>
                    {items.map((item) => (
                      <div className="ptm-card" key={item.id}>
                        <div className="ptm-card-top" style={{ cursor: "default" }}>
                          <div>
                            <div className="ptm-name-row"><span className="ptm-name">{item.name}</span></div>
                            <div className="ptm-prod-count">{formatCatalogSummary(item)}</div>
                          </div>
                          <div className="ptm-actions">
                            <button className="ptm-icon-btn" onClick={() => openEditCatalog(item)}><Pencil size={14} /></button>
                            <button className="ptm-icon-btn" onClick={() => removeCatalogItem(item.id)}><Trash2 size={14} /></button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ptm-list">
              {[...catalog]
                .filter((item) => item.category === catalogCategoryTab)
                .sort((a, b) => a.sessions - b.sessions || a.months - b.months)
                .map((item) => (
                <div className="ptm-card" key={item.id}>
                  <div className="ptm-card-top" style={{ cursor: "default" }}>
                    <div>
                      <div className="ptm-name-row"><span className="ptm-name">{item.name}</span><span className="ptm-badge">{CATEGORY_LABELS[item.category] || CATEGORY_LABELS.daily_pt}</span></div>
                      <div className="ptm-prod-count">{formatCatalogSummary(item)}</div>
                    </div>
                    <div className="ptm-actions">
                      <button className="ptm-icon-btn" onClick={() => openEditCatalog(item)}><Pencil size={14} /></button>
                      <button className="ptm-icon-btn" onClick={() => removeCatalogItem(item.id)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {view === "accounting" && (
        <>
          {isMobileSchedule && (
            <MobileSalesReport
              period={acctPeriod as ReportPeriod}
              date={acctDate}
              todayStr={today()}
              onChange={(p, d) => { setAcctPeriod(p); setAcctDate(d); setAcctPage(0); }}
              rowsFor={reportRowsFor}
            />
          )}
          {!isMobileSchedule && (<>
          <div className="ptm-week-toolbar">
            <div className="ptm-tabs" style={{ margin: 0 }}>
              <button className={`ptm-tab ${acctPeriod === "day" ? "active" : ""}`} onClick={() => { setAcctPeriod("day"); setAcctPage(0); }}>일일 매출</button>
              <button className={`ptm-tab ${acctPeriod === "week" ? "active" : ""}`} onClick={() => { setAcctPeriod("week"); setAcctPage(0); }}>주간 매출</button>
              <button className={`ptm-tab ${acctPeriod === "month" ? "active" : ""}`} onClick={() => { setAcctPeriod("month"); setAcctPage(0); }}>월간 매출</button>
            </div>
            <div className="ptm-week-nav">
              <button className="ptm-nav-btn" onClick={() => shiftAcctDate(-1)}><ChevronLeft size={16} /></button>
              <button className="ptm-nav-today" onClick={() => setAcctDate(today())}>오늘</button>
              <button className="ptm-nav-btn" onClick={() => shiftAcctDate(1)}><ChevronRight size={16} /></button>
              <span className="ptm-week-range">{acctLabel}</span>
            </div>
          </div>

          <div className="ptm-pay-grid ptm-acct-cards">
            <div className="ptm-pay-card"><div className="ptm-pay-card-label">결제금액 (실제 입금 기준)</div><div className="ptm-pay-card-num">{acctStats.totalAmount.toLocaleString()}원</div><div className="ptm-prod-count">{acctStats.totalCount}건 / {acctStats.totalPeople}명{acctStats.collectionCount > 0 && <> · 잔금 {acctStats.collectionCount}건 {acctStats.collectionAmount.toLocaleString()}원 포함</>}</div></div>
            <div className="ptm-pay-card"><div className="ptm-pay-card-label">신규등록</div><div className="ptm-pay-card-num">{acctStats.newAmount.toLocaleString()}원</div><div className="ptm-prod-count">{acctStats.newCount}건 / {acctStats.newPeople}명</div></div>
            <div className="ptm-pay-card"><div className="ptm-pay-card-label">재등록</div><div className="ptm-pay-card-num">{acctStats.renewAmount.toLocaleString()}원</div><div className="ptm-prod-count">{acctStats.renewCount}건 / {acctStats.renewPeople}명</div></div>
            <div className="ptm-pay-card"><div className="ptm-pay-card-label">양도 (결제금액 중)</div><div className="ptm-pay-card-num">{acctStats.transferAmount.toLocaleString()}원</div><div className="ptm-prod-count">{acctStats.transferCount}건 / {acctStats.transferPeople}명</div></div>
            <div className="ptm-pay-card"><div className="ptm-pay-card-label">미수금 (합계에서 제외)</div><div className="ptm-pay-card-num" style={acctStats.unpaidAmount > 0 ? { color: "var(--coral)" } : {}}>{acctStats.unpaidAmount.toLocaleString()}원</div><div className="ptm-prod-count">{acctStats.unpaidCount}건</div></div>
          </div>

          {acctPeriod === "week" && (
            <div className="ptm-acct-days">
              {acctDaily.map((d, i) => (
                <button key={d.date} className={`ptm-acct-day${d.date === today() ? " today" : ""}`} onClick={() => { setAcctPeriod("day"); setAcctDate(d.date); }} title="이 날짜의 일일 매출 보기">
                  <span className="ptm-acct-day-label">{dayLabels[i]} {koDate(d.date)}</span>
                  <span className="ptm-acct-day-num">{d.amount.toLocaleString()}원</span>
                  <span className="ptm-acct-day-count">{d.count}건</span>
                </button>
              ))}
            </div>
          )}
          </>)}

          {isMobileSchedule && <div className="msr-section-title">결제 내역</div>}
          <div className="ptm-toolbar ptm-acct-filters">
            <div className="ptm-search">
              <Search size={15} color="#8a94a6" />
              <input placeholder="고객명 또는 전화번호 검색" value={acctQuery} onChange={(e) => { setAcctQuery(e.target.value); setAcctPage(0); }} />
            </div>
            <select className="ptm-sort" value={acctKindFilter} onChange={(e) => { setAcctKindFilter(e.target.value); setAcctPage(0); }}>
              <option value="all">구분 전체</option>
              <option value="new">신규</option>
              <option value="renew">재등록</option>
              <option value="transfer">양도</option>
              {collections !== null && <option value="collection">잔금(미수금 결제)</option>}
            </select>
            <select className="ptm-sort" value={acctMethodFilter} onChange={(e) => { setAcctMethodFilter(e.target.value); setAcctPage(0); }}>
              <option value="all">결제수단 전체</option>
              <option value="card">카드</option>
              <option value="cash">현금</option>
              <option value="transfer">계좌이체</option>
            </select>
            <label className="ptm-acct-check"><input type="checkbox" checked={acctUnpaidOnly} onChange={(e) => { setAcctUnpaidOnly(e.target.checked); setAcctPage(0); }} /> 미수금 내역만 보기</label>
            <select className="ptm-sort" value={acctPageSize} onChange={(e) => { setAcctPageSize(Number(e.target.value)); setAcctPage(0); }}>
              <option value={20}>20개씩</option>
              <option value={50}>50개씩</option>
              <option value={100}>100개씩</option>
            </select>
          </div>
          {paymentLogs !== null && <div className="ptm-acct-hint">{isMobileSchedule ? "카드" : "행"}을 누르면 결제금액·결제일·결제수단을 고칠 수 있어요. 고친 내용은 수정 이력에 남아요.</div>}

          {isMobileSchedule ? (
            // 휴대폰: 표 대신 한 건씩 카드. 값·누르면 열리는 수정 창·영수증·수정 이력 버튼은 PC 표와 똑같다(같은 acctPageRows).
            <div className="pay-cards">
              {acctRows.length === 0 ? (
                <div className="ptm-table-empty">{acctPeriodRows.length === 0 ? "이 기간에 결제 내역이 없어요" : "조건에 맞는 결제 내역이 없어요"}</div>
              ) : acctPageRows.map((r) => {
                const logs = paymentLogsByProduct[r.rowKey];
                const isCollection = r.kind === "collection";
                const receipts = !isCollection ? (receiptsByProduct[r.id] || []) : [];
                return (
                  <div key={r.rowKey} role="button" tabIndex={0} className={`pay-card${paymentLogs !== null ? " editable" : ""}`}
                    onClick={() => (r.collection ? openCollectionEdit(r.collection) : openPayEdit(r))}
                    onKeyDown={(e) => { if (e.key !== "Enter") return; if (r.collection) openCollectionEdit(r.collection); else openPayEdit(r); }}>
                    <div className="pay-card-top">
                      <span className={`pay-kind k-${isCollection ? "col" : r.kind}`}>{isCollection ? "잔금" : r.kind === "new" ? "신규" : "재등록"}</span>
                      {r.isTransfer && <span className="pay-kind k-tr">양도</span>}
                      <span className="pay-card-name">{r.customerName}</span>
                      <span className="pay-card-amt">{r.paid.toLocaleString()}원</span>
                    </div>
                    <div className="pay-card-prod">{r.name}</div>
                    <div className="pay-card-sub">
                      <span>{koDate(r.paidDate)}</span>
                      <span>{paymentMethodLabel[r.paymentMethod] || "-"}</span>
                      <span>판매가 {Number(r.price || 0).toLocaleString()}원</span>
                      {isCollection && <span>판매 {koDate(r.saleDate)}</span>}
                    </div>
                    {(r.unpaid > 0 || receipts.length > 0 || logs || (!isCollection && signedProductIds.has(r.id))) && (
                      <div className="pay-card-foot">
                        {r.unpaid > 0 && <span className="pay-unpaid">미수금 {r.unpaid.toLocaleString()}원</span>}
                        <span className="pay-card-btns">
                          {receipts.length > 0 && <button className="ptm-receipt-btn has" onClick={(e) => { e.stopPropagation(); setReceiptView({ productId: r.id, title: `${r.customerName} · ${r.name}` }); }}><Receipt size={12} /> 영수증 {receipts.length}</button>}
                          {!isCollection && signedProductIds.has(r.id) && <button className="ptm-receipt-btn has ptm-contract-btn" onClick={(e) => { e.stopPropagation(); setReceiptView({ productId: r.id, title: `${r.customerName} · ${r.name}` }); }}><FileText size={12} /> 계약서</button>}
                          {logs && <button className="ptm-acct-edited" onClick={(e) => { e.stopPropagation(); setPayHistoryRow(r); }}>수정됨{logs.length > 1 ? ` ${logs.length}` : ""}</button>}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
          <div className="ptm-table-wrap">
            {acctRows.length === 0 ? (
              <div className="ptm-table-empty">{acctPeriodRows.length === 0 ? "이 기간에 결제 내역이 없어요" : "조건에 맞는 결제 내역이 없어요"}</div>
            ) : (
              <table className="ptm-table ptm-acct-table">
                <thead><tr><th>결제일</th><th>회원명</th><th>상품명</th><th>판매가</th><th>결제수단</th><th>결제금액</th><th>미수금</th><th>구분</th><th></th></tr></thead>
                <tbody>
                  {acctPageRows.map((r) => {
                    const logs = paymentLogsByProduct[r.rowKey];
                    const isCollection = r.kind === "collection";
                    return (
                      <tr key={r.rowKey} className={paymentLogs !== null ? "ptm-acct-row-editable" : ""} onClick={() => (r.collection ? openCollectionEdit(r.collection) : openPayEdit(r))}>
                        <td>{koDate(r.paidDate)}</td>
                        <td>{r.customerName}</td>
                        <td>{r.name}</td>
                        <td>{Number(r.price || 0).toLocaleString()}원</td>
                        <td>{paymentMethodLabel[r.paymentMethod] || "-"}</td>
                        <td><b>{r.paid.toLocaleString()}원</b></td>
                        <td style={r.unpaid > 0 ? { color: "var(--coral)", fontWeight: 600 } : {}}>{r.unpaid > 0 ? `${r.unpaid.toLocaleString()}원` : "-"}</td>
                        <td>{isCollection ? <>잔금<span className="ptm-acct-tag">판매 {koDate(r.saleDate)}</span></> : r.kind === "new" ? "신규" : "재등록"}{r.isTransfer && <span className="ptm-acct-tag">양도</span>}</td>
                        <td>{!isCollection && (receiptsByProduct[r.id] || []).length > 0 && <button className="ptm-receipt-btn has" style={{ marginRight: 4 }} onClick={(e) => { e.stopPropagation(); setReceiptView({ productId: r.id, title: `${r.customerName} · ${r.name}` }); }}><Receipt size={12} /> {receiptsByProduct[r.id].length}</button>}{!isCollection && signedProductIds.has(r.id) && <button className="ptm-receipt-btn has ptm-contract-btn" style={{ marginRight: 4 }} title="계약서 (서명 포함)" onClick={(e) => { e.stopPropagation(); setReceiptView({ productId: r.id, title: `${r.customerName} · ${r.name}` }); }}><FileText size={12} /></button>}{logs && <button className="ptm-acct-edited" onClick={(e) => { e.stopPropagation(); setPayHistoryRow(r); }}>수정됨{logs.length > 1 ? ` ${logs.length}` : ""}</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          )}
          {acctPageCount > 1 && (
            <div className="ptm-acct-pager">
              <button className="ptm-nav-btn" disabled={acctPageSafe === 0} onClick={() => setAcctPage(acctPageSafe - 1)}><ChevronLeft size={16} /></button>
              <span>{acctPageSafe + 1} / {acctPageCount} 페이지 · {acctRows.length}건</span>
              <button className="ptm-nav-btn" disabled={acctPageSafe >= acctPageCount - 1} onClick={() => setAcctPage(acctPageSafe + 1)}><ChevronRight size={16} /></button>
            </div>
          )}

          {payEdit && payEditDiff && (
            <div className="ptm-overlay" onClick={() => !payEditSaving && setPayEdit(null)}>
              <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="ptm-sheet-head">
                  <span className="ptm-sheet-title">{payEdit.confirming ? "수정 내용 확인" : "결제 내역 수정"}</span>
                  <button className="ptm-icon-btn" onClick={() => !payEditSaving && setPayEdit(null)}><X size={16} /></button>
                </div>
                <div className="ptm-acct-edit-who">{payEdit.row.customerName} · {payEdit.row.name}</div>
                {!payEdit.confirming ? (
                  <>
                    <div className="ptm-field"><label>판매가 (페이롤 레슨 단가 기준이라 여기서는 바꾸지 않아요)</label>
                      <input value={`${Number(payEdit.row.price || 0).toLocaleString()}원`} disabled />
                    </div>
                    <div className="ptm-field"><label>결제(입금) 금액</label>
                      <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(payEdit.paid)} onChange={(e) => setPayEdit({ ...payEdit, paid: parseNum(e.target.value) })} />
                    </div>
                    {/* 나중에 받은 잔금이 있으면 처음 결제금액은 "판매가 − 잔금"까지만 된다(같은 검사를 DB도 한다). */}
                    <div className={`ptm-acct-unpaid${payEditMax - payEdit.paid !== 0 ? " has" : ""}`}>
                      {payEdit.paid > payEditMax
                        ? (payEditCollected > 0 ? `잔금 ${payEditCollected.toLocaleString()}원이 따로 들어와 있어서, 처음 결제금액은 ${payEditMax.toLocaleString()}원을 넘을 수 없어요` : "결제금액은 판매가보다 클 수 없어요")
                        : `미수금 ${(payEditMax - payEdit.paid).toLocaleString()}원${payEditCollected > 0 ? ` (잔금 ${payEditCollected.toLocaleString()}원 받음)` : ""}`}
                    </div>
                    <div className="ptm-field"><label>결제일 — 회계관리·통계·매출 계획 집계 기준일</label>
                      <input type="date" value={payEdit.date} onChange={(e) => e.target.value && setPayEdit({ ...payEdit, date: e.target.value })} />
                    </div>
                    <div className="ptm-field"><label>결제수단</label>
                      <div className="ptm-type-toggle">
                        {(["card", "cash", "transfer"] as PaymentMethod[]).map((m) => (
                          <button key={m} className={`ptm-type-btn ${payEdit.method === m ? "active" : ""}`} onClick={() => setPayEdit({ ...payEdit, method: m })}>{paymentMethodLabel[m]}</button>
                        ))}
                      </div>
                    </div>
                    <div className="ptm-field"><label>수정 사유 (선택)</label>
                      <input value={payEdit.reason} onChange={(e) => setPayEdit({ ...payEdit, reason: e.target.value })} placeholder="예: 카드 부분취소 반영, 입금일 착오" />
                    </div>
                    <button className="ptm-save-btn"
                      disabled={payEditDiff.lines.length === 0 || (payEdit.paid > payEditMax && payEdit.paid !== payEdit.row.paid)}
                      onClick={() => setPayEdit({ ...payEdit, confirming: true })}>
                      {payEditDiff.lines.length === 0 ? "바뀐 내용이 없어요" : "다음 — 바뀌는 내용 확인"}
                    </button>
                  </>
                ) : (
                  <>
                    <ul className="ptm-acct-diff">{payEditDiff.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                    {payEditDiff.monthMove && <div className="ptm-acct-warn">{payEditDiff.monthMove}</div>}
                    {payEditDiff.signedWarn && <div className="ptm-acct-warn danger">서명된 계약서의 금액과 달라집니다. 이 사실이 수정 이력에도 표시돼요.</div>}
                    {payEditDiff.orderWarn && <div className="ptm-acct-warn">결제일이 이 고객의 다른 이용권 결제일을 넘어가요. 먼저 결제한 이용권부터 차감하므로 이용권 사용 순서와 신규/재등록 구분이 바뀔 수 있어요.</div>}
                    {payEdit.reason.trim() && <div className="ptm-acct-reason">사유: {payEdit.reason.trim()}</div>}
                    <div className="ptm-acct-note">이용권 횟수·잔여 세션·서명·계약서·예약은 바뀌지 않아요.</div>
                    <div className="ptm-row2">
                      <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} disabled={payEditSaving} onClick={() => setPayEdit({ ...payEdit, confirming: false })}>이전</button>
                      <button className="ptm-save-btn" style={{ marginTop: 0 }} disabled={payEditSaving} onClick={savePayEdit}>{payEditSaving ? "저장 중..." : "수정 저장"}</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {payHistoryRow && (
            <div className="ptm-overlay" onClick={() => setPayHistoryRow(null)}>
              <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
                <div className="ptm-sheet-head">
                  <span className="ptm-sheet-title">수정 이력</span>
                  <button className="ptm-icon-btn" onClick={() => setPayHistoryRow(null)}><X size={16} /></button>
                </div>
                <div className="ptm-acct-edit-who">{payHistoryRow.customerName} · {payHistoryRow.name}</div>
                {(paymentLogsByProduct[payHistoryRow.rowKey] || []).map((l) => (
                  <div key={l.id} className="ptm-acct-log">
                    <div className="ptm-acct-log-when">{new Date(l.editedAt).toLocaleString("ko-KR")}{l.signedContract && <span className="ptm-acct-tag danger">서명된 계약 건</span>}</div>
                    <ul className="ptm-acct-diff">
                      {l.changes.map((c, i) => (
                        <li key={i}>
                          {c.field === "paid_amount" && `결제금액 ${Number(c.from).toLocaleString()}원 → ${Number(c.to).toLocaleString()}원`}
                          {c.field === "paid_date" && `결제일 ${koDate(String(c.from))} → ${koDate(String(c.to))}`}
                          {c.field === "payment_method" && `결제수단 ${paymentMethodLabel[String(c.from)] || c.from} → ${paymentMethodLabel[String(c.to)] || c.to}`}
                        </li>
                      ))}
                    </ul>
                    {l.reason && <div className="ptm-acct-reason">사유: {l.reason}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {view === "forecast" && (
        <>
          {isMobileSchedule && (() => {
            // 휴대폰: 숫자 4칸을 한 장으로 — 실제 등록금액(큰 글씨) + 계획 대비 진행 막대 + 예상·부족 줄. 값은 PC와 같은 forecastStats.
            const fs = forecastStats;
            const rate = fs.totalExpected > 0 ? Math.round((fs.totalActual / fs.totalExpected) * 100) : 0;
            const isNow = forecastMonth === today().slice(0, 7);
            return (
              <>
                <div className="msr-nav">
                  <button type="button" className="msr-arrow" onClick={() => shiftForecastMonth(-1)} aria-label="이전 달"><ChevronLeft size={24} /></button>
                  <button type="button" className="msr-title" onClick={() => setForecastMonth(today().slice(0, 7))} title="이번 달로 이동">
                    <b>{forecastMonth.slice(0, 4)}년 {Number(forecastMonth.slice(5, 7))}월</b>{isNow && <span> · 이번 달</span>}
                  </button>
                  <button type="button" className="msr-arrow" onClick={() => shiftForecastMonth(1)} aria-label="다음 달"><ChevronRight size={24} /></button>
                </div>
                <section className="msr-card">
                  <div className="msr-card-title">실제 등록금액 <span>실제 결제(입금) 기준</span></div>
                  <div className="msr-total">{fs.totalActual.toLocaleString()}원</div>
                  <div className="msr-progress" aria-label={`계획 대비 ${rate}%`}><span style={{ width: `${Math.min(100, rate)}%` }} /></div>
                  <div className="msr-count">계획 대비 <b>{rate}%</b> 달성</div>
                  <div className="msr-list">
                    <div className="msr-line"><i className="msr-dot k-plan" /><div className="msr-line-main"><div className="msr-line-name">예상 총매출</div><div className="msr-line-sub">계획 {fs.plannedCount}명</div></div><div className="msr-line-amt">{fs.totalExpected.toLocaleString()}원</div></div>
                    <div className={`msr-line${fs.totalGap > 0 ? " warn" : " zero"}`}><i className="msr-dot k-unpaid" /><div className="msr-line-main"><div className="msr-line-name">부족한 금액</div><div className="msr-line-sub">예상 − 실제</div></div><div className="msr-line-amt">{fs.totalGap.toLocaleString()}원</div></div>
                    {fs.totalUnpaid > 0 && <div className="msr-line warn"><i className="msr-dot k-unpaid" /><div className="msr-line-main"><div className="msr-line-name">미수금</div><div className="msr-line-sub">실제 등록금액과 별도</div></div><div className="msr-line-amt">{fs.totalUnpaid.toLocaleString()}원</div></div>}
                  </div>
                  <div className="msr-chips">
                    <span>관리 고객 <b>{forecastRows.length}</b>명</span>
                    <span>달성 <b>{fs.achievedCount}</b>명</span>
                    {fs.failedCount > 0 && <span className="warn">실패 <b>{fs.failedCount}</b></span>}
                    {fs.postponedCount > 0 && <span>연기 <b>{fs.postponedCount}</b></span>}
                  </div>
                </section>
                <div className="msr-section-title">고객별 계획</div>
              </>
            );
          })()}
          {!isMobileSchedule && (<>
          <div className="ptm-week-toolbar">
            <div className="ptm-week-nav">
              <button className="ptm-nav-btn" onClick={() => shiftForecastMonth(-1)}><ChevronLeft size={16} /></button>
              <button className="ptm-nav-today" onClick={() => setForecastMonth(today().slice(0, 7))}>이번달</button>
              <button className="ptm-nav-btn" onClick={() => shiftForecastMonth(1)}><ChevronRight size={16} /></button>
              <span className="ptm-week-range">{forecastMonth.slice(0, 4)}년 {Number(forecastMonth.slice(5, 7))}월</span>
            </div>
            <div className="ptm-week-summary">
              <span>휴면 제외 관리 고객 <b>{forecastRows.length}</b>명</span>
            </div>
          </div>

          <div className="ptm-pay-grid ptm-fc-summary">
            <div className="ptm-pay-card">
              <div className="ptm-pay-card-label">이번달 예상 총매출</div>
              <div className="ptm-pay-card-num">{forecastStats.totalExpected.toLocaleString()}원</div>
              <div className="ptm-prod-count">
                계획 {forecastStats.plannedCount}명 · 달성 {forecastStats.achievedCount}명
                {forecastStats.failedCount > 0 && <span style={{ color: "var(--coral)" }}> · 실패 {forecastStats.failedCount}</span>}
                {forecastStats.postponedCount > 0 && <span> · 연기 {forecastStats.postponedCount}</span>}
              </div>
            </div>
            <div className="ptm-pay-card">
              <div className="ptm-pay-card-label">이번달 실제 등록금액</div>
              <div className="ptm-pay-card-num" style={{ color: "var(--teal)" }}>{forecastStats.totalActual.toLocaleString()}원</div>
              <div className="ptm-prod-count">
                실제 결제(입금)된 금액 기준
                {forecastStats.totalUnpaid > 0 && <span style={{ color: "var(--coral)" }}> · 미수 {forecastStats.totalUnpaid.toLocaleString()}원 별도</span>}
              </div>
            </div>
            <div className="ptm-pay-card">
              <div className="ptm-pay-card-label">부족한 금액</div>
              <div className="ptm-pay-card-num" style={forecastStats.totalGap > 0 ? { color: "var(--coral)" } : {}}>{forecastStats.totalGap.toLocaleString()}원</div>
            </div>
            <div className="ptm-pay-card">
              <div className="ptm-pay-card-label">계획 대비 달성률</div>
              <div className="ptm-pay-card-num">{forecastStats.totalExpected > 0 ? Math.round((forecastStats.totalActual / forecastStats.totalExpected) * 100) : 0}%</div>
            </div>
          </div>
          </>)}

          <div className="ptm-toolbar">
            <div className="ptm-search">
              <Search size={15} color="#8a94a6" />
              <input placeholder="이름 또는 전화번호 검색" value={forecastQuery} onChange={(e) => setForecastQuery(e.target.value)} />
            </div>
          </div>

          <div className="ptm-no-product-msg" style={{ marginTop: -6, marginBottom: 10 }}>
보유한 이용권 전체의 잔여세션 합산이 적은 고객이 위로 정렬돼요. 행의 연필 아이콘을 눌러 예상세션·예상금액을 바로 입력하세요.
          </div>

          {isMobileSchedule ? (
            // 휴대폰: 이름 / 보유세션(잔여 남은 이용권, "외 n개"로 줄임) / 잔여세션 합계 / 예상금액만 카드로.
            // 값은 PC 표와 같은 forecastRows를 그대로 쓰고(계산 변경 없음), 강조/정렬도 같다.
            // 카드를 누르면 실패/미루기 등 메뉴, 연필은 예상세션·금액 입력.
            <div className="ptm-fc-rows">
              <div className="ptm-fc-row ptm-fc-row-head">
                <span>이름</span><span>보유</span><span className="num">잔여</span><span className="num">예상</span><span />
              </div>
              {filteredForecastRows.length === 0 ? (
                <div className="ptm-table-empty">{customers.length === 0 ? "등록된 고객이 없어요" : "검색 결과가 없어요"}</div>
              ) : filteredForecastRows.map((r) => {
                const activeNames = r.activeTicketCount > 0 ? r.totalSummary.split(" / ") : [];
                const tone = r.status === "missed" || r.status === "postponed" ? " closed" : r.expectedAmount > 0 ? " planned" : "";
                const tag = r.status === "missed" ? "실패" : r.status === "postponed" ? "연기" : r.carriedFrom ? "이월" : "";
                return (
                  <div key={r.customerId} className={`ptm-fc-row${tone}`} onClick={() => setForecastMenuRow({ ...r, holdFull: activeNames.join(" / ") })}>
                    <span className="ptm-fc-cell-name">
                      <span className="ptm-fc-name-text">{r.customerName}</span>
                      {tag && <span className={`ptm-fc-tag${r.status === "missed" ? " missed" : ""}`}>{tag}</span>}
                      {r.actual > 0 && <span className="ptm-fc-tag sales-made">{r.transferActual > 0 ? "양도 매출" : "매출발생"}</span>}
                    </span>
                    <span className="ptm-fc-cell-hold">{shortHoldLabel(activeNames)}</span>
                    <span className="num">{r.totalRemain !== null ? `${r.totalRemain}회` : "-"}</span>
                    <span className="num">{formatManwon(r.expectedAmount)}</span>
                    <button className="ptm-icon-btn" title="예상세션·금액 입력" onClick={(e) => { e.stopPropagation(); openForecastFor(r); }}><Pencil size={13} /></button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ptm-table-wrap">
              {filteredForecastRows.length === 0 ? (
                <div className="ptm-table-empty">{customers.length === 0 ? "등록된 고객이 없어요" : "검색 결과가 없어요"}</div>
              ) : (
                <table className="ptm-table ptm-table-compact">
                  <thead><tr><th>고객명</th><th>연락처</th><th>주요 운동시간대</th><th>주당 평균 횟수</th><th>보유세션</th><th>잔여세션</th><th>예상세션</th><th>예상금액</th><th>이번달 등록금액</th><th>부족액</th><th>메모</th><th></th></tr></thead>
                  <tbody>
                    {filteredForecastRows.map((r) => {
                      const visitTitle = r.recentVisits.length
                        ? `최근 방문: ${r.recentVisits.map((d) => koDate(d)).join(", ")}`
                        : "완료 처리된 예약 기록이 없어요";
                      return (
                      <tr key={r.customerId} className={r.status === "missed" || r.status === "postponed" ? "ptm-row-closed" : r.expectedAmount > 0 ? "ptm-row-planned" : ""}>
                        <td className="ptm-hover-link" onClick={() => { setCustomerDetailId(r.customerId); setCustomerDetailTab("home"); }}>
                          {r.customerName}
                          {r.status === "missed" && <> <span className="ptm-badge unpaid">실패</span></>}
                          {r.status === "postponed" && <> <span className="ptm-badge">연기 → {forecastMonthLabel(nextForecastMonth(forecastMonth))}</span></>}
                          {r.carriedFrom && <> <span className="ptm-badge forecast">{r.carriedFrom}에서 이월</span></>}
                          {r.actual > 0 && <> <span className="ptm-badge sales-made">매출발생{r.transferActual > 0 ? " · 양도" : ""}</span></>}
                        </td>
                        <td>{r.customerPhone || "-"}</td>
                        <td title={visitTitle}>{r.timeSlotLabel}</td>
                        <td title={visitTitle}>{r.weeklyAvgLabel}</td>
                        <td>{r.totalSummary}</td>
                        <td title={r.activeTicketCount > 1 ? `이용권별 잔여: ${r.remainDetail}` : undefined}>{r.remainSummary}</td>
                        <td>{r.expectedSessions ?? "-"}</td>
                        <td>{r.expectedAmount > 0 ? `${r.expectedAmount.toLocaleString()}원` : "-"}</td>
                        <td style={r.actual > 0 ? { color: "var(--teal)" } : {}}>
                          {r.actual > 0 || r.unpaid > 0 ? `${r.actual.toLocaleString()}원` : "-"}
                          {r.transferActual > 0 && <div style={{ color: "var(--ink-dim)", fontSize: 11.5 }}>양도 {r.transferActual.toLocaleString()}원 포함</div>}
                          {r.unpaid > 0 && <div style={{ color: "var(--coral)", fontSize: 11.5 }}>미수 {r.unpaid.toLocaleString()}원</div>}
                        </td>
                        <td style={r.expectedAmount > 0 && r.gap > 0 ? { color: "var(--coral)" } : {}}>{r.expectedAmount > 0 ? `${r.gap.toLocaleString()}원` : "-"}</td>
                        <td>{r.note || "-"}</td>
                        <td>
                          <div className="ptm-actions">
                            <button className="ptm-icon-btn" title="예상세션·금액 입력" onClick={() => openForecastFor(r)}><Pencil size={14} /></button>
                            {r.forecastId && r.status === "pending" && r.expectedAmount > 0 && !r.achieved && (
                              <>
                                <button className="ptm-icon-btn" title="실패로 표시" onClick={() => requestMarkForecastFailed(r.forecastId as string)}><CircleX size={14} /></button>
                                <button className="ptm-icon-btn" title="다음달로 미루기" onClick={() => requestPostponeForecast(r.forecastId as string)}><Forward size={14} /></button>
                              </>
                            )}
                            {r.forecastId && r.status === "missed" && (
                              <button className="ptm-icon-btn" title="대기중으로 되돌리기" onClick={() => revertForecastToPending(r.forecastId as string)}><Undo2 size={14} /></button>
                            )}
                            {r.forecastId && <button className="ptm-icon-btn" title="예정 삭제" onClick={() => requestRemoveForecast(r.forecastId as string, `"${r.customerName}"의 재등록 예정을 삭제할까요?`)}><Trash2 size={14} /></button>}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          <div className="ptm-detail-section-title" style={{ marginTop: 22 }}>신규 고객 명단</div>
          <div className="ptm-no-product-msg" style={{ marginTop: -6, marginBottom: 10 }}>
            아직 등록 안 된 신규 고객도 이름과 예상 매출을 적어두면 위 이번달 예상 총매출에 함께 합산돼요.
          </div>
          <div className="ptm-table-wrap">
            <table className="ptm-table ptm-table-compact ptm-fc-prospects">
              <thead><tr><th>이름</th><th>예상금액</th><th>메모</th><th></th></tr></thead>
              <tbody>
                {prospectRows.map((f) => (
                  <tr key={f.id} className={f.status === "missed" || f.status === "postponed" ? "ptm-row-closed" : Number(f.expectedAmount || 0) > 0 ? "ptm-row-planned" : ""}>
                    <td>
                      <input className="ptm-cell-input" value={f.prospectName || ""} placeholder="이름"
                        onChange={(e) => updateProspectField(f.id, "prospectName", e.target.value)}
                        onBlur={() => persistProspect(f.id)} />
                      {(f.status === "missed" || f.status === "postponed" || f.carriedFromId) && (
                        <div className="ptm-actions" style={{ marginTop: 3 }}>
                          {f.status === "missed" && <span className="ptm-badge unpaid">실패</span>}
                          {f.status === "postponed" && <span className="ptm-badge">연기 → {forecastMonthLabel(nextForecastMonth(f.targetMonth))}</span>}
                          {f.carriedFromId && <span className="ptm-badge forecast">{carriedFromLabel(f)}에서 이월</span>}
                        </div>
                      )}
                    </td>
                    <td>
                      <input className="ptm-cell-input" type="text" inputMode="numeric" placeholder="0"
                        onFocus={(e) => e.target.select()}
                        value={fmtNum(f.expectedAmount)}
                        onChange={(e) => updateProspectField(f.id, "expectedAmount", parseNum(e.target.value))}
                        onBlur={() => persistProspect(f.id)} />
                    </td>
                    <td>
                      <input className="ptm-cell-input" value={f.note || ""} placeholder="메모"
                        onChange={(e) => updateProspectField(f.id, "note", e.target.value)}
                        onBlur={() => persistProspect(f.id)} />
                    </td>
                    <td>
                      <div className="ptm-actions">
                        {f.status === "pending" && Number(f.expectedAmount || 0) > 0 && (
                          <>
                            <button className="ptm-icon-btn" title="실패로 표시" onClick={() => requestMarkForecastFailed(f.id)}><CircleX size={14} /></button>
                            <button className="ptm-icon-btn" title="다음달로 미루기" onClick={() => requestPostponeForecast(f.id)}><Forward size={14} /></button>
                          </>
                        )}
                        {f.status === "missed" && (
                          <button className="ptm-icon-btn" title="대기중으로 되돌리기" onClick={() => revertForecastToPending(f.id)}><Undo2 size={14} /></button>
                        )}
                        <button className="ptm-icon-btn" title="삭제" onClick={() => requestRemoveForecast(f.id, `"${f.prospectName || "이름 없음"}" 신규 고객 명단을 삭제할까요?`)}><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <input className="ptm-cell-input" value={newProspectForm.name} placeholder="새 고객 이름"
                      onChange={(e) => setNewProspectForm({ ...newProspectForm, name: e.target.value })}
                      onKeyDown={handleProspectKeyDown} />
                  </td>
                  <td>
                    <input className="ptm-cell-input" type="text" inputMode="numeric" placeholder="0"
                      onFocus={(e) => e.target.select()}
                      value={fmtNum(newProspectForm.expectedAmount)}
                      onChange={(e) => setNewProspectForm({ ...newProspectForm, expectedAmount: parseNum(e.target.value) })}
                      onKeyDown={handleProspectKeyDown} />
                  </td>
                  <td>
                    <input className="ptm-cell-input" value={newProspectForm.note} placeholder="메모(선택)"
                      onChange={(e) => setNewProspectForm({ ...newProspectForm, note: e.target.value })}
                      onKeyDown={handleProspectKeyDown} />
                  </td>
                  <td>
                    <div className="ptm-actions">
                      <button className="ptm-icon-btn" title="추가" onClick={addProspect}><Plus size={14} /></button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      {view === "stats" && (
        <div className="ptm-subtabs ptm-detail-tabs">
          <button className={`ptm-detail-tab ${statsSubTab === "sales" ? "active" : ""}`} onClick={() => setStatsSubTab("sales")}>매출 통계</button>
          <button className={`ptm-detail-tab ${statsSubTab === "unit" ? "active" : ""}`} onClick={() => setStatsSubTab("unit")}>PT 단가 분석</button>
        </div>
      )}
      {view === "stats" && statsSubTab === "unit" && !isDelegate && (
        <PtUnitPrice products={products} customers={[...customers, ...archivedCustomers]} collections={collections} transferRecipientIds={transferProductIds} />
      )}
      {view === "stats" && statsSubTab === "sales" && isMobileSchedule && (
        <>
          <MobileSalesReport
            period={statsPeriod}
            date={statsDate}
            todayStr={today()}
            onChange={(p, d) => { setStatsPeriod(p); setStatsDate(d); }}
            rowsFor={reportRowsFor}
            sessionFor={reportSessionFor}
          />
          <button type="button" className="msr-more-btn" onClick={() => setStatsShowDetail((v) => !v)} aria-expanded={statsShowDetail}>
            {statsShowDetail ? "12개월 그래프·표 접기" : "12개월 그래프·표 자세히 보기"}
          </button>
        </>
      )}
      {view === "stats" && statsSubTab === "sales" && (!isMobileSchedule || statsShowDetail) && (
        <>
          <div className="ptm-pay-grid ptm-stats-hero" style={{ marginBottom: 14 }}>
            <div className="ptm-pay-hero" style={{ margin: 0 }}>
              <div className="ptm-pay-hero-label">{statsCurrent.y}년 {statsCurrent.m}월 등록 매출 <span style={{ fontWeight: 400 }}>(실제 결제 금액 기준 · 미수금 제외)</span></div>
              <div className="ptm-pay-hero-num">{statsCurrent.regRevenue.toLocaleString()}원</div>
              <div className="ptm-pay-hero-sub">
                이번달 등록 {statsCurrent.regCount}건 (신규 {statsCurrent.newCount} · 재등록 {statsCurrent.renewCount})
                {statsCurrent.regUnpaid > 0 && <span style={{ color: "var(--coral)" }}> · 미수금 {statsCurrent.regUnpaid.toLocaleString()}원 (매출에서 제외)</span>}
              </div>
              <div className="ptm-pay-hero-sub">신규 매출 {statsCurrent.newRevenue.toLocaleString()}원 · 재등록 매출 {statsCurrent.renewRevenue.toLocaleString()}원{statsCurrent.collectionCount > 0 && ` · 미수금 결제(잔금) ${statsCurrent.collectionRevenue.toLocaleString()}원`}</div>
            </div>
            <div className="ptm-pay-hero" style={{ margin: 0 }}>
              <div className="ptm-pay-hero-label">{statsCurrent.y}년 {statsCurrent.m}월 세션 매출 <span style={{ fontWeight: 400 }}>(레슨 완료 기준)</span></div>
              <div className="ptm-pay-hero-num">{statsCurrent.revenue.toLocaleString()}원</div>
              <div className="ptm-pay-hero-sub">완료 {statsCurrent.sessionCount}건 · 노쇼 {statsCurrent.noshowCount}건{statsCurrent.sessionCount + statsCurrent.noshowCount > 0 && ` · 노쇼율 ${noshowRate(statsCurrent)}%`}</div>
            </div>
          </div>
          <div className="ptm-no-product-msg" style={{ marginTop: -6, marginBottom: 14 }}>
            등록 매출은 이용권을 등록한 달에 실제로 받은 결제 금액(미수금 제외) 기준이고, 세션 매출은 그 레슨을 실제로 &ldquo;완료&rdquo; 처리한 시점 기준이라 서로 다를 수 있어요.
          </div>

          <div className="ptm-stats-compare">
            <div className="ptm-compare-card">
              <div className="ptm-compare-title">지난달 대비 등록 매출</div>
              <div className={`ptm-compare-num ${statsCurrent.regRevenue - statsPrevious.regRevenue >= 0 ? "up" : "down"}`}>
                {statsCurrent.regRevenue - statsPrevious.regRevenue >= 0 ? "▲" : "▼"} {Math.abs(statsCurrent.regRevenue - statsPrevious.regRevenue).toLocaleString()}원
                {pctDiff(statsCurrent.regRevenue, statsPrevious.regRevenue) !== null && ` (${pctDiff(statsCurrent.regRevenue, statsPrevious.regRevenue)}%)`}
              </div>
              <div className="ptm-compare-sub">지난달 {statsPrevious.regRevenue.toLocaleString()}원</div>
            </div>
            <div className="ptm-compare-card">
              <div className="ptm-compare-title">지난달 대비 세션 매출</div>
              <div className={`ptm-compare-num ${statsCurrent.revenue - statsPrevious.revenue >= 0 ? "up" : "down"}`}>
                {statsCurrent.revenue - statsPrevious.revenue >= 0 ? "▲" : "▼"} {Math.abs(statsCurrent.revenue - statsPrevious.revenue).toLocaleString()}원
                {pctDiff(statsCurrent.revenue, statsPrevious.revenue) !== null && ` (${pctDiff(statsCurrent.revenue, statsPrevious.revenue)}%)`}
              </div>
              <div className="ptm-compare-sub">지난달 {statsPrevious.revenue.toLocaleString()}원</div>
            </div>
            <div className="ptm-compare-card">
              <div className="ptm-compare-title">지난달 대비 레슨 수</div>
              <div className={`ptm-compare-num ${statsCurrent.sessionCount - statsPrevious.sessionCount >= 0 ? "up" : "down"}`}>
                {statsCurrent.sessionCount - statsPrevious.sessionCount >= 0 ? "▲" : "▼"} {Math.abs(statsCurrent.sessionCount - statsPrevious.sessionCount)}건
              </div>
              <div className="ptm-compare-sub">지난달 {statsPrevious.sessionCount}건</div>
            </div>
            <div className="ptm-compare-card">
              <div className="ptm-compare-title">최근 6개월 평균 대비 등록 매출</div>
              <div className={`ptm-compare-num ${statsCurrent.regRevenue - statsAvg6.avgRegRevenue >= 0 ? "up" : "down"}`}>
                {statsCurrent.regRevenue - statsAvg6.avgRegRevenue >= 0 ? "▲" : "▼"} {Math.abs(Math.round(statsCurrent.regRevenue - statsAvg6.avgRegRevenue)).toLocaleString()}원
                {pctDiff(statsCurrent.regRevenue, statsAvg6.avgRegRevenue) !== null && ` (${pctDiff(statsCurrent.regRevenue, statsAvg6.avgRegRevenue)}%)`}
              </div>
              <div className="ptm-compare-sub">평균 {Math.round(statsAvg6.avgRegRevenue).toLocaleString()}원</div>
            </div>
            <div className="ptm-compare-card">
              <div className="ptm-compare-title">최근 6개월 평균 대비 세션 매출</div>
              <div className={`ptm-compare-num ${statsCurrent.revenue - statsAvg6.avgRevenue >= 0 ? "up" : "down"}`}>
                {statsCurrent.revenue - statsAvg6.avgRevenue >= 0 ? "▲" : "▼"} {Math.abs(Math.round(statsCurrent.revenue - statsAvg6.avgRevenue)).toLocaleString()}원
                {pctDiff(statsCurrent.revenue, statsAvg6.avgRevenue) !== null && ` (${pctDiff(statsCurrent.revenue, statsAvg6.avgRevenue)}%)`}
              </div>
              <div className="ptm-compare-sub">평균 {Math.round(statsAvg6.avgRevenue).toLocaleString()}원</div>
            </div>
            <div className="ptm-compare-card">
              <div className="ptm-compare-title">최근 6개월 평균 대비 레슨 수</div>
              <div className={`ptm-compare-num ${statsCurrent.sessionCount - statsAvg6.avgSessions >= 0 ? "up" : "down"}`}>
                {statsCurrent.sessionCount - statsAvg6.avgSessions >= 0 ? "▲" : "▼"} {Math.abs(Math.round(statsCurrent.sessionCount - statsAvg6.avgSessions))}건
              </div>
              <div className="ptm-compare-sub">평균 {statsAvg6.avgSessions.toFixed(1)}건</div>
            </div>
          </div>

          <div className="ptm-charts">
            <div className="ptm-chart-card">
              <div className="ptm-chart-title">최근 12개월 등록 매출 추이 (이번달 강조)</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={statsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e6ee" vertical={false} />
                  <XAxis dataKey="label" stroke="#8a94a6" fontSize={11} />
                  <YAxis stroke="#8a94a6" fontSize={11} width={52} tickFormatter={fmtWonShort} />
                  <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid #dde3ee", borderRadius: 8, color: "#1f2937" }} formatter={(v) => Number(v ?? 0).toLocaleString() + "원"} />
                  <Bar dataKey="regRevenue" name="등록 매출(결제 기준)" radius={[4, 4, 0, 0]}>
                    {statsTrend.map((entry, idx) => <Cell key={idx} fill={idx === 11 ? "#3b6fe0" : "#1aa35a"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="ptm-chart-card">
              <div className="ptm-chart-title">최근 12개월 세션 매출 추이 (이번달 강조)</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={statsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e6ee" vertical={false} />
                  <XAxis dataKey="label" stroke="#8a94a6" fontSize={11} />
                  <YAxis stroke="#8a94a6" fontSize={11} width={52} tickFormatter={fmtWonShort} />
                  <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid #dde3ee", borderRadius: 8, color: "#1f2937" }} formatter={(v) => Number(v ?? 0).toLocaleString() + "원"} />
                  <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                    {statsTrend.map((entry, idx) => <Cell key={idx} fill={idx === 11 ? "#3b6fe0" : "#7c6fd6"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="ptm-chart-card">
              <div className="ptm-chart-title">최근 12개월 레슨(완료) 수 · 노쇼 추이</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={statsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e6ee" vertical={false} />
                  <XAxis dataKey="label" stroke="#8a94a6" fontSize={11} />
                  <YAxis stroke="#8a94a6" fontSize={11} width={30} />
                  <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid #dde3ee", borderRadius: 8, color: "#1f2937" }} />
                  <Bar dataKey="sessionCount" name="완료" stackId="a" radius={[4, 4, 0, 0]} fill="#1aa35a" />
                  <Bar dataKey="noshowCount" name="노쇼" stackId="a" fill="#e0433f" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="ptm-chart-card">
              <div className="ptm-chart-title">최근 12개월 신규 · 재등록 매출</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={statsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e6ee" vertical={false} />
                  <XAxis dataKey="label" stroke="#8a94a6" fontSize={11} />
                  <YAxis stroke="#8a94a6" fontSize={11} width={52} tickFormatter={fmtWonShort} />
                  <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid #dde3ee", borderRadius: 8, color: "#1f2937" }} formatter={(v) => Number(v ?? 0).toLocaleString() + "원"} />
                  <Bar dataKey="newRevenue" name="신규" stackId="a" radius={[4, 4, 0, 0]} fill="#3b6fe0" />
                  <Bar dataKey="renewRevenue" name="재등록" stackId="a" fill="#7c6fd6" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="ptm-chart-card">
              <div className="ptm-chart-title">최근 12개월 신규 · 재등록 건수</div>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={statsTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e6ee" vertical={false} />
                  <XAxis dataKey="label" stroke="#8a94a6" fontSize={11} />
                  <YAxis stroke="#8a94a6" fontSize={11} width={30} />
                  <Tooltip contentStyle={{ background: "#ffffff", border: "1px solid #dde3ee", borderRadius: 8, color: "#1f2937" }} formatter={(v) => v + "건"} />
                  <Bar dataKey="newCount" name="신규" stackId="a" radius={[4, 4, 0, 0]} fill="#1aa35a" />
                  <Bar dataKey="renewCount" name="재등록" stackId="a" fill="#e0433f" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="ptm-table-wrap">
            <table className="ptm-table">
              <thead><tr><th>월</th><th>등록 매출(결제 기준)</th><th>신규 매출</th><th>재등록 매출</th><th>등록 건수(신규/재등록)</th><th>세션 매출</th><th>완료 레슨</th><th>노쇼</th><th>노쇼율</th></tr></thead>
              <tbody>
                {[...statsTrend].reverse().map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.y}년 {row.m}월{idx === 0 ? " (이번달)" : ""}</td>
                    <td>{row.regRevenue.toLocaleString()}원</td>
                    <td>{row.newRevenue.toLocaleString()}원</td>
                    <td>{row.renewRevenue.toLocaleString()}원</td>
                    <td>{row.regCount}건 ({row.newCount}/{row.renewCount})</td>
                    <td>{row.revenue.toLocaleString()}원</td>
                    <td>{row.sessionCount}건</td>
                    <td>{row.noshowCount}건</td>
                    <td>{noshowRate(row)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {view === "sale" && renderPendingSales(pendingSales)}
      {view === "sale" && (
        <ProductSaleWizard
          key={salePrefill?.key ?? "new"}
          prefill={salePrefill?.prefill ?? null}
          onLinkCreated={(sale) => { setSalePrefill(null); handleLinkCreated(sale); }}
          customers={customers}
          catalog={catalog}
          onSaleComplete={async (customer: Customer, product: Product) => {
            await afterSaleComplete(customer, product);
            setSalePrefill(null);
          }}
          flash={flash}
          onStaleApp={() => setNewVersion(true)}
        />
      )}

      {forecastMenuRow && (() => {
        const r = forecastMenuRow;
        const close = () => setForecastMenuRow(null);
        const canClose = !!r.forecastId && r.status === "pending" && r.expectedAmount > 0 && !r.achieved;
        return (
          <div className="ptm-overlay" onClick={close}>
            <div className="ptm-sheet ptm-fc-menu" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">{r.customerName}</span>
                <button className="ptm-icon-btn" onClick={close}><X size={16} /></button>
              </div>
              <div className="ptm-fc-menu-info">
                <div>보유: {r.holdFull || "보유 이용권 없음"}</div>
                <div>잔여 {r.totalRemain ?? "-"}회 · 예상 {r.expectedAmount > 0 ? `${r.expectedAmount.toLocaleString()}원` : "-"}</div>
              </div>
              <button className="ptm-ctx-item" onClick={() => { close(); openForecastFor(r); }}>예상세션·예상금액 입력</button>
              {canClose && <button className="ptm-ctx-item" onClick={() => { close(); requestMarkForecastFailed(r.forecastId as string); }}>실패로 표시</button>}
              {canClose && <button className="ptm-ctx-item" onClick={() => { close(); requestPostponeForecast(r.forecastId as string); }}>다음달로 미루기</button>}
              {r.forecastId && r.status === "missed" && <button className="ptm-ctx-item" onClick={() => { close(); revertForecastToPending(r.forecastId as string); }}>대기중으로 되돌리기</button>}
              <button className="ptm-ctx-item" onClick={() => { close(); setCustomerDetailId(r.customerId); setCustomerDetailTab("home"); }}>고객 정보 보기</button>
              {r.forecastId && <button className="ptm-ctx-item danger" onClick={() => { close(); requestRemoveForecast(r.forecastId as string, `"${r.customerName}"의 재등록 예정을 삭제할까요?`); }}>예정 삭제</button>}
            </div>
          </div>
        );
      })()}



      {linkSheet && (
        <div className="ptm-overlay" onClick={() => setLinkSheet(null)}>
          <div className="ptm-sheet" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{linkSheet.title}</span>
              <button className="ptm-icon-btn" onClick={() => setLinkSheet(null)}><X size={16} /></button>
            </div>
            <div className="ptm-no-product-msg" style={{ marginTop: -6 }}>
              {linkSheet.copied ? "링크가 복사됐어요. " : ""}{linkSheet.note ?? "문자나 카카오톡에 붙여넣어 고객에게 보내주세요. 7일간 유효해요."}
            </div>
            <input className="ptm-sign-link-input" readOnly value={linkSheet.url} onFocus={(e) => e.target.select()} />
            <button className="ptm-save-btn" onClick={copyLinkSheetUrl}>{linkSheet.copied ? "다시 복사" : "링크 복사"}</button>
          </div>
        </div>
      )}

      {view === "delegation" && (
        <div className="ptm-subtabs ptm-detail-tabs">
          <button className={`ptm-detail-tab ${delegationSubTab === "manage" ? "active" : ""}`} onClick={() => setDelegationSubTab("manage")}>지정 관리</button>
          <button className={`ptm-detail-tab ${delegationSubTab === "settle" ? "active" : ""}`} onClick={() => setDelegationSubTab("settle")}>월 정산</button>
        </div>
      )}
      {view === "delegation" && delegationSubTab === "settle" && !isDelegate && (
        <DelegateSettlement
          delegations={delegations}
          reservations={reservations}
          products={[...products, ...archivedProducts]}
          customers={[...customers, ...archivedCustomers]}
          transferRecipientIds={transferProductIds}
          statusLogs={statusLogMap}
          flash={flash}
        />
      )}
      {view === "delegation" && delegationSubTab === "manage" && (
        <DelegationManager
          key={delegationPreset?.key ?? "list"}
          delegations={delegations}
          customers={customers}
          presetCustomerId={delegationPreset?.customerId ?? null}
          onCreate={async (data) => { const ok = await createDelegation(data); if (ok) setDelegationPreset(null); return ok; }}
          onUpdate={updateDelegationScope}
          onRevoke={revokeDelegationNow}
          onCopyLoginLink={copyDelegateLoginLink}
          flash={flash}
        />
      )}

      {view === "payroll" && !isDelegate && (
        <PayrollView
          reservations={allReservations}
          customerNames={payrollCustomerNames}
          openableCustomerIds={payrollOpenableIds}
          trainers={trainerOpts.map((t) => ({ key: t.key, name: t.name }))}
          delegationEmailById={delegEmailById}
          firstDay={firstDelegationDay(delegations)}
          statusLogs={statusLogMap}
          rates={payrollRates}
          deductionRate={Number(settings.deductionRate) || 0}
          onSaveRate={savePayrollRate}
          onOpenCustomer={(id) => { setCustomerDetailId(id); setCustomerDetailTab("home"); }}
          onOpenSettlement={() => { setView("delegation"); setDelegationSubTab("settle"); }}
        />
      )}

      {customerDetailId && (() => {
        const cust = customers.find((c) => c.id === customerDetailId);
        if (!cust) return null;
        const custProducts = products.filter((p) => p.customerId === cust.id);
        const custReservations = allReservations.filter((r) => r.customerId === cust.id).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
        const totalPaid = custProducts.reduce((s, p) => s + paidNow(p), 0);
        const totalUnpaid = custProducts.reduce((s, p) => s + unpaidNow(p), 0);
        const custForecasts = [...renewalForecasts].filter((f) => f.customerId === cust.id).sort((a, b) => b.targetMonth.localeCompare(a.targetMonth));
        return (
          <div className="ptm-overlay" onClick={() => setCustomerDetailId(null)}>
            <div className="ptm-sheet ptm-detail-sheet ptm-cust-modal" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-cust-modal-body">
              {/* 넓은 고객 상세: 왼쪽은 고객 요약(항상 보임), 오른쪽은 탭과 내용. 휴대폰에서는 위아래로 쌓인다. */}
              <aside className="ptm-cust-aside">
                <div className="ptm-cust-aside-top">
                  <div className="ptm-cust-avatar">{cust.name.slice(0, 1)}</div>
                  <div>
                    <div className="ptm-cust-aside-name">{cust.name}{cust.gender ? <span className="ptm-cust-aside-gender">{cust.gender === "male" ? "남" : cust.gender === "female" ? "여" : ""}</span> : null}</div>
                    <div className="ptm-cust-aside-phone">{cust.phone || "연락처 없음"}</div>
                  </div>
                </div>
                <dl className="ptm-cust-aside-info">
                  <dt>회원 등록일</dt><dd>{cust.createdAt ? koDateY(toLocalDateStr(new Date(cust.createdAt))) : "-"}</dd>
                  <dt>최근 방문일</dt><dd>{(() => { const last = custReservations.find((r) => r.status === "done"); return last ? koDateY(last.date) : "-"; })()}</dd>
                  <dt>보유 이용권</dt><dd>{custProducts.length}개{custProducts.some((p) => p.type === "session") ? ` · 잔여 ${custProducts.filter((p) => p.type === "session").reduce((s, p) => s + Math.max(0, remainingSessions(p)), 0)}회` : ""}</dd>
                  {!isDelegate && (
                    <>
                      <dt>누적 결제</dt><dd>{totalPaid.toLocaleString()}원</dd>
                      <dt>미수금</dt><dd style={totalUnpaid > 0 ? { color: "var(--coral)", fontWeight: 700 } : {}}>{totalUnpaid.toLocaleString()}원</dd>
                      {cust.birthdate && (<><dt>생년월일</dt><dd>{cust.birthdate}</dd></>)}
                      {cust.email && (<><dt>이메일</dt><dd className="ptm-cust-aside-email">{cust.email}</dd></>)}
                    </>
                  )}
                </dl>
                {!isDelegate && (
                  <div className="ptm-cust-aside-actions">
                    <button className="ptm-res-btn" onClick={() => openEditCustomer(cust)}><Pencil size={13} /> 회원 정보 수정</button>
                    <button className="ptm-res-btn" onClick={() => openDelegationFor(cust.id)}><UserCog size={13} /> 대리 레슨 지정</button>
                  </div>
                )}
                {cust.memo && <div className="ptm-detail-memo ptm-cust-aside-memo">{cust.memo}</div>}
              </aside>
              <div className="ptm-cust-main">
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">{cust.name}{cust.phone ? ` · ${cust.phone}` : ""}</span>
                <div className="ptm-actions">
                  {!isDelegate && <button className="ptm-icon-btn" title="대리 레슨 지정" onClick={() => openDelegationFor(cust.id)}><UserCog size={14} /></button>}
                  {!isDelegate && <button className="ptm-icon-btn" onClick={() => openEditCustomer(cust)}><Pencil size={14} /></button>}
                  <button className="ptm-icon-btn" onClick={() => setCustomerDetailId(null)}><X size={16} /></button>
                </div>
              </div>

              <div className="ptm-detail-tabs">
                <button className={`ptm-detail-tab ${customerDetailTab === "home" ? "active" : ""}`} onClick={() => setCustomerDetailTab("home")}>홈</button>
                {!isDelegate && <button className={`ptm-detail-tab ${customerDetailTab === "products" ? "active" : ""}`} onClick={() => setCustomerDetailTab("products")}>이용권</button>}
                {!isDelegate && <button className={`ptm-detail-tab ${customerDetailTab === "sales" ? "active" : ""}`} onClick={() => setCustomerDetailTab("sales")}>판매내역</button>}
                <button className={`ptm-detail-tab ${customerDetailTab === "workoutLog" ? "active" : ""}`} onClick={() => setCustomerDetailTab("workoutLog")}>운동일지</button>
                {!isDelegate && <button className={`ptm-detail-tab ${customerDetailTab === "signatures" ? "active" : ""}`} onClick={() => setCustomerDetailTab("signatures")}>서명</button>}
              </div>

              {customerDetailTab === "home" && (
                <>
                  <div className="ptm-detail-stats">
                    <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{koDate(toLocalDateStr(new Date(cust.createdAt || now.getTime())))}</div><div className="ptm-detail-stat-label">등록일</div></div>
                    <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{custProducts.length}개</div><div className="ptm-detail-stat-label">보유 상품</div></div>
                    {isDelegate ? (
                      <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{custProducts.filter((p) => p.type === "session").reduce((s, p) => s + Math.max(0, remainingSessions(p)), 0)}회</div><div className="ptm-detail-stat-label">잔여 횟수</div></div>
                    ) : (
                      <>
                        <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{totalPaid.toLocaleString()}원</div><div className="ptm-detail-stat-label">누적 결제금액</div></div>
                        <div className="ptm-detail-stat" style={totalUnpaid > 0 ? { color: "var(--coral)" } : {}}><div className="ptm-detail-stat-num">{totalUnpaid.toLocaleString()}원</div><div className="ptm-detail-stat-label">미수금</div></div>
                      </>
                    )}
                  </div>
                  {(cust.birthdate || cust.email) && (
                    <div className="ptm-detail-memo">
                      {cust.birthdate ? `생년월일: ${cust.birthdate}` : ""}{cust.birthdate && cust.email ? " · " : ""}{cust.email ? `이메일: ${cust.email}` : ""}
                    </div>
                  )}
                  {cust.memo && <div className="ptm-detail-memo">{cust.memo}</div>}

                  {!isDelegate && <>
                  <div className="ptm-detail-section-title">재등록 예정</div>
                  {custForecasts.length === 0 ? (
                    <div className="ptm-no-product-msg">등록된 재등록 예정이 없어요</div>
                  ) : (
                    custForecasts.map((f) => (
                      <div className="ptm-prod-row" key={f.id} style={{ marginBottom: 8 }}>
                        <div className="ptm-prod-top">
                          <div>
                            <span className="ptm-prod-name">{f.targetMonth.slice(0, 4)}년 {Number(f.targetMonth.slice(5, 7))}월</span>{" "}
                            <span className="ptm-res-badge">대기</span>
                          </div>
                          <div className="ptm-actions">
                            <button className="ptm-icon-btn" onClick={() => openEditForecast(f)}><Pencil size={14} /></button>
                            <button className="ptm-icon-btn" onClick={() => requestRemoveForecast(f.id, `${f.targetMonth.slice(0, 4)}년 ${Number(f.targetMonth.slice(5, 7))}월 재등록 예정을 삭제할까요?`)}><Trash2 size={14} /></button>
                          </div>
                        </div>
                        <div className="ptm-prod-bottom">
                          <div className="ptm-price">
                            예상 {Number(f.expectedAmount || 0).toLocaleString()}원{f.expectedSessions ? ` · ${f.expectedSessions}회` : ""}
                          </div>
                        </div>
                        {f.note && <div className="ptm-res-memo">{f.note}</div>}
                      </div>
                    ))
                  )}
                  <button className="ptm-add-product-btn" onClick={() => openNewForecast(cust.id)}><Plus size={14} /> 재등록 예정 추가</button>
                  </>}

                  <div className="ptm-detail-section-title" style={{ marginTop: 14 }}>최근 예약 · 출결 내역</div>
                  {custReservations.length === 0 ? (
                    <div className="ptm-res-empty">예약 내역이 없어요</div>
                  ) : (
                    <div className="ptm-table-wrap">
                      <table className="ptm-table">
                        <thead><tr><th>일시</th><th>상품</th><th>상태</th></tr></thead>
                        <tbody>
                          {custReservations.slice(0, isDelegate ? custReservations.length : 8).map((r) => (
                            <tr key={r.id}><td>{koDate(r.date)} {r.time}</td><td>{r.productName}</td><td>{statusLabel[r.status]}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {!isDelegate && <CustomerCancelLogs logs={cancelLogs} customerId={cust.id} todayStr={today()} />}
                </>
              )}

              {customerDetailTab === "products" && !isDelegate && (
                <div className="ptm-prod-list" style={{ marginTop: 0 }}>
                  {custProducts.length === 0 && <div className="ptm-no-product-msg">등록된 상품이 없어요</div>}
                  {(() => {
                    const { remaining, scheduled, excess } = bookingExcess(cust.id);
                    return excess > 0 ? (
                      <div className="ptm-acct-warn danger ptm-excess-warn">
                        <span>앞으로 잡힌 예약 {scheduled}건이 남은 횟수({remaining}회)보다 <b>{excess}건 많아요</b>. 이대로면 마지막 예약들은 차감할 이용권이 없어 완료할 수 없어요.</span>
                        <button className="ptm-res-btn" onClick={() => requestTrimExcessBookings(cust.id)}>남은 횟수에 맞춰 정리</button>
                      </div>
                    ) : null;
                  })()}
                  {(() => {
                    // 정렬: 지금 이용 중인 이용권을 맨 위에, 나머지는 결제(등록)일이 최근인 것부터.
                    // "이용 중" = 남은 횟수가 있고 앞으로의 예약이 이 이용권으로 잡혀 있는 것. 그런 게 없으면
                    // 다음 예약 때 자동으로 고를 이용권(잔여가 있는 것 중 가장 먼저 산 것)을 이용 중으로 본다.
                    const futureCount = (pid: string) => reservations.filter((r) => r.productId === pid && r.status === "scheduled" && r.date >= today()).length;
                    const usable = custProducts.filter((x) => !isDepleted(x));
                    let current = usable.filter((x) => futureCount(x.id) > 0);
                    if (current.length === 0) {
                      const next = [...usable].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0];
                      current = next ? [next] : [];
                    }
                    const byNewest = (a: Product, b: Product) => (b.createdAt || 0) - (a.createdAt || 0);
                    const currentIds = new Set(current.map((x) => x.id));
                    return [...current.sort(byNewest), ...custProducts.filter((x) => !currentIds.has(x.id)).sort(byNewest)]
                      .map((p) => ({ p, inUse: currentIds.has(p.id) }));
                  })().map(({ p, inUse }) => {
                    const u = urgency(p);
                    const depleted = isDepleted(p);
                    const upcoming = reservations.filter((r) => r.productId === p.id && r.status === "scheduled").length;
                    const remaining = remainingSessions(p);
                    const incomingTransfer = passTransfers.find((t) => t.recipientProductId === p.id);
                    const outgoingTransfers = passTransfers.filter((t) => t.sourceProductId === p.id);
                    return (
                      <div className={`ptm-prod-row${depleted ? " depleted" : ""}`} key={p.id}>
                        <div className="ptm-prod-top">
                          <div>
                            <span className="ptm-prod-name">{p.name}</span>{" "}
                            {inUse && <><span className="ptm-badge ptm-badge-inuse">이용 중</span>{" "}</>}
                            <span className="ptm-badge">{p.type === "session" ? "횟수권" : "기간권"}</span>{" "}
                            <span className="ptm-prod-date">{p.createdAt ? koDateY(toLocalDateStr(new Date(p.createdAt))) : ""}</span>{" "}
                            <span className={`ptm-badge ${fullyPaidNow(p) ? "" : "unpaid"}`} onClick={() => togglePaid(p.id)} style={{ cursor: "pointer" }}>{fullyPaidNow(p) ? "완납" : `미수 ${unpaidNow(p).toLocaleString()}원`}</span>{" "}
                            {incomingTransfer && (
                              <span className="ptm-badge" title={`원본: ${customers.find((c) => c.id === incomingTransfer.sourceCustomerId)?.name || "알 수 없음"}`}>
                                양도받음 · {customers.find((c) => c.id === incomingTransfer.sourceCustomerId)?.name || "알 수 없음"}
                              </span>
                            )}
                          </div>
                          <div className="ptm-actions">
                            <button className="ptm-icon-btn" title="예약 관리" onClick={() => setResSheetProductId(p.id)}><CalendarClock size={14} /></button>
                            {p.type === "session" && remaining > 0 && (
                              <button className="ptm-icon-btn" title="이용권 양도" onClick={() => setTransferSourceProductId(p.id)}><ArrowRightLeft size={14} /></button>
                            )}
                            <button className="ptm-icon-btn" onClick={() => openEditProduct(p)}><Pencil size={14} /></button>
                          </div>
                        </div>
                        <div className="ptm-gauge-row">
                          <div className="ptm-gauge-track"><div className={`ptm-gauge-fill ${u}`} style={{ width: `${progressPct(p)}%` }} /></div>
                          <div className="ptm-gauge-label">{remainLabel(p)}</div>
                        </div>
                        <div className="ptm-prod-bottom">
                          <div className="ptm-price">
                            {Number(p.price || 0).toLocaleString()}원{upcoming > 0 ? ` · 예약 ${upcoming}건 대기` : ""}
                          </div>
                          {p.type === "session" && (
                            <div className="ptm-session-btns">
                              <button className="ptm-mini-btn" onClick={() => bumpSession(p.id, -1)}><Minus size={12} /></button>
                              <span style={{ fontSize: 12, color: "#8a94a6" }}>수동조정</span>
                              <button className="ptm-mini-btn" onClick={() => bumpSession(p.id, 1)}><Plus size={12} /></button>
                            </div>
                          )}
                        </div>
                        {p.memo && <div className="ptm-prod-memo" title="이용권 메모">메모 · {p.memo}</div>}
                        {outgoingTransfers.length > 0 && (
                          <div className="ptm-prod-count">
                            {outgoingTransfers.map((t) => (
                              <div key={t.id}>→ {customers.find((c) => c.id === t.recipientCustomerId)?.name || "알 수 없음"} {t.sessionsTransferred}회 · {Number(t.amount).toLocaleString()}원 · {t.createdAt ? koDate(toLocalDateStr(new Date(t.createdAt))) : ""}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {/* 예전 "바로 추가"(openNewProduct — 계약서·서명 없이 이용권만 저장)는 되돌릴 수 있게 코드는 남기고 연결만 끊었다(2026-11-11). */}
                  <button className="ptm-add-product-btn" onClick={() => setDetailSale((prev) => ({ key: (prev?.key ?? 0) + 1, customerId: cust.id }))}><Plus size={14} /> 상품(이용권) 추가</button>
                  {archivedProducts.some((p) => p.customerId === cust.id) && (
                    <div className="ptm-acct-hint" style={{ marginTop: 8 }}>삭제된 이용권은 판매내역 탭의 “삭제된 내역 보기”에서 볼 수 있고 복구할 수 있어요.</div>
                  )}
                </div>
              )}

              {customerDetailTab === "sales" && !isDelegate && (() => {
                const salesTotal = custProducts.reduce((s, p) => s + Number(p.price || 0), 0);
                const paidTotal = custProducts.reduce((s, p) => s + paidNow(p), 0);
                const unpaidTotal = custProducts.reduce((s, p) => s + unpaidNow(p), 0);
                const createdDates = custProducts.map((p) => p.createdAt || 0).filter(Boolean).sort((a, b) => a - b);
                const firstPayDate = createdDates.length ? koDateY(toLocalDateStr(new Date(createdDates[0]))) : "-";
                const lastPayDate = createdDates.length ? koDateY(toLocalDateStr(new Date(createdDates[createdDates.length - 1]))) : "-";
                return (
                  <>
                    {usagePattern && (
                      <UsagePatternCard {...usagePattern} validDaysPerSession={SESSION_VALID_DAYS}
                        refundInProgress={custProducts.some((p) => (refundsByProduct[p.id] || []).some((r) => ["issued", "submitted"].includes(recordStatus(r))))} />
                    )}
                    {renderPendingSales(pendingSales.filter((s) => s.customerId === cust.id))}
                    <div className="ptm-detail-stats ptm-detail-stats-5">
                      <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{salesTotal.toLocaleString()}원</div><div className="ptm-detail-stat-label">누적 판매금액</div></div>
                      <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{paidTotal.toLocaleString()}원</div><div className="ptm-detail-stat-label">총 결제금액</div></div>
                      <div className="ptm-detail-stat" style={unpaidTotal > 0 ? { color: "var(--coral)" } : {}}><div className="ptm-detail-stat-num">{unpaidTotal.toLocaleString()}원</div><div className="ptm-detail-stat-label">미수금 잔액</div></div>
                      <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{firstPayDate}</div><div className="ptm-detail-stat-label">첫 결제일</div></div>
                      <div className="ptm-detail-stat"><div className="ptm-detail-stat-num">{lastPayDate}</div><div className="ptm-detail-stat-label">최근 결제일</div></div>
                    </div>
                    <div className="ptm-table-wrap">
                      {custProducts.length === 0 ? (
                        <div className="ptm-table-empty">판매 내역이 없어요</div>
                      ) : (
                        <table className="ptm-table">
                          <thead><tr><th>등록일</th><th>상품명</th><th>정가</th><th>판매가</th><th>결제수단</th><th>결제상태</th>{receipts !== null && <th>영수증</th>}<th className="ptm-sale-del-col"></th></tr></thead>
                          <tbody>
                            {[...custProducts].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((p) => {
                              const pCollections = collectionsByProduct[p.id] || [];
                              const historyOpen = payHistoryOpenId === p.id;
                              const saleDate = toLocalDateStr(new Date(p.createdAt || Date.now()));
                              return (
                              <Fragment key={p.id}>
                              <tr className="ptm-row-clickable" onClick={() => openEditProduct(p)}>
                                <td>{koDateY(toLocalDateStr(new Date(p.createdAt || Date.now())))}</td>
                                <td>{p.name}{p.memo && <div className="ptm-sale-memo" title={p.memo}>{p.memo}</div>}
                                  {refundRecords !== null && !isDelegate && (() => {
                                    const recs = refundsByProduct[p.id] || [];
                                    const last = recs[recs.length - 1];
                                    const st = last ? recordStatus(last) : null;
                                    return (
                                      <div className="rf-row-actions" onClick={(e) => e.stopPropagation()}>
                                        {st && <button className={`rf-badge s-${st}`} onClick={() => setRefundSheet({ productId: p.id, kind: last.kind })}>{last.kind === "refund" ? "환불" : "다운그레이드"} · {refundStatusLabelOf(st, !!last.submission)}</button>}
                                        {st !== "issued" && st !== "submitted" && (
                                          <>
                                            <button className="ptm-res-btn rf-mini" onClick={() => setRefundSheet({ productId: p.id, kind: "refund" })}>환불</button>
                                            <button className="ptm-res-btn rf-mini" onClick={() => setRefundSheet({ productId: p.id, kind: "downgrade" })}>다운그레이드</button>
                                          </>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td>{Number(p.listPrice ?? p.price ?? 0).toLocaleString()}원</td>
                                <td>{Number(p.price || 0).toLocaleString()}원</td>
                                <td>{paymentMethodLabel[p.paymentMethod] || "-"}</td>
                                <td>
                                  {fullyPaidNow(p) ? "완납" : <span style={{ color: "var(--coral)", fontWeight: 600 }}>미수 {unpaidNow(p).toLocaleString()}원</span>}
                                  {!fullyPaidNow(p) && collections !== null && (
                                    <button className="ptm-res-btn ptm-collect-btn" onClick={(e) => { e.stopPropagation(); openCollect(p); }}><Wallet size={12} /> 미수금 결제</button>
                                  )}
                                  {collections !== null && (
                                    <button className="ptm-pay-history-toggle" onClick={(e) => { e.stopPropagation(); setPayHistoryOpenId(historyOpen ? null : p.id); }}>
                                      결제 이력{pCollections.length > 0 ? ` ${pCollections.length + 1}` : ""} {historyOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                    </button>
                                  )}
                                </td>
                                {receipts !== null && (
                                  <td>
                                    {(receiptsByProduct[p.id] || []).length > 0 ? (
                                      <button className="ptm-receipt-btn has" onClick={(e) => { e.stopPropagation(); setReceiptView({ productId: p.id, title: `${cust.name} · ${p.name}` }); }}><Receipt size={13} /> 영수증 {receiptsByProduct[p.id].length}</button>
                                    ) : (
                                      <button className="ptm-receipt-btn" disabled={receiptUploading} onClick={(e) => { e.stopPropagation(); pickReceiptPhoto(p.id, `${cust.name} · ${p.name}`); }}><Plus size={12} /> 영수증</button>
                                    )}
                                    {signedProductIds.has(p.id) && (
                                      <button className="ptm-receipt-btn has ptm-contract-btn" onClick={(e) => { e.stopPropagation(); setReceiptView({ productId: p.id, title: `${cust.name} · ${p.name}` }); }}><FileText size={12} /> 계약서</button>
                                    )}
                                  </td>
                                )}
                                <td className="ptm-sale-del-col">
                                  <button className="ptm-sale-del-btn" title="이 판매 건 삭제(복구 가능)" onClick={(e) => { e.stopPropagation(); requestDeleteProduct(p); }}><Trash2 size={14} /></button>
                                </td>
                              </tr>
                              {historyOpen && (
                                <tr className="ptm-pay-history-row">
                                  <td colSpan={receipts !== null ? 8 : 7}>
                                    {/* 처음 결제 = 판매일 매출, 잔금 = 받은 날 매출. 취소된 잔금은 기록만 남고 매출·미수금 계산에서 빠진다. */}
                                    <table className="ptm-pay-history">
                                      <thead><tr><th>결제일</th><th>구분</th><th>금액</th><th>결제수단</th><th>상태</th><th></th></tr></thead>
                                      <tbody>
                                        <tr>
                                          <td>{koDateY(saleDate)}</td><td>처음 결제</td><td>{paidOf(p).toLocaleString()}원</td>
                                          <td>{paymentMethodLabel[p.paymentMethod] || "-"}</td><td>-</td><td></td>
                                        </tr>
                                        {pCollections.map((c) => {
                                          const logs = paymentLogsByProduct[c.id];
                                          return (
                                            <tr key={c.id} className={c.cancelledAt ? "cancelled" : ""}>
                                              <td>{koDateY(c.paidDate)}</td><td>미수금 결제</td><td>{c.amount.toLocaleString()}원</td>
                                              <td>{paymentMethodLabel[c.paymentMethod] || "-"}</td>
                                              <td>
                                                {c.cancelledAt ? <span className="ptm-acct-tag danger" title={c.cancelReason || ""}>취소됨 · {c.cancelReason}</span> : "정상"}
                                                {logs && <span className="ptm-acct-tag">수정됨{logs.length > 1 ? ` ${logs.length}` : ""}</span>}
                                              </td>
                                              <td>
                                                {!c.cancelledAt && (
                                                  <div className="ptm-pay-history-actions">
                                                    <button className="ptm-res-btn" onClick={() => openCollectionEdit(c)}><Pencil size={12} /> 수정</button>
                                                    <button className="ptm-res-btn danger" onClick={() => setCollectCancel({ collection: c, product: p, reason: "", saving: false })}><CircleX size={12} /> 결제 취소</button>
                                                  </div>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                        <tr className="ptm-pay-history-total">
                                          <td colSpan={2}>판매가 {Number(p.price || 0).toLocaleString()}원</td>
                                          <td>받은 금액 {paidNow(p).toLocaleString()}원</td>
                                          <td colSpan={3}>{fullyPaidNow(p) ? "완납" : `미수 ${unpaidNow(p).toLocaleString()}원`}</td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </td>
                                </tr>
                              )}
                              </Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                    {pendingSales.some((s) => s.customerId === cust.id && s.status === "pending") && (
                      <div className="ptm-acct-hint" style={{ marginTop: 8 }}>링크 서명 대기 중인 건은 아직 판매가 아니라 삭제 대상이 아니에요 — 위 서명 대기 목록에서 링크를 취소해주세요.</div>
                    )}
                    {archivedProducts.some((p) => p.customerId === cust.id) && (
                      <button className="ptm-sale-deleted-toggle" onClick={() => setShowDeletedSales(!showDeletedSales)}>
                        {showDeletedSales ? "삭제된 내역 숨기기" : `삭제된 내역 보기 (${archivedProducts.filter((p) => p.customerId === cust.id).length}건)`}
                      </button>
                    )}
                    {showDeletedSales && archivedProducts.some((p) => p.customerId === cust.id) && (
                      <div className="ptm-table-wrap">
                        <table className="ptm-table ptm-sale-deleted">
                          <thead><tr><th>등록일</th><th>상품명</th><th>판매가</th><th>결제금액</th><th>삭제일</th><th>사유</th><th></th></tr></thead>
                          <tbody>
                            {archivedProducts.filter((p) => p.customerId === cust.id).map((p) => (
                              <tr key={p.id}>
                                <td>{koDateY(toLocalDateStr(new Date(p.createdAt || Date.now())))}</td>
                                <td>{p.name}</td>
                                <td>{Number(p.price || 0).toLocaleString()}원</td>
                                <td>{paidNow(p).toLocaleString()}원</td>
                                <td>{koDate(toLocalDateStr(new Date(p.deletedAt || p.archivedAt || Date.now())))}</td>
                                <td>{p.deleteReason || (p.deletedAt ? "-" : "예전 보관")}</td>
                                <td><button className="ptm-res-btn" onClick={() => restoreDeletedProduct(p)}><ArchiveRestore size={13} /> 복구</button></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* 서명 모음(관리자 전용) — 대리 진행은 연보라 + "대리: 이름", 기록으로 구분이 안 되면 색 없이 "담당 구분 없음" */}
              {customerDetailTab === "signatures" && !isDelegate && (
                <div className="ptm-sig-viewtoggle ptm-type-toggle">
                  <button className={`ptm-type-btn ${sigView === "sheet" ? "active" : ""}`} onClick={() => setSigView("sheet")}>서명 시트</button>
                  <button className={`ptm-type-btn ${sigView === "list" ? "active" : ""}`} onClick={() => setSigView("list")}>목록으로 보기</button>
                </div>
              )}
              {customerDetailTab === "signatures" && !isDelegate && sigView === "sheet" && (
                <SignatureSheet
                  onAdminSignatureChanged={(u) => setReservations((prev) => prev.map((x) => (x.id === u.id ? { ...x, signatureUrl: u.signatureUrl ?? null } : x)))}
                  customerName={cust.name}
                  products={[...products, ...archivedProducts].filter((p) => p.customerId === cust.id)}
                  reservations={reservations.filter((r) => r.customerId === cust.id)}
                  transfers={passTransfers}
                  firstDay={firstDelegationDay(delegations)}
                  statusLogs={statusLogMap}
                  flash={flash}
                />
              )}
              {customerDetailTab === "signatures" && !isDelegate && sigView === "list" && (
                <SignatureGallery
                  customerName={cust.name}
                  reservations={reservations.filter((r) => r.customerId === cust.id)}
                  products={[...products, ...archivedProducts]}
                  sessionInfo={sessionInfoByRes}
                  firstDay={firstDelegationDay(delegations)}
                  statusLogs={statusLogMap}
                  flash={flash}
                />
              )}

              {customerDetailTab === "workoutLog" && (() => {
                const logs = getCustomerWorkoutLogs(allReservations, cust.id);
                const noNoteReservations = allReservations
                  .filter((r) => r.customerId === cust.id && r.status === "done" && !!r.signatureUrl && !(r.workoutNote || "").trim())
                  .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
                const NOTE_PREVIEW_LEN = 80;
                return (
                  <div className="ptm-prod-list" style={{ marginTop: 0 }}>
                    {logs.length === 0 ? (
                      <div className="ptm-no-product-msg">기록된 운동 내용이 없어요</div>
                    ) : (
                      logs.map((log) => {
                        const tags = matchBodyPartTags(log.note);
                        const isLong = log.note.length > NOTE_PREVIEW_LEN;
                        const expanded = !!expandedWorkoutNotes[log.reservationId];
                        const shownNote = isLong && !expanded ? `${log.note.slice(0, NOTE_PREVIEW_LEN)}…` : log.note;
                        const logRes = allReservations.find((r) => r.id === log.reservationId);
                        return (
                          <div
                            className="ptm-prod-row"
                            key={log.reservationId}
                            style={{ cursor: logRes ? "pointer" : undefined }}
                            onClick={() => logRes && openWorkoutNoteEditor(logRes)}
                          >
                            <div className="ptm-prod-top">
                              <span className="ptm-prod-name">{koDate(log.date)} {log.time}</span>
                              <div className="ptm-actions">
                                {tags.map((tag) => (
                                  <span className="ptm-badge" key={tag}>{tag}</span>
                                ))}
                                <Pencil size={13} color="var(--ink-dim)" />
                              </div>
                            </div>
                            <div className="ptm-res-memo" style={{ whiteSpace: "pre-wrap" }}>{shownNote}</div>
                            {isLong && (
                              <button
                                className="ptm-icon-btn"
                                style={{ width: "auto", padding: "2px 0", fontSize: 12, color: "var(--ink-dim)" }}
                                onClick={(e) => { e.stopPropagation(); setExpandedWorkoutNotes((prev) => ({ ...prev, [log.reservationId]: !expanded })); }}
                              >
                                {expanded ? "접기" : "더보기"}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                    {noNoteReservations.length > 0 && (
                      <>
                        <div className="ptm-detail-section-title" style={{ marginTop: 6 }}>운동일지 없는 완료 세션</div>
                        {noNoteReservations.map((r) => (
                          <div className="ptm-res-item" key={r.id}>
                            <div className="ptm-res-item-top">
                              <span className="ptm-res-date">{koDate(r.date)} {r.time}</span>
                              <button className="ptm-res-btn" onClick={() => openWorkoutNoteEditor(r)}>작성하기</button>
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                );
              })()}
              </div>
              </div>
            </div>
          </div>
        );
      })()}

      {showBulkImport && (
        <div className="ptm-overlay" onClick={() => setShowBulkImport(false)}>
          <div className="ptm-sheet ptm-detail-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">고객 일괄 등록</span>
              <button className="ptm-icon-btn" onClick={() => setShowBulkImport(false)}><X size={16} /></button>
            </div>
            <div className="ptm-bulk-help">
              한 줄에 한 명씩, <b>이름, 전화번호</b> 순서로 붙여넣어주세요. 콤마(,) 또는 탭으로 구분되면 자동으로 인식돼요.
              생년월일·이메일·메모까지 있으면 <b>이름, 전화번호, 생년월일, 이메일, 메모</b> 순서로 이어서 넣으시면 돼요 (없는 항목은 비워둬도 괜찮아요).
              <br />예시: <code>김민지, 010-1234-5678</code>
            </div>
            <textarea
              className="ptm-bulk-textarea"
              rows={10}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"김민지, 010-1234-5678\n박나래, 010-2345-6789\n최동비, 010-3456-7890"}
            />
            <div className="ptm-bulk-preview">
              {bulkRows.length === 0 ? "등록할 내용을 붙여넣어주세요" : `${bulkRows.length}명 인식됨${bulkDuplicatePhones > 0 ? ` · 기존 전화번호와 중복 ${bulkDuplicatePhones}건은 자동으로 건너뛰어요` : ""}`}
            </div>
            <button className="ptm-save-btn" onClick={runBulkImport}>{bulkRows.length > 0 ? `${bulkRows.length}명 일괄 등록하기` : "일괄 등록하기"}</button>
          </div>
        </div>
      )}

      {showCustomerForm && (
        <div className="ptm-overlay" onClick={() => setShowCustomerForm(false)}>
          <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{editingCustomerId ? "고객 정보 수정" : "새 고객 등록"}</span>
              <button className="ptm-icon-btn" onClick={() => setShowCustomerForm(false)}><X size={16} /></button>
            </div>
            <div className="ptm-field"><label>이름</label>
              <input value={customerForm.name} onChange={(e) => setCustomerForm({ ...customerForm, name: e.target.value })} placeholder="고객 이름" />
            </div>
            <div className="ptm-field"><label>전화번호</label>
              <input value={customerForm.phone} onChange={(e) => setCustomerForm({ ...customerForm, phone: formatPhone(e.target.value) })} placeholder="010-0000-0000" />
            </div>
            <div className="ptm-row2">
              <div className="ptm-field"><label>생년월일</label>
                <input type="date" value={customerForm.birthdate ?? ""} onChange={(e) => setCustomerForm({ ...customerForm, birthdate: e.target.value })} />
              </div>
              <div className="ptm-field"><label>이메일</label>
                <input type="email" value={customerForm.email} onChange={(e) => setCustomerForm({ ...customerForm, email: e.target.value })} placeholder="example@email.com" />
              </div>
            </div>
            <div className="ptm-field"><label>메모</label>
              <textarea rows={2} value={customerForm.memo} onChange={(e) => setCustomerForm({ ...customerForm, memo: e.target.value })} placeholder="특이사항 메모" />
            </div>
            <button className="ptm-save-btn" onClick={saveCustomer}>{editingCustomerId ? "수정 완료" : "고객 등록"}</button>
          </div>
        </div>
      )}

      {showProductForm && (
        <div className="ptm-overlay" onClick={() => setShowProductForm(false)}>
          <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{editingProductId ? "상품 정보 수정" : "새 상품(이용권) 등록"}</span>
              <button className="ptm-icon-btn" onClick={() => setShowProductForm(false)}><X size={16} /></button>
            </div>
            {catalog.length > 0 && (
              <div className="ptm-field"><label>이용권에서 불러오기 (선택 시 자동 입력 · 이후 금액 등 수정 가능)</label>
                <select
                  value={productCatalogPick}
                  onChange={(e) => {
                    const id = e.target.value;
                    setProductCatalogPick(id);
                    const item = catalog.find((c) => c.id === id);
                    if (item) {
                      const type = categoryToProductType(item.category);
                      setProductForm({
                        ...productForm,
                        name: item.name, type,
                        totalSessions: item.sessions, usedSessions: 0,
                        startDate: today(),
                        endDate: type === "period" && item.periodUnit === "day" ? addDays(today(), item.months) : addMonths(today(), item.months),
                        sessionDuration: item.sessionDuration || 50,
                        listPrice: item.price, price: item.price, paidAmount: item.price,
                      });
                    }
                  }}
                >
                  <option value="">직접 입력</option>
                  {catalog.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({formatCatalogSummary(c)})</option>
                  ))}
                </select>
              </div>
            )}
            <div className="ptm-field"><label>상품명</label>
              <input value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} placeholder="예: PT 40회, Premium Conditioning 20회" />
            </div>
            <div className="ptm-field"><label>종류</label>
              <div className="ptm-type-toggle">
                <button className={`ptm-type-btn ${productForm.type === "session" ? "active" : ""}`} onClick={() => setProductForm({ ...productForm, type: "session" })}>횟수권</button>
                <button className={`ptm-type-btn ${productForm.type === "period" ? "active" : ""}`} onClick={() => setProductForm({ ...productForm, type: "period" })}>기간권</button>
              </div>
            </div>
            {productForm.type === "session" && (nameSessionMismatch(productForm.name, productForm.totalSessions) !== null && (
              <div className="ptm-unpaid-note">이름에는 {nameSessionMismatch(productForm.name, productForm.totalSessions)}회로 적혀 있는데 총 횟수는 {productForm.totalSessions}회예요. 맞는지 꼭 확인해주세요</div>
            ))}
            {productForm.type === "session" ? (
              <div className="ptm-row3">
                <div className="ptm-field"><label>총 횟수</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={productForm.totalSessions} onChange={(e) => setProductForm({ ...productForm, totalSessions: Number(e.target.value) })} />
                </div>
                <div className="ptm-field"><label>사용한 횟수</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={productForm.usedSessions} onChange={(e) => setProductForm({ ...productForm, usedSessions: Number(e.target.value) })} />
                </div>
                <div className="ptm-field"><label>1회 시간(분)</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={productForm.sessionDuration} onChange={(e) => setProductForm({ ...productForm, sessionDuration: Number(e.target.value) })} />
                </div>
              </div>
            ) : (
              <div className="ptm-row3">
                <div className="ptm-field"><label>시작일</label>
                  <input type="date" value={productForm.startDate} onChange={(e) => setProductForm({ ...productForm, startDate: e.target.value })} />
                </div>
                <div className="ptm-field"><label>종료일</label>
                  <input type="date" value={productForm.endDate ?? ""} onChange={(e) => setProductForm({ ...productForm, endDate: e.target.value })} />
                </div>
                <div className="ptm-field"><label>1회 시간(분)</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={productForm.sessionDuration} onChange={(e) => setProductForm({ ...productForm, sessionDuration: Number(e.target.value) })} />
                </div>
              </div>
            )}
            <div className="ptm-row2">
              <div className="ptm-field"><label>정가 (원)</label>
                <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(productForm.listPrice)} onChange={(e) => setProductForm({ ...productForm, listPrice: parseNum(e.target.value) })} placeholder="0" />
              </div>
              <div className="ptm-field"><label>판매가 (고객이 내야 할 총액)</label>
                <input
                  type="text" inputMode="numeric" onFocus={(e) => e.target.select()}
                  value={fmtNum(productForm.price)}
                  onChange={(e) => {
                    const v = parseNum(e.target.value);
                    setProductForm({ ...productForm, price: v, paidAmount: editingProductId ? productForm.paidAmount : v });
                  }}
                  placeholder="0"
                />
              </div>
            </div>
            {Number(productForm.listPrice) > Number(productForm.price) && (
              <div className="ptm-discount-note">할인 {(Number(productForm.listPrice) - Number(productForm.price)).toLocaleString()}원 적용됨</div>
            )}
            <div className="ptm-field"><label>결제 수단</label>
              <div className="ptm-type-toggle">
                <button className={`ptm-type-btn ${productForm.paymentMethod === "card" ? "active" : ""}`} onClick={() => setProductForm({ ...productForm, paymentMethod: "card" })}>카드</button>
                <button className={`ptm-type-btn ${productForm.paymentMethod === "cash" ? "active" : ""}`} onClick={() => setProductForm({ ...productForm, paymentMethod: "cash" })}>현금</button>
                <button className={`ptm-type-btn ${productForm.paymentMethod === "transfer" ? "active" : ""}`} onClick={() => setProductForm({ ...productForm, paymentMethod: "transfer" })}>계좌이체</button>
              </div>
            </div>
            <div className="ptm-row2">
              <div className="ptm-field"><label>{formCollected > 0 ? "처음 결제(입금) 금액" : "결제(입금) 금액"}</label>
                <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(productForm.paidAmount)} disabled={formCollected > 0} onChange={(e) => setProductForm({ ...productForm, paidAmount: parseNum(e.target.value) })} placeholder="0" />
              </div>
              <button type="button" className="ptm-full-paid-btn" disabled={formCollected > 0} onClick={() => setProductForm({ ...productForm, paidAmount: Number(productForm.price) || 0 })}>전액 결제로 설정</button>
            </div>
            {/* 나중에 받은 잔금(미수금 결제)이 있는 판매 건은 여기서 결제금액을 바꾸면 받은 날짜 기록과 어긋나므로 잠근다. */}
            {formCollected > 0 && (
              <div className="ptm-acct-note">미수금 결제 {formCollected.toLocaleString()}원이 따로 들어와 있어 결제금액은 여기서 바꿀 수 없어요. 판매내역의 결제 이력에서 고치거나 취소해주세요.</div>
            )}
            <div className="ptm-field"><label>결제일 — 회계관리·판매내역 집계 기준일이에요</label>
              <input type="date" value={productForm.createdAt} onChange={(e) => setProductForm({ ...productForm, createdAt: e.target.value })} />
            </div>
            {Number(productForm.price) - Number(productForm.paidAmount) - formCollected > 0 && (
              <div className="ptm-unpaid-note">미수금 {(Number(productForm.price) - Number(productForm.paidAmount) - formCollected).toLocaleString()}원 남음</div>
            )}
            <div className="ptm-field"><label>메모 — 왜 이 횟수·금액인지 등 (회원에게는 보이지 않아요)</label>
              <textarea rows={3} value={productForm.memo || ""} onChange={(e) => setProductForm({ ...productForm, memo: e.target.value })} placeholder="예: 20회 + 서비스 10회, 2회 분할 결제(나머지 8월 입금)" />
            </div>
            <button className="ptm-save-btn" onClick={() => saveProduct()}>{editingProductId ? "수정 완료" : "상품 등록"}</button>
          </div>
        </div>
      )}

      {resSheetProduct && resSheetCustomer && (
        <div className="ptm-overlay" onClick={() => setResSheetProductId(null)}>
          <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{resSheetCustomer.name} · {resSheetProduct.name}</span>
              <button className="ptm-icon-btn" onClick={() => setResSheetProductId(null)}><X size={16} /></button>
            </div>
            {isDepleted(resSheetProduct) ? (
              <div className="ptm-no-product-msg" style={{ marginBottom: 14 }}>
                이 이용권은 잔여 횟수가 없어 새 예약을 추가할 수 없어요 — 이용권을 재등록하거나, 스케줄 화면에서 상담 예약으로 잡아주세요.
              </div>
            ) : (
              <>
                <div className="ptm-res-add-row">
                  <div className="ptm-field"><label>날짜</label>
                    <input type="date" value={resForm.date} onChange={(e) => setResForm({ ...resForm, date: e.target.value })} />
                  </div>
                  <div className="ptm-field"><label>시간</label>
                    <input type="time" value={resForm.time} onChange={(e) => setResForm({ ...resForm, time: e.target.value })} />
                  </div>
                  <div className="ptm-field" style={{ maxWidth: 70 }}><label>분</label>
                    <input type="number" onFocus={(e) => e.target.select()} value={resForm.duration} onChange={(e) => setResForm({ ...resForm, duration: e.target.value })} />
                  </div>
                  <button className="ptm-res-add-btn" onClick={() => addReservation(resSheetCustomer.id, resSheetProduct.id)}><Plus size={16} /></button>
                </div>
                {!isDelegate && renderTrainerSelect(resTrainer.pid === resSheetProduct.id ? resTrainer.key : OWNER_KEY, (key) => setResTrainer({ pid: resSheetProduct.id, key }))}
                {resForm.repeat === "none" && isPastDateTime(resForm.date, resForm.time) && (
                  <div className="ptm-res-actions" style={{ marginTop: -8, marginBottom: 14 }}>
                    <span className="ptm-no-product-msg" style={{ padding: 0 }}>이미 지난 시간 →</span>
                    <button className="ptm-res-btn" onClick={() => addReservation(resSheetCustomer.id, resSheetProduct.id, "done")}><Check size={12} /> 출석으로 등록</button>
                    <button className="ptm-res-btn danger" onClick={() => addReservation(resSheetCustomer.id, resSheetProduct.id, "noshow")}><UserX size={12} /> 결석으로 등록</button>
                  </div>
                )}
                <div className="ptm-repeat-row">
                  <div className="ptm-field"><label>반복</label>
                    <select value={resForm.repeat} onChange={(e) => {
                      // 횟수권 고객의 "매주"는 한 달치가 아니라 남은 횟수 전부를 요일별로 잡는 반복 예약 창으로 연다.
                      if (e.target.value === "weekly" && !isDelegate && resSheetProduct.type === "session") {
                        openRecurringFor(resSheetCustomer.id, resForm.date, resForm.time, Number(resForm.duration) || 50);
                        return;
                      }
                      setResForm({ ...resForm, repeat: e.target.value, repeatCount: getDefaultRepeatCount(e.target.value, resForm.date) });
                    }}>
                      <option value="none">안함</option>
                      <option value="daily">매일</option>
                      <option value="weekly">매주</option>
                      <option value="biweekly">2주마다</option>
                      <option value="monthly">매월</option>
                      <option value="yearly">매년</option>
                    </select>
                  </div>
                  {resForm.repeat !== "none" && (
                    <div className="ptm-field" style={{ maxWidth: 110 }}><label>반복 횟수</label>
                      <input type="number" min="1" onFocus={(e) => e.target.select()} value={resForm.repeatCount} onChange={(e) => setResForm({ ...resForm, repeatCount: e.target.value })} />
                    </div>
                  )}
                </div>
                {resForm.repeat !== "none" && (
                  <div className="ptm-discount-note">{repeatLabel[resForm.repeat]} 간격으로 총 {Math.max(1, Number(resForm.repeatCount) || 1)}회 예약이 등록돼요</div>
                )}
                <button
                  className="ptm-series-btn ghost ptm-rec-open"
                  onClick={() => openRecurringFor(resSheetCustomer.id, resForm.date, resForm.time, Number(resForm.duration) || 50)}
                >
                  ↻ 잔여 횟수만큼 반복 예약 (요일 선택 · 아직 예약 안 된 {unbookedSessions(resSheetCustomer.id, products, reservations).unbooked}회)
                </button>
              </>
            )}
            {reservations.filter((r) => r.productId === resSheetProduct.id).length === 0 ? (
              <div className="ptm-res-empty">등록된 예약이 없어요</div>
            ) : (
              [...reservations.filter((r) => r.productId === resSheetProduct.id)].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).map((r) => (
                <div className="ptm-res-item" key={r.id}>
                  <div className="ptm-res-item-top">
                    <span className="ptm-res-date">{r.date} {r.time} ({r.duration || 50}분)</span>
                    <span className={`ptm-res-badge ${r.status}`}>{statusLabel[r.status]}</span>
                  </div>
                  {r.memo && <div className="ptm-res-memo">{r.memo}</div>}
                  {r.status === "noshow" ? <span className="ptm-noshow-mark">NO SHOW</span> : r.signatureUrl && <SignatureThumb path={r.signatureUrl} />}
                  <div className="ptm-res-actions">
                    {r.status !== "done" && <button className="ptm-res-btn" onClick={() => requestCompleteReservation(r)}><Check size={12} /> 완료</button>}
                    {r.status !== "noshow" && <button className="ptm-res-btn" onClick={() => setReservationStatus(r.id, "noshow")}><UserX size={12} /> 노쇼</button>}
                    {r.status !== "cancelled" && <button className="ptm-res-btn" onClick={() => requestCancelReservation(r)}><Ban size={12} /> 취소</button>}
                    <button className="ptm-res-btn danger" onClick={() => requestDeleteReservation(r)}><Trash2 size={12} /> 삭제</button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {/* 반복 예약 창은 예약 관리 창 위에 떠야 해서 그 뒤에 둔다 */}
      {recurringSheet && (() => {
        const info = unbookedSessions(recurringSheet.customerId, products, reservations);
        return (
          <RecurringBookingSheet
            mode={recurringSheet.mode}
            customerName={customers.find((c) => c.id === recurringSheet.customerId)?.name || "고객"}
            remaining={info.remaining}
            scheduled={info.scheduled}
            unbooked={info.unbooked}
            initialStartDate={recurringSheet.startDate}
            initialRule={recurringSheet.rule}
            intro={recurringSheet.intro}
            {...bookedBreakdown(recurringSheet.customerId)}
            onConfirm={confirmRecurring}
            onClose={() => { setRecurringSheet(null); setRecTrainer(null); }}
            extra={isDelegate ? undefined : renderTrainerSelect(recTrainer ?? defaultRecTrainer, setRecTrainer, "모든 회차에 같은 담당자")}
          />
        );
      })()}

      {showQuickAdd && (
        <div className="ptm-overlay" onClick={() => setShowQuickAdd(false)}>
          <div className="ptm-sheet ptm-quick-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{quickIsMisc ? "새 일정 등록" : "새 예약 등록"} · {koDate(quickForm.date)} {quickForm.time}</span>
              <button className="ptm-icon-btn" onClick={() => setShowQuickAdd(false)}><X size={16} /></button>
            </div>

            <div className="ptm-type-toggle" style={{ marginBottom: 14 }}>
              <button className={`ptm-type-btn ${!quickIsNew && !quickIsMisc ? "active" : ""}`} onClick={() => { setQuickIsNew(false); setQuickIsMisc(false); }}>등록 회원<span className="ptm-hide-m"> 예약하기</span></button>
              {!isDelegate && <button className={`ptm-type-btn ${quickIsNew ? "active" : ""}`} onClick={() => { setQuickIsNew(true); setQuickIsMisc(false); setQuickForm({ ...quickForm, customerId: "", productId: "" }); setQuickSearch(""); }}>미등록 회원<span className="ptm-hide-m"> 추가하기</span></button>}
              {!isDelegate && <button className={`ptm-type-btn ${quickIsMisc ? "active" : ""}`} onClick={() => { setQuickIsMisc(true); setQuickIsNew(false); setQuickForm({ ...quickForm, customerId: "", productId: "", memo: "" }); setQuickSearch(""); }}>기타 일정</button>}
            </div>

            {quickIsMisc && (
              <div className="ptm-field"><label>제목</label>
                <input value={quickForm.memo} onChange={(e) => setQuickForm({ ...quickForm, memo: e.target.value })} placeholder="예: 팀 미팅, 외부 일정" autoFocus />
              </div>
            )}

            {!quickIsMisc && (quickIsNew ? (
              <div className="ptm-row2">
                <div className="ptm-field"><label>이름</label>
                  <input value={walkInName} onChange={(e) => setWalkInName(e.target.value)} placeholder="신규 고객 이름" autoFocus />
                </div>
                <div className="ptm-field"><label>휴대폰 번호</label>
                  <input value={walkInPhone} onChange={(e) => setWalkInPhone(formatPhone(e.target.value))} placeholder="010-0000-0000" />
                </div>
              </div>
            ) : !quickForm.customerId ? (
              <div className="ptm-field"><label>고객 검색</label>
                <input value={quickSearch} onChange={(e) => setQuickSearch(e.target.value)} placeholder="이름 또는 전화번호" autoFocus />
                {quickSearch.trim() && (
                  <div className="ptm-cust-search-results">
                    {quickMatches.length === 0 ? (
                      <div className="ptm-cust-result" style={{ cursor: "default" }}>검색 결과가 없어요</div>
                    ) : (
                      quickMatches.map((c) => (
                        <div key={c.id} className="ptm-cust-result" onClick={() => {
                          const pid = pickActiveProductId(c.id);
                          const picked = products.find((p) => p.id === pid);
                          setQuickForm({ ...quickForm, customerId: c.id, productId: pid, duration: picked ? picked.sessionDuration || 50 : quickForm.duration });
                          // 반복 "매주"를 먼저 골라 둔 상태에서 횟수권 회원을 고르면 바로 남은 횟수 반복 창으로
                          if (!isDelegate && quickForm.repeat === "weekly" && picked && picked.type === "session") {
                            openRecurringFor(c.id, quickForm.date, quickForm.time, picked.sessionDuration || Number(quickForm.duration) || 50);
                            setShowQuickAdd(false);
                            resetQuickAddState();
                          }
                          setQuickSearch("");
                        }}>
                          <span>{c.name}</span><span className="ptm-cust-result-phone">{c.phone}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="ptm-selected-chip">
                <div><span className="ptm-selected-chip-name">{quickCustomer?.name}</span><span className="ptm-selected-chip-phone">{quickCustomer?.phone}</span></div>
                <button className="ptm-change-btn" onClick={() => setQuickForm({ ...quickForm, customerId: "", productId: "" })}>변경</button>
              </div>
            ))}

            {quickIsNew && (
              <div className="ptm-no-product-msg">
                신규 고객으로 등록되며, 이 예약은 상담/OT 성격의 임시 예약으로 잡혀요. PT 상품은 등록 후 고객관리에서 추가해주세요.
              </div>
            )}

            {!quickIsNew && quickForm.customerId && (
              <div className="ptm-field"><label>예약할 이용권<span className="ptm-hide-m"> (등록순으로 잔여 있는 것을 자동 선택 — 필요하면 직접 변경)</span></label>
                {quickAvailableProducts.length === 0 ? (
                  <div className="ptm-no-product-msg">현재 사용 가능한 이용권이 없어요 — 세션 차감 없는 상담 예약으로 등록됩니다</div>
                ) : (
                  <select
                    value={quickForm.productId}
                    onChange={(e) => {
                      const p = products.find((x) => x.id === e.target.value);
                      setQuickForm({ ...quickForm, productId: e.target.value, duration: p ? p.sessionDuration || 50 : quickForm.duration });
                    }}
                  >
                    <option value="">상품 선택</option>
                    {quickAvailableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type === "session" ? `잔여 ${remainingSessions(p)}/${p.totalSessions}` : `~${p.endDate}`} · {Number(p.price || 0).toLocaleString()}원)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* 휴대폰에서는 날짜·시간 한 줄, 그 아래 담당자·반복을 나란히(한 화면에 보이게). PC는 감싸기만 하고 배치는 그대로. */}
            <div className="ptm-quick-grid">
            {/* 담당자(관리자 화면만, 기타 일정 제외) — 기본은 대표(나) */}
            {!isDelegate && !quickIsMisc && renderTrainerSelect(quickTrainer, setQuickTrainer)}

            <div className="ptm-row3">
              <div className="ptm-field"><label>날짜</label>
                <input type="date" value={quickForm.date} onChange={(e) => setQuickForm({ ...quickForm, date: e.target.value })} />
              </div>
              <div className="ptm-field"><label>시간</label>
                <input type="time" value={quickForm.time} onChange={(e) => setQuickForm({ ...quickForm, time: e.target.value })} />
              </div>
              <div className="ptm-field"><label>시간(분)</label>
                <input type="number" onFocus={(e) => e.target.select()} value={quickForm.duration} onChange={(e) => setQuickForm({ ...quickForm, duration: e.target.value })} />
              </div>
            </div>
            <div className="ptm-repeat-row">
              <div className="ptm-field"><label>반복</label>
                <select value={quickForm.repeat} onChange={(e) => {
                  // 횟수권이 있는 기존 고객의 "매주"는 남은 횟수 전부를 요일별로 잡는 반복 예약 창으로 연다.
                  if (e.target.value === "weekly" && !isDelegate && !quickIsMisc && !quickIsNew && quickForm.customerId
                    && products.some((p) => p.customerId === quickForm.customerId && p.type === "session")) {
                    openRecurringFor(quickForm.customerId, quickForm.date, quickForm.time, Number(quickForm.duration) || 50);
                    setShowQuickAdd(false);
                    return;
                  }
                  setQuickForm({ ...quickForm, repeat: e.target.value, repeatCount: getDefaultRepeatCount(e.target.value, quickForm.date) });
                }}>
                  <option value="none">안함</option>
                  <option value="daily">매일</option>
                  <option value="weekly">매주</option>
                  <option value="biweekly">2주마다</option>
                  <option value="monthly">매월</option>
                  <option value="yearly">매년</option>
                </select>
              </div>
              {quickForm.repeat !== "none" && (
                <div className="ptm-field" style={{ maxWidth: 110 }}><label>반복 횟수</label>
                  <input type="number" min="1" onFocus={(e) => e.target.select()} value={quickForm.repeatCount} onChange={(e) => setQuickForm({ ...quickForm, repeatCount: e.target.value })} />
                </div>
              )}
            </div>
            </div>
            {quickForm.repeat !== "none" && (
              <div className="ptm-discount-note">{repeatLabel[quickForm.repeat]} 간격으로 총 {Math.max(1, Number(quickForm.repeatCount) || 1)}회 예약이 등록돼요</div>
            )}
            {!isDelegate && !quickIsMisc && !quickIsNew && quickForm.customerId && (
              <button
                className="ptm-series-btn ghost ptm-rec-open"
                onClick={() => {
                  openRecurringFor(quickForm.customerId, quickForm.date, quickForm.time, Number(quickForm.duration) || 50);
                  setShowQuickAdd(false);
                }}
              >
                ↻ 잔여 횟수만큼 반복 예약 (요일 선택 · 아직 예약 안 된 {unbookedSessions(quickForm.customerId, products, reservations).unbooked}회)
              </button>
            )}
            {!quickIsMisc && (
              <div className="ptm-field"><label>메모</label>
                <input value={quickForm.memo} onChange={(e) => setQuickForm({ ...quickForm, memo: e.target.value })} placeholder="선택 입력" />
              </div>
            )}
            {quickIsMisc ? (
              <button className="ptm-save-btn" onClick={() => addQuickReservation()}>일정 등록</button>
            ) : !isDelegate && quickForm.repeat === "none" && isPastDateTime(quickForm.date, quickForm.time) ? (
              <>
                <div className="ptm-no-product-msg">이미 지난 시간이에요 — 예약 대신 바로 출석/결석으로 기록할 수 있어요</div>
                <div className="ptm-row2">
                  <button className="ptm-save-btn" style={{ marginTop: 0, background: "var(--teal)" }} onClick={() => addQuickReservation("done")}>출석으로 등록</button>
                  <button className="ptm-save-btn" style={{ marginTop: 0, background: "var(--coral)" }} onClick={() => addQuickReservation("noshow")}>결석으로 등록</button>
                </div>
                <button className="ptm-series-btn ghost" onClick={() => addQuickReservation()}>그래도 예약(대기)으로 등록</button>
              </>
            ) : (
              <button className="ptm-save-btn" onClick={() => addQuickReservation()}>예약하기</button>
            )}
          </div>
        </div>
      )}

      {showCatalogForm && (
        <div className="ptm-overlay" onClick={() => setShowCatalogForm(false)}>
          <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{editingCatalogId ? "이용권 수정" : "새 이용권 만들기"}</span>
              <button className="ptm-icon-btn" onClick={() => setShowCatalogForm(false)}><X size={16} /></button>
            </div>
            <div className="ptm-field"><label>카테고리</label>
              <select value={catalogForm.category} onChange={(e) => setCatalogForm({ ...catalogForm, category: e.target.value as CatalogCategory })}>
                {CATALOG_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
            </div>
            <div className="ptm-field"><label>이용권 이름</label>
              <input value={catalogForm.name} onChange={(e) => setCatalogForm({ ...catalogForm, name: e.target.value })} placeholder="예: PT 10회 1개월" />
            </div>
            {isCountBased(catalogForm.category) && (nameSessionMismatch(catalogForm.name, catalogForm.sessions) !== null && (
              <div className="ptm-unpaid-note">이름에는 {nameSessionMismatch(catalogForm.name, catalogForm.sessions)}회로 적혀 있는데 총 횟수는 {catalogForm.sessions}회예요. 맞는지 꼭 확인해주세요</div>
            ))}
            {isCountBased(catalogForm.category) ? (
              <div className="ptm-row3">
                <div className="ptm-field"><label>횟수</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={catalogForm.sessions} onChange={(e) => setCatalogForm({ ...catalogForm, sessions: Number(e.target.value) })} />
                </div>
                <div className="ptm-field"><label>기간(개월)</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={catalogForm.months} onChange={(e) => setCatalogForm({ ...catalogForm, months: Number(e.target.value) })} />
                </div>
                <div className="ptm-field"><label>규정 가격(원)</label>
                  <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(catalogForm.price)} onChange={(e) => setCatalogForm({ ...catalogForm, price: parseNum(e.target.value) })} />
                </div>
              </div>
            ) : (
              <div className="ptm-row3">
                <div className="ptm-field"><label>기간</label>
                  <input type="number" onFocus={(e) => e.target.select()} value={catalogForm.months} onChange={(e) => setCatalogForm({ ...catalogForm, months: Number(e.target.value) })} />
                </div>
                <div className="ptm-field"><label>단위</label>
                  <div className="ptm-type-toggle">
                    <button className={`ptm-type-btn ${catalogForm.periodUnit === "month" ? "active" : ""}`} onClick={() => setCatalogForm({ ...catalogForm, periodUnit: "month" })}>개월</button>
                    <button className={`ptm-type-btn ${catalogForm.periodUnit === "day" ? "active" : ""}`} onClick={() => setCatalogForm({ ...catalogForm, periodUnit: "day" })}>일</button>
                  </div>
                </div>
                <div className="ptm-field"><label>규정 가격(원)</label>
                  <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(catalogForm.price)} onChange={(e) => setCatalogForm({ ...catalogForm, price: parseNum(e.target.value) })} />
                </div>
              </div>
            )}
            {isCountBased(catalogForm.category) && (
              <div className="ptm-field"><label>1회 세션 시간(분)</label>
                <input type="number" onFocus={(e) => e.target.select()} value={catalogForm.sessionDuration} onChange={(e) => setCatalogForm({ ...catalogForm, sessionDuration: Number(e.target.value) })} placeholder="예: 50, 90, 100" />
              </div>
            )}
            <button className="ptm-save-btn" onClick={() => saveCatalogItem()}>{editingCatalogId ? "수정 완료" : "이용권 등록"}</button>
          </div>
        </div>
      )}

      {showForecastForm && (
        <div className="ptm-overlay" onClick={() => setShowForecastForm(false)}>
          <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{editingForecastId ? "재등록 예정 수정" : "재등록 예정 등록"}</span>
              <button className="ptm-icon-btn" onClick={() => setShowForecastForm(false)}><X size={16} /></button>
            </div>
            <div className="ptm-field"><label>고객</label>
              <select value={forecastForm.customerId} onChange={(e) => setForecastForm({ ...forecastForm, customerId: e.target.value })}>
                <option value="">고객 선택</option>
                {[...customers].sort((a, b) => a.name.localeCompare(b.name, "ko")).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>
                ))}
              </select>
            </div>
            <div className="ptm-field"><label>목표 월</label>
              <input type="month" value={forecastForm.targetMonth} onChange={(e) => setForecastForm({ ...forecastForm, targetMonth: e.target.value })} />
            </div>
            <div className="ptm-row2">
              <div className="ptm-field"><label>예상 세션</label>
                <input type="number" onFocus={(e) => e.target.select()} value={forecastForm.expectedSessions} onChange={(e) => setForecastForm({ ...forecastForm, expectedSessions: e.target.value })} placeholder="선택 입력" />
              </div>
              <div className="ptm-field"><label>예상 금액(원)</label>
                <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(forecastForm.expectedAmount)} onChange={(e) => setForecastForm({ ...forecastForm, expectedAmount: parseNum(e.target.value) })} placeholder="0" />
              </div>
            </div>
            <div className="ptm-field"><label>메모 (트레이닝 방향성, 리뉴 계획 등)</label>
              <textarea rows={3} value={forecastForm.note} onChange={(e) => setForecastForm({ ...forecastForm, note: e.target.value })} placeholder="예: 컨디셔닝 위주 운동중, 다음달 재등록 예정" />
            </div>
            <button className="ptm-save-btn" onClick={saveForecast}>{editingForecastId ? "수정 완료" : "등록"}</button>
          </div>
        </div>
      )}


      {ctxMenu && (() => {
        const r = ctxMenu.reservation;
        const cust = customers.find((c) => c.id === r.customerId);
        const menuLeft = Math.min(ctxMenu.x, window.innerWidth - 236);
        const openUpward = ctxMenu.y > window.innerHeight * 0.55;
        // 메뉴 높이는 남은 화면 높이까지만 — 넘치면 메뉴 안에서 스크롤된다(예전엔 화면 밖으로 잘려 아래 항목을 못 눌렀다).
        // 휴대폰은 누른 위치와 상관없이 화면 아래쪽 시트로 띄운다(CSS .ptm-ctx-menu.sheet).
        const posStyle = isMobileSchedule
          ? {}
          : openUpward
            ? { left: menuLeft, bottom: Math.max(8, window.innerHeight - ctxMenu.y), top: "auto", maxHeight: Math.max(160, ctxMenu.y - 16) }
            : { left: menuLeft, top: Math.max(8, ctxMenu.y), bottom: "auto", maxHeight: Math.max(160, window.innerHeight - Math.max(8, ctxMenu.y) - 8) };
        return (
          <div className={`ptm-ctx-overlay${isMobileSchedule ? " sheet" : ""}`} onClick={() => setCtxMenu(null)}>
            <div className={`ptm-ctx-menu${isMobileSchedule ? " sheet" : ""}`} style={posStyle} onClick={(e) => e.stopPropagation()}>
              <div className="ptm-ctx-header">
                <div className="ptm-ctx-header-time">{r.time}-{minToTime(timeToMin(r.time) + (r.duration || 50))} · {statusLabel[r.status]}</div>
                <div className="ptm-ctx-header-sub">{r.type === "misc" ? r.customerName : `${r.customerName} · ${r.productName}`}</div>
                {(() => {
                  const info = sessionInfoByRes.get(r.id);
                  if (!info || !r.customerId) return null;
                  const totalRemain = products.filter((x) => x.customerId === r.customerId && x.type === "session").reduce((s, x) => s + Math.max(0, remainingSessions(x)), 0);
                  return <div className="ptm-ctx-header-sub">{info.productName} · {info.no}/{info.total}회차{r.status === "scheduled" ? "(예정)" : ""} · 잔여 {info.remain}회{totalRemain !== info.remain ? ` · 전체 잔여 ${totalRemain}회` : ""}</div>;
                })()}
              </div>
              {r.type === "misc" ? (
                <>
                  <button className="ptm-ctx-item" onClick={() => { requestCancelReservation(r); setCtxMenu(null); }}>취소 상태로 변경</button>
                  {!isDelegate && r.status !== "cancelled" && <button className="ptm-ctx-item sub" onClick={() => { requestCancelWithMemo(r); setCtxMenu(null); }}>사유 적고 취소</button>}
                  <div className="ptm-ctx-divider" />
                  <button className="ptm-ctx-item" onClick={() => { openTimeEdit(r); setCtxMenu(null); }}>제목·날짜·시간 수정</button>
                  <div className="ptm-ctx-divider" />
                  <button className="ptm-ctx-item danger" onClick={() => { requestDeleteReservation(r); setCtxMenu(null); }}>일정 삭제</button>
                </>
              ) : (
                <>
                  <button className="ptm-ctx-item" onClick={() => { requestCompleteReservation(r); setCtxMenu(null); }}>출석(완료) 상태로 변경</button>
                  <button className="ptm-ctx-item" onClick={() => { setReservationStatus(r.id, "noshow"); setCtxMenu(null); }}>노쇼 상태로 변경</button>
                  <button className="ptm-ctx-item" onClick={() => { requestCancelReservation(r); setCtxMenu(null); }}>취소 상태로 변경</button>
                  {!isDelegate && r.status !== "cancelled" && <button className="ptm-ctx-item sub" onClick={() => { requestCancelWithMemo(r); setCtxMenu(null); }}>사유 적고 취소</button>}
                  <div className="ptm-ctx-divider" />
                  <button className="ptm-ctx-item" onClick={() => { openTimeEdit(r); setCtxMenu(null); }}>날짜·시간 수정</button>
                  <div className="ptm-ctx-divider" />
                  <button className="ptm-ctx-item" onClick={() => { setCustomerDetailId(r.customerId); setCustomerDetailTab("home"); setCtxMenu(null); }}>고객 정보 보기</button>
                  {!isDelegate && (
                    <>
                      {r.productId && <button className="ptm-ctx-item" onClick={() => { setResSheetProductId(r.productId); setCtxMenu(null); }}>예약 내역 보기 · 수정</button>}
                      <button className="ptm-ctx-item" onClick={() => { if (cust?.phone) window.open(`sms:${cust.phone}`, "_blank"); setCtxMenu(null); }}>문자(SMS) 보내기</button>
                      <div className="ptm-ctx-divider" />
                      <button className="ptm-ctx-item danger" onClick={() => { requestDeleteReservation(r); setCtxMenu(null); }}>예약 삭제</button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })()}

      {gridHover && !hoverInfo && (() => {
        const idx = weekDates.indexOf(gridHover.date);
        const left = Math.min(gridHover.x + 16, window.innerWidth - 180);
        const top = Math.max(8, gridHover.y - 34);
        return (
          <div className="ptm-grid-hover-tag" style={{ left, top }}>
            {idx >= 0 ? `${dayLabels[idx]}요일 ` : ""}{koDate(gridHover.date)} · {gridHover.time}
          </div>
        );
      })()}

      {hoverInfo && (() => {
        const r = hoverInfo.reservation;
        const left = Math.min(hoverInfo.x + 14, window.innerWidth - 270);
        const top = Math.min(hoverInfo.y + 14, window.innerHeight - 340);
        if (r.type === "misc") {
          return (
            <div
              className="ptm-hover-card"
              style={{ left, top }}
              onMouseEnter={cancelHideHoverInfo}
              onMouseLeave={scheduleHideHoverInfo}
            >
              <div className="ptm-hover-head">{r.time}-{minToTime(timeToMin(r.time) + (r.duration || 50))} · {statusLabel[r.status]}{(r.columnCount ?? 1) > 1 ? " · 동시예약" : ""}</div>
              <div className="ptm-hover-row"><span>구분</span><span>기타 일정</span></div>
              <div className="ptm-hover-row"><span>제목</span><span>{r.customerName}</span></div>
            </div>
          );
        }
        const cust = customers.find((c) => c.id === r.customerId);
        const product = products.find((p) => p.id === r.productId);
        const custProducts = products.filter((p) => p.customerId === r.customerId);
        const otherProducts = custProducts.filter((p) => p.id !== r.productId);
        const totalRemainAll = custProducts.reduce((s, p) => s + (p.type === "session" ? remainingSessions(p) : 0), 0);
        const totalSessionsAll = custProducts.reduce((s, p) => s + (p.type === "session" ? p.totalSessions : 0), 0);
        return (
          <div
            className="ptm-hover-card"
            style={{ left, top }}
            onMouseEnter={cancelHideHoverInfo}
            onMouseLeave={scheduleHideHoverInfo}
          >
            <div className="ptm-hover-head">{r.time}-{minToTime(timeToMin(r.time) + (r.duration || 50))} · {statusLabel[r.status]}{(r.columnCount ?? 1) > 1 ? " · 동시예약" : ""}</div>
            <div className="ptm-hover-row"><span>구분</span><span>개인레슨</span></div>
            <div className="ptm-hover-row"><span>속성</span><span>{!product ? "상담" : product.type === "period" ? "기간제" : "횟수제"}</span></div>
            <div className="ptm-hover-row"><span>이름</span><span className="ptm-hover-link" onClick={() => { setCustomerDetailId(r.customerId); setCustomerDetailTab("home"); setHoverInfo(null); }}>{r.customerName}</span></div>
            <div className="ptm-hover-row"><span>예약상태</span><span>{statusLabel[r.status]}</span></div>
            <div className="ptm-hover-row"><span>전화번호</span><span>{cust?.phone || "-"}</span></div>
            <div className="ptm-hover-row"><span>상품명</span><span>{r.productName}</span></div>
            {product?.type === "session" && (
              <>
                <div className="ptm-hover-row"><span>총 횟수</span><span>{product.totalSessions}회</span></div>
                <div className="ptm-hover-row"><span>잔여횟수</span><span>{remainingSessions(product)}회</span></div>
              </>
            )}
            <div className="ptm-hover-divider">이용권 요약 정보</div>
            <div className="ptm-hover-row"><span>기타 보유 이용권</span><span>{otherProducts.length === 0 ? "없음" : otherProducts.map((p) => p.name).join(", ")}</span></div>
            <div className="ptm-hover-row"><span>총 잔여/횟수</span><span>{totalRemainAll}/{totalSessionsAll}</span></div>
            <div className="ptm-hover-row"><span>이용권 총 개수</span><span>{custProducts.length}개</span></div>
            <button className="ptm-hover-link-btn" onClick={() => { setCustomerDetailId(r.customerId); setCustomerDetailTab("home"); setHoverInfo(null); }}>고객 정보 보기 →</button>
          </div>
        );
      })()}

      {timeEditRes && (
        <div className="ptm-overlay" onClick={() => setTimeEditRes(null)}>
          <div className="ptm-sheet" style={{ maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{timeEditRes.type === "misc" ? "기타 일정 수정" : isDelegate ? "날짜·시간 수정" : "예약 수정"}</span>
              <button className="ptm-icon-btn" onClick={() => setTimeEditRes(null)}><X size={16} /></button>
            </div>
            {timeEditRes.type === "misc" ? (
              <div className="ptm-field"><label>제목</label>
                <input value={timeEditForm.title} onChange={(e) => setTimeEditForm({ ...timeEditForm, title: e.target.value })} placeholder="예: 팀 미팅, 외부 일정" autoFocus />
              </div>
            ) : (
              <div className="ptm-no-product-msg" style={{ marginTop: -6 }}>{timeEditRes.customerName} · {timeEditRes.productName}</div>
            )}
            <div className="ptm-field"><label>날짜</label>
              <input type="date" value={timeEditForm.date} onChange={(e) => setTimeEditForm({ ...timeEditForm, date: e.target.value })} />
            </div>
            <div className="ptm-field"><label>시간</label>
              <div className="ptm-row2">
                <select value={timeEditForm.hour} onChange={(e) => setTimeEditForm({ ...timeEditForm, hour: e.target.value })}>
                  {hourOptions.map((h) => <option key={h} value={h}>{h}시</option>)}
                </select>
                <select value={timeEditForm.minute} onChange={(e) => setTimeEditForm({ ...timeEditForm, minute: e.target.value })}>
                  {minuteOptions.map((m) => <option key={m} value={m}>{m}분</option>)}
                </select>
              </div>
            </div>
            <div className="ptm-field"><label>진행 시간(분) — 50분이 기본이지만 직접 바꿀 수 있어요</label>
              <input type="number" min="1" onFocus={(e) => e.target.select()} value={timeEditForm.duration} onChange={(e) => setTimeEditForm({ ...timeEditForm, duration: e.target.value })} placeholder="50" />
            </div>
            {!isDelegate && timeEditRes.type !== "misc" && renderTrainerSelect(timeEditForm.trainer, (key) => setTimeEditForm({ ...timeEditForm, trainer: key }))}
            {!isDelegate && timeEditRes.type !== "misc" && timeEditRes.seriesId && (
              <div className="ptm-field"><label>반복 예약 — 바꿀 범위(날짜·시간·담당자)</label>
                <div className="ptm-type-toggle">
                  <button className={`ptm-type-btn ${timeEditScope === "one" ? "active" : ""}`} onClick={() => setTimeEditScope("one")}>이 회차만</button>
                  <button className={`ptm-type-btn ${timeEditScope === "following" ? "active" : ""}`} onClick={() => setTimeEditScope("following")}>이 회차 이후 전체</button>
                </div>
              </div>
            )}
            <button className="ptm-save-btn" onClick={saveTimeEdit}>저장</button>
          </div>
        </div>
      )}

      {workoutNoteEditRes && (
        <div className="ptm-overlay" onClick={() => setWorkoutNoteEditRes(null)}>
          <div className="ptm-sheet" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">운동일지 {workoutNoteEditRes.workoutNote?.trim() ? "수정" : "작성"}</span>
              <button className="ptm-icon-btn" onClick={() => setWorkoutNoteEditRes(null)}><X size={16} /></button>
            </div>
            <div className="ptm-no-product-msg" style={{ marginTop: -6 }}>{koDate(workoutNoteEditRes.date)} {workoutNoteEditRes.time}</div>
            <div className="ptm-field">
              <label>운동 내용</label>
              <textarea
                rows={5}
                value={workoutNoteDraft}
                onChange={(e) => setWorkoutNoteDraft(e.target.value)}
                placeholder="오늘 진행한 운동 내용을 적어주세요"
                autoFocus
              />
            </div>
            <button className="ptm-save-btn" onClick={saveWorkoutNote}>저장</button>
          </div>
        </div>
      )}

      {seriesPrompt && (
        <div className="ptm-overlay" onClick={() => setSeriesPrompt(null)}>
          <div className="ptm-sheet ptm-series-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">반복 예약 {seriesPrompt.action === "cancel" ? "취소" : "삭제"}</span>
              <button className="ptm-icon-btn" onClick={() => setSeriesPrompt(null)}><X size={16} /></button>
            </div>
            <p className="ptm-series-desc">
              이 예약은 반복 등록된 일정이에요. {seriesPrompt.reservation.date} 예약만 {seriesPrompt.action === "cancel" ? "취소" : "삭제"}할까요, 이후 반복되는 예약도 전부 {seriesPrompt.action === "cancel" ? "취소" : "삭제"}할까요?
            </p>
            {seriesPrompt.action === "cancel" && !isDelegate && (
              <input className="ptm-cl-memo-input" placeholder="취소 사유 (선택 · 비워도 돼요)" value={seriesMemo} onChange={(e) => setSeriesMemo(e.target.value)} />
            )}
            <button className="ptm-series-btn" onClick={() => applySeriesChoice("this")}>이 예약만 {seriesPrompt.action === "cancel" ? "취소" : "삭제"}</button>
            <button className="ptm-series-btn danger" onClick={() => applySeriesChoice("future")}>이후 모든 반복 예약 {seriesPrompt.action === "cancel" ? "취소" : "삭제"}</button>
            <button className="ptm-series-btn ghost" onClick={() => setSeriesPrompt(null)}>그만두기</button>
          </div>
        </div>
      )}

      {cancelMemoRes && (
        <div className="ptm-overlay" onClick={() => setCancelMemoRes(null)}>
          <div className="ptm-sheet ptm-series-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">사유 적고 취소</span>
              <button className="ptm-icon-btn" onClick={() => setCancelMemoRes(null)}><X size={16} /></button>
            </div>
            <p className="ptm-series-desc">{cancelMemoRes.label} 예약을 취소해요. 사유는 취소 내역에 함께 남아요(비워도 돼요).</p>
            <input className="ptm-cl-memo-input" autoFocus placeholder="취소 사유 (선택)" value={cancelMemoRes.memo}
              onChange={(e) => setCancelMemoRes({ ...cancelMemoRes, memo: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") submitCancelWithMemo(); }} />
            <button className="ptm-series-btn danger" onClick={submitCancelWithMemo}>예약 취소</button>
            <button className="ptm-series-btn ghost" onClick={() => setCancelMemoRes(null)}>그만두기</button>
          </div>
        </div>
      )}
      {showCancelLogs && !isDelegate && (
        <CancelLogsSheet logs={cancelLogs} trainerOpts={trainerOpts} todayStr={today()} onClose={() => setShowCancelLogs(false)} />
      )}

      <input id="ptm-receipt-input" type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => onReceiptFileChosen(e.currentTarget)} />
      {refundSheet && !isDelegate && (() => {
        const rp = products.find((x) => x.id === refundSheet.productId);
        if (!rp) return null;
        const rc = customers.find((c) => c.id === rp.customerId);
        return (
          <RefundSheet
            key={`${rp.id}-${(refundsByProduct[rp.id] || []).length}`}
            product={rp}
            customerName={rc?.name ?? ""}
            kind={refundSheet.kind}
            records={refundsByProduct[rp.id] || []}
            received={getPaidAmount(rp) + (collected[rp.id] || 0)}
            {...(() => {
              const tOut = passTransfers.filter((t) => t.sourceProductId === rp.id).reduce((sum, t) => sum + (Number(t.sessionsTransferred) || 0), 0);
              const a = autoUsedSessions({ productUsed: rp.usedSessions || 0, lessonCount: reservations.filter((r) => r.productId === rp.id && countsAsUsed(r.status)).length, transferredOut: tOut });
              return { usedAuto: a.auto, usedLessons: a.lessons };
            })()}
            isTransferredIn={passTransfers.some((t) => t.recipientProductId === rp.id)}
            transferredOutSessions={passTransfers.filter((t) => t.sourceProductId === rp.id).reduce((sum, t) => sum + (Number(t.sessionsTransferred) || 0), 0)}
            onClose={() => setRefundSheet(null)}
            onChanged={reloadRefunds}
            flash={flash}
          />
        );
      })()}
      {receiptView && (
        <div className="ptm-overlay" onClick={() => setReceiptView(null)}>
          <div className="ptm-sheet ptm-receipt-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">영수증·계약서 · {receiptView.title}</span>
              <button className="ptm-icon-btn" onClick={() => setReceiptView(null)}><X size={16} /></button>
            </div>
            {(() => {
              const rp = products.find((x) => x.id === receiptView.productId);
              const rc = rp ? customers.find((c) => c.id === rp.customerId) : undefined;
              return <ContractDownload product={rp} customerName={rc?.name ?? ""} flash={flash} />;
            })()}
            <div className="ptm-contract-dl-title">결제 영수증</div>
            {(receiptsByProduct[receiptView.productId] || []).length === 0 && <div className="ptm-no-product-msg">붙인 영수증 사진이 없어요</div>}
            {(receiptsByProduct[receiptView.productId] || []).map((r) => (
              <div key={r.id} className="ptm-receipt-item">
                <ReceiptImage path={r.path} />
                <div className="ptm-receipt-meta">
                  <span>{new Date(r.createdAt).toLocaleString("ko-KR")} 저장</span>
                  <button className="ptm-res-btn danger" onClick={() => requestRemoveReceipt(r)}>지우기</button>
                </div>
              </div>
            ))}
            <button className="ptm-save-btn" disabled={receiptUploading} onClick={() => pickReceiptPhoto(receiptView.productId, receiptView.title)}>
              {receiptUploading ? "저장 중..." : "영수증 사진 추가 (촬영 또는 앨범)"}
            </button>
          </div>
        </div>
      )}

      {replaceOffer && (() => {
        const o = replaceOffer;
        const chosen = o.candidates.find((x) => x.id === o.chosenId) || o.candidates[0];
        const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(`${chosen.date}T00:00:00`).getDay()];
        return (
          <div className="ptm-overlay" onClick={() => !o.saving && setReplaceOffer(null)}>
            <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">남은 횟수만큼 이미 예약돼 있어요</span>
                <button className="ptm-icon-btn" onClick={() => !o.saving && setReplaceOffer(null)}><X size={16} /></button>
              </div>
              <div className="ptm-acct-reason">추가할 레슨: {koDateY(o.date)} {o.time}</div>
              {o.candidates.length > 1 && (
                <div className="ptm-field"><label>취소할 반복 회차 (반복 묶음마다 가장 마지막 회차)</label>
                  <select value={o.chosenId} onChange={(e) => setReplaceOffer({ ...o, chosenId: e.target.value })}>
                    {o.candidates.map((c) => <option key={c.id} value={c.id}>{c.date} {c.time} 회차</option>)}
                  </select>
                </div>
              )}
              <div className="ptm-acct-warn danger"><b>{chosen.date}({wd}) {chosen.time}</b> 회차가 취소되고 이 레슨이 등록됩니다.</div>
              <div className="ptm-acct-note">취소된 회차는 지우지 않고 &quot;추가 레슨 등록으로 취소됨&quot;으로 남아요. 남은 횟수는 바뀌지 않아요(차감은 완료할 때만).</div>
              <div className="ptm-row2">
                <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} disabled={o.saving} onClick={() => setReplaceOffer(null)}>등록하지 않기</button>
                <button className="ptm-save-btn" style={{ marginTop: 0 }} disabled={o.saving} onClick={confirmReplaceOffer}>{o.saving ? "처리 중..." : "마지막 회차 취소하고 등록"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {detailSale && (() => {
        const saleCustomer = customers.find((c) => c.id === detailSale.customerId);
        if (!saleCustomer) return null;
        const close = () => setDetailSale(null);
        return (
          <div className="ptm-overlay" onClick={close}>
            <div className="ptm-sheet ptm-sale-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">상품(이용권) 추가 · {saleCustomer.name}</span>
                <button className="ptm-icon-btn" onClick={close}><X size={16} /></button>
              </div>
              <ProductSaleWizard
                key={detailSale.key}
                fixedCustomer={saleCustomer}
                customers={customers}
                catalog={catalog}
                onSaleComplete={async (customer: Customer, product: Product) => {
                  await afterSaleComplete(customer, product);
                  setDetailSale(null);
                  setCustomerDetailId(customer.id);
                  setCustomerDetailTab("products");
                }}
                onLinkCreated={(sale) => { setDetailSale(null); handleLinkCreated(sale); }}
                flash={flash}
                onStaleApp={() => setNewVersion(true)}
              />
            </div>
          </div>
        );
      })()}

      {collect && (() => {
        const c = collect;
        const p = c.product;
        const after = collectRemaining - c.amount;
        const close = () => !c.saving && setCollect(null);
        const summary = `${c.customerName} · ${p.name} · 미수금 ${collectRemaining.toLocaleString()}원 → ${Math.max(0, after).toLocaleString()}원, ${koDateY(c.date)} 매출 +${c.amount.toLocaleString()}원`;
        return (
          <div className="ptm-overlay" onClick={close}>
            <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">{c.step === "input" ? "미수금 결제" : c.step === "date" ? "결제일 확인" : "결제 내용 확인"}</span>
                <button className="ptm-icon-btn" onClick={close}><X size={16} /></button>
              </div>
              <div className="ptm-acct-edit-who">{c.customerName} · {p.name} · 판매 {collectSaleDate ? koDateY(collectSaleDate) : "-"}</div>
              {c.step === "input" ? (
                <>
                  <div className="ptm-acct-unpaid has">남은 미수금 {collectRemaining.toLocaleString()}원 (판매가 {Number(p.price || 0).toLocaleString()}원 · 받은 금액 {paidNow(p).toLocaleString()}원)</div>
                  <div className="ptm-row2">
                    <div className="ptm-field"><label>결제금액 (원)</label>
                      <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(c.amount)} onChange={(e) => setCollect({ ...c, amount: parseNum(e.target.value) })} placeholder="0" />
                    </div>
                    <button type="button" className="ptm-full-paid-btn" onClick={() => setCollect({ ...c, amount: collectRemaining })}>전액 결제</button>
                  </div>
                  <div className="ptm-field"><label>결제일 — 이 날짜 매출로 잡혀요</label>
                    <input type="date" value={c.date} min={collectSaleDate || undefined} onChange={(e) => e.target.value && setCollect({ ...c, date: e.target.value })} />
                  </div>
                  <div className="ptm-field"><label>결제수단</label>
                    <div className="ptm-type-toggle">
                      {(["card", "cash", "transfer"] as PaymentMethod[]).map((m) => (
                        <button key={m} className={`ptm-type-btn ${c.method === m ? "active" : ""}`} onClick={() => setCollect({ ...c, method: m })}>{paymentMethodLabel[m]}</button>
                      ))}
                    </div>
                  </div>
                  {collectError && <div className="ptm-acct-warn danger">{collectError}</div>}
                  {!collectError && collectDateNote && <div className="ptm-acct-warn">{collectDateNote}</div>}
                  <button className="ptm-save-btn" disabled={!!collectError} onClick={() => setCollect({ ...c, step: collectNeedsDateConfirm ? "date" : "confirm" })}>다음 — 결제 내용 확인</button>
                </>
              ) : c.step === "date" ? (
                <>
                  <div className="ptm-acct-warn danger">
                    {c.date > today() ? "미래 날짜예요. " : "이번 달이 아닌 날짜예요. "}이 금액은 {koDateY(c.date)} 매출로 잡힙니다
                    {c.date < today() && ` — 이미 지난 ${Number(c.date.slice(5, 7))}월 매출 숫자가 ${c.amount.toLocaleString()}원 늘어나요`}.
                  </div>
                  <div className="ptm-acct-note">날짜가 맞으면 계속, 아니면 이전으로 돌아가 결제일을 고쳐주세요.</div>
                  <div className="ptm-row2">
                    <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} onClick={() => setCollect({ ...c, step: "input" })}>이전</button>
                    <button className="ptm-save-btn" style={{ marginTop: 0 }} onClick={() => setCollect({ ...c, step: "confirm" })}>날짜 맞아요, 계속</button>
                  </div>
                </>
              ) : (
                <>
                  <ul className="ptm-acct-diff"><li>{summary}</li><li>결제수단 {paymentMethodLabel[c.method]}</li></ul>
                  {after <= 0 && <div className="ptm-acct-note">미수금이 0원이 되어 &ldquo;완납&rdquo;으로 바뀌어요.</div>}
                  <div className="ptm-acct-note">처음 결제한 금액은 원래 판매일 매출 그대로예요. 이용권 횟수·잔여 세션·서명·예약은 바뀌지 않아요.</div>
                  <div className="ptm-row2">
                    <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} disabled={c.saving} onClick={() => setCollect({ ...c, step: "input" })}>이전</button>
                    <button className="ptm-save-btn" style={{ marginTop: 0 }} disabled={c.saving || !!collectError} onClick={saveCollect}>{c.saving ? "저장 중..." : "결제 저장"}</button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {collectCancel && (() => {
        const cc = collectCancel;
        const close = () => !cc.saving && setCollectCancel(null);
        const before = unpaidNow(cc.product);
        return (
          <div className="ptm-overlay" onClick={close}>
            <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">미수금 결제 취소</span>
                <button className="ptm-icon-btn" onClick={close}><X size={16} /></button>
              </div>
              <div className="ptm-acct-edit-who">{customers.find((x) => x.id === cc.product.customerId)?.name || ""} · {cc.product.name}</div>
              <ul className="ptm-acct-diff">
                <li>{koDateY(cc.collection.paidDate)} 매출 −{cc.collection.amount.toLocaleString()}원 ({paymentMethodLabel[cc.collection.paymentMethod]})</li>
                <li>미수금 {before.toLocaleString()}원 → {(before + cc.collection.amount).toLocaleString()}원</li>
              </ul>
              <div className="ptm-acct-note">기록은 지워지지 않고 &ldquo;취소됨&rdquo;으로 남아요. 이용권 횟수·잔여 세션·서명·예약은 바뀌지 않아요.</div>
              <div className="ptm-field"><label>취소 사유 (필수)</label>
                <input value={cc.reason} onChange={(e) => setCollectCancel({ ...cc, reason: e.target.value })} placeholder="예: 금액 잘못 입력, 중복 입력" />
              </div>
              <div className="ptm-row2">
                <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} disabled={cc.saving} onClick={close}>닫기</button>
                <button className="ptm-save-btn" style={{ marginTop: 0 }} disabled={cc.saving || !cc.reason.trim()} onClick={saveCollectCancel}>{cc.saving ? "처리 중..." : "결제 취소"}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {collectEdit && collectEditInfo && (() => {
        const ce = collectEdit;
        const info = collectEditInfo;
        const close = () => !ce.saving && setCollectEdit(null);
        return (
          <div className="ptm-overlay" onClick={close}>
            <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">{ce.confirming ? "수정 내용 확인" : "미수금 결제 수정"}</span>
                <button className="ptm-icon-btn" onClick={close}><X size={16} /></button>
              </div>
              <div className="ptm-acct-edit-who">{customers.find((x) => x.id === ce.product.customerId)?.name || ""} · {ce.product.name} · 판매 {info.saleDate ? koDateY(info.saleDate) : "-"}</div>
              {!ce.confirming ? (
                <>
                  <div className="ptm-field"><label>결제금액 (원) — 최대 {info.max.toLocaleString()}원</label>
                    <input type="text" inputMode="numeric" onFocus={(e) => e.target.select()} value={fmtNum(ce.amount)} onChange={(e) => setCollectEdit({ ...ce, amount: parseNum(e.target.value) })} />
                  </div>
                  <div className="ptm-field"><label>결제일 — 이 날짜 매출로 잡혀요</label>
                    <input type="date" value={ce.date} min={info.saleDate || undefined} onChange={(e) => e.target.value && setCollectEdit({ ...ce, date: e.target.value })} />
                  </div>
                  <div className="ptm-field"><label>결제수단</label>
                    <div className="ptm-type-toggle">
                      {(["card", "cash", "transfer"] as PaymentMethod[]).map((m) => (
                        <button key={m} className={`ptm-type-btn ${ce.method === m ? "active" : ""}`} onClick={() => setCollectEdit({ ...ce, method: m })}>{paymentMethodLabel[m]}</button>
                      ))}
                    </div>
                  </div>
                  <div className="ptm-field"><label>수정 사유 (선택)</label>
                    <input value={ce.reason} onChange={(e) => setCollectEdit({ ...ce, reason: e.target.value })} placeholder="예: 입금일 착오" />
                  </div>
                  {info.error && <div className="ptm-acct-warn danger">{info.error}</div>}
                  <button className="ptm-save-btn" disabled={!!info.error || info.lines.length === 0} onClick={() => setCollectEdit({ ...ce, confirming: true })}>
                    {info.lines.length === 0 ? "바뀐 내용이 없어요" : "다음 — 바뀌는 내용 확인"}
                  </button>
                </>
              ) : (
                <>
                  <ul className="ptm-acct-diff">{info.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                  {info.monthMove && <div className="ptm-acct-warn">{info.monthMove}</div>}
                  {ce.reason.trim() && <div className="ptm-acct-reason">사유: {ce.reason.trim()}</div>}
                  <div className="ptm-acct-note">고치기 전/후 값이 수정 이력에 남아요. 이용권 횟수·잔여 세션·서명·예약은 바뀌지 않아요.</div>
                  <div className="ptm-row2">
                    <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} disabled={ce.saving} onClick={() => setCollectEdit({ ...ce, confirming: false })}>이전</button>
                    <button className="ptm-save-btn" style={{ marginTop: 0 }} disabled={ce.saving} onClick={saveCollectEdit}>{ce.saving ? "저장 중..." : "수정 저장"}</button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {prodDelete && (() => {
        const d = prodDelete;
        const p = d.product;
        const paid = paidNow(p); // 처음 결제 + 잔금(잔금도 판매 건과 함께 매출에서 빠졌다가 복구하면 돌아온다)
        const reason = deleteReasonOf(d);
        const close = () => !d.saving && setProdDelete(null);
        return (
          <div className="ptm-overlay" onClick={close}>
            <div className="ptm-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">{d.blocked ? "삭제할 수 없어요" : d.step === 1 ? "판매 건 삭제" : "마지막 확인"}</span>
                <button className="ptm-icon-btn" onClick={close}><X size={16} /></button>
              </div>
              <div className="ptm-acct-edit-who">{d.customerName} · {p.name}</div>
              {d.blocked ? (
                <>
                  <div className="ptm-acct-warn danger">{d.blocked}</div>
                  <button className="ptm-save-btn" onClick={close}>확인</button>
                </>
              ) : d.step === 1 ? (
                <>
                  <ul className="ptm-acct-diff">
                    <li>고객 {d.customerName}</li>
                    <li>상품 {p.name}{p.type === "session" ? ` · ${p.totalSessions}회` : ""}</li>
                    <li>판매가 {Number(p.price || 0).toLocaleString()}원 · 결제금액 {paid.toLocaleString()}원</li>
                    <li>등록일 {p.createdAt ? koDateY(toLocalDateStr(new Date(p.createdAt))) : "-"}</li>
                  </ul>
                  <div className="ptm-acct-warn">삭제하면 이 고객의 잔여 횟수와 {p.createdAt ? `${new Date(p.createdAt).getMonth() + 1}월` : "이번 달"} 매출에서 빠집니다. 삭제된 내역에서 언제든 복구할 수 있어요.</div>
                  {(collectionsByProduct[p.id] || []).some((c) => !c.cancelledAt) && (
                    <div className="ptm-acct-warn">
                      이 건의 미수금 결제(잔금)도 함께 매출에서 빠져요:{" "}
                      {(collectionsByProduct[p.id] || []).filter((c) => !c.cancelledAt).map((c) => `${koDateY(c.paidDate)} ${c.amount.toLocaleString()}원`).join(", ")}
                      . 복구하면 함께 돌아와요.
                    </div>
                  )}
                  {d.signed && <div className="ptm-acct-warn danger">서명된 계약서가 있는 건입니다.</div>}
                  {d.linkedRes.length > 0 && (
                    <div className="ptm-acct-warn danger">
                      이 이용권으로 잡힌 앞으로의 예약 {d.linkedRes.length}건은 그대로 남아요. 완료할 때 이 고객의 다른 유효한 이용권에서 차감되고, 없으면 완료가 막혀요.
                      <ul className="ptm-acct-diff" style={{ margin: "6px 0 0" }}>
                        {d.linkedRes.slice(0, 8).map((r) => <li key={r.id}>{koDate(r.date)} {r.time}</li>)}
                        {d.linkedRes.length > 8 && <li>외 {d.linkedRes.length - 8}건</li>}
                      </ul>
                    </div>
                  )}
                  {d.overflow > 0 && <div className="ptm-acct-warn danger">삭제하면 앞으로 잡힌 PT 예약이 남은 횟수보다 {d.overflow}건 많아져요. 예약은 자동으로 바뀌지 않아요.</div>}
                  <div className="ptm-field"><label>삭제 사유</label>
                    <div className="ptm-type-toggle">
                      {["중복 입력", "잘못 입력", "기타"].map((k) => (
                        <button key={k} className={`ptm-type-btn ${d.reasonKind === k ? "active" : ""}`} onClick={() => setProdDelete({ ...d, reasonKind: k })}>{k}</button>
                      ))}
                    </div>
                  </div>
                  {d.reasonKind === "기타" && (
                    <div className="ptm-field"><label>기타 사유</label>
                      <input value={d.reasonText} onChange={(e) => setProdDelete({ ...d, reasonText: e.target.value })} placeholder="사유를 적어주세요" />
                    </div>
                  )}
                  <button className="ptm-save-btn ptm-danger-btn" disabled={!reason} onClick={() => setProdDelete({ ...d, step: 2, nameInput: "" })}>
                    {reason ? "삭제하시겠습니까?" : "삭제 사유를 골라주세요"}
                  </button>
                </>
              ) : (
                <>
                  <div className="ptm-acct-reason">사유: {reason}</div>
                  {paid > 0 ? (
                    <div className="ptm-field"><label>결제금액 {paid.toLocaleString()}원이 있는 건이에요. 확인을 위해 고객 이름 &quot;{d.customerName}&quot;을(를) 그대로 입력해주세요</label>
                      <input value={d.nameInput} onChange={(e) => setProdDelete({ ...d, nameInput: e.target.value })} placeholder={d.customerName} autoFocus />
                    </div>
                  ) : (
                    <div className="ptm-acct-note">결제금액 0원인 건이에요. 아래 버튼을 한 번 더 누르면 삭제돼요.</div>
                  )}
                  <div className="ptm-row2">
                    <button className="ptm-series-btn ghost" style={{ marginTop: 0 }} disabled={d.saving} onClick={() => setProdDelete({ ...d, step: 1 })}>이전</button>
                    <button className="ptm-save-btn ptm-danger-btn" style={{ marginTop: 0 }}
                      disabled={d.saving || (paid > 0 && d.nameInput.trim() !== d.customerName.trim())}
                      onClick={confirmDeleteProduct}>
                      {d.saving ? "삭제 중..." : "정말 삭제"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {trainerAsk && (
        <div className="ptm-overlay" onClick={() => closeTrainerAsk(false)}>
          <div className="ptm-sheet ptm-series-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">{trainerAsk.title}</span>
              <button className="ptm-icon-btn" onClick={() => closeTrainerAsk(false)}><X size={16} /></button>
            </div>
            <p className="ptm-series-desc">{trainerAsk.message}</p>
            <div className="ptm-confirm-actions">
              <button autoFocus className="ptm-series-btn" onClick={() => closeTrainerAsk(false)}>취소</button>
              <button className="ptm-series-btn primary" onClick={() => closeTrainerAsk(true)}>{trainerAsk.label}</button>
            </div>
          </div>
        </div>
      )}

      {confirmState && (
        <div className="ptm-overlay" onClick={() => setConfirmState(null)}>
          <div className="ptm-sheet ptm-series-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ptm-sheet-head">
              <span className="ptm-sheet-title">정말 삭제하시겠습니까?</span>
              <button className="ptm-icon-btn" onClick={() => setConfirmState(null)}><X size={16} /></button>
            </div>
            <p className="ptm-series-desc">{confirmState.message}</p>
            <div className="ptm-confirm-actions">
              <button autoFocus className="ptm-series-btn" onClick={() => setConfirmState(null)}>취소</button>
              <button
                className="ptm-series-btn danger"
                onClick={() => {
                  confirmState.onConfirm();
                  setConfirmState(null);
                }}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {signatureRes && (
        <SignatureModal
          title={`${signatureRes.customerName || customers.find((c) => c.id === signatureRes.customerId)?.name || "고객"} · 출석 서명`}
          onCancel={() => setSignatureRes(null)}
          onSubmit={submitSignatureAndComplete}
        />
      )}

      {transferSourceProductId && (() => {
        const sourceProduct = products.find((p) => p.id === transferSourceProductId);
        if (!sourceProduct) return null;
        return (
          <PassTransferModal
            customers={customers}
            sourceProduct={sourceProduct}
            onClose={() => setTransferSourceProductId(null)}
            onComplete={refetchAfterTransfer}
            flash={flash}
          />
        );
      })()}

      {sessionCardResId && (() => {
        const res = reservations.find((r) => r.id === sessionCardResId);
        const product = res && products.find((p) => p.id === res.productId);
        const customer = res && customers.find((c) => c.id === res.customerId);
        if (!res || !product || !customer) return null;
        const history = [...reservations]
          .filter((r) => r.productId === product.id && (r.status === "done" || r.status === "noshow"))
          .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
        const remaining = Math.max(0, remainingSessions(product));
        // 총 등록 횟수만큼 자리를 미리 깔아두고(수기 사인지처럼) 앞에서부터 채워, 등록한 세션 전체와
        // 그중 어디까지 진행됐는지를 한 화면에서 볼 수 있게 한다. 50회면 1~25 왼쪽 / 26~50 오른쪽,
        // 30회면 1~15 / 16~30 식으로 반씩 나눈다.
        // usedSessions(수동조정 포함 누적 사용횟수)가 실제 예약 기록(history) 건수보다 많을 수 있다 —
        // 서명 기능 이전에 수기로 진행했거나 수동(+/-)으로 조정된 세션들. 그런 자리는 앞쪽에 채우고
        // "check"로 표시해, 진짜 서명 기록이 있는 최근 세션들과 구분한다.
        const total = product.type === "session" ? Number(product.totalSessions) || 0 : 0;
        const half = Math.ceil(total / 2);
        const historyCount = history.length;
        const usedCount = Math.max(0, Math.min(total, Number(product.usedSessions) || 0));
        const extraUsedCount = Math.max(0, usedCount - historyCount);
        // 이용권 양도로 넘긴 횟수도 usedSessions에 포함돼 있어, 그대로 두면 출석한 것처럼 "check"로 보인다.
        // 기록 없는 사용분 중 양도분은 따로 떼어 서명 기록 뒤에 "양도"로 표시한다.
        const transferredOut = passTransfers.filter((t) => t.sourceProductId === product.id).reduce((s, t) => s + t.sessionsTransferred, 0);
        const transferredCount = Math.min(transferredOut, extraUsedCount);
        const manualUsedCount = extraUsedCount - transferredCount;
        const slots = Array.from({ length: total }, (_, i) => {
          if (i < manualUsedCount) return { used: true, res: null, transferred: false };
          const hIdx = i - manualUsedCount;
          if (hIdx < historyCount) return { used: true, res: history[hIdx], transferred: false };
          return hIdx - historyCount < transferredCount ? { used: true, res: null, transferred: true } : { used: false, res: null, transferred: false };
        });
        const renderSlotRows = (slotArr: { used: boolean; res: Reservation | null; transferred: boolean }[], offset: number) => slotArr.map((slot, i) => {
          const r = slot.res;
          return (
            <tr key={offset + i} className={r && r.id === res.id ? "ptm-session-card-highlight" : ""}>
              <td>{offset + i + 1}</td>
              <td>{r ? `${koDate(r.date)} ${r.time}` : "-"}</td>
              <td>{r && r.status === "noshow" ? <span className="ptm-noshow-mark">NO SHOW</span> : r && r.signatureUrl ? <SignatureThumb path={r.signatureUrl} /> : slot.transferred ? "양도" : (slot.used ? "check" : "-")}</td>
            </tr>
          );
        });
        return (
          <div className="ptm-overlay" onClick={() => setSessionCardResId(null)}>
            <div className={`ptm-sheet ptm-session-card-sheet ${total > 0 ? "ptm-session-card-wide" : ""}`} onClick={(e) => e.stopPropagation()}>
              <div className="ptm-sheet-head">
                <span className="ptm-sheet-title">{customer.name} · {product.name} 출석 카드</span>
                <button className="ptm-icon-btn" onClick={() => setSessionCardResId(null)}><X size={16} /></button>
              </div>
              {product.type === "session" && (
                <>
                  {/* 서명 직후 휴대폰으로 고객에게 바로 보여주는 큰 숫자: 남은 횟수 / 총 횟수 */}
                  <div className="ptm-session-big">
                    {res.status === "done" && sessionInfoByRes.get(res.id) && (
                      <div className="ptm-session-big-label">오늘 {sessionInfoByRes.get(res.id)?.no}회차 완료</div>
                    )}
                    <div className="ptm-session-big-num"><b>{remaining}</b><span>회 남음</span></div>
                    <div className="ptm-session-big-sub">총 {product.totalSessions}회 중 {product.usedSessions}회 사용</div>
                  </div>
                  <div className="ptm-gauge-row">
                    <div className="ptm-gauge-track"><div className={`ptm-gauge-fill ${urgency(product)}`} style={{ width: `${progressPct(product)}%` }} /></div>
                    <div className="ptm-gauge-label">{product.usedSessions} / {product.totalSessions}회 사용</div>
                  </div>
                  {remaining <= 3 && (
                    <div className="ptm-session-card-warn">
                      {remaining === 0 ? "세션을 모두 사용했어요 — 재등록을 안내해보세요" : `남은 세션 ${remaining}회 — 재등록을 안내해보세요`}
                    </div>
                  )}
                </>
              )}
              {total > 0 ? (
                <div className="ptm-session-card-cols">
                  <div className="ptm-table-wrap">
                    <table className="ptm-table">
                      <thead><tr><th>No.</th><th>일자</th><th>회원서명</th></tr></thead>
                      <tbody>{renderSlotRows(slots.slice(0, half), 0)}</tbody>
                    </table>
                  </div>
                  <div className="ptm-table-wrap">
                    <table className="ptm-table">
                      <thead><tr><th>No.</th><th>일자</th><th>회원서명</th></tr></thead>
                      <tbody>{renderSlotRows(slots.slice(half), half)}</tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="ptm-table-wrap" style={{ marginTop: 12 }}>
                  <table className="ptm-table">
                    <thead><tr><th>No.</th><th>일자</th><th>회원서명</th></tr></thead>
                    <tbody>
                      {history.map((r, i) => (
                        <tr key={r.id} className={r.id === res.id ? "ptm-session-card-highlight" : ""}>
                          <td>{i + 1}</td>
                          <td>{koDate(r.date)} {r.time}</td>
                          <td>{r.status === "noshow" ? <span className="ptm-noshow-mark">NO SHOW</span> : r.signatureUrl ? <SignatureThumb path={r.signatureUrl} /> : "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <button className="ptm-save-btn" onClick={() => setSessionCardResId(null)}>확인</button>
            </div>
          </div>
        );
      })()}

      {toast && <div className="ptm-toast">{toast}</div>}
    </div>
  );
}
