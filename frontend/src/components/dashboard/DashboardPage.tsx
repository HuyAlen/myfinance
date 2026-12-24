"use client";

import { CategoryIcon, CategoryLabel, type CategoryIdentity } from "@/src/components/categories/CategoryIcon";
import { WalletIdentity, type WalletLogoIdentity } from "@/src/components/wallets/WalletBrandLogo";
import { useAccountDateFormat } from "@/src/lib/date/dateFormatPreference";
import { useAccountFinancialTargets } from "@/src/lib/settings/useAccountFinancialTargets";
import { formatDateFromDate, formatISODateForDisplay, type DateDisplayFormat } from "@/src/lib/date/dateDisplay";

import { calculateEmergencyCoverageSnapshot } from "@/src/services/finance/emergencyCoverage";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { supabase } from "@/src/lib/supabase";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { getFinanceScopeRevision } from "@/src/services/finance/householdService";
import { captureFinanceReadScope, isFinanceReadScopeCurrent, readScopedSavingsAccounts, readScopedSavingsMovements } from "@/src/services/finance/scopedSavingsReads";
import { readCompleteRows } from "@/src/lib/finance/readCompleteRows";
import { getCommandAnalyticsRange, mergeCommandRecurringLedger, resolveCommandForecast, selectLiquidRecurringSchedules, type CommandValidation } from "@/src/lib/finance/commandSnapshot";
import { getForecastWindowEnd } from "@/src/services/finance/analytics/decisionIntelligence";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import { formatCompactVND } from "./dashboardFormat";
import { DashboardChartDatum, DashboardChartLinkHint } from "./DashboardChartTooltip";
import { markInstant, measureAndReport } from "@/src/lib/performance/performanceMarks";
import { reportPerformanceMetric } from "@/src/lib/performance/performanceReporter";
import {
  dashboardPerfNow,
  emitDashboardMilestone,
  logDashboardOperationStart,
  measureDashboardQuery,
  nextDashboardOperationId,
  supabaseResultStatus,
  type DashboardOperationContext,
  type DashboardOperationTrigger,
} from "@/src/lib/performance/dashboardPerfDebug";
import {
  beginPeriodGeneration,
  isBudgetAttentionReady,
  isDataHealthReady,
  isMonthEndCloseoutReady,
  isMonthlyProgressReady,
  isRecentActivityReady,
  isRecurringSupportReady,
  isNewPeriodContext,
  isStalePeriodGeneration,
  shouldMarkReady,
} from "@/src/lib/dashboard/dashboardReadiness";
import { buildDashboardBudgetAttention } from "@/src/lib/dashboard/dashboardBudgetAttention";
import {
  buildCanonicalNetWorthTrend,
  getNetWorthHistoryChangeRate,
  summarizeCanonicalNetWorthHistory,
} from "@/src/lib/dashboard/netWorthHistory";
import {
  buildDashboardComparison,
  isComparisonWindowLoaded,
  resolveMonthComparisonWindow,
} from "@/src/lib/dashboard/dashboardPeriodComparison";
import {
  buildFinanceDataHealth,
  buildFinanceReviewInbox,
  buildMonthEndCloseout,
  buildSafeToSpend,
  countInvalidRecurringSchedules,
  expandRecurringScheduleOccurrences,
  buildInvestmentAllocationOverview,
  buildMonthlySpendingPace,
  buildNetWorthAttribution,
  buildRecurringCashForecast,
  type FinanceReviewReason,
} from "@/src/lib/dashboard/dashboardIntelligence";
import { buildCashFlowForecast } from "@/src/lib/finance/cashFlowForecast";
import {
  buildRecurringMoneySchedules,
  excludeRecordedRecurringOccurrences,
  toRecurringScheduleInputs,
} from "@/src/lib/recurring/recurringMoney";
import {
  buildRecurringDueActions,
  summarizeRecurringDueActions,
} from "@/src/lib/recurring/recurringDueAction";
import {
  buildFinanceNotifications,
  getCurrentLocalMonthKey,
} from "@/src/lib/notifications/financeNotifications";
import {
  buildActionableFinanceAlerts,
  getActionableAlertPriorityLabel,
} from "@/src/lib/notifications/actionableFinanceAlerts";
import { buildFinanceActionCenter } from "@/src/lib/dashboard/financeActionCenter";
import {
  applyTransactionReviewAcknowledgements,
  readTransactionReviewAcknowledgements,
} from "@/src/lib/transactions/transactionReviewWorkflow";
import { getTransactionReviewAcknowledgementKeys } from "@/src/services/finance/transactionReviewStorage";
import {
  MONTH_END_REVIEW_HISTORY_STORAGE_KEY,
  createMonthEndReviewHistoryRecord,
  getMonthEndReviewAttentionCount,
  persistMonthEndReviewHistory,
  readMonthEndReviewHistory,
  upsertMonthEndReviewHistory,
  type MonthEndReviewHistoryRecord,
} from "@/src/lib/month-end/monthEndReviewHistory";
import {
  buildBudgetsHref,
  buildGoalsHref,
  buildSavingsHref,
  buildTransactionsHref,
} from "@/src/lib/navigation/financeNavigation";
import {
  isInternalTransferTransaction,
  isInvestmentManagedTransaction,
} from "@/src/lib/transactions/transactionClassification";
import {
  DASHBOARD_CUSTOMIZATION_SECTIONS,
  DASHBOARD_CUSTOMIZATION_STORAGE_KEY,
  createDefaultDashboardCustomization,
  getDashboardSectionOrder,
  isDashboardSectionVisible,
  moveDashboardSection,
  reorderDashboardSection,
  persistDashboardCustomization,
  readDashboardCustomization,
  toggleDashboardSection,
  type DashboardCustomization,
  type DashboardSectionId,
} from "@/src/lib/dashboard/dashboardCustomization";

import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  CircleAlert,
  Eye,
  EyeOff,
  GripVertical,
  Info,
  Landmark,
  PiggyBank,
  ShieldCheck,
  Target,
  TrendingUp,
  Wallet,
  ReceiptText,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";

import {
  getBudgets,
  getCategories,
  getDebts,
  getGoals,
  getInvestments,
  getNetWorthSnapshotsInRange,
  getForexAccounts,
  getForexCashTransactions,
  getGoalFundingTransactions,
  getRecurringScheduleTransactions,
  getTransactionsInRange,
  getWallets,
} from "@/src/services/finance/financeStorage";

import { buildBudgetPeriodRollupsFromTransactions, getExpenseBudgetRollups, summarizeBudgetRollups } from "@/src/components/budgets/budgetPeriodRollup";
import {
  buildCategorySpendingData,
  buildMonthlyCashFlowData,
  calculateBudgetSpendingCollection,
  calculateDashboardSummary,
  calculateFinanceFlowSnapshot,
  calculateFinancialStructureSummary,
  calculateGoalFundingSnapshot,
  deriveBudgetSpendingStatus,
  filterByDateRange,
  filterTransactionsByDateRange,
  formatVND,
  calculateForexPerformanceSnapshot,
} from "@/src/services/finance/financeCalculations";

import type {
  Budget,
  Category,
  Debt,
  Goal,
  Investment,
  NetWorthSnapshot,
  ForexAccount,
  ForexCashTransaction,
  Transaction,
  Wallet as WalletType,
  SavingAccount,
} from "@/src/types/finance";

const LOCAL_UI_MODE =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";

// Net Worth / Cash Flow charts are below-the-fold, so recharts is code-split
// into its own chunk instead of shipping with the initial Dashboard bundle.
const NetWorthTrendChart = dynamic(() => import("./NetWorthTrendChart"), {
  ssr: false,
  loading: () => (
    <div className="mt-2 h-[208px] animate-pulse rounded-2xl bg-slate-100 sm:h-[256px]" />
  ),
});
const DashboardVisualOverview = dynamic(() => import("./DashboardVisualOverview"), {
  ssr: false,
  loading: () => <div className="h-80 animate-pulse rounded-3xl bg-[#F0F6FC]" />,
});
const CashFlowChart = dynamic(() => import("./CashFlowChart"), {
  ssr: false,
  loading: () => (
    <div className="mt-5 h-52 animate-pulse rounded-2xl bg-slate-100" />
  ),
});

const DASHBOARD_RUNTIME_COMPONENTS = {
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CreditCard,
  Info,
  Landmark,
  PiggyBank,
  ShieldCheck,
  Target,
  TrendingUp,
  Wallet,
  ReceiptText,
};

const invalidDashboardComponents = Object.entries(DASHBOARD_RUNTIME_COMPONENTS)
  .filter(([, component]) => component == null)
  .map(([name]) => name);

if (invalidDashboardComponents.length > 0) {
  throw new Error(
    `[DashboardPage] Undefined React components: ${invalidDashboardComponents.join(
      ", ",
    )}`,
  );
}

type SavingRow = {
  id: string;
  name: string;
  type: SavingAccount["type"];
  balance: number | string | null;
  principal?: number | string | null;
  principal_amount?: number | string | null;
  initial_amount?: number | string | null;
  opening_amount?: number | string | null;
  deposit_amount?: number | string | null;
  interest_rate: number | string | null;
  maturity_date: string | null;
  notes: string | null;
  created_at: string | null;
};

type DashboardSavingAccount = SavingAccount & {
  createdAt?: string;
  principal?: number;
  initialAmount?: number;
};

type DashboardSupabaseResult<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

type ForexEquityRow = {
  id: string;
  current_equity: number | string | null;
};

type DashboardGoalMeta = Goal & {
  percent: number;
  pct: number;
  remaining: number;
  linkedSavingAmount: number;
  supabaseSavingAmount: number;
  effectiveCurrentAmount: number;
  suggestedMonthly: number;
  monthsLeft: number;
};

type SavingTransactionRow = {
  id: string;
  saving_id: string;
  type: "deposit" | "withdraw" | "interest" | "settlement";
  amount: number | string | null;
  wallet_id: string | null;
  transaction_date: string | null;
  created_at?: string | null;
  note: string | null;
};

type DashboardSavingTransaction = {
  id: string;
  savingId: string;
  type: SavingTransactionRow["type"];
  amount: number;
  date: string;
  walletId?: string | null;
  createdAt?: string;
  note: string;
};

const mapSavingRowToSavingAccount = (
  row: SavingRow,
): DashboardSavingAccount => {
  const principal = Number(
    row.principal ??
      row.principal_amount ??
      row.initial_amount ??
      row.opening_amount ??
      row.deposit_amount ??
      row.balance ??
      0,
  );

  return {
    id: row.id,
    name: row.name,
    type: row.type,
    balance: Number(row.balance ?? 0),
    principal: Number.isFinite(principal) ? principal : 0,
    initialAmount: Number.isFinite(principal) ? principal : 0,
    interestRate:
      row.interest_rate === null || row.interest_rate === undefined
        ? undefined
        : Number(row.interest_rate),
    maturityDate: row.maturity_date ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: row.created_at ?? undefined,
  };
};

const mapSavingTransactionRow = (
  row: SavingTransactionRow,
): DashboardSavingTransaction => ({
  id: row.id,
  savingId: row.saving_id,
  type: row.type,
  amount: Number(row.amount ?? 0),
  walletId: row.wallet_id,
  date:
    row.transaction_date ??
    row.created_at ??
    toLocalDateKey(new Date()),
  createdAt: row.created_at ?? undefined,
  note: row.note ?? "Giao dịch tiết kiệm",
});

function getMonthIndexFromDate(value: string | Date | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getMonth() + 1;
}

function getYearFromDate(value: string | Date | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getFullYear();
}

type RecentActivityKind =
  | "income"
  | "expense"
  | "saving"
  | "investment"
  | "forex-in"
  | "forex-out"
  | "transfer";

type RecentActivityItem = {
  category?: CategoryIdentity;
  wallet?: WalletLogoIdentity;
  id: string;
  title: string;
  subtitle: string;
  amount: number;
  date: string;
  dayLabel: string;
  timeLabel: string;
  kind: RecentActivityKind;
};

function getRecentDayLabel(dateText: string, dateDisplayFormat: DateDisplayFormat) {
  const date = new Date(dateText);
  if (!Number.isFinite(date.getTime())) return "Không rõ ngày";

  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime();
  const dateStart = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  const diffDays = Math.round((todayStart - dateStart) / 86400000);

  if (diffDays === 0) return "Hôm nay";
  if (diffDays === 1) return "Hôm qua";

  return formatDateFromDate(date,dateDisplayFormat);
}

function hasExplicitTime(value: unknown) {
  if (value instanceof Date) return true;
  if (typeof value !== "string") return false;

  // Date-only values such as 2026-07-01 are parsed as midnight UTC by JS and
  // render as 07:00 in Vietnam, which is wrong for Recent Transactions.
  return /[tT ]\d{1,2}:\d{2}/.test(value);
}

function pickRecentDateTime(
  fallbackDate: string,
  record?: Record<string, unknown>,
) {
  const candidates = [
    record?.transactionDateTime,
    record?.transaction_datetime,
    record?.datetime,
    record?.timestamp,
    record?.transactionDate,
    record?.transaction_date,
    record?.date,
    record?.time,
    record?.transactionTime,
    record?.transaction_time,
    record?.createdAt,
    record?.created_at,
    record?.updatedAt,
    record?.updated_at,
    fallbackDate,
  ];

  const timeOnly = [
    record?.time,
    record?.transactionTime,
    record?.transaction_time,
  ].find((value) => typeof value === "string" && /^\d{1,2}:\d{2}/.test(value));
  if (typeof timeOnly === "string") {
    const dateOnly = [
      record?.transactionDate,
      record?.transaction_date,
      record?.date,
      fallbackDate,
    ].find(
      (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value),
    );

    if (typeof dateOnly === "string") {
      return `${dateOnly.slice(0, 10)}T${timeOnly.slice(0, 5)}:00`;
    }
  }

  const explicit = candidates.find(hasExplicitTime);
  if (explicit instanceof Date) return explicit.toISOString();
  if (typeof explicit === "string") return explicit;

  const fallback = candidates.find(
    (value) => typeof value === "string" && value.trim().length > 0,
  );

  return typeof fallback === "string" ? fallback : fallbackDate;
}

function getRecentTimeLabel(dateText: string) {
  if (!hasExplicitTime(dateText)) return "";

  const date = new Date(dateText);
  if (!Number.isFinite(date.getTime())) return "";

  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getSavingActivityTitle(type: DashboardSavingTransaction["type"]) {
  if (type === "deposit") return "Gửi tiết kiệm";
  if (type === "withdraw") return "Rút gốc tiết kiệm";
  if (type === "interest") return "Nhận lãi tiết kiệm";
  return "Tất toán tiết kiệm";
}

function getRecentAmountPrefix(kind: RecentActivityKind) {
  if (kind === "income" || kind === "forex-in") return "+";
  if (kind === "expense" || kind === "forex-out") return "−";
  return "";
}

function getRecentIconClass(kind: RecentActivityKind) {
  if (kind === "income") return "bg-emerald-50 text-emerald-600";
  if (kind === "expense") return "bg-rose-50 text-rose-500";
  if (kind === "saving") return "bg-blue-50 text-blue-600";
  if (kind === "investment") return "bg-sky-50 text-sky-700";
  if (kind === "forex-in") return "bg-cyan-50 text-cyan-700";
  if (kind === "forex-out") return "bg-blue-50 text-[#3977C3]";
  return "bg-slate-100 text-slate-600";
}

function getRecentAmountClass(kind: RecentActivityKind) {
  if (kind === "income") return "text-emerald-600";
  if (kind === "expense") return "text-rose-500";
  if (kind === "saving") return "text-blue-600";
  if (kind === "investment") return "text-sky-700";
  if (kind === "forex-in") return "text-cyan-700";
  if (kind === "forex-out") return "text-[#3977C3]";
  return "text-slate-600";
}

function formatOneDecimal(value: number) {
  if (!Number.isFinite(value)) return "0";
  return new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 1,
  }).format(Math.round(value * 10) / 10);
}

function clampScore(value: number) {
  return Math.max(0, Math.min(Math.round(value), 100));
}

function formatComparisonPercent(current: number, previous: number) {
  if (previous === 0) return current === 0 ? "0%" : "Mới";
  const percent = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return `${percent > 0 ? "+" : ""}${percent}%`;
}

function getReviewReasonLabel(reason: FinanceReviewReason) {
  if (reason === "possible-duplicate") return "Có thể trùng";
  if (reason === "uncategorized") return "Chưa phân loại";
  if (reason === "category-type-mismatch") return "Sai loại danh mục";
  return "Chi tiêu bất thường";
}

function toLocalDateKey(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Dashboard transaction reads must cover the full selected period envelope
 * plus the real current year used by Today/Action Center. For a cross-year
 * custom range, `selectedYear` is the start year while `selectedEndYear` is
 * the end year; both must be loaded or the visible period would be partial.
 * One prior year remains included for completed-month emergency-fund evidence.
 */
function getDashboardFetchRange(
  selectedYear: number,
  selectedEndYear: number = selectedYear,
) {
  const currentYear = new Date().getFullYear();
  const minYear = Math.min(selectedYear, selectedEndYear, currentYear) - 1;
  const maxYear = Math.max(selectedYear, selectedEndYear, currentYear);
  const analytics = getCommandAnalyticsRange(new Date());
  const forecastEnd = getForecastWindowEnd(analytics.endDate);
  const startDate = `${minYear}-01-01`;
  const endDate = `${maxYear}-12-31`;
  return {
    startDate: startDate < analytics.startDate ? startDate : analytics.startDate,
    endDate: endDate > forecastEnd ? endDate : forecastEnd,
  };
}

/**
 * A single logical write (e.g. a Forex deposit) can touch several tables in
 * one Postgres transaction (wallets + forex_cash_transactions, possibly
 * forex_accounts). Supabase Realtime delivers one postgres_changes event per
 * table, independently, so that one user action can fire this many separate
 * realtime callbacks in quick succession. This window only coalesces events
 * that land close together from the same underlying write — it is not a
 * general-purpose delay, and it never applies to the initial/month-driven
 * load (see runReload vs requestDashboardRefresh below).
 */
const REALTIME_REFRESH_DEBOUNCE_MS = 100;

// DASHBOARD-DATA-READINESS-1: every Dashboard read is bounded. A browser
// resume / flaky mobile connection can otherwise leave a Supabase promise
// pending forever, which means its readiness flag never flips and the Hero
// skeleton can remain on screen indefinitely. The underlying request may still
// finish later, but this wrapper rejects the Dashboard await-path after the
// deadline so the normal last-known-good / retry policy can take over.
const DASHBOARD_QUERY_TIMEOUT_MS = 10_000;
const DASHBOARD_INITIAL_RETRY_DELAY_MS = 750;

function withDashboardTimeout<T>(
  promise: PromiseLike<T>,
  label: string,
  timeoutMs = DASHBOARD_QUERY_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`[DashboardPage] ${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function waitForDashboardRetry(delayMs: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, delayMs));
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { loading, financeOwnerUserId, context } = useHousehold();
  if (loading || !user || !financeOwnerUserId) {
    return <div role="status" className="rounded-3xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-600">Đang xác minh không gian tài chính...</div>;
  }
  return <DashboardWorkspace key={JSON.stringify([user.id,financeOwnerUserId,context?.activeHouseholdId])} />;
}

function DashboardWorkspace() {
  const dateDisplayFormat = useAccountDateFormat();
  const financialTargets = useAccountFinancialTargets();
  const router = useRouter();
  const [dashboardDisplayMode, setDashboardDisplayMode] = useState<"charts" | "details">("charts");
  const mountedAtRef = useRef<number | null>(null);
  const hasReportedCriticalReadyRef = useRef(false);
  useEffect(() => {
    mountedAtRef.current = performance.now();
  }, []);
  // PERF-4B: warm the recharts chunk concurrently with the finance queries
  // below, instead of only starting the JS fetch once a chart's own
  // readiness gate first renders it. `dynamic()`'s own internal `import()`
  // call (fired the first time <NetWorthTrendChart>/<CashFlowChart> is
  // actually rendered) resolves against the SAME module-cache entry this
  // starts — ES module dynamic imports for an identical specifier are
  // cached, not re-fetched, so this cannot create a second chart instance
  // or double-request the chunk. Fire-and-forget: no state is set, no
  // finance/network data call is made, and nothing here is awaited before
  // the query-firing effect further down runs — the two proceed in
  // parallel, not as a waterfall.
  useEffect(() => {
    void import("./NetWorthTrendChart");
    void import("./CashFlowChart");
  }, []);
  const [wallets, setWallets] = useState<WalletType[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [forexAccounts, setForexAccounts] = useState<ForexAccount[]>([]);
  const [forexCashTransactions, setForexCashTransactions] = useState<
    ForexCashTransaction[]
  >([]);
  const [savings, setSavings] = useState<DashboardSavingAccount[]>([]);
  const [savingTransactions, setSavingTransactions] = useState<
    DashboardSavingTransaction[]
  >([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goalFundingTransactions, setGoalFundingTransactions] = useState<
    Transaction[]
  >([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [netWorthSnapshots, setNetWorthSnapshots] = useState<
    NetWorthSnapshot[]
  >([]);
  // Each readiness flag below covers exactly the dependencies its own
  // consumer(s) mathematically need — audited field-by-field, not assumed
  // from which fetch group a value happens to be spread from:
  //
  //   cashFlowReady        transactions + categories
  //                        → periodFlowSummary (income/expense), "Dòng tiền ròng"
  //   goalsReady           goals + cumulative goal-funding transactions + savings
  //                        → goalMeta/goalSnapshot, "Mục tiêu"
  //   emergencyFundReady   savings + transactions + categories
  //                        → emergency fund balance / stable completed-month expense baseline
  //                          (monthlyExpense is baseSummary's own field, but it is
  //                          mathematically getMonthlyExpenseEstimate(transactions,
  //                          categories) — it does NOT depend on wallets/
  //                          investments/debts/Forex, so gating this card on the
  //                          full asset bundle would be an over-broad, not just
  //                          over-narrow, dependency), "Quỹ khẩn cấp"
  //   savingInvestmentReady transactions + categories + savings + Forex ledger
  //                        + the SECONDARY saving_transactions ledger
  //                        → savingsRateFromSavings/periodFutureAllocation +
  //                          savingsSnapshot.totalSavings, "Tiết kiệm & Đầu tư".
  //                          This one genuinely depends on secondary data, so it
  //                          is allowed to become ready only once that resolves
  //                          too — never before, per the mandatory first-paint
  //                          invariant (no incomplete allocation%).
  //   forexReady           forex accounts + current_equity + Forex ledger
  //                        → forexSnapshot, "Forex" card
  //   isDashboardReady      wallets + investments + debts + savings + complete
  //                        Forex asset value — the canonical Net Worth asset/
  //                        liability bundle (`calculateDashboardSummary`'s
  //                        netWorth/totalAssets/totalDebt/liquidBalance/
  //                        debtRatio fields). Gates the Net Worth Hero values
  //                        and the `dashboard_critical_ready` metric. Does NOT
  //                        need transactions/categories/goals —
  //                        none of the fields it gates read them.
  const [isDashboardReady, setIsDashboardReady] = useState(false);
  const [cashFlowReady, setCashFlowReady] = useState(false);
  const [goalsReady, setGoalsReady] = useState(false);
  const [emergencyFundReady, setEmergencyFundReady] = useState(false);
  const [savingInvestmentReady, setSavingInvestmentReady] = useState(false);
  const [forexReady, setForexReady] = useState(false);
  const [netWorthHistoryReady, setNetWorthHistoryReady] = useState(false);
  // UI-DASH-2: has the budgets dataset itself (snapshot-like — global,
  // never refetched on a year switch) ever completed a successful load
  // this session? `budgets.length === 0` cannot answer this — it's also
  // true before the first fetch resolves. Consulted ONLY by
  // isBudgetAttentionReady below; never part of isHeroReady/
  // isDashboardReady/cashFlowReady — budgets stay secondary/non-blocking
  // per PERF-1.
  const [budgetsLoaded, setBudgetsLoaded] = useState(false);
  const [legacyScheduleTransactions, setLegacyScheduleTransactions] = useState<Transaction[]>([]);
  const [commandFullValidation, setCommandFullValidation] = useState<{status:CommandValidation;asOf:string}>({status:"checking",asOf:""});
  const [commandPeriodValidation, setCommandPeriodValidation] = useState<{status:CommandValidation;key:string}>({status:"checking",key:""});
  const [dashboardRecoveryError, setDashboardRecoveryError] = useState<string | null>(
    null,
  );
  const [isDashboardRecoveryRetrying, setIsDashboardRecoveryRetrying] =
    useState(false);

  // Tracks whether each readiness domain has EVER completed a successful
  // load. A rejected fetch on the very first load must NOT flip its ready
  // flag — that would let an initial empty/zero state render as if it were
  // a real, loaded value (see the PERF-2 correctness patch). Once a domain
  // has loaded successfully at least once, a later failure keeps showing
  // the last-known-good snapshot and readiness stays true, matching the
  // existing "never flash 0 on a transient refresh failure" policy.
  const hasLoadedCashFlowRef = useRef(false);
  const hasLoadedGoalsRef = useRef(false);
  const hasLoadedEmergencyFundRef = useRef(false);
  const hasLoadedSavingInvestmentRef = useRef(false);
  const hasLoadedForexRef = useRef(false);
  const hasLoadedBudgetsRef = useRef(false);
  const hasLoadedNetWorthRef = useRef(false);
  const hasLoadedNetWorthHistoryRef = useRef(false);

  // PERF-3: which year's transactions and Net Worth snapshots are currently
  // sitting in state, plus a monotonic id used to reject stale period reads.
  // Current-state datasets (wallets/investments/Forex/debts/goals/savings/
  // budgets) remain year-independent and are not refetched on a year switch.
  const loadedPeriodYearRef = useRef<number | null>(null);
  const loadedPeriodEndYearRef = useRef<number | null>(null);
  const loadedNetWorthHistoryYearRef = useRef<number | null>(null);
  const periodRequestIdRef = useRef(0);
  const { dateRange, selectedYear, filterMode } = useDateFilter();
  const selectedPeriodEndYear = useMemo(
    () => getYearFromDate(dateRange.endDate) ?? selectedYear,
    [dateRange.endDate, selectedYear],
  );
  const isDashboardMonthMode = filterMode === "month";

  // PERF-4 Hero Milestone Operation Semantics patch: dashboard_hero_ready
  // is emitted operation-locally (inside reloadData/reloadPeriod, right
  // next to the other milestones — see below), not from a
  // useEffect([isDashboardReady, cashFlowReady]). The previous effect-based
  // version missed Realtime reloads whenever both flags were ALREADY true
  // (React bails out of re-rendering — and therefore never reruns the
  // effect — when a state setter is called with a value equal to the
  // current one), so a same-context Realtime operation that genuinely
  // re-validated Hero's dependencies could complete without ever emitting
  // the milestone for its own operation id.
  //
  // reloadPeriod never refetches CURRENT Net Worth (the live asset/liability
  // bundle is year-independent); it only refetches historical monthly
  // snapshots. It therefore needs to know whether current Net Worth is valid
  // without depending on which operation last set it.
  // Reading `isDashboardReady` directly inside reloadPeriod's closure
  // would be stale forever (reloadPeriod's identity never changes after
  // first render), so this ref mirrors the live value instead — the
  // mirroring effect below causes no additional render of its own; it
  // only records a value that already changed for other reasons.
  const isDashboardReadyRef = useRef(isDashboardReady);
  useEffect(() => {
    isDashboardReadyRef.current = isDashboardReady;
  }, [isDashboardReady]);

  // A genuine year switch means the `transactions` currently in state (and
  // thus the period-dependent readiness flags built on top of them) belong
  // to a different context than what the user now wants to see. The
  // "last-known-good snapshot" semantics of shouldMarkReady are correct for
  // a same-year retry failure, but MUST NOT apply across a year change —
  // otherwise a failed 2024 fetch would keep displaying 2023's numbers
  // labeled as if they were 2024's. Resetting these refs/flags forces the
  // next successful fetch to be the one that re-establishes readiness.
  const invalidatePeriodReadinessForNewContext = useCallback(() => {
    hasLoadedCashFlowRef.current = false;
    hasLoadedGoalsRef.current = false;
    hasLoadedEmergencyFundRef.current = false;
    hasLoadedSavingInvestmentRef.current = false;
    hasLoadedNetWorthHistoryRef.current = false;
    loadedPeriodEndYearRef.current = null;
    loadedNetWorthHistoryYearRef.current = null;
    setCashFlowReady(false);
    setGoalsReady(false);
    setEmergencyFundReady(false);
    setSavingInvestmentReady(false);
    setNetWorthHistoryReady(false);
  }, []);

  const filteredTransactions = useMemo(
    () => filterTransactionsByDateRange(transactions, dateRange),
    [transactions, dateRange],
  );

  // DASH-POLISH-1: the ONE accepted period transaction subset for the
  // selected range — the Dashboard-specific transfer-note heuristic
  // (`isInternalTransferTransaction`) runs here, once, since it also
  // catches mislabeled transfer notes that canonical type-based filtering
  // does not. Every consumer that needs "this period's real income-moving
  // transactions" (periodFlowSummary, Financial Structure) reads from
  // this SAME derived collection, so they can never disagree about which
  // transactions are internal transfers — previously
  // `calculateFinancialStructureSummary` was called with the raw
  // `filteredTransactions` instead, so a transaction this heuristic
  // caught could still inflate Financial Structure's income/expense (and
  // every ratio derived from them) while being correctly excluded from
  // the Cash Flow/Saving Rate KPIs one section above it.
  const nonTransferFilteredTransactions = useMemo(
    () =>
      filteredTransactions.filter(
        (transaction) =>
          !isInternalTransferTransaction(transaction) ||
          isInvestmentManagedTransaction(transaction),
      ),
    [filteredTransactions],
  );

  /**
   * Canonical period flow.
   *
   * This is the only source used by visible income, expense and net cash-flow
   * KPIs. Internal transfers are excluded because they only move money between
   * owned accounts.
   */
  const periodFinanceFlow = useMemo(
    () =>
      calculateFinanceFlowSnapshot({
        transactions: nonTransferFilteredTransactions,
        categories,
        savingMovements: savingTransactions,
        forexCashTransactions,
        dateRange,
      }),
    [
      categories,
      dateRange,
      forexCashTransactions,
      nonTransferFilteredTransactions,
      savingTransactions,
    ],
  );

  const periodFlowSummary = useMemo(
    () => ({
      income: periodFinanceFlow.income,
      expense: periodFinanceFlow.realExpense,
    }),
    [periodFinanceFlow.income, periodFinanceFlow.realExpense],
  );

  const periodOperatingCashFlow = useMemo(
    () => ({
      cashIn: periodFinanceFlow.operatingCashIn,
      cashOut: periodFinanceFlow.operatingCashOut,
      net: periodFinanceFlow.operatingNetCashFlow,
    }),
    [
      periodFinanceFlow.operatingCashIn,
      periodFinanceFlow.operatingCashOut,
      periodFinanceFlow.operatingNetCashFlow,
    ],
  );

  const periodCapitalMovement = useMemo(
    () => ({
      cashIn: periodFinanceFlow.capitalMovementIn,
      cashOut: periodFinanceFlow.capitalMovementOut,
      net: periodFinanceFlow.netCapitalMovement,
    }),
    [
      periodFinanceFlow.capitalMovementIn,
      periodFinanceFlow.capitalMovementOut,
      periodFinanceFlow.netCapitalMovement,
    ],
  );

  const periodFutureAllocation = useMemo(
    () => ({
      savingAmount: periodFinanceFlow.savingContribution,
      savingWithdrawal: periodFinanceFlow.savingWithdrawal,
      savingNet: periodFinanceFlow.savingNetAllocation,
      investmentAmount: periodFinanceFlow.investmentContribution,
      investmentWithdrawal: periodFinanceFlow.investmentWithdrawal,
      investmentNet: periodFinanceFlow.investmentNetAllocation,
      totalAmount: periodFinanceFlow.futureContribution,
      totalWithdrawal: periodFinanceFlow.futureWithdrawal,
      netAmount: periodFinanceFlow.futureNetAllocation,
    }),
    [
      periodFinanceFlow.futureContribution,
      periodFinanceFlow.futureNetAllocation,
      periodFinanceFlow.futureWithdrawal,
      periodFinanceFlow.investmentContribution,
      periodFinanceFlow.investmentNetAllocation,
      periodFinanceFlow.investmentWithdrawal,
      periodFinanceFlow.savingContribution,
      periodFinanceFlow.savingNetAllocation,
      periodFinanceFlow.savingWithdrawal,
    ],
  );

  /**
   * Dashboard v5 data model
   *
   * Flow data is scoped by the Date Timeline picker. This includes income,
   * expense, cash flow, spending, budgets, recent transactions, and AI
   * recommendations related to movement inside the selected period.
   *
   * Asset data is a current snapshot until the app has asset history tables.
   * This includes wallets, investments, debts, goals, net worth, and asset
   * allocation. Do not empty these arrays when the selected date range is in
   * the past or future.
   */
  const snapshotWallets = wallets;
  const snapshotInvestments = investments;
  const snapshotDebts = debts;
  const snapshotGoals = goals;

  const reloadData = useCallback(async (trigger: DashboardOperationTrigger) => {
    markInstant("dashboard:reload:start");
    const fetchRange = getDashboardFetchRange(selectedYear, selectedPeriodEndYear);
    const commandAsOf = toLocalDateKey(new Date());
    const commandPeriodKey = JSON.stringify([selectedYear, selectedPeriodEndYear]);
    const commandRevision = getFinanceScopeRevision();
    setCommandFullValidation({status:"checking",asOf:commandAsOf});
    setCommandPeriodValidation({status:"checking",key:commandPeriodKey});
    let commandAllocationValidated = false;
    let commandGoalsValidated = false;
    let commandBudgetValidated = false;

    // PERF-4: this logical operation's id/trigger, shared via closure by
    // every query wrapper and milestone emission below — one operation id
    // per reloadData call, never per query/group (see dashboardPerfDebug's
    // module docs). Purely observational: does not affect fetch count,
    // ordering, or any PERF-2/PERF-3 readiness/race behavior.
    const operationId = nextDashboardOperationId("full");
    const ctx: DashboardOperationContext = { operationId, trigger };
    const operationStartedAt = dashboardPerfNow();
    logDashboardOperationStart(ctx, selectedYear);
    // Local, per-call dedup state for the milestones that can be reached
    // from more than one of this call's independent async branches
    // (period-ready from any of the four period groups below;
    // snapshot-ready/hero-ready from the Net Worth, Forex, and Cash Flow
    // groups settling independently) — plain closures, not refs, since a
    // fresh instance is exactly what "once per logical operation" requires
    // and each reloadData call gets its own via normal JS scoping.
    let periodReadyEmitted = false;
    let cashFlowReadyEmitted = false;
    let networthReadyEmitted = false;
    let networthSettled = false;
    let forexSettled = false;
    let snapshotReadyEmitted = false;
    // Hero eligibility for THIS operation requires a FRESH success this
    // cycle for BOTH of its dependencies, and that success must belong to
    // THIS operation specifically — not merely "the flag stayed true via
    // last-known-good", and not a different concurrent operation's
    // success. Both `networthFreshlyValidated` and `cashFlowFreshlyValidated`
    // are plain locals, freshly initialized to `false` on every reloadData
    // call by ordinary JS scoping — no other operation (a concurrent
    // reloadData, or a concurrent reloadPeriod triggered by a year switch)
    // can read or write them. A concurrent reloadPeriod validating Cash
    // Flow for the current year does NOT count as THIS full operation
    // having validated its own Cash Flow — if this operation's own period
    // work is stale (superseded — see the isStalePeriodGeneration guard in
    // the Cash Flow group below) or fails, `cashFlowFreshlyValidated` stays
    // false for THIS operation regardless of what any other operation did.
    let networthFreshlyValidated = false;
    let cashFlowFreshlyValidated = false;
    let heroReadyEmitted = false;
    function maybeMarkHeroReady() {
      if (
        heroReadyEmitted ||
        !networthFreshlyValidated ||
        !cashFlowFreshlyValidated
      ) {
        return;
      }
      heroReadyEmitted = true;
      emitDashboardMilestone(
        ctx,
        "dashboard_hero_ready",
        dashboardPerfNow() - operationStartedAt,
      );
    }
    function markPeriodReadyOnce() {
      if (periodReadyEmitted) return;
      periodReadyEmitted = true;
      emitDashboardMilestone(
        ctx,
        "dashboard_period_ready",
        dashboardPerfNow() - operationStartedAt,
      );
    }
    function markCashFlowReadyOnce() {
      if (cashFlowReadyEmitted) return;
      cashFlowReadyEmitted = true;
      emitDashboardMilestone(
        ctx,
        "dashboard_cashflow_ready",
        dashboardPerfNow() - operationStartedAt,
      );
    }
    function markNetWorthReadyOnce() {
      if (networthReadyEmitted) return;
      networthReadyEmitted = true;
      emitDashboardMilestone(
        ctx,
        "dashboard_networth_ready",
        dashboardPerfNow() - operationStartedAt,
      );
    }
    function maybeMarkSnapshotReady() {
      if (snapshotReadyEmitted || !networthSettled || !forexSettled) return;
      snapshotReadyEmitted = true;
      emitDashboardMilestone(
        ctx,
        "dashboard_snapshot_ready",
        dashboardPerfNow() - operationStartedAt,
      );
    }

    // This full reload (mount / Realtime / manual refresh) always fetches
    // transactions for whatever year is currently selected, so it is itself
    // a period fetch — it must participate in the same context/race
    // protection as a pure year-switch (reloadPeriod below), otherwise a
    // full reload in flight during a rapid year switch could overwrite
    // newer period data with stale results, or an old year's "last known
    // good" flag could survive into a new year's failure.
    const periodGeneration = beginPeriodGeneration(periodRequestIdRef);
    if (isNewPeriodContext(loadedPeriodYearRef.current, selectedYear)) {
      invalidatePeriodReadinessForNewContext();
    }

    // DASHBOARD-DATA-READINESS-1: bound every read that participates in this
    // logical reload. One hung transport request must not hold `runReload`'s
    // overlap guard forever or leave a readiness skeleton permanently pending.
    const bounded = <T,>(label: string, promise: PromiseLike<T>) =>
      withDashboardTimeout(promise, label);

    // Explicit scope for direct table reads. Start independently of core reads.
    const scopePromise = captureFinanceReadScope();
    const legacyScheduleResult = bounded("recurring-schedules", getRecurringScheduleTransactions())
      .then(data=>({ok:true as const,data}),()=>({ok:false as const,data:[] as Transaction[]}));

    // Every dataset is fetched exactly ONCE per reload cycle via these named
    // promises, all started concurrently below. Each readiness group further
    // down awaits only the subset it actually needs — a shared dataset
    // (e.g. `transactions`, `savings`) is awaited by more than one group,
    // but never fetched twice. measureDashboardQuery only measures timing
    // (a no-op passthrough when diagnostics are disabled) — it calls the
    // underlying query function exactly once, synchronously, so fetch
    // count/ordering/concurrency are unchanged.
    const walletsPromise = bounded(
      "wallets",
      measureDashboardQuery("wallets", ctx, () => getWallets()),
    );
    const investmentsPromise = bounded(
      "investments",
      measureDashboardQuery("investments", ctx, () => getInvestments()),
    );
    const forexAccountsPromise = bounded(
      "forex_accounts",
      measureDashboardQuery("forex_accounts", ctx, () => getForexAccounts()),
    );
    const forexEquityPromise = bounded(
      "forex_equity",
      measureDashboardQuery<
      DashboardSupabaseResult<ForexEquityRow>
    >(
      "forex_equity",
      ctx,
      async () => {
        if (LOCAL_UI_MODE) return { data: [], error: null };

        const scope = await scopePromise;
        const { data, error } = await readCompleteRows(supabase
          .from("forex_accounts")
          .select("id,current_equity", {count:"exact"})
          .eq("user_id",scope.ownerId)
          .order("id",{ascending:true}));
        if (!isFinanceReadScopeCurrent(scope)) throw new Error("Finance scope changed");

        return {
          data: (data ?? []) as ForexEquityRow[],
          error,
        };
      },
      // This direct Supabase call resolves { data, error } on failure
      // rather than rejecting — classify a fulfilled error result as
      // "error" telemetry instead of "success" (PERF-4 correctness patch).
      { getStatus: supabaseResultStatus },
      ),
    );
    // Forex cash transactions feed both the canonical Net Worth fallback
    // (getForexAssetValue falls back to this ledger's gross net funding
    // (deposits - withdrawals; fees stay separate) for any account without a
    // manually-entered Balance (`currentEquity` compatibility field) — see the PERF-1 Forex correctness patch, unchanged
    // here) and the narrower Forex-card-only readiness group below.
    const forexLedgerPromise = bounded(
      "forex_ledger",
      measureDashboardQuery("forex_ledger", ctx, () =>
        getForexCashTransactions(),
      ),
    );
    const categoriesPromise = bounded(
      "categories",
      measureDashboardQuery("categories", ctx, () => getCategories()),
    );
    const transactionsPromise = bounded(
      "transactions",
      measureDashboardQuery(
      "transactions",
      ctx,
      () => getTransactionsInRange(fetchRange.startDate, fetchRange.endDate),
      {
        isStale: () => isStalePeriodGeneration(periodRequestIdRef, periodGeneration),
      },
      ),
    );
    const goalFundingTransactionsPromise = bounded(
      "goal_funding_transactions",
      measureDashboardQuery("goal_funding_transactions", ctx, () =>
        getGoalFundingTransactions(),
      ),
    );
    const netWorthHistoryPromise = bounded(
      "net_worth_history",
      measureDashboardQuery(
      "net_worth_history",
      ctx,
      () =>
        getNetWorthSnapshotsInRange(
          `${selectedPeriodEndYear}-01-01`,
          `${selectedPeriodEndYear}-12-01`,
        ),
      {
        isStale: () =>
          isStalePeriodGeneration(periodRequestIdRef, periodGeneration),
      },
      ),
    );
    const debtsPromise = bounded(
      "debts",
      measureDashboardQuery("debts", ctx, () => getDebts()),
    );
    const goalsPromise = bounded(
      "goals",
      measureDashboardQuery("goals", ctx, () => getGoals()),
    );
    const savingsPromise = bounded(
      "savings",
      measureDashboardQuery<
      DashboardSupabaseResult<SavingRow>
    >(
      "savings",
      ctx,
      async () => {
        if (LOCAL_UI_MODE) return { data: [], error: null };

        const { data, error } = await readScopedSavingsAccounts(await scopePromise);

        return {
          data: (data ?? []) as SavingRow[],
          error,
        };
      },
      // Same fulfilled-{data,error} shape as forex_equity above.
      { getStatus: supabaseResultStatus },
      ),
    );
    // SECONDARY in startup priority (never blocks Net Worth/Cash Flow/
    // Goals/Emergency Fund/Forex), but "Tiết kiệm & Đầu tư" genuinely needs
    // this ledger for a correct allocation % — see savingInvestmentGroup.
    const savingTransactionsPromise = bounded(
      "saving_transactions",
      measureDashboardQuery<
      DashboardSupabaseResult<SavingTransactionRow>
    >(
      "saving_transactions",
      ctx,
      async () => {
        if (LOCAL_UI_MODE) return { data: [], error: null };

        const { data, error } = await readScopedSavingsMovements(await scopePromise);

        return {
          data: (data ?? []) as SavingTransactionRow[],
          error,
        };
      },
      // Same fulfilled-{data,error} shape as forex_equity above.
      { getStatus: supabaseResultStatus },
      ),
    );
    const budgetsPromise = bounded(
      "budgets",
      measureDashboardQuery("budgets", ctx, () => getBudgets()),
    );

    // Returns true on success. On a Supabase-level error (not a thrown
    // exception — the query resolved, just with `.error` set), the
    // previous `savings` state is left untouched rather than cleared to
    // `[]`, so a later reload failure can never overwrite a prior
    // successful snapshot with a fake empty one. Callers use the returned
    // boolean to decide whether their own readiness flag may flip.
    function applySavingsResult(savingRows: {
      data: unknown;
      error: { message: string } | null;
    }): boolean {
      if (!savingRows.error) {
        setSavings(
          ((savingRows.data ?? []) as SavingRow[]).map(
            mapSavingRowToSavingAccount,
          ),
        );
        return true;
      } else {
        console.error(
          "[DashboardPage] Failed to load savings",
          savingRows.error,
        );
        return false;
      }
    }

    // NET WORTH HISTORY group — persisted monthly snapshots are the only
    // historical source. Missing months remain unknown/null; no transaction
    // reversal or current-balance backfill is allowed.
    const netWorthHistoryGroupPromise = (async () => {
      try {
        const history = await netWorthHistoryPromise;
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;

        setNetWorthSnapshots(history ?? []);
        loadedNetWorthHistoryYearRef.current = selectedPeriodEndYear;
        hasLoadedNetWorthHistoryRef.current = true;
        setNetWorthHistoryReady(true);
      } catch (error) {
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        console.error("[DashboardPage] net-worth-history reload failed", error);

        if (
          hasLoadedNetWorthHistoryRef.current &&
          loadedNetWorthHistoryYearRef.current === selectedPeriodEndYear
        ) {
          setNetWorthHistoryReady(true);
        }
      }
    })();

    // CASH FLOW group — `periodFlowSummary` (income/expense, "Dòng tiền
    // ròng") is computed purely from transactions+categories.
    const cashFlowGroupPromise = (async () => {
      try {
        const [txn, cat] = await Promise.all([
          transactionsPromise,
          categoriesPromise,
        ]);
        // A newer period fetch (a subsequent year switch) may have already
        // superseded this one — never let a slower, older response
        // overwrite a newer year's state.
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        setTransactions(txn ?? []);
        setCategories(cat ?? []);
        loadedPeriodYearRef.current = selectedYear;
        loadedPeriodEndYearRef.current = selectedPeriodEndYear;
        markPeriodReadyOnce();
        setCashFlowReady(true);
        hasLoadedCashFlowRef.current = true;
        markCashFlowReadyOnce();
        // A FRESH success this cycle, for THIS operation's own Cash Flow
        // work specifically — eligible to contribute to this operation's
        // own dashboard_hero_ready (see maybeMarkHeroReady). This local
        // flag can never be set by a concurrent reloadPeriod.
        cashFlowFreshlyValidated = true;
        maybeMarkHeroReady();
      } catch (error) {
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        console.error("[DashboardPage] cash-flow reload failed", error);
        // A first-load failure with no prior successful snapshot must NOT
        // flip readiness — that would let the initial empty state render
        // as if it were a real, loaded income/expense of 0. A later
        // (post-success) failure keeps the last-known-good snapshot and
        // readiness stays true, matching the app's existing "never flash
        // 0 on a transient refresh failure" policy. It is last-known-good,
        // NOT a fresh revalidation — this operation must NOT claim
        // dashboard_hero_ready on the strength of it, even though the UI
        // stays usable (see PERF-4 Hero Milestone Operation Semantics).
        if (hasLoadedCashFlowRef.current) {
          setCashFlowReady(true);
          markCashFlowReadyOnce();
        }
      }
    })();

    // GOALS group — Goal progress is cumulative and must not change when the
    // Dashboard year/period changes. It therefore owns a dedicated minimal
    // whole-history Goal-funding transaction read plus goals + savings.
    const goalsGroupPromise = (async () => {
      try {
        const [gls, fundingTxn, savingRows] = await Promise.all([
          goalsPromise,
          goalFundingTransactionsPromise,
          savingsPromise,
        ]);
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        setGoals(gls ?? []);
        setGoalFundingTransactions(fundingTxn ?? []);
        const savingsOk = applySavingsResult(
          savingRows as { data: unknown; error: { message: string } | null },
        );
        commandGoalsValidated = savingsOk;
        if (shouldMarkReady(savingsOk, hasLoadedGoalsRef.current)) {
          setGoalsReady(true);
          hasLoadedGoalsRef.current = true;
        }
      } catch (error) {
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        console.error("[DashboardPage] goals reload failed", error);
        if (hasLoadedGoalsRef.current) setGoalsReady(true);
      }
    })();

    // EMERGENCY FUND group — `savingsSnapshot.emergencyFund` (savings) and
    // `summary.monthlyExpense` (mathematically `getMonthlyExpenseEstimate`
    // over transactions+categories, even though it's read off the bundled
    // `baseSummary` object) are this card's ONLY real inputs — no
    // wallets/investments/debts/Forex are read anywhere in its formula.
    const emergencyFundGroupPromise = (async () => {
      try {
        const [savingRows, txn, cat] = await Promise.all([
          savingsPromise,
          transactionsPromise,
          categoriesPromise,
        ]);
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        const savingsOk = applySavingsResult(
          savingRows as { data: unknown; error: { message: string } | null },
        );
        setTransactions(txn ?? []);
        setCategories(cat ?? []);
        loadedPeriodYearRef.current = selectedYear;
        loadedPeriodEndYearRef.current = selectedPeriodEndYear;
        markPeriodReadyOnce();
        if (shouldMarkReady(savingsOk, hasLoadedEmergencyFundRef.current)) {
          setEmergencyFundReady(true);
          hasLoadedEmergencyFundRef.current = true;
        }
      } catch (error) {
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        console.error("[DashboardPage] emergency-fund reload failed", error);
        if (hasLoadedEmergencyFundRef.current) setEmergencyFundReady(true);
      }
    })();

    // SAVING/INVESTMENT group — `savingsRateFromSavings`/`periodFutureAllocation`
    // ("Tiết kiệm & Đầu tư") needs income (transactions+categories), the
    // Forex ledger, `savings.totalSavings`, AND the SECONDARY
    // saving_transactions ledger. This card is intentionally allowed to
    // become ready only once every one of those — including the secondary
    // dataset — resolves, per the mandatory first-paint invariant: it must
    // never show an allocation % computed with a missing ledger.
    const savingInvestmentGroupPromise = (async () => {
      try {
        const [txn, cat, forexTxn, savingRows, savingTxnRows] =
          await Promise.all([
            transactionsPromise,
            categoriesPromise,
            forexLedgerPromise,
            savingsPromise,
            savingTransactionsPromise,
          ]);
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        setTransactions(txn ?? []);
        setCategories(cat ?? []);
        setForexCashTransactions(forexTxn ?? []);
        loadedPeriodYearRef.current = selectedYear;
        loadedPeriodEndYearRef.current = selectedPeriodEndYear;
        markPeriodReadyOnce();
        const savingsOk = applySavingsResult(
          savingRows as { data: unknown; error: { message: string } | null },
        );
        let ledgerOk = true;
        if (!savingTxnRows.error) {
          setSavingTransactions(
            ((savingTxnRows.data ?? []) as SavingTransactionRow[]).map(
              mapSavingTransactionRow,
            ),
          );
        } else {
          console.error(
            "[DashboardPage] Failed to load saving transactions",
            savingTxnRows.error,
          );
          ledgerOk = false;
          // Leave the previous `savingTransactions` snapshot untouched —
          // never overwrite a prior successful load with a fake empty one.
        }
        commandAllocationValidated = savingsOk && ledgerOk;
        if (
          shouldMarkReady(
            savingsOk && ledgerOk,
            hasLoadedSavingInvestmentRef.current,
          )
        ) {
          setSavingInvestmentReady(true);
          hasLoadedSavingInvestmentRef.current = true;
        }
      } catch (error) {
        if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;
        console.error(
          "[DashboardPage] saving/investment reload failed",
          error,
        );
        if (hasLoadedSavingInvestmentRef.current) {
          setSavingInvestmentReady(true);
        }
      }
    })();

    // FOREX group — `forexSnapshot` ("Forex" card) needs Forex accounts +
    // current_equity + the Forex ledger only, never wallets/investments/
    // debts/savings.
    const forexGroupPromise = (async () => {
      try {
        const [forexAcc, forexEquityRows, forexTxn] = await Promise.all([
          forexAccountsPromise,
          forexEquityPromise,
          forexLedgerPromise,
        ]);

        const equityByAccountId = new Map<string, number | null>();
        let equityOk = true;
        if (!forexEquityRows.error) {
          (forexEquityRows.data ?? []).forEach((row) => {
            const parsed =
              row.current_equity === null || row.current_equity === undefined
                ? null
                : Number(row.current_equity);

            equityByAccountId.set(
              row.id,
              parsed !== null && Number.isFinite(parsed) ? parsed : null,
            );
          });
        } else {
          console.error(
            "[DashboardPage] Failed to load Forex Equity",
            forexEquityRows.error,
          );
          // A fetch failure is not the same as "no account has equity" —
          // treating it as such would silently push every account onto the
          // gross-funding fallback path even for ones with real equity on
          // file. Don't apply the (empty) equity map on a genuine failure.
          equityOk = false;
        }

        if (shouldMarkReady(equityOk, hasLoadedForexRef.current)) {
          setForexAccounts(
            (forexAcc ?? []).map((account) => ({
              ...account,
              currentEquity: equityByAccountId.get(account.id) ?? null,
            })),
          );
          setForexCashTransactions(forexTxn ?? []);
          setForexReady(true);
          hasLoadedForexRef.current = true;
          forexSettled = true;
          maybeMarkSnapshotReady();
        }
      } catch (error) {
        console.error("[DashboardPage] forex reload failed", error);
        if (hasLoadedForexRef.current) {
          setForexReady(true);
          forexSettled = true;
          maybeMarkSnapshotReady();
        }
      }
    })();

    // NET WORTH group — the full canonical asset/liability bundle behind
    // `calculateDashboardSummary`'s netWorth/totalAssets/totalDebt/
    // liquidBalance/debtRatio fields used by the Net Worth Hero. Waits for
    // literally everything those fields read: wallets, investments, debts,
    // savings, and the complete Forex asset value (accounts+equity+ledger).
    // Never render an incomplete Net Worth — unchanged invariant from
    // PERF-1.
    try {
      const [w, inv, forexAcc, forexEquityRows, forexTxn, dbt, savingRows] =
        await Promise.all([
          walletsPromise,
          investmentsPromise,
          forexAccountsPromise,
          forexEquityPromise,
          forexLedgerPromise,
          debtsPromise,
          savingsPromise,
        ]);

      setWallets(w ?? []);
      setInvestments(inv ?? []);
      setForexCashTransactions(forexTxn ?? []);

      const equityByAccountId = new Map<string, number | null>();
      let equityOk = true;
      if (!forexEquityRows.error) {
        (forexEquityRows.data ?? []).forEach((row) => {
          const parsed =
            row.current_equity === null || row.current_equity === undefined
              ? null
              : Number(row.current_equity);

          equityByAccountId.set(
            row.id,
            parsed !== null && Number.isFinite(parsed) ? parsed : null,
          );
        });
      } else {
        console.error(
          "[DashboardPage] Failed to load Forex Equity",
          forexEquityRows.error,
        );
        // A fetch failure is not the same as "no account has equity" — see
        // the identical guard in the FOREX group above. Net Worth's Forex
        // contribution must not silently fall back to gross net funding for an
        // account whose equity genuinely failed to load.
        equityOk = false;
      }

      setDebts(dbt ?? []);
      const savingsOk = applySavingsResult(
        savingRows as { data: unknown; error: { message: string } | null },
      );

      if (
        shouldMarkReady(equityOk && savingsOk, hasLoadedNetWorthRef.current)
      ) {
        setForexAccounts(
          (forexAcc ?? []).map((account) => ({
            ...account,
            currentEquity: equityByAccountId.get(account.id) ?? null,
          })),
        );
        setIsDashboardReady(true);
        hasLoadedNetWorthRef.current = true;
        networthSettled = true;
        markNetWorthReadyOnce();
        maybeMarkSnapshotReady();
        if (equityOk && savingsOk) {
          // A FRESH success this cycle (not a last-known-good preserve) —
          // eligible to contribute to this operation's own
          // dashboard_hero_ready. `shouldMarkReady` above can also be true
          // via hasLoadedNetWorthRef alone when equityOk/savingsOk are
          // false (this cycle's fetch actually failed) — that path must
          // NOT count as revalidation, hence the extra check here.
          networthFreshlyValidated = true;
          maybeMarkHeroReady();
        }
        measureAndReport(
          "dashboard_snapshot",
          "dashboard:reload:start",
          "dashboard:reload:end",
          { status: "success" },
        );
      }
    } catch (error) {
      console.error("[DashboardPage] reloadData failed", error);

      // A first-load failure with no prior successful Net Worth snapshot
      // must NOT flip isDashboardReady — that would let the Hero section's
      // already-unconditional render show a fabricated 0 Net Worth as if
      // it were real. A later failure (after at least one success) keeps
      // the last-known-good snapshot and readiness stays true — clearing
      // every array here caused the net-cash-flow KPI to flash 0 before
      // the slower transaction request finished again (pre-existing fix,
      // preserved). This is last-known-good, NOT a fresh revalidation —
      // networthFreshlyValidated intentionally stays false here (see PERF-4
      // Hero Milestone Operation Semantics).
      if (hasLoadedNetWorthRef.current) {
        setIsDashboardReady(true);
        networthSettled = true;
        markNetWorthReadyOnce();
        maybeMarkSnapshotReady();
      }
      measureAndReport(
        "dashboard_snapshot",
        "dashboard:reload:start",
        "dashboard:reload:end",
        { status: "error" },
      );
    }

    await Promise.all([
      cashFlowGroupPromise,
      goalsGroupPromise,
      emergencyFundGroupPromise,
      savingInvestmentGroupPromise,
      forexGroupPromise,
      netWorthHistoryGroupPromise,
    ]);

    // Secondary content (Budget recommendation) resolves and paints
    // independently — a slow or failed secondary fetch never blocks or
    // fails any primary KPI, including the saving/investment group above
    // (which awaits `savingTransactionsPromise` directly, not this budgets
    // fetch).
    try {
      const bdg = await budgetsPromise;
      setBudgets(bdg ?? []);
      commandBudgetValidated = true;
      // UI-DASH-2: a genuine successful resolve — including a legitimate
      // empty array — is what "loaded" means. Never inferred from
      // `budgets.length`, which is indistinguishable from "not fetched
      // yet" while this promise is still pending.
      hasLoadedBudgetsRef.current = true;
      setBudgetsLoaded(true);
    } catch (error) {
      console.error("[DashboardPage] secondary reloadData failed", error);
      // Keep the last-known secondary snapshot on transient failure, same
      // policy as every other group above. A first-load failure with no
      // prior success must NOT flip budgetsLoaded — see the identical
      // invariant for every other PERF-2 readiness flag above.
      if (hasLoadedBudgetsRef.current) setBudgetsLoaded(true);
    }

    const legacyResult = await legacyScheduleResult;
    const currentScope = commandRevision === getFinanceScopeRevision();
    if (currentScope && legacyResult.ok) setLegacyScheduleTransactions(legacyResult.data);
    const fresh = currentScope && networthFreshlyValidated && cashFlowFreshlyValidated &&
      commandAllocationValidated && commandGoalsValidated && commandBudgetValidated && legacyResult.ok;
    setCommandFullValidation({status:fresh?"verified":"unverified",asOf:commandAsOf});
    if (!isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) {
      setCommandPeriodValidation({status:currentScope&&cashFlowFreshlyValidated?"verified":"unverified",key:commandPeriodKey});
    }

    // Recovery success is based on whether both Hero-critical domains have
    // ever been validated for this context. They may succeed in different
    // retry cycles (e.g. Cash Flow succeeds while Net Worth times out, then
    // vice versa), and that is still a valid complete last-known-good Hero.
    return hasLoadedNetWorthRef.current && hasLoadedCashFlowRef.current;
  }, [selectedYear, selectedPeriodEndYear, invalidatePeriodReadinessForNewContext]);

  // PERF-3 + NETWORTH-HISTORY-1: a year switch reloads exactly the two
  // year-dependent datasets: transactions and persisted Net Worth snapshots.
  // Current asset/liability datasets remain snapshot-like and are not refetched.
  const reloadPeriod = useCallback(async (year: number) => {
    const commandPeriodKey = JSON.stringify([year, selectedPeriodEndYear]);
    const commandRevision = getFinanceScopeRevision();
    setCommandPeriodValidation({status:"checking",key:commandPeriodKey});
    const operationId = nextDashboardOperationId("period");
    const ctx: DashboardOperationContext = {
      operationId,
      trigger: "year_change",
    };
    const operationStartedAt = dashboardPerfNow();
    logDashboardOperationStart(ctx, year);

    const periodGeneration = beginPeriodGeneration(periodRequestIdRef);
    if (
      isNewPeriodContext(loadedPeriodYearRef.current, year) ||
      loadedPeriodEndYearRef.current !== selectedPeriodEndYear
    ) {
      invalidatePeriodReadinessForNewContext();
    }

    const fetchRange = getDashboardFetchRange(year, selectedPeriodEndYear);
    const transactionsRequest = withDashboardTimeout(
      measureDashboardQuery(
        "transactions",
        ctx,
        () => getTransactionsInRange(fetchRange.startDate, fetchRange.endDate),
        {
          isStale: () =>
            isStalePeriodGeneration(periodRequestIdRef, periodGeneration),
        },
      ),
      "period_transactions",
    );
    const historyRequest = withDashboardTimeout(
      measureDashboardQuery(
        "net_worth_history",
        ctx,
        () =>
          getNetWorthSnapshotsInRange(`${selectedPeriodEndYear}-01-01`, `${selectedPeriodEndYear}-12-01`),
        {
          isStale: () =>
            isStalePeriodGeneration(periodRequestIdRef, periodGeneration),
        },
      ),
      "period_net_worth_history",
    );

    // Both year-dependent reads start before either is awaited. A failure in
    // one domain must not suppress a successful result from the other.
    const [transactionsResult, historyResult] = await Promise.allSettled([
      transactionsRequest,
      historyRequest,
    ]);

    if (isStalePeriodGeneration(periodRequestIdRef, periodGeneration)) return;

    const sameScope = commandRevision === getFinanceScopeRevision();
    setCommandPeriodValidation({status:sameScope&&transactionsResult.status==="fulfilled"?"verified":"unverified",key:commandPeriodKey});
    if (!sameScope) return;
    if (transactionsResult.status === "fulfilled") {
      setTransactions(transactionsResult.value ?? []);
      loadedPeriodYearRef.current = year;
      loadedPeriodEndYearRef.current = selectedPeriodEndYear;
      emitDashboardMilestone(
        ctx,
        "dashboard_period_ready",
        dashboardPerfNow() - operationStartedAt,
      );

      if (shouldMarkReady(true, hasLoadedCashFlowRef.current)) {
        setCashFlowReady(true);
        hasLoadedCashFlowRef.current = true;
        emitDashboardMilestone(
          ctx,
          "dashboard_cashflow_ready",
          dashboardPerfNow() - operationStartedAt,
        );
      }

      if (isDashboardReadyRef.current) {
        emitDashboardMilestone(
          ctx,
          "dashboard_hero_ready",
          dashboardPerfNow() - operationStartedAt,
        );
      }
      if (shouldMarkReady(true, hasLoadedGoalsRef.current)) {
        setGoalsReady(true);
        hasLoadedGoalsRef.current = true;
      }
      if (shouldMarkReady(true, hasLoadedEmergencyFundRef.current)) {
        setEmergencyFundReady(true);
        hasLoadedEmergencyFundRef.current = true;
      }
      if (shouldMarkReady(true, hasLoadedSavingInvestmentRef.current)) {
        setSavingInvestmentReady(true);
        hasLoadedSavingInvestmentRef.current = true;
      }
    } else {
      console.error(
        "[DashboardPage] period reload failed",
        transactionsResult.reason,
      );
      if (hasLoadedCashFlowRef.current) {
        setCashFlowReady(true);
        emitDashboardMilestone(
          ctx,
          "dashboard_cashflow_ready",
          dashboardPerfNow() - operationStartedAt,
        );
      }
      if (hasLoadedGoalsRef.current) setGoalsReady(true);
      if (hasLoadedEmergencyFundRef.current) setEmergencyFundReady(true);
      if (hasLoadedSavingInvestmentRef.current) setSavingInvestmentReady(true);
    }

    if (historyResult.status === "fulfilled") {
      setNetWorthSnapshots(historyResult.value ?? []);
      loadedNetWorthHistoryYearRef.current = selectedPeriodEndYear;
      hasLoadedNetWorthHistoryRef.current = true;
      setNetWorthHistoryReady(true);
    } else {
      console.error(
        "[DashboardPage] net-worth-history period reload failed",
        historyResult.reason,
      );
      if (
        hasLoadedNetWorthHistoryRef.current &&
        loadedNetWorthHistoryYearRef.current === selectedPeriodEndYear
      ) {
        setNetWorthHistoryReady(true);
      }
    }
  }, [invalidatePeriodReadinessForNewContext, selectedPeriodEndYear]);

  // Guards against overlapping Dashboard reloads. Realtime writes that land
  // during an active cycle still request exactly one trailing reload, but an
  // overlapping initial caller (React StrictMode replays mount effects in
  // development) must await the SAME in-flight result instead of treating
  // "still loading" as "failed" and showing a false recovery retry.
  const inFlightReloadPromiseRef = useRef<Promise<boolean> | null>(null);
  const hasPendingReloadRef = useRef(false);
  // PERF-4: which trigger caused the currently-pending trailing reload, if
  // any — purely for observability labeling. Initial callers deliberately do
  // not enqueue a trailing cycle when they join the active mount load.
  const pendingReloadTriggerRef = useRef<DashboardOperationTrigger>("realtime");
  const runReload = useCallback(
    (trigger: DashboardOperationTrigger): Promise<boolean> => {
      const inFlight = inFlightReloadPromiseRef.current;
      if (inFlight) {
        if (trigger !== "initial") {
          hasPendingReloadRef.current = true;
          pendingReloadTriggerRef.current = trigger;
        }
        return inFlight;
      }

      const reloadPromise = (async () => {
        let ready = hasLoadedNetWorthRef.current && hasLoadedCashFlowRef.current;
        try {
          let currentTrigger = trigger;
          do {
            hasPendingReloadRef.current = false;
            ready = await reloadData(currentTrigger);
            currentTrigger = pendingReloadTriggerRef.current;
          } while (hasPendingReloadRef.current);
          return ready;
        } finally {
          // No newer reload can take this slot before the current Promise settles:
          // every overlapping caller observes the non-null ref and joins it. Clearing
          // unconditionally avoids a self-reference that TypeScript flags as used
          // before assignment while preserving the same single-flight semantics.
          inFlightReloadPromiseRef.current = null;
        }
      })();

      inFlightReloadPromiseRef.current = reloadPromise;
      return reloadPromise;
    },
    [reloadData],
  );
  // Realtime-only entry point: coalesces bursts of postgres_changes events
  // that land within a short window (one multi-table write can fire several
  // independent table events — see REALTIME_REFRESH_DEBOUNCE_MS above) into
  // a single runReload() call. Initial/month-driven loads intentionally
  // bypass this and call runReload() directly so they stay immediate.
  const realtimeRefreshTimerRef = useRef<number | null>(null);
  const requestDashboardRefresh = useCallback(() => {
    setCommandFullValidation(previous=>({...previous,status:"checking"}));
    if (realtimeRefreshTimerRef.current !== null) {
      window.clearTimeout(realtimeRefreshTimerRef.current);
    }
    realtimeRefreshTimerRef.current = window.setTimeout(() => {
      realtimeRefreshTimerRef.current = null;
      void runReload("realtime");
    }, REALTIME_REFRESH_DEBOUNCE_MS);
  }, [runReload]);

  useEffect(() => {
    return () => {
      if (realtimeRefreshTimerRef.current !== null) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
      }
    };
  }, []);

  // Mount-only full reload (snapshot + the initial year's period data).
  // Deliberately NOT keyed on `runReload`'s identity — runReload changes
  // identity whenever selectedYear changes (it wraps reloadData, which
  // depends on selectedYear), and re-running the FULL reload on every year
  // change is exactly the PERF-3 regression being fixed. A ref holds the
  // latest runReload so this effect can still call the current version
  // without re-firing when selectedYear changes.
  const runReloadRef = useRef(runReload);
  useEffect(() => {
    runReloadRef.current = runReload;
  }, [runReload]);
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      setDashboardRecoveryError(null);
      const firstAttemptReady = await runReloadRef.current("initial");
      if (cancelled || firstAttemptReady) return;

      // One bounded automatic retry handles the common mobile-resume case
      // without requiring the user to kill/reopen the app. The first cycle
      // has already released runReload's overlap guard because every query is
      // timeout-bounded above.
      setIsDashboardRecoveryRetrying(true);
      await waitForDashboardRetry(DASHBOARD_INITIAL_RETRY_DELAY_MS);
      if (cancelled) return;

      const retryReady = await runReloadRef.current("initial");
      if (cancelled) return;
      setIsDashboardRecoveryRetrying(false);

      if (!retryReady) {
        setDashboardRecoveryError(
          "Dữ liệu chưa tải được. Kiểm tra kết nối rồi thử lại.",
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Recover when an installed/mobile browser returns from background or when
  // connectivity comes back. This is intentionally a FULL reload: the symptom
  // being fixed can strand any of the independent readiness domains, and the
  // existing runReload guard coalesces overlap safely.
  useEffect(() => {
    const recover = () => {
      void runReloadRef.current("realtime").then((ready) => {
        if (ready) {
          setDashboardRecoveryError(null);
          setIsDashboardRecoveryRetrying(false);
        }
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") recover();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", recover);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", recover);
    };
  }, []);

  const retryDashboardLoad = useCallback(() => {
    setDashboardRecoveryError(null);
    setIsDashboardRecoveryRetrying(true);
    void runReload("realtime").then((ready) => {
      setIsDashboardRecoveryRetrying(false);
      if (!ready) {
        setDashboardRecoveryError(
          "Dữ liệu vẫn chưa tải được. Vui lòng kiểm tra mạng và thử lại.",
        );
      }
    });
  }, [runReload]);

  // PERF-3: a pure year switch reloads only year-dependent data (transactions
  // + canonical Net Worth snapshots) via reloadPeriod, reusing the already-valid current snapshot rather than
  // repeating the mount effect's full reload. Skips the very first render
  // — the mount effect above already covers the initial selectedYear.
  const hasHandledInitialYearRef = useRef(false);
  useEffect(() => {
    if (!hasHandledInitialYearRef.current) {
      hasHandledInitialYearRef.current = true;
      return;
    }
    void reloadPeriod(selectedYear);
  }, [selectedYear, reloadPeriod]);

  // Fires once, the first time isDashboardReady flips true: an rAF after the
  // commit approximates when the above-the-fold KPI values actually painted,
  // not just when the network/state update resolved (that's dashboard_snapshot).
  useEffect(() => {
    if (!isDashboardReady) return;
    if (hasReportedCriticalReadyRef.current) return;
    if (mountedAtRef.current === null) return;
    hasReportedCriticalReadyRef.current = true;

    const startedAt = mountedAtRef.current;
    const frame = requestAnimationFrame(() => {
      reportPerformanceMetric(
        "dashboard_critical_ready",
        performance.now() - startedAt,
        { status: "success" },
      );
    });

    return () => cancelAnimationFrame(frame);
  }, [isDashboardReady]);

  useRealtimeTable(
    [
      "wallets",
      "categories",
      "transactions",
      "savings",
      "saving_transactions",
      "investments",
      "net_worth_snapshots",
      "forex_accounts",
      "forex_cash_transactions",
      "debts",
      "goals",
      "budgets",
    ],
    requestDashboardRefresh,
  );
  const savingsSnapshot = useMemo(() => {
    const totalSavings = savings.reduce((sum, item) => sum + item.balance, 0);
    const emergencyFund = savings
      .filter((item) => item.type === "emergency_fund")
      .reduce((sum, item) => sum + item.balance, 0);
    const expectedInterest = savings.reduce((sum, item) => {
      const rate = item.interestRate ?? 0;
      return sum + (item.balance * rate) / 100;
    }, 0);

    return { totalSavings, emergencyFund, expectedInterest };
  }, [savings]);

  const forexSnapshot = useMemo(() => {
    const snapshot = calculateForexPerformanceSnapshot(
      forexAccounts,
      forexCashTransactions,
    );

    return {
      // Keep the local `balance` alias to avoid churn in compact Dashboard
      // presentation tests; semantically this is gross net funding, not broker
      // Balance. Broker Balance is `currentEquity` below for storage-compat UI.
      balance: snapshot.netFunding,
      assetValue: snapshot.assetValue,
      totalDeposited: snapshot.totalDeposited,
      totalWithdrawn: snapshot.totalWithdrawn,
      totalFees: snapshot.totalFees,
      accountCount: snapshot.accountCount,
      currentAccountCount: snapshot.currentAccountCount,
      currentEquity: snapshot.totalBalance,
      accountsWithEquity: snapshot.accountsWithBalance,
      accountsUsingFallback: snapshot.accountsUsingFallback,
      hasCompleteBalance: snapshot.hasCompleteBalance,
      profitLoss: snapshot.profitLoss,
      roi: snapshot.roi,
    };
  }, [forexAccounts, forexCashTransactions]);

  // ── Core summary ──────────────────────────────────────────────────────────
  const baseSummary = useMemo(
    () =>
      calculateDashboardSummary({
        wallets: snapshotWallets,
        savings,
        investments: snapshotInvestments,
        debts: snapshotDebts,
        transactions: filteredTransactions,
        goalFundingTransactions,
        categories,
        goals: snapshotGoals,
        forexAssetValue: forexSnapshot.assetValue,
      }),
    [
      snapshotWallets,
      savings,
      snapshotInvestments,
      snapshotDebts,
      filteredTransactions,
      goalFundingTransactions,
      categories,
      snapshotGoals,
      forexSnapshot.assetValue,
    ],
  );

  const goalMeta = useMemo<DashboardGoalMeta[]>(
    () =>
      snapshotGoals.map((goal) => {
        const funding = calculateGoalFundingSnapshot({
          goal,
          transactions: goalFundingTransactions,
          savings,
        });
        const linkedSavingAmount = funding.legacyCategoryAmount;
        const supabaseSavingAmount =
          funding.source === "linked-saving" || funding.source === "heuristic-saving"
            ? funding.autoFundedAmount
            : 0;
        const effectiveCurrentAmount = funding.effectiveCurrentAmount;
        const percent = funding.progressPercent;
        const remaining = funding.remainingAmount;
        const suggestedMonthly =
          remaining > 0 ? Math.ceil(remaining / 12 / 1000) * 1000 : 0;
        const monthsLeft =
          suggestedMonthly > 0 ? Math.ceil(remaining / suggestedMonthly) : 0;

        return {
          ...goal,
          percent,
          pct: percent,
          remaining,
          linkedSavingAmount,
          supabaseSavingAmount,
          effectiveCurrentAmount,
          suggestedMonthly,
          monthsLeft,
        };
      }),
    [snapshotGoals, goalFundingTransactions, savings],
  );

  const goalSnapshot = useMemo(() => {
    const trackedGoals = goalMeta.filter((goal) => goal.targetAmount > 0);
    const totalTarget = trackedGoals.reduce(
      (sum, goal) => sum + goal.targetAmount,
      0,
    );
    const totalSaved = trackedGoals.reduce(
      (sum, goal) =>
        sum + Math.min(goal.effectiveCurrentAmount, goal.targetAmount),
      0,
    );
    const averageProgress =
      totalTarget > 0 ? clampScore((totalSaved / totalTarget) * 100) : 0;

    return {
      trackedCount: trackedGoals.length,
      totalTarget,
      totalSaved,
      averageProgress,
    };
  }, [goalMeta]);

  const savingsRateFromSavings = useMemo(() => {
    if (periodFlowSummary.income <= 0) return 0;

    return clampScore(
      (periodFutureAllocation.totalAmount / periodFlowSummary.income) * 100,
    );
  }, [periodFlowSummary.income, periodFutureAllocation.totalAmount]);

  // `baseSummary.netWorth` already includes Forex (passed in as
  // `forexAssetValue` above) via the canonical `calculateNetWorth` — no
  // local net-worth arithmetic needed here anymore.
  const summary = useMemo(
    () => ({
      ...baseSummary,
      income: periodFlowSummary.income,
      expense: periodFlowSummary.expense,
      forexCashBalance: forexSnapshot.balance,
      forexCashFees: forexSnapshot.totalFees,
      saving: periodFutureAllocation.totalAmount,
      savingRate: savingsRateFromSavings,
      goalScore: goalSnapshot.averageProgress,
    }),
    [
      baseSummary,
      periodFlowSummary.income,
      periodFlowSummary.expense,
      forexSnapshot.balance,
      forexSnapshot.totalFees,
      periodFutureAllocation.totalAmount,
      savingsRateFromSavings,
      goalSnapshot.averageProgress,
    ],
  );

  // ── Net-worth timeline ────────────────────────────────────────────────────
  // NETWORTH-HISTORY-1: persisted monthly snapshots are the historical SSOT.
  // Missing months remain unknown/null; current balances and transaction deltas
  // are never used to fabricate a past value.
  const selectedMonth = useMemo(() => {
    const monthFromRange = getMonthIndexFromDate(dateRange.startDate);
    const yearFromRange = getYearFromDate(dateRange.startDate);

    if (monthFromRange && yearFromRange === selectedYear) return monthFromRange;

    const now = new Date();
    return now.getFullYear() === selectedYear ? now.getMonth() + 1 : 12;
  }, [dateRange.startDate, selectedYear]);
  const selectedPeriodEndMonth = useMemo(
    () => getMonthIndexFromDate(dateRange.endDate) ?? selectedMonth,
    [dateRange.endDate, selectedMonth],
  );

  const netWorthTrend = useMemo(
    () =>
      buildCanonicalNetWorthTrend({
        snapshots: netWorthSnapshots,
        selectedYear: selectedPeriodEndYear,
        selectedMonth: selectedPeriodEndMonth,
      }),
    [
      netWorthSnapshots,
      selectedPeriodEndMonth,
      selectedPeriodEndYear,
    ],
  );

  const netWorthHistorySummary = useMemo(
    () => summarizeCanonicalNetWorthHistory(netWorthTrend),
    [netWorthTrend],
  );
  const netWorthHistoryChangeRate = getNetWorthHistoryChangeRate(netWorthHistorySummary);

  // ── Cash-flow trend (real monthly transaction data) ───────────────────────
  const selectedYearTransactions = useMemo(
    () =>
      filterTransactionsByDateRange(transactions, {
        startDate: `${selectedYear}-01-01`,
        endDate: `${selectedYear}-12-31`,
      }).filter((transaction) => !isInternalTransferTransaction(transaction)),
    [transactions, selectedYear],
  );

  const cashFlowTrend = useMemo(
    () =>
      buildMonthlyCashFlowData({
        transactions: selectedYearTransactions,
        categories,
        savingMovements: savingTransactions,
        forexCashTransactions,
        months: 12,
        selectedYear,
      }),
    [
      selectedYearTransactions,
      categories,
      savingTransactions,
      forexCashTransactions,
      selectedYear,
    ],
  );

  // ── Asset pie ─────────────────────────────────────────────────────────────

  // ── Spending ──────────────────────────────────────────────────────────────

  // DASHBOARD-CASHFLOW-SEMANTICS-2: the primary chart shows operating flow
  // only (real income vs real expense). Tiết kiệm/Ngoại hối principal movement is
  // rendered separately below the chart as capital movement.
  const cashFlowData = useMemo(() => {
    const now = new Date();
    const latestActualMonth =
      selectedYear < now.getFullYear()
        ? 12
        : selectedYear === now.getFullYear()
          ? now.getMonth() + 1
          : 0;

    return cashFlowTrend.map((item, index) => {
      const month = index + 1;
      const isFutureMonth = month > latestActualMonth;

      if (isFutureMonth) {
        return {
          label: item.label,
          cashIn: null,
          cashOut: null,
          netCashMovement: null,
          hasData: false,
        };
      }

      return {
        label: item.label,
        cashIn: item.operatingCashIn,
        cashOut: item.operatingCashOut,
        netCashMovement: item.operatingNetCashFlow,
        hasData: item.operatingCashIn > 0 || item.operatingCashOut > 0,
      };
    });
  }, [cashFlowTrend, selectedYear]);

  const operatingNetCashFlow = periodOperatingCashFlow.net;

  // DASH-EMERGENCY-FUND-BASELINE-1: use completed-month expense evidence
  // rather than the in-progress selected month, which can wildly inflate coverage.
  const emergencyCoverage = useMemo(
    () =>
      calculateEmergencyCoverageSnapshot({
        emergencyFundBalance: savingsSnapshot.emergencyFund,
        transactions,
        categories,
        lookbackMonths: 6,
        minimumMonths: financialTargets.emergencyFundMonths,
      }),
    [categories, financialTargets.emergencyFundMonths, savingsSnapshot.emergencyFund, transactions],
  );
  // Downstream consumers share this one stable value. When evidence is absent,
  // scoring fails closed at zero while the visible KPI renders unavailable.
  const emergencyMonthsExact = emergencyCoverage.coverageMonths ?? 0;

  const financialStructure = useMemo(
    () =>
      calculateFinancialStructureSummary({
        transactions: nonTransferFilteredTransactions,
        categories,
        forexCashTransactions,
        dateRange,
      }),
    [nonTransferFilteredTransactions, categories, forexCashTransactions, dateRange],
  );

  const financialStructureAdjusted = useMemo(() => {
    const income = financialStructure.income || summary.income;
    const savingAmount = periodFutureAllocation.savingAmount;
    const savingWithdrawal = periodFutureAllocation.savingWithdrawal;
    const savingNet = periodFutureAllocation.savingNet;
    const investmentAmount = periodFutureAllocation.investmentAmount;
    const investmentWithdrawal = periodFutureAllocation.investmentWithdrawal;
    const investmentNet = periodFutureAllocation.investmentNet;
    const futureAllocationAmount = periodFutureAllocation.totalAmount;
    const futureAllocationWithdrawal = periodFutureAllocation.totalWithdrawal;
    const futureAllocationNet = periodFutureAllocation.netAmount;

    const savingRate =
      income > 0 ? clampScore((savingAmount / income) * 100) : 0;
    const investmentRate =
      income > 0 ? clampScore((investmentAmount / income) * 100) : 0;
    const futureAllocationRate =
      income > 0 ? clampScore((futureAllocationAmount / income) * 100) : 0;

    return {
      ...financialStructure,
      income,
      savingAmount,
      savingWithdrawal,
      savingNet,
      investmentAmount,
      investmentWithdrawal,
      investmentNet,
      futureAllocationAmount,
      futureAllocationWithdrawal,
      futureAllocationNet,
      savingRate,
      investmentRate,
      futureAllocationRate,
    };
  }, [
    financialStructure,
    periodFutureAllocation.investmentAmount,
    periodFutureAllocation.investmentNet,
    periodFutureAllocation.investmentWithdrawal,
    periodFutureAllocation.netAmount,
    periodFutureAllocation.savingAmount,
    periodFutureAllocation.savingNet,
    periodFutureAllocation.savingWithdrawal,
    periodFutureAllocation.totalAmount,
    periodFutureAllocation.totalWithdrawal,
    summary.income,
  ]);

  const currentSavingInvestmentSnapshot = useMemo(() => {
    const portfolioInvestments = snapshotInvestments.reduce(
      (sum, investment) => sum + Math.max(0, Number(investment.currentValue) || 0),
      0,
    );
    const forexInvestments = Math.max(0, Number(forexSnapshot.assetValue) || 0);
    const investments = portfolioInvestments + forexInvestments;

    return {
      savings: Math.max(0, savingsSnapshot.totalSavings),
      portfolioInvestments,
      forexInvestments,
      investments,
    };
  }, [
    forexSnapshot.assetValue,
    savingsSnapshot.totalSavings,
    snapshotInvestments,
  ]);

  const financialStructureCards = useMemo(
    () => [
      {
        title: "Chi phí cố định",
        value: `${financialStructureAdjusted.fixedCostRatio}%`,
        amount: `${formatVND(financialStructureAdjusted.fixedCost)} / ${formatVND(financialStructureAdjusted.income)}`,
        note:
          financialStructureAdjusted.income <= 0
            ? "Chưa đủ dữ liệu thu nhập"
            : financialStructureAdjusted.fixedCostRatio < 40
              ? "Tốt · dưới 40% thu nhập"
              : financialStructureAdjusted.fixedCostRatio <= 60
                ? "Cần theo dõi · 40–60% thu nhập"
                : "Rủi ro · trên 60% thu nhập",
        tone:
          financialStructureAdjusted.income <= 0
            ? "neutral"
            : financialStructureAdjusted.fixedCostRatio < 40
              ? "good"
              : financialStructureAdjusted.fixedCostRatio <= 60
                ? "warning"
                : "danger",
        bar:
          financialStructureAdjusted.income <= 0
            ? 0
            : Math.min(financialStructureAdjusted.fixedCostRatio, 100),
        currentAssets: [] as { label: string; value: number }[],
      },
      {
        title: "Chi phí biến đổi",
        value: `${financialStructureAdjusted.variableCostRatio}%`,
        amount: `${formatVND(financialStructureAdjusted.variableCost)} / ${formatVND(financialStructureAdjusted.income)}`,
        note:
          financialStructureAdjusted.income <= 0
            ? "Chưa đủ dữ liệu thu nhập"
            : financialStructureAdjusted.variableCostRatio <= 30
              ? "Gọn nhẹ · dễ kiểm soát"
              : financialStructureAdjusted.variableCostRatio <= 50
                ? "Trung bình · nên theo dõi"
                : "Cao · cần tối ưu",
        tone:
          financialStructureAdjusted.income <= 0
            ? "neutral"
            : financialStructureAdjusted.variableCostRatio <= 30
              ? "good"
              : financialStructureAdjusted.variableCostRatio <= 50
                ? "warning"
                : "danger",
        bar:
          financialStructureAdjusted.income <= 0
            ? 0
            : Math.min(financialStructureAdjusted.variableCostRatio, 100),
        currentAssets: [] as { label: string; value: number }[],
      },
      {
        title: "Phân bổ tiết kiệm & đầu tư",
        value: `${financialStructureAdjusted.futureAllocationRate}%`,
        amount: `Nạp ${formatVND(financialStructureAdjusted.futureAllocationAmount)} / Thu nhập ${formatVND(financialStructureAdjusted.income)}`,
        note:
          financialStructureAdjusted.income <= 0
            ? "Chưa đủ dữ liệu thu nhập"
            : financialStructureAdjusted.futureAllocationAmount <= 0 &&
                financialStructureAdjusted.futureAllocationWithdrawal <= 0
              ? "Chưa ghi nhận phân bổ tiết kiệm hoặc đầu tư trong kỳ"
              : `Tiết kiệm ${formatVND(financialStructureAdjusted.savingAmount)} · Đầu tư ${formatVND(financialStructureAdjusted.investmentAmount)} · Rút ra ${formatVND(financialStructureAdjusted.futureAllocationWithdrawal)} · Ròng ${financialStructureAdjusted.futureAllocationNet >= 0 ? "+" : "−"}${formatVND(Math.abs(financialStructureAdjusted.futureAllocationNet))}`,
        tone:
          financialStructureAdjusted.income <= 0
            ? "neutral"
            : financialStructureAdjusted.futureAllocationAmount <= 0 &&
                financialStructureAdjusted.futureAllocationWithdrawal > 0
              ? "neutral"
            : financialStructureAdjusted.futureAllocationRate >= 20
              ? "good"
              : financialStructureAdjusted.futureAllocationRate >= 10
                ? "warning"
                : "danger",
        bar:
          financialStructureAdjusted.income <= 0
            ? 0
            : Math.min(financialStructureAdjusted.futureAllocationRate, 100),
        currentAssets: [
          {
            label: "Tiết kiệm hiện có",
            value: currentSavingInvestmentSnapshot.savings,
          },
          {
            label: "Đầu tư hiện có",
            value: currentSavingInvestmentSnapshot.investments,
          },
        ],
      },
      {
        title: "Phân bổ đầu tư",
        value: `${financialStructureAdjusted.investmentRate}%`,
        amount: `Nạp ${formatVND(financialStructureAdjusted.investmentAmount)} / Thu nhập ${formatVND(financialStructureAdjusted.income)}`,
        note:
          financialStructureAdjusted.income <= 0
            ? "Chưa đủ dữ liệu thu nhập"
            : financialStructureAdjusted.investmentAmount <= 0 &&
                financialStructureAdjusted.investmentWithdrawal <= 0
              ? financialStructureAdjusted.savingAmount > 0
                ? "Kỳ này chỉ ghi nhận phân bổ vào tiết kiệm"
                : "Chưa ghi nhận phân bổ đầu tư trong kỳ"
              : `Rút ra ${formatVND(financialStructureAdjusted.investmentWithdrawal)} · Ròng ${financialStructureAdjusted.investmentNet >= 0 ? "+" : "−"}${formatVND(Math.abs(financialStructureAdjusted.investmentNet))}`,
        tone:
          financialStructureAdjusted.income <= 0
            ? "neutral"
            : financialStructureAdjusted.investmentAmount <= 0 &&
                financialStructureAdjusted.investmentWithdrawal > 0
              ? "neutral"
            : financialStructureAdjusted.investmentRate >= 15
              ? "good"
              : financialStructureAdjusted.investmentRate >= 5
                ? "warning"
                : "danger",
        bar:
          financialStructureAdjusted.income <= 0
            ? 0
            : Math.min(financialStructureAdjusted.investmentRate, 100),
        currentAssets: [
          {
            label: "Danh mục đầu tư",
            value: currentSavingInvestmentSnapshot.portfolioInvestments,
          },
          {
            label: "Ngoại hối",
            value: currentSavingInvestmentSnapshot.forexInvestments,
          },
        ],
      },
    ],
    [currentSavingInvestmentSnapshot, financialStructureAdjusted],
  );

  // DASH-POLISH-1: Financial Structure's 4 cards have two different real
  // dependency subsets — "Chi phí cố định"/"Chi phí biến đổi" only need
  // transactions+categories (financialStructure, post-fix now on the same
  // accepted transaction set as cashFlowReady's own dependency), while
  // "Phân bổ tiết kiệm & đầu tư"/"Phân bổ đầu tư" additionally read
  // periodFutureAllocation's savingAmount/investmentAmount, which is
  // gated by savingInvestmentReady. Allocation cards now ALSO expose an
  // explicitly separate "Hiện có" stock snapshot (Savings balance +
  // Portfolio currentValue + current Forex asset value). The snapshot never
  // enters the period rate formula; isDashboardReady is added only so these
  // current balances cannot render before the canonical asset bundle has
  // completed at least one successful load.
  const financialStructureReady =
    cashFlowReady && savingInvestmentReady && isDashboardReady;
  // Reuse the existing fully validated allocation dependencies instead of
  // introducing duplicate fetches. This gate is a correctness superset for
  // cash movement: transactions/categories + saving_transactions + Forex ledger.
  const cashMovementReady = cashFlowReady && savingInvestmentReady;
  const recurringPanelReady = isRecurringSupportReady(
    isDashboardReady,
    cashFlowReady,
  );
  const recentActivityReady = isRecentActivityReady(
    isDashboardReady,
    cashFlowReady,
    savingInvestmentReady,
    forexReady,
  );

  // ── Goal rows: use the same source-of-truth logic as GoalsPage ───────────
  const goalRows = useMemo(() => goalMeta, [goalMeta]);

  // ── Recent activity ───────────────────────────────────────────────────────
  // Recent Activity is a selected-period surface. Main finance rows are already
  // scoped by `filteredTransactions`; Savings interest and Forex cash movement
  // must use the same inclusive dateRange before the three ledgers are merged.
  const recentSavingInterestTransactionsInPeriod = useMemo(
    () =>
      filterByDateRange(
        savingTransactions,
        dateRange,
        (transaction) => transaction.date,
      ).filter((transaction) => transaction.type === "interest"),
    [dateRange, savingTransactions],
  );

  const recentForexCashTransactionsInPeriod = useMemo(
    () =>
      filterByDateRange(
        forexCashTransactions,
        dateRange,
        (transaction) => transaction.transactionDate,
      ),
    [dateRange, forexCashTransactions],
  );

  const recentTxns = useMemo<RecentActivityItem[]>(() => {
    const financeTxns = filteredTransactions
      .filter((transaction) => !isInternalTransferTransaction(transaction))
      .map((transaction) => {
        const activityCategory = categories.find((category) => category.id === transaction.categoryId);
        const categoryName = activityCategory?.name ?? "Khác";
        const activityWallet = wallets.find((wallet) => wallet.id === transaction.walletId);
        const walletName = activityWallet?.name ?? "Ví";
        const kind: RecentActivityKind =
          transaction.type === "income" ? "income" : "expense";
        const displayDateTime = pickRecentDateTime(
          transaction.date,
          transaction as unknown as Record<string, unknown>,
        );

        return {
          id: `finance-${transaction.id}`,
          title: transaction.note?.trim() || categoryName,
          subtitle: `${categoryName} · ${walletName}`,
          wallet: activityWallet,
          category: activityCategory,
          amount: Math.abs(Number(transaction.amount ?? 0)),
          date: displayDateTime,
          dayLabel: getRecentDayLabel(displayDateTime,dateDisplayFormat),
          timeLabel: getRecentTimeLabel(displayDateTime),
          kind,
        };
      });

    const savingTxns = recentSavingInterestTransactionsInPeriod.map(
      (transaction) => {
        const savingName =
          savings.find((saving) => saving.id === transaction.savingId)?.name ??
          "Tiết kiệm";
        const title =
          transaction.note?.trim() || getSavingActivityTitle(transaction.type);

        const displayDateTime = pickRecentDateTime(transaction.date, {
          transactionDate: transaction.date,
          createdAt: transaction.createdAt,
        });

        return {
          id: `saving-${transaction.id}`,
          title,
          subtitle: `${getSavingActivityTitle(transaction.type)} · ${savingName}`,
          amount: Math.abs(transaction.amount),
          date: displayDateTime,
          dayLabel: getRecentDayLabel(displayDateTime,dateDisplayFormat),
          timeLabel: getRecentTimeLabel(displayDateTime),
          kind: "income" as const,
        };
      },
    );

    const forexTxns = recentForexCashTransactionsInPeriod.map((transaction) => {
      const accountName =
        forexAccounts.find(
          (account) => account.id === transaction.forexAccountId,
        )?.name ?? "Ngoại hối";
      const activityWallet = wallets.find((wallet) => wallet.id === transaction.walletId);
      const walletName = activityWallet?.name ?? "Ví";
      const displayDateTime = pickRecentDateTime(transaction.transactionDate, {
        transactionDate: transaction.transactionDate,
      });
      const isDeposit = transaction.type === "deposit";

      return {
        id: `forex-${transaction.id}`,
        title:
          transaction.notes?.trim() ||
          (isDeposit ? "Nạp tiền ngoại hối" : "Rút tiền ngoại hối"),
        subtitle: isDeposit
          ? `${walletName} → ${accountName}`
          : `${accountName} → ${walletName}`,
        wallet: activityWallet,
        amount: Math.abs(transaction.amount),
        date: displayDateTime,
        dayLabel: getRecentDayLabel(displayDateTime,dateDisplayFormat),
        timeLabel: getRecentTimeLabel(displayDateTime),
        kind: isDeposit ? ("forex-out" as const) : ("forex-in" as const),
      };
    });

    return [...financeTxns, ...savingTxns, ...forexTxns]
      .filter((transaction) => transaction.amount > 0)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
  }, [
    filteredTransactions,
    categories,
    wallets,
    recentSavingInterestTransactionsInPeriod,
    savings,
    forexAccounts,
    recentForexCashTransactionsInPeriod,
    dateDisplayFormat,
  ]);

  const recentTxnGroups = useMemo(() => {
    return recentTxns.reduce<
      Array<{ dayLabel: string; items: RecentActivityItem[] }>
    >((groups, transaction) => {
      const lastGroup = groups[groups.length - 1];

      if (lastGroup?.dayLabel === transaction.dayLabel) {
        lastGroup.items.push(transaction);
        return groups;
      }

      groups.push({ dayLabel: transaction.dayLabel, items: [transaction] });
      return groups;
    }, []);
  }, [recentTxns]);

  // Month-only Dashboard surfaces keep one canonical month key. In quarter,
  // year and custom modes this key must never silently stand in for the full
  // selected range; those surfaces are gated below instead.
  const dashboardMonthKey = useMemo(
    () => `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`,
    [selectedYear, selectedMonth],
  );
  const dashboardTransactionPeriodNavigation = useMemo(
    () =>
      isDashboardMonthMode
        ? { month: dashboardMonthKey }
        : { dateFrom: dateRange.startDate, dateTo: dateRange.endDate },
    [
      dashboardMonthKey,
      dateRange.endDate,
      dateRange.startDate,
      isDashboardMonthMode,
    ],
  );

  // PERF-4B: the Hero is no longer one all-or-nothing gate. Each visible
  // field now uses exactly the readiness flag(s) its own data actually
  // depends on, instead of the union of every Hero field's dependencies:
  //   - the Net Worth headline + the 5 HeroMinis — `isDashboardReady`
  //     alone. `calculateNetWorth` takes no transactions/categories
  //     argument, so these never needed cashFlowReady; gating them on it
  //     anyway held the page's single largest, first-seen element in
  //     skeleton for no data reason whenever the transactions/categories
  //     fetch happened to be slower than the Net Worth bundle.
  //   - the single historical comparison + NetWorthTrendChart —
  //     `netWorthHistoryReady` only. The chart reads the year-scoped persisted
  //     snapshot table, not cash-flow or saving-transaction ledgers. The current
  //     balance remains independent from historical comparison.
  const netWorthTrendReady = netWorthHistoryReady;
  const hasNetWorthHistoryData = netWorthHistorySummary.snapshotCount > 0;
  const hasNetWorthHistoryComparison =
    netWorthHistorySummary.hasComparison &&
    netWorthHistorySummary.changeFromPrevious !== null;

  // ── Compact operating KPIs ───────────────────────────────────────────────
  // `ready` is per-card: only "Dòng tiền ròng" (periodFlowSummary — pure
  // transactions+categories) and "Mục tiêu" (goalMeta — goals+transactions+
  // savings) have a real dependency set narrower than the full canonical
  // Net Worth bundle, so only those two get an earlier readiness flag. The
  // other three read bundled `baseSummary`/Forex-ledger fields and must
  // still wait for `isDashboardReady`, unchanged from before PERF-2.
  const kpiCards = [
    {
      title: "Dòng tiền ròng",
      value: formatVND(periodOperatingCashFlow.net),
      note: `Thu vào ${formatCompactVND(periodOperatingCashFlow.cashIn)} · Chi ra ${formatCompactVND(periodOperatingCashFlow.cashOut)}`,
      tone: periodOperatingCashFlow.net >= 0 ? "good" : "danger",
      icon: TrendingUp,
      ready: cashMovementReady,
      // Cash movement spans Transactions + Savings + Investments/Forex, so a
      // Transactions-only deep link would hide part of the metric.
      href: undefined as string | undefined,
    },
    {
      title: "Tiết kiệm & Đầu tư",
      value: `${summary.savingRate}%`,
      note: `${formatCompactVND(savingsSnapshot.totalSavings)} đã tích lũy`,
      tone: summary.savingRate >= 20 ? "good" : "warning",
      icon: PiggyBank,
      ready: savingInvestmentReady,
      // UI-DASH-3: deliberately left non-clickable — this rate spans two
      // domains (Savings + Investments) with no single owning page and no
      // combined Transactions filter (`type` only accepts one value), so
      // there is no unambiguous destination to send the user to.
      href: undefined as string | undefined,
    },
    {
      title: "Quỹ khẩn cấp",
      value: emergencyCoverage.isReliable
        ? `${formatOneDecimal(emergencyMonthsExact)} tháng`
        : "—",
      note: emergencyCoverage.isReliable
        ? emergencyMonthsExact >= financialTargets.emergencyFundMonths
          ? `Đủ ≥${financialTargets.emergencyFundMonths} tháng · TB ${emergencyCoverage.completedMonthCount} tháng hoàn tất`
          : `Mục tiêu ≥${financialTargets.emergencyFundMonths} tháng · TB ${emergencyCoverage.completedMonthCount} tháng hoàn tất`
        : "Chưa đủ dữ liệu tháng hoàn tất",
      tone: !emergencyCoverage.isReliable
        ? "neutral"
        : emergencyMonthsExact >= financialTargets.emergencyFundMonths
          ? "good"
          : "danger",
      icon: ShieldCheck,
      ready: emergencyFundReady,
      // Snapshot metric (savingsSnapshot.emergencyFund aggregates
      // `type === "emergency_fund"` savings accounts) — Savings is the
      // page that actually owns these accounts, not Goals. No single
      // account to focus (this is a sum across accounts), so this goes to
      // the collection-level Savings page, and never carries the selected
      // period (a snapshot balance isn't a period-scoped value).
      href: buildSavingsHref(),
    },
    {
      title: "Ngoại hối",
      value:
        forexSnapshot.profitLoss === null
          ? "Chưa có số dư"
          : `${forexSnapshot.profitLoss >= 0 ? "+" : ""}${formatVND(forexSnapshot.profitLoss)}`,
      note:
        forexSnapshot.roi === null
          ? `${forexSnapshot.currentAccountCount} tài khoản hiện tại`
          : `Tỷ suất lợi nhuận ${forexSnapshot.roi >= 0 ? "+" : ""}${forexSnapshot.roi}%`,
      tone:
        forexSnapshot.profitLoss === null
          ? "neutral"
          : forexSnapshot.profitLoss >= 0
            ? "good"
            : "danger",
      icon: Landmark,
      ready: forexReady,
      // No navigation builder exists for Investments (and the destination
      // page reads no URL params at all today) — same bare route already
      // used by the Forex panel's own CTA below.
      href: "/investments",
    },
    {
      title: "Mục tiêu",
      value: `${summary.goalScore}%`,
      note: `${goalSnapshot.trackedCount} mục tiêu đang theo dõi`,
      tone: summary.goalScore >= 50 ? "good" : "warning",
      icon: Target,
      ready: goalsReady,
      // Aggregate across all goals, not one — collection-level, not
      // entity-focused.
      href: buildGoalsHref(),
    },
  ] as const;

  // ── MyFinance v2 daily command center ───────────────────────────────────
  // DASHBOARD-TODAY-SUMMARY-SEMANTICS-1: Today follows the same operating-vs-
  // capital split as the period cash-flow panel. Savings and Forex principal can
  // change Wallet liquidity, but it is not income or real spending.
  const todaySnapshot = useMemo(() => {
    const todayKey = toLocalDateKey(new Date());
    const flow = calculateFinanceFlowSnapshot({
      transactions: transactions.filter(
        (transaction) => !isInternalTransferTransaction(transaction),
      ),
      categories,
      savingMovements: savingTransactions,
      forexCashTransactions,
      dateRange: { startDate: todayKey, endDate: todayKey },
    });

    return {
      operatingCashIn: flow.operatingCashIn,
      operatingCashOut: flow.operatingCashOut,
      allocation: flow.futureAllocation,
      operatingNetCashFlow: flow.operatingNetCashFlow,
      capitalMovementIn: flow.capitalMovementIn,
      capitalMovementOut: flow.capitalMovementOut,
    };
  }, [categories, forexCashTransactions, savingTransactions, transactions]);

  const monthlyPulse = useMemo(() => {
    const now = new Date();
    const year = selectedYear;
    const monthIndex = selectedMonth - 1;
    const monthKey = dashboardMonthKey;
    const daysInMonth = new Date(year, selectedMonth, 0).getDate();
    const isCurrentMonth =
      now.getFullYear() === year && now.getMonth() === monthIndex;
    const isPastMonth =
      year < now.getFullYear() ||
      (year === now.getFullYear() && monthIndex < now.getMonth());
    const elapsedDays = isCurrentMonth
      ? Math.max(now.getDate(), 1)
      : isPastMonth
        ? daysInMonth
        : 0;

    const monthRange = {
      startDate: `${monthKey}-01`,
      endDate: `${monthKey}-${String(daysInMonth).padStart(2, "0")}`,
    };
    const monthTransactions = filterTransactionsByDateRange(transactions, monthRange);
    const monthFlow = calculateFinanceFlowSnapshot({
      transactions: monthTransactions,
      categories,
      savingMovements: savingTransactions,
      forexCashTransactions,
      dateRange: monthRange,
    });
    const income = monthFlow.income;
    const expense = monthFlow.realExpense;
    const projectedExpense =
      isCurrentMonth && elapsedDays > 0
        ? Math.round((expense / elapsedDays) * daysInMonth)
        : expense;
    const expenseBudget = summarizeBudgetRollups(getExpenseBudgetRollups(
      buildBudgetPeriodRollupsFromTransactions({ budgets, transactions: monthTransactions, categories, dateRange: monthRange }),
      categories,
    ));
    const budgetLimit = expenseBudget.totalLimit;
    const budgetSpent = expenseBudget.totalSpent;
    const projectedBudgetSpent = isCurrentMonth && elapsedDays > 0
      ? Math.round((budgetSpent / elapsedDays) * daysInMonth) : budgetSpent;
    const progress =
      daysInMonth > 0 ? Math.round((elapsedDays / daysInMonth) * 100) : 0;
    const budgetUsage = expenseBudget.percent;
    const projectedBudgetUsage =
      budgetLimit > 0 ? Math.round((projectedBudgetSpent / budgetLimit) * 100) : 0;
    const budgetUsageStatus = expenseBudget.status;
    const projectedBudgetUsageStatus = deriveBudgetSpendingStatus(projectedBudgetSpent, budgetLimit);

    return {
      year,
      month: selectedMonth,
      elapsedDays,
      daysInMonth,
      progress,
      income,
      expense,
      projectedExpense,
      budgetSpent,
      budgetLimit,
      budgetUsage,
      projectedBudgetUsage,
      budgetUsageStatus,
      projectedBudgetUsageStatus,
    };
  }, [
    budgets,
    categories,
    dashboardMonthKey,
    forexCashTransactions,
    savingTransactions,
    selectedMonth,
    selectedYear,
    transactions,
  ]);

  // DASH-POLISH-1: gates only monthlyPulse's transaction/budget-dependent
  // fields (spend, projected spend, budget usage, projected budget usage)
  // — its calendar fields (elapsedDays/daysInMonth/progress) are pure date
  // arithmetic with no fetch dependency and remain always visible. See
  // isMonthlyProgressReady's own doc comment for the dependency reasoning.
  const monthlyProgressReady = isMonthlyProgressReady(
    cashFlowReady,
    budgetsLoaded,
  );

  const monthlySpendingPace = useMemo(
    () =>
      buildMonthlySpendingPace({
        spent: monthlyPulse.budgetSpent,
        budgetLimit: monthlyPulse.budgetLimit,
        elapsedDays: monthlyPulse.elapsedDays,
        daysInMonth: monthlyPulse.daysInMonth,
      }),
    [
      monthlyPulse.budgetLimit,
      monthlyPulse.daysInMonth,
      monthlyPulse.elapsedDays,
      monthlyPulse.budgetSpent,
    ],
  );

  // UI-DASH-2 Budget Attention: the same active-month budgets Tiến độ
  // tháng already uses (`dashboardMonthKey`, matching `monthlyPulse`'s own
  // filtering exactly) — Monthly Progress answers "how fast is total
  // spending moving", this answers "which category budgets need
  // attention". Reuses the canonical calculateBudgetSpendingCollection via
  // buildDashboardBudgetAttention; no independent spend calculation.
  const budgetAttentionMonthBudgets = useMemo(
    () => budgets.filter((budget) => budget.month.startsWith(dashboardMonthKey)),
    [budgets, dashboardMonthKey],
  );

  const budgetAttention = useMemo(
    () =>
      buildDashboardBudgetAttention({
        budgets: budgetAttentionMonthBudgets,
        categories,
        transactions,
      }),
    [budgetAttentionMonthBudgets, categories, transactions],
  );
  // DASHBOARD-DECISION-INTELLIGENCE-2: Safe-to-Spend reuses the canonical
  // per-budget spending engine. No duplicate spending formula lives in the
  // decision layer.
  const budgetSpendingSnapshot = useMemo(
    () =>
      calculateBudgetSpendingCollection({
        budgets: budgetAttentionMonthBudgets,
        categories,
        transactions,
      }),
    [budgetAttentionMonthBudgets, categories, transactions],
  );
  const budgetRemaining = useMemo(
    () =>
      budgetSpendingSnapshot.reduce(
        (sum, item) => sum + Math.max(0, item.remaining),
        0,
      ),
    [budgetSpendingSnapshot],
  );
  const budgetedCategoryIds = useMemo(
    () => budgetSpendingSnapshot.map((item) => item.categoryId),
    [budgetSpendingSnapshot],
  );


  const budgetAttentionTotalOverAmount = useMemo(
    () =>
      budgetAttention.overBudgetItems.reduce(
        (sum, item) => sum + item.overAmount,
        0,
      ),
    [budgetAttention.overBudgetItems],
  );
  const budgetAttentionHealthyCount = Math.max(
    0,
    budgetAttention.totalBudgets -
      budgetAttention.overBudgetCount -
      budgetAttention.atLimitCount -
      budgetAttention.warningCount,
  );
  const budgetAttentionNeedsReviewCount =
    budgetAttention.atLimitCount + budgetAttention.warningCount;

  // UI-DASH-2 readiness correctness: ready only once the budgets dataset
  // has ever loaded AND the accepted transaction/category snapshot
  // belongs to the current period (cashFlowReady — reused as-is, not
  // duplicated; see isBudgetAttentionReady's own doc comment). Not part
  // of isHeroReady/isDashboardReady — budgets stay non-critical-path.
  const budgetAttentionReady = isBudgetAttentionReady(
    budgetsLoaded,
    cashFlowReady,
  );
  const dataHealthReady = isDataHealthReady(
    isDashboardReady,
    cashFlowReady,
    netWorthHistoryReady,
  );
  const monthEndCloseoutReady = isMonthEndCloseoutReady(
    cashMovementReady,
    budgetAttentionReady,
    netWorthHistoryReady,
  );

  // RECURRING-MONEY-MANAGER-1: Dashboard no longer assembles category and
  // legacy transaction schedules independently. One canonical read model
  // deduplicates exact mirrors and excludes invalid/paused schedules before
  // Safe-to-Spend, Runway, upcoming cash projections and the Action Center
  // consume them.
  const recurringReferenceDate = toLocalDateKey(new Date());
  const commandRecurringLedger = useMemo(() => {
    const {startDate,endDate}=getCommandAnalyticsRange(new Date());
    const forecastEnd=getForecastWindowEnd(endDate);
    return mergeCommandRecurringLedger(legacyScheduleTransactions,transactions.filter(t=>t.date.slice(0,10)>=startDate&&t.date.slice(0,10)<=forecastEnd));
  },[legacyScheduleTransactions,transactions,recurringReferenceDate]);
  const recurringMoneySchedules = useMemo(
    () =>
      buildRecurringMoneySchedules({
        categories,
        transactions: commandRecurringLedger,
        wallets,
        referenceDate: recurringReferenceDate,
      }),
    [categories, recurringReferenceDate, commandRecurringLedger, wallets],
  );
  const liquidRecurringSelection = useMemo(
    () => selectLiquidRecurringSchedules(recurringMoneySchedules,wallets),
    [recurringMoneySchedules,wallets],
  );
  const forecastExcludedRecurringCount = liquidRecurringSelection.excludedScheduleCount;
  const recurringSchedules = useMemo(() => {
    return toRecurringScheduleInputs(recurringMoneySchedules);
  }, [recurringMoneySchedules]);

  const recurringDueSummary = useMemo(
    () =>
      summarizeRecurringDueActions(
        buildRecurringDueActions({
          schedules: recurringMoneySchedules,
          transactions: commandRecurringLedger,
          referenceDate: recurringReferenceDate,
          upcomingDays: 3,
        }),
      ),
    [recurringMoneySchedules, recurringReferenceDate, commandRecurringLedger],
  );

  const recurringOccurrences = useMemo(
    () => excludeRecordedRecurringOccurrences({
      occurrences: expandRecurringScheduleOccurrences(
        recurringSchedules,
        recurringReferenceDate,
        90,
      ),
      schedules: recurringMoneySchedules,
      transactions: commandRecurringLedger,
    }),
    [recurringReferenceDate, recurringSchedules, recurringMoneySchedules, commandRecurringLedger],
  );
  const liquidRecurringOccurrences = useMemo(() => {
    const ids=new Set(liquidRecurringSelection.cashSchedules.map(schedule=>schedule.id));
    return recurringOccurrences.filter(event=>ids.has(event.scheduleId));
  },[liquidRecurringSelection,recurringOccurrences]);

  const allUpcomingMoneyEvents = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const limit = new Date(today);
    limit.setDate(limit.getDate() + 30);

    return recurringOccurrences
      .filter((item) => item.date >= today && item.date <= limit)
      .map((item) => ({
        id: item.id,
        title: item.title,
        categoryName: item.categoryName ?? "Chưa phân loại",
        amount: item.amount,
        type: item.type,
        date: item.date,
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }, [recurringOccurrences]);

  const upcomingMoneyEvents = useMemo(
    () => allUpcomingMoneyEvents.slice(0, 5),
    [allUpcomingMoneyEvents],
  );

  const recurringCashForecast = useMemo(
    () =>
      buildRecurringCashForecast(
        allUpcomingMoneyEvents,
        recurringReferenceDate,
      ),
    [allUpcomingMoneyEvents, recurringReferenceDate],
  );

  const safeToSpend = useMemo(
    () =>
      buildSafeToSpend({
        selectedMonthKey: dashboardMonthKey,
        today: new Date(),
        spendableCash: summary.liquidBalance,
        budgetConfigured: budgetSpendingSnapshot.some((item) => item.limit > 0),
        budgetRemaining,
        budgetedCategoryIds,
        occurrences: liquidRecurringOccurrences,
      }),
    [
      budgetRemaining,
      budgetSpendingSnapshot,
      budgetedCategoryIds,
      dashboardMonthKey,
      liquidRecurringOccurrences,
      summary.liquidBalance,
    ],
  );

  const cashFlowForecast = useMemo(
    () =>
      buildCashFlowForecast({
        startingBalance: summary.liquidBalance,
        events: liquidRecurringOccurrences,
        today: recurringReferenceDate,
        horizonDays: 90,
        checkpointDays: [7, 30, 90],
      }),
    [liquidRecurringOccurrences, recurringReferenceDate, summary.liquidBalance],
  );
  const cashFlowForecastReady = isDashboardReady && cashFlowReady;

  const invalidRecurringScheduleCount = useMemo(
    () => countInvalidRecurringSchedules({ categories, transactions:commandRecurringLedger }),
    [categories, commandRecurringLedger],
  );

  const topSpendingCategories = useMemo(
    () =>
      buildCategorySpendingData(nonTransferFilteredTransactions, categories)
        .map((item) => ({
          categoryId: item.id,
          name: item.name,
          amount: item.value,
        }))
        .slice(0, 4),
    [categories, nonTransferFilteredTransactions],
  );

  const [transactionReviewAcknowledgements, setTransactionReviewAcknowledgements] =
    useState<Set<string>>(new Set());
  const reloadTransactionReviewAcknowledgements = useCallback(async () => {
    const localKeys = readTransactionReviewAcknowledgements();
    try {
      const remoteKeys = await getTransactionReviewAcknowledgementKeys();
      setTransactionReviewAcknowledgements(
        new Set([...localKeys, ...remoteKeys]),
      );
    } catch (error) {
      console.error(
        "[DashboardPage] Failed to load durable review acknowledgements",
        error,
      );
      setTransactionReviewAcknowledgements(localKeys);
    }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void reloadTransactionReviewAcknowledgements();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [reloadTransactionReviewAcknowledgements]);

  useRealtimeTable(
    ["transaction_review_acknowledgements"],
    reloadTransactionReviewAcknowledgements,
  );

  const rawFinanceReviewInbox = useMemo(
    () =>
      buildFinanceReviewInbox({
        transactions: filteredTransactions,
        categories,
        limit: Number.MAX_SAFE_INTEGER,
      }),
    [categories, filteredTransactions],
  );
  const financeReviewInbox = useMemo(
    () =>
      applyTransactionReviewAcknowledgements(
        rawFinanceReviewInbox,
        filteredTransactions,
        transactionReviewAcknowledgements,
      ),
    [
      filteredTransactions,
      rawFinanceReviewInbox,
      transactionReviewAcknowledgements,
    ],
  );

  // FINANCE-ACTION-CENTER-1: the command center is about what needs action
  // today, independent of whichever historical period the Dashboard picker is
  // currently displaying. getDashboardFetchRange already includes the real
  // current year, so this reuses the accepted in-memory snapshot and adds zero
  // data-fetch call sites.
  const actionCenterMonthKey = getCurrentLocalMonthKey();
  const actionCenterTransactions = useMemo(
    () =>
      transactions.filter((transaction) =>
        transaction.date.startsWith(actionCenterMonthKey),
      ),
    [actionCenterMonthKey, transactions],
  );
  const rawActionCenterReviewInbox = useMemo(
    () =>
      buildFinanceReviewInbox({
        transactions: actionCenterTransactions,
        categories,
        limit: Number.MAX_SAFE_INTEGER,
      }),
    [actionCenterTransactions, categories],
  );
  const actionCenterReviewInbox = useMemo(
    () =>
      applyTransactionReviewAcknowledgements(
        rawActionCenterReviewInbox,
        actionCenterTransactions,
        transactionReviewAcknowledgements,
      ),
    [
      actionCenterTransactions,
      rawActionCenterReviewInbox,
      transactionReviewAcknowledgements,
    ],
  );
  const actionCenterBaseNotifications = useMemo(
    () =>
      buildFinanceNotifications({
        budgets,
        transactions,
        categories,
        // Goal notifications currently represent completion/near-completion
        // information, not a truthful "off-track" condition (Goal has no
        // target date/pace contract yet), so they stay out of work-to-do.
        goals: [],
        debts,
        currentMonth: actionCenterMonthKey,
      }),
    [actionCenterMonthKey, budgets, categories, debts, transactions],
  );
  const actionCenterAlerts = useMemo(
    () =>
      buildActionableFinanceAlerts({
        baseNotifications: actionCenterBaseNotifications,
        reviewInbox: actionCenterReviewInbox,
        invalidRecurringScheduleCount,
        recurringDueSummary: {
          total: recurringDueSummary.total,
          dueTodayCount: recurringDueSummary.dueTodayCount,
          upcomingCount: recurringDueSummary.upcomingCount,
        },
        currentMonth: actionCenterMonthKey,
      }),
    [
      actionCenterBaseNotifications,
      actionCenterMonthKey,
      actionCenterReviewInbox,
      invalidRecurringScheduleCount,
      recurringDueSummary.dueTodayCount,
      recurringDueSummary.total,
      recurringDueSummary.upcomingCount,
    ],
  );
  const financeActionCenter = useMemo(
    () => buildFinanceActionCenter(actionCenterAlerts, 3),
    [actionCenterAlerts],
  );
  const financeActionCenterReady =
    isDashboardReady && cashFlowReady && budgetsLoaded;
  const commandPeriodKey = JSON.stringify([selectedYear,selectedPeriodEndYear]);
  const commandValidation:CommandValidation =
    commandFullValidation.status === "unverified" || commandPeriodValidation.status === "unverified"
      ? "unverified"
      : commandFullValidation.status === "verified" && commandFullValidation.asOf === recurringReferenceDate &&
        commandPeriodValidation.status === "verified" && commandPeriodValidation.key === commandPeriodKey &&
        financeActionCenterReady && savingInvestmentReady && goalsReady && forexReady && emergencyFundReady
        ? "verified" : "checking";
  // The standalone decision panel still uses the P8 evidence gate.
  // Do not calculate the removed overview's health score or presentation snapshot.
  const commandForecast = resolveCommandForecast({
    validation: commandValidation,
    forecast: cashFlowForecast,
    validScheduleCount: liquidRecurringSelection.validScheduleCount,
    excludedScheduleCount: forecastExcludedRecurringCount,
  });

  const investmentAllocationOverview = useMemo(
    () =>
      buildInvestmentAllocationOverview({
        investments: snapshotInvestments,
        forexAssetValue: forexSnapshot.assetValue,
      }),
    [forexSnapshot.assetValue, snapshotInvestments],
  );

  const netWorthAttribution = useMemo(
    () =>
      buildNetWorthAttribution({
        snapshots: netWorthSnapshots,
        selectedYear: selectedPeriodEndYear,
        selectedMonth: selectedPeriodEndMonth,
      }),
    [netWorthSnapshots, selectedPeriodEndMonth, selectedPeriodEndYear],
  );

  const periodComparison = useMemo(() => {
    if (!isDashboardMonthMode) return null;
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const fullCurrentRange = {
      startDate: `${dashboardMonthKey}-01`,
      endDate: `${dashboardMonthKey}-${String(daysInMonth).padStart(2, "0")}`,
    };
    const todayKey = toLocalDateKey(new Date());
    if (!todayKey || fullCurrentRange.startDate > todayKey) return null;

    const window = resolveMonthComparisonWindow(fullCurrentRange, todayKey);
    const loadedRange = getDashboardFetchRange(selectedYear);
    if (!isComparisonWindowLoaded(window.previous, loadedRange.startDate)) return null;

    const currentFlow = calculateFinanceFlowSnapshot({
      transactions,
      categories,
      savingMovements: savingTransactions,
      forexCashTransactions,
      dateRange: window.current,
    });
    const previousFlow = calculateFinanceFlowSnapshot({
      transactions,
      categories,
      savingMovements: savingTransactions,
      forexCashTransactions,
      dateRange: window.previous,
    });

    return {
      isComplete: window.isComplete,
      previousMonth: window.previous.startDate.slice(0, 7),
      expense: buildDashboardComparison(currentFlow.realExpense, previousFlow.realExpense),
      cashMovement: buildDashboardComparison(
        currentFlow.netCashMovement,
        previousFlow.netCashMovement,
      ),
      futureAllocation: buildDashboardComparison(
        currentFlow.futureAllocation,
        previousFlow.futureAllocation,
      ),
    };
  }, [
    categories,
    dashboardMonthKey,
    forexCashTransactions,
    isDashboardMonthMode,
    savingTransactions,
    selectedMonth,
    selectedYear,
    transactions,
  ]);

  const financeDataHealth = useMemo(
    () =>
      buildFinanceDataHealth({
        selectedMonthKey: dashboardMonthKey,
        today: new Date(),
        reviewInbox: financeReviewInbox,
        netWorthSnapshots,
        invalidRecurringScheduleCount,
        hasFinancialData:
          wallets.length > 0 ||
          transactions.length > 0 ||
          savings.length > 0 ||
          snapshotInvestments.length > 0 ||
          forexAccounts.length > 0,
      }),
    [
      dashboardMonthKey,
      financeReviewInbox,
      forexAccounts.length,
      invalidRecurringScheduleCount,
      netWorthSnapshots,
      savings.length,
      snapshotInvestments.length,
      transactions.length,
      wallets.length,
    ],
  );

  const monthEndCloseout = useMemo(
    () =>
      buildMonthEndCloseout({
        selectedMonthKey: dashboardMonthKey,
        today: new Date(),
        budgetConfigured: monthlyPulse.budgetLimit > 0,
        budgetUsage: monthlyPulse.budgetUsage,
        reviewPending: financeReviewInbox.total,
        overBudgetCount: budgetAttention.overBudgetCount,
        netCashMovement: periodFinanceFlow.netCashMovement,
        netWorthDelta:
          netWorthAttribution.available &&
          netWorthAttribution.toMonth === dashboardMonthKey
            ? netWorthAttribution.netWorthDelta
            : null,
      }),
    [
      budgetAttention.overBudgetCount,
      dashboardMonthKey,
      financeReviewInbox.total,
      monthlyPulse.budgetLimit,
      monthlyPulse.budgetUsage,
      netWorthAttribution,
      periodFinanceFlow.netCashMovement,
    ],
  );

  // MONTH-END-REVIEW-HISTORY-1: closeout itself remains a derived view. Only
  // an explicit user action persists a compact point-in-time review snapshot;
  // it never freezes transactions, wallet balances, budgets or Net Worth.
  const [monthEndReviewHistory, setMonthEndReviewHistory] = useState<
    MonthEndReviewHistoryRecord[]
  >([]);
  const [monthEndReviewHistoryError, setMonthEndReviewHistoryError] = useState<
    string | null
  >(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMonthEndReviewHistory(readMonthEndReviewHistory());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    function handleMonthEndReviewHistoryStorage(event: StorageEvent) {
      if (event.key !== MONTH_END_REVIEW_HISTORY_STORAGE_KEY) return;
      setMonthEndReviewHistory(readMonthEndReviewHistory());
    }

    window.addEventListener("storage", handleMonthEndReviewHistoryStorage);
    return () =>
      window.removeEventListener("storage", handleMonthEndReviewHistoryStorage);
  }, []);

  const savedMonthEndReview = useMemo(
    () =>
      monthEndReviewHistory.find(
        (record) => record.monthKey === dashboardMonthKey,
      ),
    [dashboardMonthKey, monthEndReviewHistory],
  );

  function handleSaveMonthEndReviewHistory() {
    if (
      !isDashboardMonthMode ||
      !monthEndCloseoutReady ||
      !monthEndCloseout.visible
    ) {
      return;
    }

    const record = createMonthEndReviewHistoryRecord({
      monthKey: monthEndCloseout.monthKey,
      budgetConfigured: monthEndCloseout.budgetConfigured,
      budgetUsage: monthEndCloseout.budgetUsage,
      reviewPending: monthEndCloseout.reviewPending,
      overBudgetCount: monthEndCloseout.overBudgetCount,
      netCashMovement: monthEndCloseout.netCashMovement,
      netWorthDelta: monthEndCloseout.netWorthDelta,
    });
    const nextHistory = upsertMonthEndReviewHistory(
      monthEndReviewHistory,
      record,
    );

    if (!persistMonthEndReviewHistory(nextHistory)) {
      setMonthEndReviewHistoryError(
        "Không thể lưu lịch sử trên trình duyệt này. Dữ liệu tài chính hiện tại không bị thay đổi.",
      );
      return;
    }

    setMonthEndReviewHistory(nextHistory);
    setMonthEndReviewHistoryError(null);
  }

  // DASHBOARD-CUSTOMIZATION-1: this is device-local presentation state only.
  // The financial-position Hero and Operating KPIs remain pinned and cannot be
  // hidden/reordered; only supporting modules below them participate.
  const [dashboardCustomization, setDashboardCustomization] =
    useState<DashboardCustomization>(() => createDefaultDashboardCustomization());
  const [isDashboardCustomizationOpen, setIsDashboardCustomizationOpen] =
    useState(false);
  const [dashboardCustomizationError, setDashboardCustomizationError] =
    useState<string | null>(null);
  const [dashboardCustomizationSaveState, setDashboardCustomizationSaveState] =
    useState<"ready" | "saved" | "error">("ready");
  // DASHBOARD-CUSTOMIZATION-DRAG-DROP-1: pointer capture works for mouse,
  // touch and pen without HTML5 drag events (which do not support iPhone well).
  // Persist only on drop; let the rest of the modal keep its normal scroll.
  const dashboardCustomizationScrollRef = useRef<HTMLDivElement | null>(null);
  const dashboardSectionDragRef = useRef<{
    pointerId: number;
    sectionId: DashboardSectionId;
    startY: number;
    clientY: number;
    targetIndex: number;
    hasMoved: boolean;
  } | null>(null);
  const dashboardSectionDragFrameRef = useRef<number | null>(null);
  const [dashboardSectionDragPreview, setDashboardSectionDragPreview] = useState<{
    sectionId: DashboardSectionId;
    targetIndex: number;
  } | null>(null);

  // Cancel animation if the sheet closes or Dashboard unmounts mid-drag.
  useEffect(() => {
    if (!isDashboardCustomizationOpen) dashboardSectionDragRef.current = null;
    return () => {
      if (dashboardSectionDragFrameRef.current !== null) {
        window.cancelAnimationFrame(dashboardSectionDragFrameRef.current);
        dashboardSectionDragFrameRef.current = null;
      }
    };
  }, [isDashboardCustomizationOpen]);
  useSuppressGlobalFabsWhileOpen(isDashboardCustomizationOpen);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDashboardCustomization(readDashboardCustomization());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    function handleDashboardCustomizationStorage(event: StorageEvent) {
      if (event.key !== DASHBOARD_CUSTOMIZATION_STORAGE_KEY) return;
      setDashboardCustomization(readDashboardCustomization());
    }

    window.addEventListener("storage", handleDashboardCustomizationStorage);
    return () =>
      window.removeEventListener("storage", handleDashboardCustomizationStorage);
  }, []);

  // DASHBOARD-MOBILE-CUSTOMIZATION-VIEWPORT-SAVE-1: Dashboard visual depth
  // uses isolation:isolate. Portal the dialog to document.body so its z-index
  // is no longer trapped below Header/BottomNav, then follow the real iPhone
  // visual viewport while Safari browser chrome changes.
  useEffect(() => {
    if (!isDashboardCustomizationOpen || typeof window === "undefined") return;

    const root = document.documentElement;
    const viewport = window.visualViewport;

    const syncDashboardCustomizationVisualViewport = () => {
      const height = Math.max(1, Math.round(viewport?.height ?? window.innerHeight));
      const offsetTop = Math.max(0, Math.round(viewport?.offsetTop ?? 0));
      root.style.setProperty(
        "--dashboard-customization-visual-viewport-height",
        `${height}px`,
      );
      root.style.setProperty(
        "--dashboard-customization-visual-viewport-offset-top",
        `${offsetTop}px`,
      );
    };

    syncDashboardCustomizationVisualViewport();
    viewport?.addEventListener("resize", syncDashboardCustomizationVisualViewport);
    viewport?.addEventListener("scroll", syncDashboardCustomizationVisualViewport);
    window.addEventListener("resize", syncDashboardCustomizationVisualViewport);
    window.addEventListener("orientationchange", syncDashboardCustomizationVisualViewport);

    return () => {
      viewport?.removeEventListener("resize", syncDashboardCustomizationVisualViewport);
      viewport?.removeEventListener("scroll", syncDashboardCustomizationVisualViewport);
      window.removeEventListener("resize", syncDashboardCustomizationVisualViewport);
      window.removeEventListener("orientationchange", syncDashboardCustomizationVisualViewport);
      root.style.removeProperty("--dashboard-customization-visual-viewport-height");
      root.style.removeProperty("--dashboard-customization-visual-viewport-offset-top");
    };
  }, [isDashboardCustomizationOpen]);

  useEffect(() => {
    if (!isDashboardCustomizationOpen) return;
    function handleDashboardCustomizationKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsDashboardCustomizationOpen(false);
    }
    document.addEventListener("keydown", handleDashboardCustomizationKeyDown);
    return () =>
      document.removeEventListener("keydown", handleDashboardCustomizationKeyDown);
  }, [isDashboardCustomizationOpen]);

  function applyDashboardCustomization(nextCustomization: DashboardCustomization) {
    setDashboardCustomization(nextCustomization);
    if (persistDashboardCustomization(nextCustomization)) {
      setDashboardCustomizationError(null);
      setDashboardCustomizationSaveState("saved");
      return;
    }
    setDashboardCustomizationSaveState("error");
    setDashboardCustomizationError(
      "Tùy chỉnh đã áp dụng cho phiên này nhưng trình duyệt không thể lưu lại.",
    );
  }

  function handleToggleDashboardSection(sectionId: DashboardSectionId) {
    applyDashboardCustomization(
      toggleDashboardSection(dashboardCustomization, sectionId),
    );
  }

  function handleMoveDashboardSection(
    sectionId: DashboardSectionId,
    direction: "up" | "down",
  ) {
    applyDashboardCustomization(
      moveDashboardSection(dashboardCustomization, sectionId, direction),
    );
  }

  function stopDashboardSectionDrag() {
    if (dashboardSectionDragFrameRef.current !== null) {
      window.cancelAnimationFrame(dashboardSectionDragFrameRef.current);
      dashboardSectionDragFrameRef.current = null;
    }
    dashboardSectionDragRef.current = null;
    setDashboardSectionDragPreview(null);
  }

  function updateDashboardSectionDropTarget(drag: NonNullable<typeof dashboardSectionDragRef.current>) {
    const scroller = dashboardCustomizationScrollRef.current;
    if (!scroller) return;
    const otherRows = Array.from(
      scroller.querySelectorAll<HTMLElement>("[data-dashboard-customization-row-id]"),
    ).filter((row) => row.dataset.dashboardCustomizationRowId !== drag.sectionId);
    let targetIndex = otherRows.findIndex((row) => {
      const bounds = row.getBoundingClientRect();
      return drag.clientY < bounds.top + bounds.height / 2;
    });
    if (targetIndex === -1) targetIndex = otherRows.length;
    drag.targetIndex = targetIndex;
    setDashboardSectionDragPreview((current) =>
      current?.sectionId === drag.sectionId && current.targetIndex === targetIndex
        ? current
        : { sectionId: drag.sectionId, targetIndex },
    );
  }

  function dashboardSectionDragAutoScroll() {
    const drag = dashboardSectionDragRef.current;
    const scroller = dashboardCustomizationScrollRef.current;
    if (!drag?.hasMoved || !scroller) {
      dashboardSectionDragFrameRef.current = null;
      return;
    }
    const rect = scroller.getBoundingClientRect();
    const edge = Math.min(56, Math.max(32, rect.height / 4));
    const toTop = rect.top + edge - drag.clientY;
    const toBottom = drag.clientY - (rect.bottom - edge);
    const delta = toTop > 0
      ? -Math.min(16, Math.max(4, Math.ceil((toTop / edge) * 12)))
      : toBottom > 0
        ? Math.min(16, Math.max(4, Math.ceil((toBottom / edge) * 12)))
        : 0;

    if (delta !== 0) {
      const before = scroller.scrollTop;
      scroller.scrollTop = Math.max(
        0,
        Math.min(scroller.scrollHeight - scroller.clientHeight, before + delta),
      );
      if (scroller.scrollTop !== before) updateDashboardSectionDropTarget(drag);
    }
    dashboardSectionDragFrameRef.current = window.requestAnimationFrame(dashboardSectionDragAutoScroll);
  }

  function handleDashboardSectionPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    sectionId: DashboardSectionId,
  ) {
    if (event.button !== 0 || !event.isPrimary || dashboardSectionDragRef.current) return;
    const currentIndex = dashboardCustomization.order.indexOf(sectionId);
    if (currentIndex < 0) return;
    dashboardSectionDragRef.current = {
      pointerId: event.pointerId,
      sectionId,
      startY: event.clientY,
      clientY: event.clientY,
      targetIndex: currentIndex,
      hasMoved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handleDashboardSectionPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dashboardSectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.clientY = event.clientY;
    if (!drag.hasMoved && Math.abs(drag.clientY - drag.startY) < 7) return;
    if (!drag.hasMoved) {
      drag.hasMoved = true;
      dashboardSectionDragFrameRef.current = window.requestAnimationFrame(dashboardSectionDragAutoScroll);
    }
    updateDashboardSectionDropTarget(drag);
  }

  function handleDashboardSectionPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dashboardSectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.hasMoved) {
      drag.clientY = event.clientY;
      updateDashboardSectionDropTarget(drag);
      if (dashboardCustomization.order.indexOf(drag.sectionId) !== drag.targetIndex) {
        applyDashboardCustomization(
          reorderDashboardSection(dashboardCustomization, drag.sectionId, drag.targetIndex),
        );
      }
    }
    stopDashboardSectionDrag();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleDashboardSectionPointerCancel(event: ReactPointerEvent<HTMLButtonElement>) {
    if (dashboardSectionDragRef.current?.pointerId === event.pointerId) {
      stopDashboardSectionDrag();
    }
  }

  function handleResetDashboardCustomization() {
    applyDashboardCustomization(createDefaultDashboardCustomization());
  }

  const dashboardDragRemainingOrder = dashboardSectionDragPreview
    ? dashboardCustomization.order.filter((id) => id !== dashboardSectionDragPreview.sectionId)
    : [];
  const dashboardDropMarker = dashboardSectionDragPreview
    ? dashboardSectionDragPreview.targetIndex < dashboardDragRemainingOrder.length
      ? {
          sectionId: dashboardDragRemainingOrder[dashboardSectionDragPreview.targetIndex],
          edge: "before" as const,
        }
      : {
          sectionId: dashboardDragRemainingOrder[dashboardDragRemainingOrder.length - 1],
          edge: "after" as const,
        }
    : null;

  return (
    <div data-dashboard-depth="true" className="dashboard-depth-root scroll-smooth min-w-0 max-w-full space-y-4 overflow-x-clip sm:space-y-5">
      {/* UI-DASH-1: financial position leads the page — Hero communicates
          Net Worth first, before any lower-priority informational content
          (see the audit that motivated this reorder). Content, readiness
          gating, and instrumentation below are unchanged; only its position
          in the page moved. */}
      {(dashboardRecoveryError || isDashboardRecoveryRetrying) && (
        <section
          className={`rounded-2xl border px-4 py-3 shadow-sm ${
            dashboardRecoveryError
              ? "border-amber-200 bg-amber-50/90"
              : "border-blue-100 bg-blue-50/80"
          }`}
          aria-live="polite"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#36536B]">
                {dashboardRecoveryError
                  ? "Chưa thể đồng bộ Tổng quan"
                  : "Đang thử kết nối lại…"}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-[#687E93]">
                {dashboardRecoveryError ??
                  "Kết nối trước đó chưa hoàn tất. MyFinance đang tự tải lại dữ liệu."}
              </p>
            </div>
            {dashboardRecoveryError && (
              <button
                type="button"
                onClick={retryDashboardLoad}
                className="min-h-10 shrink-0 rounded-xl border border-amber-200 bg-white px-3 text-xs font-bold text-amber-700 shadow-sm"
              >
                Thử lại
              </button>
            )}
          </div>
        </section>
      )}

      {/* Executive overview */}
      {/* DASHBOARD-VISUAL-CONTRAST-1: stronger soft-blue surface depth. Keep the established airy palette, but separate the executive shell, nested financial cards, and supporting copy more clearly. */}
      <section
        data-dashboard-surface="hero-shell"
        data-dashboard-net-worth-scope="current"
        data-dashboard-depth-card="hero"
        data-dashboard-reveal="true"
        className="overflow-hidden rounded-3xl border border-[#C6D8E6] bg-white shadow-[0_16px_38px_rgba(45,76,102,0.14)] sm:rounded-4xl"
      >
        <div
          data-dashboard-surface="hero-gradient"
          className="bg-linear-to-br from-white via-[#F9FCFF] to-[#F1F6FB] p-4 sm:p-7"
        >
          {/* DASH-MOBILE-POLISH-2.1: True Soft Blue hierarchy.
              Mobile uses visibly lighter blue/slate ink rather than dark navy; the
              headline carries emphasis through scale while support surfaces stay airy.
              DASH-MOBILE-POLISH-2.2 reinforces scan hierarchy through font weight only:
              key financial values/titles get stronger ink while supporting copy stays light.
              DASH-MOBILE-POLISH-3 strengthens financial contrast and surface depth
              without returning to near-black/navy-heavy chrome. */}
          <div className="flex items-center justify-between gap-2.5">
            <h1
              data-dashboard-ink="hero-title"
              className="min-w-0 text-[22px] font-extrabold tracking-tight text-[#294A66] sm:text-3xl"
            >
              Tài sản ròng
            </h1>
            <button
              type="button"
              data-dashboard-action="reports"
              onClick={() => router.push("/reports")}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-[#C4D9EA] bg-white px-2.5 text-xs font-bold text-[#1F6FCA] transition hover:border-[#AFCBE2] hover:bg-[#F1F7FD] sm:px-3 sm:text-sm"
            >
              Báo cáo&nbsp;→
            </button>
          </div>

          <div className="mt-2.5 sm:mt-4">
            {/* PERF-4B: headline remains gated only on isDashboardReady. */}
            {isDashboardReady ? (
              <p
                data-dashboard-number="hero-net-worth"
                className="whitespace-normal [overflow-wrap:anywhere] text-[clamp(1.85rem,8.8vw,2.35rem)] font-extrabold leading-none tracking-[-0.045em] tabular-nums text-[#2F80ED] sm:text-5xl"
                title={formatVND(summary.netWorth)}
              >
                {formatVND(summary.netWorth)}
              </p>
            ) : (
              <div className="h-10 w-52 animate-pulse rounded-lg bg-slate-200/80 sm:h-12 sm:w-64" />
            )}

            <p
              data-dashboard-ink="hero-copy"
              className="mt-1.5 max-w-xl text-[11.5px] font-medium leading-4 text-[#5C7388] sm:mt-2 sm:text-sm sm:leading-5"
            >
              Tài sản trừ nợ · Số dư hiện tại, không phụ thuộc kỳ đang xem.
            </p>

            {/* The previous-snapshot comparison belongs to the history panel,
                not the independent live balance. Show it only once. */}
          </div>

          {/* Mobile uses a flatter financial breakdown instead of visually
              heavy nested cards; desktop uses a balanced 4-column layout. */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-2.5 xl:grid-cols-4">
            <HeroMini
              icon={<Wallet size={16} />}
              tone="liquidity"
              label="Thanh khoản"
              value={formatVND(summary.liquidBalance)}
              isLoading={!isDashboardReady}
            />
            <HeroMini
              icon={<PiggyBank size={16} />}
              tone="savings"
              label="Tiết kiệm"
              value={formatVND(savingsSnapshot.totalSavings)}
              isLoading={!isDashboardReady}
            />
            <HeroMini
              icon={<Briefcase size={16} />}
              tone="investment"
              label="Đầu tư"
              value={formatVND(forexSnapshot.assetValue + summary.investmentAssets)}
              isLoading={!isDashboardReady}
            />
            <HeroMini
              icon={<CreditCard size={16} />}
              tone="debt"
              label="Nợ phải trả"
              value={formatVND(summary.totalDebt)}
              valueClass={summary.totalDebt > 0 ? undefined : "text-[#3F5F79]"}
              isLoading={!isDashboardReady}
            />
          </div>

          <div
            data-dashboard-surface="networth-history"
            className="relative mt-3 overflow-hidden rounded-2xl border border-[#CADAE7] bg-[#FCFEFF] p-3 shadow-[0_4px_12px_rgba(45,76,102,0.06)] sm:mt-5 sm:rounded-3xl sm:p-4"
          >
            <div
              data-dashboard-surface="networth-history-accent"
              className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-linear-to-r from-[#2F80ED] via-[#75B7F3] to-[#B9DBF8]"
            />
            <div className="flex min-w-0 items-center justify-between gap-2">
              <div className="min-w-0">
                <p
                  data-dashboard-ink="history-title"
                  className="text-sm font-extrabold text-[#294A66] sm:text-base"
                >
                  Biến động tài sản ròng
                </p>
                {!netWorthTrendReady || !hasNetWorthHistoryComparison ? (
                  <p
                    data-dashboard-ink="history-copy"
                    className="mt-0.5 text-[11px] font-medium leading-4 text-[#5C7388]"
                  >
                    Bản ghi đến kỳ đang xem · {selectedPeriodEndYear}
                  </p>
                ) : null}
              </div>
              <div
                data-dashboard-surface="networth-history-icon"
                className="pointer-events-none flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#EAF3FC] text-[#2F80ED]"
              >
                <TrendingUp size={15} />
              </div>
            </div>

            {netWorthTrendReady && hasNetWorthHistoryComparison ? (
              <div data-dashboard-surface="networth-history-delta" className="mt-2 min-w-0">
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <p className="min-w-0 text-[11px] font-semibold leading-4 text-[var(--finance-text-secondary)]">
                    Bản ghi {netWorthHistorySummary.latestPoint!.label}/{selectedPeriodEndYear}
                  </p>
                  <p
                    data-dashboard-chart="latest-value"
                    className="min-w-0 whitespace-normal [overflow-wrap:anywhere] text-base font-extrabold leading-tight tracking-tight tabular-nums text-[var(--finance-text)] sm:text-xl"
                  >
                    {formatVND(netWorthHistorySummary.latestPoint!.value!)}
                  </p>
                </div>
                <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    className={`inline-flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1.5 gap-y-0.5 rounded-lg px-2 py-1 text-xs font-extrabold leading-4 tabular-nums [overflow-wrap:anywhere] ${
                      netWorthHistorySummary.changeFromPrevious! > 0
                        ? "bg-emerald-50/70 text-emerald-600"
                        : netWorthHistorySummary.changeFromPrevious! < 0
                          ? "bg-rose-50/70 text-rose-600"
                          : "bg-[var(--finance-surface-muted)] text-[var(--finance-text-secondary)]"
                    }`}
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {netWorthHistorySummary.changeFromPrevious! > 0 ? "+" : ""}
                      {formatVND(netWorthHistorySummary.changeFromPrevious!)}
                    </span>
                    {netWorthHistoryChangeRate !== null ? (
                      <span className="min-w-0 border-l border-current/20 pl-1.5 [overflow-wrap:anywhere]">
                        {netWorthHistoryChangeRate > 0 ? "+" : ""}
                        {new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 2 }).format(netWorthHistoryChangeRate)}
                      </span>
                    ) : null}
                  </span>
                  <span className="min-w-0 text-[10px] font-medium leading-4 text-[var(--finance-text-secondary)]">So với bản ghi trước</span>
                </div>
              </div>
            ) : null}

            {!netWorthTrendReady ? (
              <>
                <div className="mt-2 h-[48px] animate-pulse rounded-xl bg-slate-100" />
                <div className="mt-2 h-[208px] animate-pulse rounded-xl bg-slate-100 sm:h-[256px] sm:rounded-2xl" />
              </>
            ) : !hasNetWorthHistoryData ? (
              <div className="mt-3 rounded-xl border border-dashed border-[#C8D8E6] bg-[#F7FAFD] p-3.5 sm:rounded-2xl sm:p-4">
                <p className="text-sm font-black text-[#294A66]">
                  Chưa có lịch sử tài sản ròng
                </p>
                <p className="mt-1 text-[11px] leading-4 text-[#687E93] sm:text-xs sm:leading-5">
                  Chưa có bản ghi Tài sản ròng nào được ghi nhận cho kỳ đang xem.
                  Hệ thống không tự dựng số liệu cho các tháng chưa từng được lưu.
                </p>
              </div>
            ) : netWorthHistorySummary.snapshotCount === 1 ? (
              <div
                data-dashboard-surface="networth-snapshot"
                className="mt-3 rounded-xl border border-[#BFD6EC] bg-[#F1F7FD] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] sm:rounded-2xl sm:p-4"
              >
                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-blue-600">
                      Bản ghi đã ghi nhận
                    </p>
                    <p
                      data-dashboard-ink="snapshot-value"
                      className="mt-1.5 text-lg font-extrabold tracking-tight tabular-nums text-[#31536F] sm:text-xl"
                    >
                      {formatVND(Number(netWorthHistorySummary.latestPoint!.value))}
                    </p>
                    <p
                      data-dashboard-ink="snapshot-copy"
                      className="mt-1 text-[11px] font-semibold text-[#5C7388] sm:text-xs"
                    >
                      Tháng {String(netWorthHistorySummary.latestPoint!.month).padStart(2, "0")}/{selectedPeriodEndYear}
                    </p>
                  </div>
                  <div className="sm:max-w-56 sm:text-right">
                    <p className="text-xs font-extrabold text-[#3F5F79]">
                      Chưa đủ dữ liệu để so sánh
                    </p>
                    <p className="mt-1 text-[10px] font-medium leading-4 text-[#60778D] sm:text-[11px]">
                      Cần ít nhất 2 bản ghi ở các tháng khác nhau.
                    </p>
                  </div>
                </div>
                <p
                  data-dashboard-ink="snapshot-copy"
                  className="mt-2.5 border-t border-[#C9DCEB] pt-2.5 text-[10px] font-medium leading-4 text-[#5C7388] sm:text-[11px]"
                >
                  Lịch sử bắt đầu từ tháng {String(netWorthHistorySummary.firstPoint!.month).padStart(2, "0")}/{selectedPeriodEndYear}; tháng chưa ghi nhận vẫn là dữ liệu chưa biết.
                </p>
              </div>
            ) : (
              <>
                <NetWorthTrendChart trend={netWorthTrend} />
                {netWorthHistorySummary.snapshotCount < 3 ? (
                  <div
                    data-dashboard-ink="history-sparse-note"
                    className="mt-2 flex items-start gap-1.5 px-1 text-[10px] font-medium leading-4 text-[#6A8094] sm:text-[11px]"
                  >
                    <Info size={12} className="mt-0.5 shrink-0 text-[#6FAAE0]" />
                    <span>
                      {"D\u1EEF li\u1EC7u b\u1EA3n ghi c\u00F2n \u00EDt; m\u1ED7i \u0111i\u1EC3m tr\u00EAn bi\u1EC3u \u0111\u1ED3 l\u00E0 m\u1ED9t b\u1EA3n ghi \u0111\u00E3 l\u01B0u, th\u00E1ng ch\u01B0a ghi nh\u1EADn v\u1EABn l\u00E0 d\u1EEF li\u1EC7u ch\u01B0a bi\u1EBFt."}
                    </span>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Operating KPIs */}
      {/* Operating KPIs · REAL-IPHONE-DASHBOARD-SCROLL-2: keep horizontal swipe, remove scroll-snap arbitration on touch */}
      <section>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-3 xl:grid-cols-5">
          {kpiCards.map((item) => (
            <KpiCard
              key={item.title}
              {...item}
              isLoading={!item.ready}
              onClick={item.href ? () => router.push(item.href!) : undefined}
            />
          ))}
        </div>
      </section>

      {/* Finance action center — pinned decision surface, not a customizable
          supporting section. It consumes the same canonical finance rules as
          Header notifications and only selects/ranks work-to-do for display. */}
      <section
        data-dashboard-action-center="true"
        aria-labelledby="finance-action-center-title"
      >
        <div className="rounded-2xl border border-[#CFE0ED] bg-white p-3 shadow-[0_4px_16px_rgba(45,76,102,0.05)] sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2
                id="finance-action-center-title"
                className="text-base font-extrabold leading-5 tracking-tight text-[#23466F] sm:text-lg sm:leading-6"
              >
                Việc cần làm
              </h2>
              <p className="mt-0.5 text-[11px] leading-4 text-[#60778D]">
                Hôm nay · Tối đa 3 việc ưu tiên
              </p>
            </div>
            {financeActionCenterReady && commandValidation==="verified" ? (
              <span
                className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold tabular-nums ${
                  financeActionCenter.actionRequiredCount > 0
                    ? "bg-amber-50 text-amber-700"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {financeActionCenter.actionRequiredCount > 0
                  ? `${financeActionCenter.actionRequiredCount} cần xử lý`
                  : "Chưa có tín hiệu"}
              </span>
            ) : (
              <div className="h-5 w-20 animate-pulse rounded-full bg-slate-100" />
            )}
          </div>

          {!financeActionCenterReady || commandValidation !== "verified" ? (
            commandValidation === "unverified" ? (
              <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                <p className="text-xs leading-5 text-amber-900">Chưa xác minh được lần đồng bộ mới. Các việc cần làm được tạm ẩn.</p>
                <button type="button" onClick={retryDashboardLoad} disabled={isDashboardRecoveryRetrying} className="min-h-11 shrink-0 rounded-xl border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900 disabled:opacity-50">Đồng bộ lại</button>
              </div>
            ) : (
              <div className="mt-3 grid gap-2 xl:grid-cols-3">
                <div className="h-[76px] animate-pulse rounded-xl bg-slate-100" />
                <div className="h-[76px] animate-pulse rounded-xl bg-slate-100" />
                <div className="h-[76px] animate-pulse rounded-xl bg-slate-100" />
              </div>
            )
          ) : financeActionCenter.items.length === 0 ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-100 bg-[#F6FCF9] p-2.5">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-[13px] font-bold leading-4 text-emerald-700">
                  Không có việc tài chính cần xử lý ngay
                </p>
                <p className="mt-0.5 text-xs leading-4 text-[#60778D]">
                  Giao dịch, lịch định kỳ, ngân sách, dòng tiền và nợ chưa có cảnh báo cần xử lý.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-3 grid gap-2 xl:grid-cols-3">
                {financeActionCenter.items.map((item) => {
                  const ActionIcon =
                    item.kind === "transaction-review"
                      ? ReceiptText
                      : item.kind === "recurring-config" ||
                          item.kind === "recurring-due"
                        ? CalendarClock
                        : item.kind === "budget"
                          ? Wallet
                          : item.kind === "debt"
                            ? CreditCard
                            : item.kind === "cash-flow"
                              ? ArrowDownRight
                              : Info;
                  const urgent = item.priority === "urgent";

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => router.push(item.href)}
                      data-dashboard-action-kind={item.kind}
                      data-dashboard-action-priority={item.priority}
                      className={`group grid min-h-11 w-full min-w-0 grid-cols-[32px_minmax(0,1fr)] items-start gap-2 rounded-xl border bg-[#FCFEFF] p-2.5 text-left transition-colors active:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 ${
                        urgent
                          ? "border-rose-100 hover:border-rose-300 hover:bg-rose-50/40"
                          : "border-amber-100 hover:border-amber-300 hover:bg-amber-50/40"
                      }`}
                    >
                      <span
                        className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                          urgent
                            ? "bg-rose-100 text-rose-600"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {item.category ? <CategoryIcon category={item.category} /> : <ActionIcon size={16} aria-hidden="true" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold leading-[18px] text-[#294A66] [overflow-wrap:anywhere]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs leading-4 text-[#60778D] [overflow-wrap:anywhere]">
                          {item.body}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold leading-3 ${
                              urgent
                                ? "bg-rose-50 text-rose-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {getActionableAlertPriorityLabel(item.priority)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold leading-4 text-[#1F6FCA]">
                            {item.actionLabel}
                            <ArrowUpRight size={12} aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {financeActionCenter.hiddenCount > 0 ? (
                <p className="mt-2 text-[11px] leading-4 text-[#60778D]">
                  +{financeActionCenter.hiddenCount} việc khác trong thông báo.
                </p>
              ) : null}
            </>
          )}
        </div>
      </section>

      <div data-dashboard-view-switch="true" className="flex items-center justify-between gap-3">
        <span className="text-sm font-extrabold text-[#294A66]">Tổng quan tài chính</span>
        <div role="group" aria-label="Chế độ hiển thị Tổng quan" className="inline-flex rounded-xl border border-[#D7E5F1] bg-[#F4F8FC] p-1">
          <button type="button" aria-pressed={dashboardDisplayMode === "charts"} onClick={() => setDashboardDisplayMode("charts")} className={`rounded-lg px-3 py-2 text-xs font-extrabold transition ${dashboardDisplayMode === "charts" ? "bg-white text-[#2F80ED] shadow-sm" : "text-[#688097]"}`}>Biểu đồ</button>
          <button type="button" aria-pressed={dashboardDisplayMode === "details"} onClick={() => setDashboardDisplayMode("details")} className={`rounded-lg px-3 py-2 text-xs font-extrabold transition ${dashboardDisplayMode === "details" ? "bg-white text-[#2F80ED] shadow-sm" : "text-[#688097]"}`}>Chi tiết</button>
        </div>
      </div>
      {dashboardDisplayMode === "charts" && (
        <DashboardVisualOverview
          cashFlowChart={<CashFlowChart data={cashFlowData} />}
          cashFlowData={cashFlowData}
          cashFlowReady={cashMovementReady}
          spendingReady={cashFlowReady}
          budgetReady={budgetAttentionReady}
          walletsReady={isDashboardReady}
          monthMode={isDashboardMonthMode}
          year={selectedYear}
          month={selectedMonth}
          categories={categories}
          transactions={nonTransferFilteredTransactions}
          budgetSpending={budgetSpendingSnapshot}
          wallets={snapshotWallets}
        />
      )}

      <div data-dashboard-detail-mode="true" className={dashboardDisplayMode === "details" ? "contents" : "hidden"}>
      {/* DASHBOARD-MOBILE-CUSTOMIZATION-COMPACT-1: mobile keeps the same customization semantics with denser presentation. */}
      <div
        data-dashboard-customization-toolbar="true"
        className="flex items-center justify-between gap-2 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3"
      >
        <div className="flex min-w-0 items-center gap-2 sm:block">
          <p className="truncate text-xs font-black text-[#60778D] sm:uppercase sm:tracking-[0.12em]">
            <span className="sm:hidden">Tùy chỉnh Tổng quan</span>
            <span className="hidden sm:inline">Tổng quan của bạn</span>
          </p>
          <span className="shrink-0 rounded-full bg-white px-2 py-1 text-[10px] font-black tabular-nums text-[#60778D] sm:hidden">
            {DASHBOARD_CUSTOMIZATION_SECTIONS.length - dashboardCustomization.hidden.length}/{DASHBOARD_CUSTOMIZATION_SECTIONS.length}
          </span>
          <p className="mt-0.5 hidden truncate text-[11px] font-semibold text-[#71879A] sm:block">
            {DASHBOARD_CUSTOMIZATION_SECTIONS.length - dashboardCustomization.hidden.length}/{DASHBOARD_CUSTOMIZATION_SECTIONS.length} mục hỗ trợ đang hiển thị
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDashboardCustomizationSaveState(
              dashboardCustomizationError ? "error" : "ready",
            );
            setIsDashboardCustomizationOpen(true);
          }}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-white text-xs font-black text-blue-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 sm:w-auto sm:px-3"
          aria-haspopup="dialog"
          aria-label="Tùy chỉnh Tổng quan"
        >
          <SlidersHorizontal size={15} />
          <span className="hidden sm:inline">Tùy chỉnh</span>
        </button>
      </div>

      {isDashboardCustomizationOpen && (
        typeof document !== "undefined"
          ? createPortal(
              <div
                data-dashboard-customization-viewport="true"
                className="fixed inset-0 z-100 flex overflow-hidden overflow-x-hidden overscroll-none bg-white sm:items-center sm:justify-center sm:bg-transparent sm:p-5"
                style={{
                  top: "var(--dashboard-customization-visual-viewport-offset-top, 0px)",
                  height: "var(--dashboard-customization-visual-viewport-height, 100dvh)",
                }}
              >
          <button
            type="button"
            className="absolute inset-0 hidden bg-slate-900/20 backdrop-blur-[2px] sm:block"
            aria-label="Đóng tùy chỉnh Tổng quan"
            onClick={() => setIsDashboardCustomizationOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-customization-title"
            className="relative z-10 flex h-full min-h-0 w-full flex-col overflow-hidden bg-white sm:h-auto sm:max-h-[min(calc(var(--dashboard-customization-visual-viewport-height,100dvh)-2rem),44rem)] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-[#D5E3EE] sm:shadow-2xl"
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-[#E4EDF4] bg-[#F8FBFE] px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:items-start sm:justify-between sm:gap-4 sm:px-5 sm:py-4">
              <button
                type="button"
                onClick={() => setIsDashboardCustomizationOpen(false)}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 text-[#60778D] transition active:bg-blue-50 active:text-blue-700 sm:hidden"
                aria-label="Quay lại Tổng quan"
              >
                <ArrowLeft size={18} />
                <span className="text-xs font-black">Tổng quan</span>
              </button>
              <div className="min-w-0 flex-1">
                <p className="hidden text-[10px] font-black uppercase tracking-[0.14em] text-[#2F80ED] sm:block">
                  Cá nhân hóa
                </p>
                <h2 id="dashboard-customization-title" className="text-base font-black text-[#294A66] sm:mt-1 sm:text-lg">
                  Tùy chỉnh Tổng quan
                </h2>
                <p className="mt-0.5 text-[11px] font-semibold text-[#71879A] sm:hidden">
                  {DASHBOARD_CUSTOMIZATION_SECTIONS.length - dashboardCustomization.hidden.length}/{DASHBOARD_CUSTOMIZATION_SECTIONS.length} mục đang hiển thị
                </p>
                <p className="mt-1 hidden max-w-xl text-xs leading-5 text-[#60778D] sm:block">
                  Tài sản ròng và các KPI vận hành luôn được ghim ở đầu để giữ thứ tự ưu tiên tài chính. Mục Việc cần làm cũng được ghim để bạn không bỏ sót việc quan trọng. Bạn có thể ẩn hoặc sắp xếp các mục hỗ trợ bên dưới.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDashboardCustomizationOpen(false)}
                className="hidden size-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE8F1] bg-white text-[#60778D] transition hover:bg-blue-50 hover:text-blue-700 sm:flex"
                aria-label="Đóng tùy chỉnh Tổng quan"
              >
                <X size={17} />
              </button>
            </div>

            <div
              ref={dashboardCustomizationScrollRef}
              className="min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-2.5 py-2.5 sm:px-5 sm:py-4"
            >
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#60778D]">
                <GripVertical size={14} aria-hidden="true" />
                Giá»¯ tay náº¯m Ä‘á»ƒ kÃ©o tháº£, hoáº·c dÃ¹ng mÅ©i tÃªn Ä‘á»ƒ sáº¯p xáº¿p.
              </p>
              <div className="space-y-1.5 sm:space-y-2">
                {dashboardCustomization.order.map((sectionId, index) => {
                  const section = DASHBOARD_CUSTOMIZATION_SECTIONS.find(
                    (candidate) => candidate.id === sectionId,
                  );
                  if (!section) return null;
                  const visible = isDashboardSectionVisible(
                    dashboardCustomization,
                    sectionId,
                  );
                  return (
                    <div
                      key={sectionId}
                      data-dashboard-customization-row-id={sectionId}
                      className="flex items-center gap-1.5 rounded-xl border border-[#DCE8F1] bg-[#FCFEFF] p-1.5 sm:gap-2 sm:rounded-2xl sm:p-3"
                      style={{
                        position: "relative",
                        opacity: dashboardSectionDragPreview?.sectionId === sectionId ? 0.45 : undefined,
                        borderColor: dashboardSectionDragPreview?.sectionId === sectionId ? "#93C5FD" : undefined,
                      }}
                    >
                      {dashboardDropMarker?.sectionId === sectionId && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute left-3 right-3 z-10 h-1 rounded-full bg-[#2F80ED] shadow-[0_0_0_2px_white] ${
                            dashboardDropMarker.edge === "before" ? "-top-0.5" : "-bottom-0.5"
                          }`}
                        />
                      )}
                      <button
                          type="button"
                          onPointerDown={(event) => handleDashboardSectionPointerDown(event, sectionId)}
                          onPointerMove={handleDashboardSectionPointerMove}
                          onPointerUp={handleDashboardSectionPointerUp}
                          onPointerCancel={handleDashboardSectionPointerCancel}
                          onLostPointerCapture={handleDashboardSectionPointerCancel}
                          onKeyDown={(event) => {
                            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                              event.preventDefault();
                              const direction = event.key === "ArrowUp" ? "up" : "down";
                              if (direction === "up" ? index > 0 : index < dashboardCustomization.order.length - 1) {
                                handleMoveDashboardSection(sectionId, direction);
                              }
                            }
                          }}
                          aria-label={`Kéo thả để sắp xếp ${section.label}; dùng phím mũi tên lên xuống để di chuyển`}
                          aria-keyshortcuts="ArrowUp ArrowDown"
                          title="Giữ và kéo để thay đổi vị trí"
                          className="flex size-10 shrink-0 touch-none cursor-grab items-center justify-center rounded-xl border border-blue-100 bg-blue-50/70 text-[#527FAD] transition hover:bg-blue-100 active:cursor-grabbing"
                        >
                          <GripVertical size={18} aria-hidden="true" />
                        </button>
                      <button
                        type="button"
                        onClick={() => handleToggleDashboardSection(sectionId)}
                        aria-pressed={visible}
                        className={`flex size-10 shrink-0 items-center justify-center rounded-xl border transition ${
                          visible
                            ? "border-blue-200 bg-blue-50 text-blue-700"
                            : "border-slate-200 bg-slate-50 text-slate-400"
                        }`}
                        aria-label={visible ? `Ẩn ${section.label}` : `Hiện ${section.label}`}
                      >
                        {visible ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-[13px] font-black sm:text-sm ${visible ? "text-[#31536F]" : "text-slate-400"}`}>
                          {section.label}
                        </p>
                        <p className="mt-0.5 hidden text-[11px] leading-4 text-[#71879A] sm:line-clamp-2 sm:block">
                          {section.description}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMoveDashboardSection(sectionId, "up")}
                          className="flex size-10 items-center justify-center rounded-xl border border-[#DCE8F1] bg-white text-[#60778D] transition hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-30"
                          aria-label={`Đưa ${section.label} lên`}
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={index === dashboardCustomization.order.length - 1}
                          onClick={() => handleMoveDashboardSection(sectionId, "down")}
                          className="flex size-10 items-center justify-center rounded-xl border border-[#DCE8F1] bg-white text-[#60778D] transition hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-30"
                          aria-label={`Đưa ${section.label} xuống`}
                        >
                          <ChevronDown size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {dashboardCustomizationError && (
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold leading-5 text-amber-700">
                  {dashboardCustomizationError}
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#E4EDF4] bg-white px-3 py-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-5 sm:py-3">
              <div
                data-dashboard-customization-save-status={dashboardCustomizationSaveState}
                aria-live="polite"
                className={`flex min-w-0 items-center gap-1.5 text-[11px] font-black sm:text-xs ${
                  dashboardCustomizationSaveState === "error"
                    ? "text-rose-600"
                    : dashboardCustomizationSaveState === "saved"
                      ? "text-emerald-600"
                      : "text-[#60778D]"
                }`}
              >
                {dashboardCustomizationSaveState === "error" ? (
                  <>
                    <CircleAlert size={14} className="shrink-0" />
                    <span className="truncate">Chưa lưu được</span>
                  </>
                ) : dashboardCustomizationSaveState === "saved" ? (
                  <>
                    <CheckCircle2 size={14} className="shrink-0" />
                    <span className="truncate">Đã lưu tự động</span>
                  </>
                ) : (
                  <span className="truncate">Tự động lưu</span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handleResetDashboardCustomization}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-[11px] font-black text-[#60778D] transition hover:bg-slate-50 hover:text-[#31536F] sm:gap-2 sm:text-xs"
                >
                  <RotateCcw size={15} />
                  <span className="sm:hidden">Mặc định</span>
                  <span className="hidden sm:inline">Khôi phục mặc định</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDashboardCustomizationOpen(false)}
                  className="min-h-10 rounded-xl bg-[#2F80ED] px-3.5 text-xs font-black text-white shadow-sm transition hover:bg-[#246FD0] sm:px-4"
                >
                  Xong
                </button>
              </div>
            </div>
          </div>
              </div>,
              document.body,
            )
          : null
      )}

      <div
        data-dashboard-customization-zone="supporting-sections"
        className="flex flex-col gap-4 sm:gap-5"
      >
      {/* DASHBOARD-DECISION-INTELLIGENCE-2: spend decision + liquidity runway */}
      <section
        data-dashboard-section="decision"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "decision"),
          display: isDashboardSectionVisible(dashboardCustomization, "decision")
            ? undefined
            : "none",
        }}
        className="grid items-start gap-4 sm:gap-5 xl:grid-cols-[0.9fr_1.1fr]"
      >
        <Panel
          title="Có thể chi an toàn"
          subtitle="Giới hạn chi thêm trong tháng hiện tại, không tính trước thu nhập chưa nhận"
        >
          {!isDashboardMonthMode ? (
            <div data-dashboard-period-scope="month-only" className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4">
              <p className="text-sm font-black text-[#294A66]">Chỉ khả dụng khi xem theo tháng</p>
              <p className="mt-1 text-xs leading-5 text-[#71879A]">Mức có thể chi an toàn dùng ngân sách còn lại của một tháng lịch, nên không suy diễn từ Quý, Năm hoặc khoảng ngày tùy chỉnh.</p>
            </div>
          ) : !isDashboardReady || !budgetAttentionReady ? (
            <div className="mt-4 h-36 animate-pulse rounded-2xl bg-slate-100" />
          ) : commandValidation !== "verified" || forecastExcludedRecurringCount > 0 ? (
            <div role="status" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Chưa đủ xác minh để tính mức chi. Kiểm tra dữ liệu và lịch định kỳ trước khi sử dụng.</div>
          ) : !safeToSpend.available ? (
            <div data-dashboard-decision="safe-to-spend" className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4">
              <p className="text-sm font-black text-[#294A66]">
                {safeToSpend.reason === "not-current-month"
                  ? "Chuyển về tháng hiện tại để tính mức có thể chi an toàn"
                  : "Chưa có ngân sách để xác định mức chi an toàn"}
              </p>
              <p className="mt-1 text-xs leading-5 text-[#71879A]">
                Mức có thể chi an toàn chỉ dùng tiền đang khả dụng trong ví và ngân sách còn lại; Tiết kiệm, Đầu tư và thu nhập tương lai không được coi là tiền có thể chi ngay.
              </p>
            </div>
          ) : (
            <div data-dashboard-decision="safe-to-spend" className="mt-4">
              <div className="relative overflow-hidden rounded-2xl border border-[#CFE0ED] bg-linear-to-br from-[#F7FBFF] to-[#EDF7FC] p-4">
                <div className="pointer-events-none absolute -right-8 -top-10 hidden size-28 rounded-full bg-cyan-100/50 blur-2xl sm:block" />
                <p className="relative text-[10px] font-black uppercase tracking-[0.12em] text-[#60778D]">Có thể chi an toàn</p>
                <p className="relative mt-1 text-[clamp(1.55rem,6vw,2.15rem)] font-black tracking-[-0.045em] tabular-nums text-[#2F80ED]">
                  {formatVND(safeToSpend.amount)}
                </p>
                <p className="relative mt-1 text-xs font-semibold text-[#60778D]">Từ hôm nay đến cuối tháng {selectedMonth}</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <MiniStat label="Ngân sách còn" value={formatVND(safeToSpend.budgetRemaining)} color="text-[#31536F]" />
                <MiniStat label="Giữ cho lịch định kỳ" value={formatVND(safeToSpend.budgetReservedForRecurring)} color="text-[#3977C3]" />
                <MiniStat label="Tiền ví hiện có" value={formatVND(safeToSpend.spendableCash)} color="text-[#31536F]" />
                <MiniStat label="Lịch định kỳ còn phải chi" value={formatVND(safeToSpend.recurringExpense)} color="text-rose-500" />
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5 text-[11px] leading-4 text-[#60778D]">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-[#2F80ED]" />
                <span>
                  Bị giới hạn bởi {safeToSpend.limitingConstraint === "budget" ? "ngân sách còn sau lịch định kỳ" : "thanh khoản hiện có sau lịch định kỳ"}. Thu nhập định kỳ dự kiến {formatVND(safeToSpend.expectedRecurringIncome)} không được chi trước.
                </span>
              </div>
            </div>
          )}
        </Panel>

        <Panel
          title="Dự báo dòng tiền 90 ngày"
          subtitle="Số dư dự kiến từ tiền trong ví và lịch định kỳ hợp lệ; không tự suy đoán các khoản chưa có lịch"
        >
          {!cashFlowForecastReady ? (
            <div className="mt-4 h-52 animate-pulse rounded-2xl bg-slate-100" />
          ) : !commandForecast.available ? (
            <div role="status" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Chưa có dự báo đủ điều kiện hiển thị. Kiểm tra lần đồng bộ và các lịch định kỳ.</div>
          ) : (
            <div
              data-dashboard-decision="cash-runway"
              data-cashflow-forecast="true"
              className="mt-4"
            >
              {cashFlowForecast.firstNegativeDate ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ArrowDownRight size={18} className="mt-0.5 shrink-0 text-rose-600" />
                    <div className="min-w-0">
                      <p className="text-sm font-black text-rose-700">
                        {cashFlowForecast.daysUntilNegative === 0
                          ? "Thanh khoản đang âm"
                          : `Có nguy cơ âm thanh khoản trong ${cashFlowForecast.daysUntilNegative} ngày`}
                      </p>
                      <p className="mt-1 text-[11px] leading-4 text-[#60778D]">
                        Số dư dự kiến lần đầu xuống dưới 0 vào {formatISODateForDisplay(cashFlowForecast.firstNegativeDate,dateDisplayFormat)} nếu các khoản định kỳ diễn ra đúng lịch.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-100 bg-[#F6FCF9] p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-600" />
                    <div className="min-w-0">
                      <p className="text-sm font-black text-emerald-700">
                        Chưa thấy âm thanh khoản theo lịch đã đưa vào
                      </p>
                      <p className="mt-1 text-[11px] leading-4 text-[#60778D]">
                        {cashFlowForecast.eventCount > 0
                          ? `${cashFlowForecast.eventCount} lần phát sinh định kỳ hợp lệ đã được đưa vào dự báo.`
                          : "Chưa có lịch định kỳ hợp lệ; số dư dự kiến giữ nguyên theo dữ liệu hiện có."}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-3 grid grid-cols-3 gap-2">
                {cashFlowForecast.checkpoints.map((point) => (
                  <div
                    key={point.days}
                    className="min-w-0 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] px-2.5 py-3 sm:px-3"
                  >
                    <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#71879A]">
                      {point.days} ngày
                    </p>
                    <p
                      className={`mt-1 whitespace-nowrap text-[clamp(11px,3vw,15px)] font-black tracking-[-0.035em] tabular-nums ${
                        point.projectedBalance >= 0 ? "text-[#2F80ED]" : "text-rose-500"
                      }`}
                      title={formatVND(point.projectedBalance)}
                    >
                      {formatVND(point.projectedBalance)}
                    </p>
                    <p className="mt-1 truncate text-[9px] font-semibold text-[#71879A] sm:text-[10px]">
                      Thu {formatCompactVND(point.scheduledIncome)} · Chi {formatCompactVND(point.scheduledExpense)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <MiniStat
                  label="Thu định kỳ · 90 ngày"
                  value={formatVND(cashFlowForecast.scheduledIncome)}
                  color="text-emerald-600"
                />
                <MiniStat
                  label="Chi định kỳ · 90 ngày"
                  value={formatVND(cashFlowForecast.scheduledExpense)}
                  color="text-rose-500"
                />
              </div>

              <div className="mt-3 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#71879A]">
                      Điểm thấp nhất
                    </p>
                    <p
                      className={`mt-1 text-lg font-black tabular-nums ${
                        cashFlowForecast.lowPointBalance >= 0
                          ? "text-[#31536F]"
                          : "text-rose-500"
                      }`}
                    >
                      {formatVND(cashFlowForecast.lowPointBalance)}
                    </p>
                  </div>
                  <p className="text-right text-[11px] font-semibold text-[#71879A]">
                    {formatISODateForDisplay(cashFlowForecast.lowPointDate,dateDisplayFormat)}
                  </p>
                </div>
                <p className="mt-2 text-[11px] leading-4 text-[#60778D]">
                  Dòng tiền theo lịch trong 90 ngày: {cashFlowForecast.netScheduled >= 0 ? "+" : ""}{formatVND(cashFlowForecast.netScheduled)}.
                </p>
              </div>

              {forecastExcludedRecurringCount > 0 ? (
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                  <p className="text-xs font-black text-amber-700">
                    {forecastExcludedRecurringCount} lịch định kỳ chưa đủ cấu hình hoặc ngoài ví khả dụng
                  </p>
                  <p className="mt-1 text-[11px] leading-4 text-[#60778D]">
                    Các lịch này không được đưa vào dự báo cho đến khi có đủ số tiền, ví, tần suất và ngày chạy tiếp theo hợp lệ.
                  </p>
                  <button
                    type="button"
                    onClick={() => router.push("/recurring")}
                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-black text-amber-700 transition hover:bg-amber-100"
                  >
                    Hoàn tất cấu hình
                    <ArrowUpRight size={13} />
                  </button>
                </div>
              ) : null}

              <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#DCE8F1] bg-white/80 px-3 py-2.5 text-[11px] leading-4 text-[#60778D]">
                <Info size={14} className="mt-0.5 shrink-0 text-[#2F80ED]" />
                <span>
                  Chỉ dùng số dư ví hiện tại và lịch định kỳ hợp lệ. Khoản nợ, mục tiêu hoặc khoản tiết kiệm chưa có lịch thanh toán không được tự suy đoán.
                </span>
              </div>

              <button
                type="button"
                onClick={() => router.push("/recurring")}
                className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-black text-blue-700 transition hover:border-blue-300 hover:bg-blue-100"
              >
                Quản lý lịch định kỳ
                <ArrowUpRight size={15} />
              </button>
            </div>
          )}
        </Panel>      </section>

      {/* UI-DASH-2: Budget Attention — closes the Dashboard's only P0
          information gap identified in the audit ("which budget is
          actually in trouble", not just the aggregate % Tiến độ tháng
          already shows below). Uses the SAME active-month budget subset
          (`dashboardMonthKey`) and the canonical
          calculateBudgetSpendingCollection engine via
          buildDashboardBudgetAttention — no independent spend
          calculation, no new query (budgets/categories/transactions are
          already fetched by reloadData). Secondary in the existing
          load-priority sense: budgets were never part of the critical
          path (PERF-1) and remain so.
          Gated on budgetAttentionReady (budgets ever loaded AND
          cashFlowReady — see the Readiness Correctness patch): before
          that, `budgets`/`transactions` may still be an unresolved
          initial `[]` or a still-held prior year's snapshot, and rendering
          straight off them could show a fake "no budgets" or a fake
          healthy/zero result for the wrong period. This gate is
          presentation-only for this one surface — it is never consulted
          by isHeroReady/isDashboardReady, so budgets remain
          non-critical-path. */}
      {/* Budget attention */}
      <section
        data-dashboard-section="budget"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "budget"),
          display:
            isDashboardSectionVisible(dashboardCustomization, "budget") &&
            isDashboardMonthMode
              ? undefined
              : "none",
        }}
      >
        <div data-dashboard-depth-card="panel" data-dashboard-reveal="true" className="rounded-3xl border border-slate-200/80 bg-white/95 p-4 shadow-sm transition-all duration-200 hover:shadow-md sm:rounded-4xl sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-500">
                Ngân sách
              </p>
              <h2 className="mt-1.5 text-xl font-black text-[#23466F]">
                Tình trạng ngân sách
              </h2>
            </div>
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Wallet size={17} />
            </div>
          </div>

          {!budgetAttentionReady ? (
            <div className="mt-4 space-y-3">
              <div className="h-7 w-44 animate-pulse rounded-full bg-slate-100" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : budgetAttention.totalBudgets === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4 sm:p-5">
              <p className="text-sm font-black text-slate-700">
                {budgets.length === 0
                  ? "Chưa có ngân sách nào"
                  : `Chưa có ngân sách cho tháng ${selectedMonth}/${selectedYear}`}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Thiết lập ngân sách theo danh mục để Tổng quan theo dõi hạn
                mức chi tiêu.
              </p>
              <button
                type="button"
                onClick={() => router.push(buildBudgetsHref())}
                className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-black text-blue-700 transition-all duration-200 hover:border-blue-300 hover:bg-blue-100"
              >
                Thiết lập ngân sách
              </button>
            </div>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 pb-2.5">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    budgetAttention.overBudgetCount > 0
                      ? "bg-rose-50 text-rose-700"
                      : budgetAttention.atLimitCount > 0
                        ? "bg-orange-50 text-orange-700"
                        : budgetAttention.warningCount > 0
                          ? "bg-amber-50 text-amber-700"
                          : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {budgetAttention.overBudgetCount > 0
                    ? `${budgetAttention.overBudgetCount}/${budgetAttention.totalBudgets} ngân sách vượt hạn mức`
                    : budgetAttention.atLimitCount > 0
                      ? `${budgetAttention.atLimitCount}/${budgetAttention.totalBudgets} ngân sách đã đạt giới hạn`
                      : budgetAttention.warningCount > 0
                        ? `${budgetAttention.warningCount}/${budgetAttention.totalBudgets} ngân sách sắp chạm giới hạn`
                        : `${budgetAttention.totalBudgets}/${budgetAttention.totalBudgets} ngân sách đang trong hạn mức`}
                </span>

                {budgetAttentionTotalOverAmount > 0 ? (
                  <div className="text-right">
                    <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
                      Tổng vượt
                    </p>
                    <p className="mt-0.5 text-sm font-black tabular-nums text-rose-600">
                      {formatVND(budgetAttentionTotalOverAmount)}
                    </p>
                  </div>
                ) : null}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#6B8296]">Trong hạn</p>
                  <p className="mt-1 text-base font-black tabular-nums text-emerald-600">{budgetAttentionHealthyCount}</p>
                </div>
                <div className="rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#6B8296]">Cần chú ý</p>
                  <p className={`mt-1 text-base font-black tabular-nums ${budgetAttentionNeedsReviewCount > 0 ? "text-amber-600" : "text-[#60778D]"}`}>{budgetAttentionNeedsReviewCount}</p>
                </div>
                <div className="rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#6B8296]">Vượt</p>
                  <p className={`mt-1 text-base font-black tabular-nums ${budgetAttention.overBudgetCount > 0 ? "text-rose-500" : "text-[#60778D]"}`}>{budgetAttention.overBudgetCount}</p>
                </div>
              </div>

              {budgetAttention.overBudgetItems.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {budgetAttention.overBudgetItems.map((item) => (
                    <button
                      key={item.budgetId}
                      type="button"
                      onClick={() =>
                        router.push(
                          buildBudgetsHref({ budgetId: item.budgetId }),
                        )
                      }
                      className="group w-full py-3 text-left transition-colors duration-200 focus:outline-none focus-visible:rounded-xl focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 sm:py-3.5"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-black text-slate-700 transition-colors group-hover:text-[#23466F]">
                            <CategoryLabel category={{ name: item.categoryName, type: "expense" }} />
                          </span>
                          <p className="mt-1 text-xs tabular-nums text-slate-500">
                            {formatVND(item.spent)} / {formatVND(item.limit)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-black tabular-nums text-rose-600">
                            Vượt {formatVND(item.overAmount)}
                          </p>
                          <p className="mt-0.5 text-[11px] font-bold tabular-nums text-slate-500">
                            {item.usagePercent}% đã dùng
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                budgetAttention.topWarning && (
                  <div className="mt-3 border-y border-slate-100 py-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-black text-slate-700">
                          <CategoryLabel category={{ name: budgetAttention.topWarning.categoryName, type: "expense" }} />
                        </span>
                        <p className="mt-1 text-xs tabular-nums text-slate-500">
                          {formatVND(budgetAttention.topWarning.spent)} /{" "}
                          {formatVND(budgetAttention.topWarning.limit)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-xs font-black ${
                            budgetAttention.topWarning.status === "at-limit"
                              ? "text-orange-600"
                              : "text-amber-600"
                          }`}
                        >
                          {budgetAttention.topWarning.status === "at-limit"
                            ? "Đã đạt giới hạn"
                            : "Sắp đạt giới hạn"}
                        </p>
                        <p className="mt-0.5 text-[11px] font-bold tabular-nums text-slate-500">
                          {budgetAttention.topWarning.usagePercent}% đã dùng
                        </p>
                      </div>
                    </div>
                  </div>
                )
              )}

              <div className="mt-2 flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() =>
                    router.push(
                      budgetAttention.overBudgetItems.length > 1
                        ? buildBudgetsHref()
                        : budgetAttention.worstOffender
                          ? buildBudgetsHref({
                              budgetId: budgetAttention.worstOffender.budgetId,
                            })
                          : buildBudgetsHref(),
                    )
                  }
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-black text-blue-700 transition-colors duration-200 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
                >
                  {budgetAttention.overBudgetItems.length > 1
                    ? "Xem tất cả ngân sách"
                    : "Xem ngân sách"}
                  <ArrowUpRight size={15} />
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* UI-DASH-1: monthly progress is HIGH priority per the audit (it
          already connects calendar progress to budget usage, not just a
          calendar widget) — moved up from the bottom half of the page.
          Content and calculation (`monthlyPulse`) unchanged. */}
      {/* Monthly progress */}
      <section
        data-dashboard-section="month-progress"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "month-progress"),
          display:
            isDashboardSectionVisible(dashboardCustomization, "month-progress") &&
            isDashboardMonthMode
              ? undefined
              : "none",
        }}
      >
        <div data-dashboard-depth-card="panel" data-dashboard-reveal="true" className="rounded-3xl sm:rounded-4xl border border-slate-200/80 bg-white/95 p-4 shadow-sm transition-all duration-200 hover:shadow-md sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-500">
                Theo thời gian
              </p>
              <h2 className="mt-2 text-xl font-black text-[#23466F]">
                Tiến độ tháng {monthlyPulse.month}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Ngày {monthlyPulse.elapsedDays}/{monthlyPulse.daysInMonth}
              </p>
            </div>
            <CalendarClock className="text-blue-600" size={24} />
          </div>

          <DashboardChartDatum title="Tiến độ tháng" rows={[{ label: "Thời gian đã qua", value: `${monthlyPulse.progress}%` }, { label: "Số ngày", value: `${monthlyPulse.elapsedDays}/${monthlyPulse.daysInMonth}` }]} className="mt-5">
          <div className="h-3 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-linear-to-r from-blue-500 to-cyan-400"
              style={{ width: `${Math.min(monthlyPulse.progress, 100)}%` }}
            />
          </div>
          </DashboardChartDatum>
          <div className="mt-2 flex justify-between text-xs font-bold text-slate-500">
            <span>{monthlyPulse.progress}% thời gian</span>
            <span>
              {monthlyPulse.daysInMonth - monthlyPulse.elapsedDays} ngày còn lại
            </span>
          </div>

          {monthlyProgressReady && monthlySpendingPace.available ? (
            <div
              data-dashboard-intelligence="monthly-spending-pace"
              className="mt-4 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.1em] text-[#60778D]">
                    Nhịp chi tiêu
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#294A66]">
                    Đã dùng {monthlySpendingPace.spendingProgress}% ngân sách khi {monthlySpendingPace.timeProgress}% thời gian đã qua
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-black ${
                    monthlySpendingPace.status === "faster"
                      ? "bg-amber-50 text-amber-700"
                      : monthlySpendingPace.status === "slower"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-blue-50 text-blue-700"
                  }`}
                >
                  {monthlySpendingPace.status === "faster"
                    ? `Nhanh hơn ${Math.abs(monthlySpendingPace.paceDelta)} điểm %`
                    : monthlySpendingPace.status === "slower"
                      ? `Chậm hơn ${Math.abs(monthlySpendingPace.paceDelta)} điểm %`
                      : "Đúng nhịp kế hoạch"}
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <DashboardChartDatum title="Thời gian" rows={[{ label: "Đã qua", value: `${monthlySpendingPace.timeProgress}%` }]}>
                  <div className="flex justify-between text-[10px] font-bold text-[#6B8296]">
                    <span>Thời gian</span><span>{monthlySpendingPace.timeProgress}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white">
                    <div className="h-full rounded-full bg-[#8ABBE8]" style={{ width: `${monthlySpendingPace.timeProgress}%` }} />
                  </div>
                </DashboardChartDatum>
                <DashboardChartDatum title="Ngân sách" rows={[{ label: "Đã dùng", value: `${monthlySpendingPace.spendingProgress}%` }, { label: "Còn lại", value: formatVND(monthlySpendingPace.remainingBudget) }]}>
                  <div className="flex justify-between text-[10px] font-bold text-[#6B8296]">
                    <span>Ngân sách</span><span>{monthlySpendingPace.spendingProgress}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white">
                    <div
                      className={`h-full rounded-full ${monthlySpendingPace.status === "faster" ? "bg-amber-500" : "bg-[#2F80ED]"}`}
                      style={{ width: `${Math.min(monthlySpendingPace.spendingProgress, 100)}%` }}
                    />
                  </div>
                </DashboardChartDatum>
              </div>
              <p className="mt-2 text-[11px] text-[#60778D]">
                Mức lý tưởng đến hôm nay {formatVND(monthlySpendingPace.idealSpendToDate)} · còn {formatVND(monthlySpendingPace.remainingBudget)} ngân sách.
              </p>
            </div>
          ) : null}

          {/* DASH-POLISH-1: monthlyPulse's expense/budget fields depend on
              transactions + budgets for the selected period — gated on
              monthlyProgressReady so a pre-fetch/mid-year-switch render
              cannot show "0đ"/"0%" indistinguishable from a legitimate
              zero. The calendar fields above (elapsed days/progress %)
              have no such dependency and stay always visible. */}
          {monthlyProgressReady ? (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <MiniStat
                label="Đã chi"
                value={formatVND(monthlyPulse.expense)}
                color="text-rose-500"
              />
              <MiniStat
                label="Dự báo cuối tháng"
                value={formatVND(monthlyPulse.projectedExpense)}
                color="text-blue-600"
              />
              <MiniStat
                label="Dùng ngân sách chi tiêu"
                value={
                  monthlyPulse.budgetLimit > 0
                    ? `${monthlyPulse.budgetUsage}%`
                    : "Chưa lập"
                }
                color={
                  monthlyPulse.budgetUsageStatus === "over"
                    ? "text-rose-500"
                    : monthlyPulse.budgetUsageStatus === "at-limit"
                      ? "text-orange-600"
                      : monthlyPulse.budgetUsageStatus === "near"
                        ? "text-amber-600"
                        : "text-emerald-600"
                }
              />
              <MiniStat
                label="Dự báo dùng ngân sách"
                value={
                  monthlyPulse.budgetLimit > 0
                    ? `${monthlyPulse.projectedBudgetUsage}%`
                    : "—"
                }
                color={
                  monthlyPulse.projectedBudgetUsageStatus === "over"
                    ? "text-rose-500"
                    : monthlyPulse.projectedBudgetUsageStatus === "at-limit"
                      ? "text-orange-600"
                      : monthlyPulse.projectedBudgetUsageStatus === "near"
                        ? "text-amber-600"
                        : "text-emerald-600"
                }
              />
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          )}
        </div>
      </section>

      {/* Cash flow and structure */}
      <section
        data-dashboard-section="cash-flow"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "cash-flow"),
          display: isDashboardSectionVisible(dashboardCustomization, "cash-flow")
            ? undefined
            : "none",
        }}
        className="grid gap-4 sm:gap-5 xl:grid-cols-[1.2fr_0.8fr]"
      >
        <Panel
          title="Dòng tiền trong kỳ"
          subtitle="Thu nhập và chi phí thật; Tiết kiệm/Ngoại hối được tách riêng thành dịch chuyển tài sản"
        >
          {cashMovementReady ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                <MiniStat
                  label="Thu vào"
                  value={formatVND(periodOperatingCashFlow.cashIn)}
                  color="text-emerald-600"
                />
                <MiniStat
                  label="Chi ra"
                  value={formatVND(periodOperatingCashFlow.cashOut)}
                  color="text-rose-500"
                />
                <MiniStat
                  label="Dòng tiền ròng"
                  value={formatVND(operatingNetCashFlow)}
                  color={operatingNetCashFlow >= 0 ? "text-blue-600" : "text-rose-500"}
                  className="col-span-2 sm:col-span-1"
                />
              </div>

              <CashFlowChart data={cashFlowData} />

              <div
                data-dashboard-capital-movement
                className="mt-4 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black text-[#23466F]">
                    Dịch chuyển tài sản
                  </p>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Không tính vào Thu vào / Chi ra
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-white px-3 py-2.5">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Từ Tiết kiệm/Ngoại hối về ví
                    </p>
                    <p className="mt-1 text-sm font-black text-cyan-700">
                      {formatVND(periodCapitalMovement.cashIn)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white px-3 py-2.5">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Từ ví sang Tiết kiệm/Ngoại hối
                    </p>
                    <p className="mt-1 text-sm font-black text-indigo-700">
                      {formatVND(periodCapitalMovement.cashOut)}
                    </p>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
                <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
                <div className="col-span-2 h-16 animate-pulse rounded-2xl bg-slate-100 sm:col-span-1" />
              </div>
              <div className="mt-5 h-52 animate-pulse rounded-2xl bg-slate-100" />
            </>
          )}

        </Panel>

        <Panel
          title="Cấu trúc tài chính"
          subtitle="Chi phí trong kỳ và số dư tài sản hiện có"
        >
          {/* Keep the canonical readiness gate: expense ratios use period flow,
              while savings/investment cards show only verified current balances.
              Neither scope should render before its data has loaded. */}
          {financialStructureReady ? (
            <div className="mt-4 min-w-0 space-y-3">
              <div
                data-dashboard-financial-structure-scope="mixed"
                className="rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] px-3.5 py-3 text-[11px] font-semibold leading-5 text-[#60778D]"
              >
                Hai thẻ chi phí thể hiện tỷ lệ theo thu nhập trong kỳ; hai thẻ tiết kiệm và đầu tư chỉ hiển thị số dư tài sản hiện có.
              </div>
              <div data-settings-effective-savings-target="true" className="rounded-2xl border border-blue-100 bg-blue-50/40 px-3.5 py-3 text-xs leading-5 text-[#46647C]">
                <p className="font-black text-[#23466F]">Mục tiêu tiết kiệm: {financialTargets.savingsGoalPercent}% thu nhập</p>
                <p className="mt-1">
                  {financialStructureAdjusted.income > 0
                    ? `Tỷ lệ nạp vào tiết kiệm trong kỳ: ${financialStructureAdjusted.savingRate}% · ${financialStructureAdjusted.savingRate >= financialTargets.savingsGoalPercent ? "Đạt mục tiêu" : "Chưa đạt mục tiêu"}. Không tính khoản nạp đầu tư.`
                    : "Chưa có thu nhập trong kỳ để đánh giá mục tiêu tiết kiệm."}
                </p>
              </div>
              {financialStructureCards.map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-black text-[#23466F]">
                        {item.title}
                      </p>
                      {item.currentAssets.length === 0 && (
                        <p className="mt-1 text-xs text-slate-600">
                          {item.amount}
                        </p>
                      )}
                    </div>
                    {item.currentAssets.length === 0 && (
                      <p
                        className={`text-xl font-black ${
                          item.tone === "good"
                            ? "text-emerald-600"
                            : item.tone === "warning"
                              ? "text-amber-500"
                              : item.tone === "danger"
                                ? "text-rose-500"
                                : "text-[#60778D]"
                        }`}
                      >
                        {item.value}
                      </p>
                    )}
                  </div>
                  {item.currentAssets.length === 0 && (
                    <>
                      <DashboardChartDatum title={item.title} rows={[{ label: "Giá trị", value: item.amount }, { label: "Tỷ lệ", value: item.value }]} note={item.note} className="mt-3">
                      <div className="h-2 overflow-hidden rounded-full bg-white/95">
                        <div
                          className={`h-full rounded-full ${
                            item.tone === "good"
                              ? "bg-emerald-500"
                              : item.tone === "warning"
                                ? "bg-amber-400"
                                : item.tone === "danger"
                                  ? "bg-rose-500"
                                  : "bg-[#B8C9D7]"
                          }`}
                          style={{
                            width:
                              item.tone === "neutral"
                                ? "0%"
                                : `${Math.max(4, Math.min(item.bar, 100))}%`,
                          }}
                        />
                      </div>
                      </DashboardChartDatum>
                      <p className="mt-2 text-xs font-semibold text-slate-600">
                        {item.note}
                      </p>
                    </>
                  )}
                  {item.currentAssets.length > 0 ? (
                    <div
                      data-dashboard-financial-structure-current-assets={item.title}
                      className="mt-3"
                    >
                      <p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#71879A]">
                        Hiện có
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {item.currentAssets.map((asset) => (
                          <div
                            key={asset.label}
                            className="flex min-w-0 items-center justify-between gap-3 text-xs"
                          >
                            <span className="min-w-0 truncate font-semibold text-slate-500">
                              {asset.label}
                            </span>
                            <span className="shrink-0 font-black tabular-nums text-[#31536F]">
                              {formatVND(asset.value)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          )}
        </Panel>
      </section>

      {/* DASHBOARD-INTELLIGENCE-WAVE-1: period comparison + review inbox */}
      <section
        data-dashboard-section="review"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "review"),
          display: isDashboardSectionVisible(dashboardCustomization, "review")
            ? undefined
            : "none",
        }}
        className="grid items-start gap-4 sm:gap-5 xl:grid-cols-2"
      >
        <Panel
          title="So với kỳ trước"
          subtitle={
            !isDashboardMonthMode
              ? "So sánh tháng chỉ áp dụng khi bộ lọc đang ở chế độ Tháng"
              : periodComparison?.isComplete
                ? "So sánh toàn tháng với tháng liền trước"
                : "So sánh cùng số ngày đã trôi qua với tháng trước"
          }
        >
          {!isDashboardMonthMode ? (
            <div data-dashboard-period-scope="month-only" className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4 text-sm text-[#60778D]">
              Chuyển bộ lọc sang Tháng để có so sánh cùng kỳ chính xác.
            </div>
          ) : !cashMovementReady ? (
            <div className="mt-4 space-y-2">
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          ) : !periodComparison ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4 text-sm text-[#60778D]">
              Chưa có kỳ trước phù hợp để so sánh.
            </div>
          ) : (
            <div data-dashboard-intelligence="period-comparison" className="mt-4 space-y-2">
              {periodComparison.expense.available && (
                <ComparisonMetricRow label="Chi tiêu" current={periodComparison.expense.current} previous={periodComparison.expense.previous} lowerIsBetter />
              )}
              {periodComparison.cashMovement.available && (
                <ComparisonMetricRow label="Dòng tiền ròng" current={periodComparison.cashMovement.current} previous={periodComparison.cashMovement.previous} />
              )}
              {periodComparison.futureAllocation.available && (
                <ComparisonMetricRow label="Tiết kiệm & đầu tư" current={periodComparison.futureAllocation.current} previous={periodComparison.futureAllocation.previous} />
              )}
              <p className="pt-1 text-[10px] font-semibold text-[#71879A]">
                Kỳ tham chiếu: {periodComparison.previousMonth.slice(5, 7)}/{periodComparison.previousMonth.slice(0, 4)}
              </p>
            </div>
          )}
        </Panel>

        <Panel
          title="Cần rà soát"
          subtitle="Giao dịch cần bạn kiểm tra trước khi dùng cho quyết định tài chính"
        >
          {!cashFlowReady ? (
            <div className="mt-4 h-28 animate-pulse rounded-2xl bg-slate-100" />
          ) : financeReviewInbox.total === 0 ? (
            <div data-dashboard-intelligence="review-inbox" className="mt-4 rounded-2xl border border-emerald-100 bg-[#F6FCF9] p-4">
              <p className="text-sm font-black text-emerald-700">Không có giao dịch cần rà soát</p>
              <p className="mt-1 text-xs text-[#60778D]">Phân loại, trùng lặp và mức chi bất thường đều đang ổn trong kỳ.</p>
            </div>
          ) : (
            <div data-dashboard-intelligence="review-inbox" className="mt-4">
              <div className="grid grid-cols-3 gap-2">
                <MiniStat label="Chưa phân loại" value={String(financeReviewInbox.uncategorizedCount)} color={financeReviewInbox.uncategorizedCount > 0 ? "text-amber-600" : "text-[#60778D]"} />
                <MiniStat label="Có thể trùng" value={String(financeReviewInbox.duplicateCount)} color={financeReviewInbox.duplicateCount > 0 ? "text-amber-600" : "text-[#60778D]"} />
                <MiniStat label="Bất thường" value={String(financeReviewInbox.unusualExpenseCount)} color={financeReviewInbox.unusualExpenseCount > 0 ? "text-rose-500" : "text-[#60778D]"} />
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {financeReviewInbox.items.slice(0, 3).map((item) => (
                  <button
                    key={item.transactionId}
                    type="button"
                    onClick={() =>
                      router.push(
                        buildTransactionsHref({
                          ...dashboardTransactionPeriodNavigation,
                          review: true,
                          transactionId: item.transactionId,
                        }),
                      )
                    }
                    className="flex w-full items-start justify-between gap-3 py-2.5 text-left transition-colors hover:bg-blue-50/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#294A66]">{item.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-[#71879A]">
                        {item.reasons.map(getReviewReasonLabel).join(" · ")}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-black tabular-nums text-[#31536F]">{formatVND(item.amount)}</p>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  router.push(
                    buildTransactionsHref({
                      ...dashboardTransactionPeriodNavigation,
                      review: true,
                    }),
                  )
                }
                className="mt-2 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-black text-blue-700 transition-colors hover:bg-blue-50"
              >
                Xử lý hàng đợi rà soát <ArrowUpRight size={15} />
              </button>
            </div>
          )}
        </Panel>
      </section>

      {/* DASHBOARD-DECISION-INTELLIGENCE-2: data confidence + month-end lifecycle */}
      <section
        data-dashboard-section="closeout"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "closeout"),
          display: isDashboardSectionVisible(dashboardCustomization, "closeout")
            ? undefined
            : "none",
        }}
        className={`grid items-start gap-4 sm:gap-5 ${isDashboardMonthMode && monthEndCloseout.visible ? "xl:grid-cols-2" : ""}`}
      >
        <Panel
          title="Sức khỏe dữ liệu"
          subtitle="Chỉ cảnh báo những vấn đề có bằng chứng từ dữ liệu hiện tại"
        >
          {!isDashboardMonthMode ? (
            <div data-dashboard-decision="data-health" data-dashboard-period-scope="month-only" className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4 text-sm text-[#60778D]">
              Sức khỏe dữ liệu được đánh giá theo một tháng lịch. Chuyển bộ lọc sang Tháng để kiểm tra.
            </div>
          ) : !dataHealthReady ? (
            <div className="mt-4 h-28 animate-pulse rounded-2xl bg-slate-100" />
          ) : !financeDataHealth.available ? (
            <div data-dashboard-decision="data-health" className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4 text-sm text-[#60778D]">
              Sức khỏe dữ liệu được đánh giá trên tháng hiện tại. Chuyển về tháng hiện tại để kiểm tra.
            </div>
          ) : financeDataHealth.issues.length === 0 ? (
            <div data-dashboard-decision="data-health" className="mt-4 flex items-start gap-3 rounded-2xl border border-emerald-100 bg-[#F6FCF9] p-4">
              <ShieldCheck size={20} className="mt-0.5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-black text-emerald-700">Dữ liệu cốt lõi đang ổn</p>
                <p className="mt-1 text-xs leading-5 text-[#60778D]">Không phát hiện danh mục bị thiếu, giao dịch nghi trùng, lịch định kỳ lỗi cấu hình hoặc bản ghi Tài sản ròng bị thiếu theo quy tắc hiện tại.</p>
              </div>
            </div>
          ) : (
            <div data-dashboard-decision="data-health" className="mt-4 space-y-2">
              {financeDataHealth.issues.map((issue) => (
                <div key={issue.key} className="flex items-start justify-between gap-3 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-[#294A66]">{issue.title}</p>
                    <p className="mt-0.5 text-[11px] leading-4 text-[#71879A]">{issue.detail}</p>
                  </div>
                  {issue.count > 0 ? (
                    <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-black text-amber-700">{issue.count}</span>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Panel>

        {isDashboardMonthMode && monthEndCloseout.visible ? (
          <Panel
            title={monthEndCloseout.mode === "closing" ? "Chốt tháng" : "Rà soát tháng trước"}
            subtitle={monthEndCloseout.mode === "closing" ? "Checklist cuối tháng trước khi bước sang kỳ mới" : "Cửa sổ 3 ngày đầu tháng để xử lý nốt kỳ vừa qua"}
          >
            {!monthEndCloseoutReady ? (
              <div
                data-dashboard-supporting-loading="month-end-closeout"
                className="mt-4 h-52 animate-pulse rounded-2xl bg-slate-100"
                aria-label="Đang tải dữ liệu chốt tháng"
              />
            ) : (
            <div data-dashboard-decision="month-end-closeout" className="mt-4">
              <div className="grid grid-cols-3 gap-2">
                <MiniStat
                  label="Ngân sách"
                  value={monthEndCloseout.budgetConfigured ? `${monthEndCloseout.budgetUsage}%` : "Chưa lập"}
                  color={monthEndCloseout.budgetConfigured && monthEndCloseout.budgetUsage > 100 ? "text-rose-500" : "text-[#31536F]"}
                />
                <MiniStat label="Cần rà soát" value={String(monthEndCloseout.reviewPending)} color={monthEndCloseout.reviewPending > 0 ? "text-amber-600" : "text-emerald-600"} />
                <MiniStat label="Dòng tiền ròng" value={formatVND(monthEndCloseout.netCashMovement)} color={monthEndCloseout.netCashMovement >= 0 ? "text-[#2F80ED]" : "text-rose-500"} />
              </div>
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                  <span className="text-xs font-bold text-[#3F5F79]">Rà soát giao dịch</span>
                  <span className={`text-xs font-black ${monthEndCloseout.reviewPending === 0 ? "text-emerald-600" : "text-amber-600"}`}>
                    {monthEndCloseout.reviewPending === 0 ? "Xong" : `${monthEndCloseout.reviewPending} việc`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                  <span className="text-xs font-bold text-[#3F5F79]">Kiểm tra ngân sách</span>
                  <span className={`text-xs font-black ${monthEndCloseout.overBudgetCount > 0 ? "text-rose-500" : monthEndCloseout.budgetConfigured ? "text-emerald-600" : "text-[#60778D]"}`}>
                    {monthEndCloseout.overBudgetCount > 0 ? `${monthEndCloseout.overBudgetCount} vượt` : monthEndCloseout.budgetConfigured ? "Xong" : "Chưa lập"}
                  </span>
                </div>
              </div>
              {monthEndCloseout.netWorthDelta !== null ? (
                <p className="mt-3 text-[11px] font-semibold text-[#60778D]">Tài sản ròng trong bản ghi gần nhất của kỳ thay đổi <span className={monthEndCloseout.netWorthDelta >= 0 ? "font-black text-emerald-600" : "font-black text-rose-500"}>{monthEndCloseout.netWorthDelta >= 0 ? "+" : ""}{formatVND(monthEndCloseout.netWorthDelta)}</span>.</p>
              ) : null}

              <div
                data-dashboard-decision="save-month-end-review"
                className="mt-4 flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-black text-[#294A66]">
                    {savedMonthEndReview
                      ? "Đã có bản lưu cho tháng này"
                      : "Lưu kết quả rà soát tháng"}
                  </p>
                  <p className="mt-1 text-[11px] leading-4 text-[#60778D]">
                    Bản ghi chỉ lưu các chỉ số rà soát trên thiết bị này; không tạo giao dịch, không đổi số dư và không khóa sổ cái.
                  </p>
                  {savedMonthEndReview ? (
                    <p className="mt-1 text-[10px] font-semibold text-[#71879A]">
                      Lần lưu gần nhất {new Date(savedMonthEndReview.savedAt).toLocaleString("vi-VN", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  ) : null}
                  {monthEndReviewHistoryError ? (
                    <p className="mt-1 text-[11px] font-bold text-rose-600">
                      {monthEndReviewHistoryError}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={handleSaveMonthEndReviewHistory}
                  className="min-h-10 shrink-0 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-black text-white transition hover:bg-blue-700"
                >
                  {savedMonthEndReview ? "Cập nhật bản lưu" : "Lưu kết quả tháng"}
                </button>
              </div>
            </div>
            )}
          </Panel>
        ) : null}
      </section>

      {monthEndReviewHistory.length > 0 ? (
        <Panel
          title="Lịch sử chốt tháng"
          subtitle="Bản lưu rà soát gần đây trên thiết bị này; lưu lại cùng tháng sẽ cập nhật bản ghi mới nhất"
        >
          <div
            data-dashboard-decision="month-end-review-history"
            className="mt-4 space-y-2"
          >
            {monthEndReviewHistory.slice(0, 6).map((record) => {
              const attentionCount = getMonthEndReviewAttentionCount(record);
              return (
                <div
                  key={record.monthKey}
                  className={[
                    "rounded-2xl border px-3.5 py-3",
                    isDashboardMonthMode && record.monthKey === dashboardMonthKey
                      ? "border-blue-200 bg-blue-50/60"
                      : "border-[#DCE8F1] bg-[#F8FBFE]",
                  ].join(" ")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-black text-[#294A66]">
                        Tháng {record.monthKey.slice(5, 7)}/{record.monthKey.slice(0, 4)}
                      </p>
                      <p className="mt-0.5 text-[10px] font-semibold text-[#71879A]">
                        Lưu {new Date(record.savedAt).toLocaleString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <span
                      className={[
                        "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black",
                        attentionCount === 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700",
                      ].join(" ")}
                    >
                      {attentionCount === 0
                        ? "Hoàn tất"
                        : attentionCount + " điểm cần chú ý"}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <p className="font-semibold text-[#71879A]">Ngân sách</p>
                      <p className="mt-0.5 font-black text-[#31536F]">
                        {record.budgetConfigured ? record.budgetUsage + "%" : "Chưa lập"}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#71879A]">Cần rà soát</p>
                      <p className="mt-0.5 font-black text-[#31536F]">
                        {record.reviewPending}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#71879A]">Dòng tiền ròng</p>
                      <p
                        className={[
                          "mt-0.5 font-black tabular-nums",
                          record.netCashMovement >= 0
                            ? "text-[#2F80ED]"
                            : "text-rose-500",
                        ].join(" ")}
                      >
                        {formatVND(record.netCashMovement)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      ) : null}

      {/* UI-DASH-1: moved down from leading the page — upcoming recurring
          items and top spending categories are useful context (MEDIUM
          priority) but not the primary Dashboard job. Content, readiness
          gating (cashFlowReady on top spending), and empty states
          unchanged. */}
      <section
        data-dashboard-section="recurring"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "recurring"),
          display: isDashboardSectionVisible(dashboardCustomization, "recurring")
            ? undefined
            : "none",
        }}
        className="grid items-start gap-4 xl:grid-cols-[0.9fr_1.1fr]"
      >
        <Panel
          title="Sắp đến hạn trong 30 ngày"
          subtitle="Thu nhập và chi phí định kỳ dựa trên ngày chạy tiếp theo"
        >
          {recurringPanelReady && recurringCashForecast.eventCount30 > 0 ? (
            <div data-dashboard-intelligence="recurring-cash-forecast" className="mt-4 grid grid-cols-3 gap-2">
              <MiniStat label="7 ngày ròng" value={`${recurringCashForecast.net7 >= 0 ? "+" : ""}${formatVND(recurringCashForecast.net7)}`} color={recurringCashForecast.net7 >= 0 ? "text-emerald-600" : "text-rose-500"} />
              <MiniStat label="30 ngày thu" value={formatVND(recurringCashForecast.income30)} color="text-emerald-600" />
              <MiniStat label="30 ngày chi" value={formatVND(recurringCashForecast.expense30)} color="text-[#3977C3]" />
            </div>
          ) : null}
          <div className="mt-4 space-y-2">
            {!recurringPanelReady ? (
              <div
                data-dashboard-supporting-loading="recurring"
                className="space-y-2"
                aria-label="Đang tải lịch định kỳ"
              >
                <div className="h-14 animate-pulse rounded-2xl bg-slate-100" />
                <div className="h-14 animate-pulse rounded-2xl bg-slate-100" />
                <div className="h-14 animate-pulse rounded-2xl bg-slate-100" />
              </div>
            ) : upcomingMoneyEvents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-center">
                <ReceiptText className="mx-auto text-slate-300" size={24} />
                <p className="mt-2 text-sm font-black text-slate-700">
                  Chưa có khoản định kỳ sắp tới
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Bật giao dịch định kỳ và đặt ngày chạy tiếp theo để theo dõi
                  tại đây.
                </p>
              </div>
            ) : (
              upcomingMoneyEvents.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-[#23466F]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDateFromDate(item.date,dateDisplayFormat)} ·{" "}
                      <CategoryLabel category={{ name: item.categoryName, type: item.type === "income" ? "income" : "expense" }} />
                    </p>
                  </div>
                  <p
                    className={`shrink-0 text-sm font-black ${item.type === "income" ? "text-emerald-600" : "text-rose-500"}`}
                  >
                    {item.type === "income" ? "+" : "−"}
                    {formatVND(item.amount)}
                  </p>
                </div>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() => router.push("/recurring")}
            className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-black text-blue-700 transition hover:border-blue-300 hover:bg-blue-100"
          >
            Quản lý dòng tiền định kỳ <ArrowUpRight size={15} />
          </button>
        </Panel>

        <Panel
          title="Danh mục chi tiêu lớn nhất"
          subtitle="Các danh mục chi tiêu lớn nhất trong kỳ đang xem để nhận diện nơi cần tối ưu"
        >
          <div className="mt-4 space-y-3">
            {!cashFlowReady ? (
              <>
                <div className="h-9 animate-pulse rounded-xl bg-slate-100" />
                <div className="h-9 animate-pulse rounded-xl bg-slate-100" />
                <div className="h-9 animate-pulse rounded-xl bg-slate-100" />
              </>
            ) : topSpendingCategories.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-center text-sm text-slate-500">
                Chưa có chi tiêu trong kỳ đang xem.
              </div>
            ) : (
              topSpendingCategories.map((item, index) => {
                const maxAmount = topSpendingCategories[0]?.amount || 1;
                const width = Math.max(
                  8,
                  Math.round((item.amount / maxAmount) * 100),
                );
                return (
                  <DashboardChartDatum key={item.categoryId} title={item.name} titleIcon={<CategoryIcon category={{ name: item.name, type: "expense" }} size="inline" />} rows={[{ label: "Đã chi", value: formatVND(item.amount) }]}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-bold text-slate-700">
                        {index + 1}. <CategoryLabel category={{ name: item.name, type: "expense" }} />
                      </span>
                      <span className="shrink-0 font-black text-[#23466F]">
                        {formatVND(item.amount)}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-linear-to-r from-[#2F80ED] to-[#17B6D4]"
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </DashboardChartDatum>
                );
              })
            )}
          </div>
        </Panel>
      </section>

      {/* DASHBOARD-INTELLIGENCE-WAVE-1: wealth intelligence */}
      <section
        data-dashboard-section="wealth"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "wealth"),
          display: isDashboardSectionVisible(dashboardCustomization, "wealth")
            ? undefined
            : "none",
        }}
        className="grid items-start gap-4 sm:gap-5 xl:grid-cols-2"
      >
        <Panel
          title="Vì sao tài sản ròng thay đổi"
          subtitle="Đóng góp giữa hai bản ghi Tài sản ròng gần nhất đã được lưu"
        >
          {!netWorthHistoryReady ? (
            <div className="mt-4 h-36 animate-pulse rounded-2xl bg-slate-100" />
          ) : !netWorthAttribution.available ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4">
              <p className="text-sm font-black text-[#294A66]">Chưa đủ bản ghi để phân rã biến động</p>
              <p className="mt-1 text-xs text-[#71879A]">Cần ít nhất 2 bản ghi Tài sản ròng để giải thích thay đổi theo từng nhóm tài sản và nợ.</p>
            </div>
          ) : (
            <div data-dashboard-intelligence="net-worth-attribution" className="mt-4">
              <div className="flex items-end justify-between gap-3 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] p-3.5">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#71879A]">Tổng thay đổi</p>
                  <p className={`mt-1 text-xl font-black tabular-nums ${netWorthAttribution.netWorthDelta >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                    {netWorthAttribution.netWorthDelta >= 0 ? "+" : ""}{formatVND(netWorthAttribution.netWorthDelta)}
                  </p>
                </div>
                <p className="text-right text-[11px] font-semibold text-[#71879A]">
                  {netWorthAttribution.fromMonth.slice(5, 7)}/{netWorthAttribution.fromMonth.slice(0, 4)} → {netWorthAttribution.toMonth.slice(5, 7)}/{netWorthAttribution.toMonth.slice(0, 4)}
                </p>
              </div>
              <div className="mt-3 divide-y divide-slate-100">
                {netWorthAttribution.items.map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-sm font-bold text-[#3F5F79]">{item.label}</span>
                    <span className={`text-sm font-black tabular-nums ${item.delta >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                      {item.delta >= 0 ? "+" : ""}{formatVND(item.delta)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Panel>

        <Panel
          title="Phân bổ đầu tư"
          subtitle="Tỷ trọng tài sản đầu tư hiện tại, gồm Danh mục đầu tư và Ngoại hối"
        >
          {!isDashboardReady ? (
            <div className="mt-4 h-36 animate-pulse rounded-2xl bg-slate-100" />
          ) : investmentAllocationOverview.total <= 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-[#DCE8F1] bg-[#F8FBFE] p-4 text-sm text-[#71879A]">
              Chưa có tài sản đầu tư để phân bổ.
            </div>
          ) : (
            <div data-dashboard-intelligence="investment-allocation" className="mt-4 space-y-3">
              <div className="rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] p-3.5">
                <p className="text-[10px] font-black uppercase tracking-[0.1em] text-[#71879A]">Tổng tài sản đầu tư</p>
                <p className="mt-1 text-xl font-black tabular-nums text-[#2F80ED]">{formatVND(investmentAllocationOverview.total)}</p>
              </div>
              {investmentAllocationOverview.buckets.map((bucket) => (
                <DashboardChartDatum key={bucket.key} title={bucket.label} rows={[{ label: "Giá trị", value: formatVND(bucket.value) }, { label: "Tỷ trọng", value: `${bucket.percent}%` }]}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-bold text-[#3F5F79]">{bucket.label}</span>
                    <span className="font-black tabular-nums text-[#31536F]">{bucket.percent}% · {formatVND(bucket.value)}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-linear-to-r from-[#2F80ED] to-[#17B6D4]" style={{ width: `${Math.max(3, bucket.percent)}%` }} />
                  </div>
                </DashboardChartDatum>
              ))}
            </div>
          )}
        </Panel>
      </section>

      {/* Forex + goals + recent activity */}
      <section
        data-dashboard-section="portfolio"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "portfolio"),
          display: isDashboardSectionVisible(dashboardCustomization, "portfolio")
            ? undefined
            : "none",
        }}
        className="grid min-w-0 max-w-full gap-4 sm:gap-5 xl:grid-cols-3 *:min-w-0"
      >
        <Panel
          title="Tài khoản ngoại hối"
          subtitle="Vốn đã nạp, số dư hiện tại và hiệu suất giao dịch"
        >
          <div className="mt-5 flex min-h-0 flex-1 flex-col gap-3">
            {!forexReady ? (
              <div
                data-dashboard-supporting-loading="forex"
                className="h-44 animate-pulse rounded-2xl bg-slate-100"
                aria-label="Đang tải dữ liệu ngoại hối"
              />
            ) : (
              <>
            <div className="grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2">
              <MiniStat
                label="Vốn ròng"
                value={formatVND(forexSnapshot.balance)}
                color="text-[#2F80ED]"
              />
              <MiniStat
                label="Số dư hiện tại"
                value={
                  forexSnapshot.accountsWithEquity > 0
                    ? formatVND(forexSnapshot.currentEquity)
                    : "Chưa có dữ liệu"
                }
                color="text-blue-600"
              />
              <MiniStat
                label="Lời / lỗ"
                value={
                  forexSnapshot.profitLoss === null
                    ? "Chưa đủ dữ liệu"
                    : `${forexSnapshot.profitLoss >= 0 ? "+" : ""}${formatVND(forexSnapshot.profitLoss)}`
                }
                color={
                  forexSnapshot.profitLoss === null
                    ? "text-slate-600"
                    : forexSnapshot.profitLoss >= 0
                      ? "text-emerald-600"
                      : "text-rose-500"
                }
              />
              <MiniStat
                label="Tỷ suất lợi nhuận"
                value={
                  forexSnapshot.roi === null
                    ? "—"
                    : `${forexSnapshot.roi >= 0 ? "+" : ""}${forexSnapshot.roi}%`
                }
                color={
                  forexSnapshot.roi === null
                    ? "text-slate-600"
                    : forexSnapshot.roi >= 0
                      ? "text-emerald-600"
                      : "text-rose-500"
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#6B8296]">Rút về ví · trong kỳ</p>
                <p className="mt-1 text-sm font-black tabular-nums text-cyan-700">+{formatVND(periodFinanceFlow.forexCashIn)}</p>
              </div>
              <div className="rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#6B8296]">Nạp + phí · trong kỳ</p>
                <p className="mt-1 text-sm font-black tabular-nums text-[#3977C3]">−{formatVND(periodFinanceFlow.forexCashOut)}</p>
              </div>
            </div>
            <div className="flex max-w-full items-start gap-1.5 rounded-xl border border-[#D8E9F3] bg-[#F1F8FC] px-3 py-2 text-[11px] leading-4 text-[#39718A]">
              <Info size={12} className="mt-0.5 shrink-0" />
              <p>
                <span className="font-bold">Lợi nhuận</span> = Số dư − Nạp +
                Rút. Phí nạp/rút là chi phí tiền mặt riêng, không làm thay đổi
                Lợi nhuận giao dịch.
                {forexSnapshot.accountsUsingFallback > 0
                  ? ` Tài sản ròng đang dùng vốn ròng làm giá trị thay thế cho ${forexSnapshot.accountsUsingFallback} tài khoản chưa có số dư.`
                  : ""}
              </p>
            </div>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => router.push("/investments")}
            className="mt-5 flex min-h-11 w-full min-w-0 items-center justify-center rounded-xl bg-linear-to-r from-[#2F80ED] to-[#17A9D4] px-3 py-3 text-center text-sm font-black leading-5 text-white shadow-[0_8px_20px_rgba(47,128,237,0.18)] transition-all duration-200 hover:from-[#246FD0] hover:to-[#138EBD] sm:px-4"
          >
            <span className="max-w-full wrap-break-word">
              Quản lý tài khoản ngoại hối
            </span>
          </button>
        </Panel>

        <Panel
          title="Mục tiêu tài chính"
          subtitle={
            goalsReady
              ? `${goalSnapshot.trackedCount} mục tiêu · tiến độ trung bình ${summary.goalScore}%`
              : "Đang tải dữ liệu mục tiêu"
          }
        >
          <div className="mt-5 min-h-0 min-w-0 flex-1 space-y-3">
            {!goalsReady ? (
              <div
                data-dashboard-supporting-loading="goals"
                className="h-40 animate-pulse rounded-2xl bg-slate-100"
                aria-label="Đang tải mục tiêu tài chính"
              />
            ) : goalRows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-center">
                <p className="text-sm font-black text-slate-700">
                  Chưa có mục tiêu
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tạo mục tiêu để theo dõi tiến độ và số tiền cần góp mỗi tháng.
                </p>
              </div>
            ) : (
              goalRows.slice(0, 3).map((goal) => (
                <button
                  key={goal.id}
                  type="button"
                  onClick={() =>
                    router.push(buildGoalsHref({ goalId: goal.id }))
                  }
                  className="group/chart-row relative w-full min-w-0 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-left transition-all duration-200 hover:bg-slate-100 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 sm:p-4"
                >
                  <div className="flex min-w-0 items-center justify-between gap-3">
                    <p className="min-w-0 truncate text-sm font-black text-[#23466F]">
                      {goal.name}
                    </p>
                    <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-black text-blue-600">
                      {goal.percent}%
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatVND(goal.effectiveCurrentAmount)} /{" "}
                    {formatVND(goal.targetAmount)}
                  </p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/95">
                    <div
                      className="h-full rounded-full bg-linear-to-r from-blue-500 to-cyan-400"
                      style={{ width: `${goal.percent}%` }}
                    />
                  </div>
                  <DashboardChartLinkHint title={goal.name} rows={[{ label: "Đã tích lũy", value: formatVND(goal.effectiveCurrentAmount) }, { label: "Mục tiêu", value: formatVND(goal.targetAmount) }, { label: "Tiến độ", value: `${goal.percent}%` }]} />
                </button>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() => router.push(buildGoalsHref())}
            className="mt-5 flex min-h-11 w-full min-w-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-3 py-3 text-center text-sm font-black leading-5 text-blue-700 transition-all duration-200 hover:border-blue-300 hover:bg-blue-100 sm:px-4"
          >
            <span className="max-w-full wrap-break-word">
              Xem tất cả mục tiêu
            </span>
          </button>
        </Panel>

        <Panel
          title="Giao dịch gần đây"
          subtitle="5 hoạt động mới nhất, đã loại chuyển nội bộ"
        >
          <div className="mt-5 min-h-0 flex-1 space-y-3">
            {!recentActivityReady ? (
              <div
                data-dashboard-supporting-loading="recent-activity"
                className="h-44 animate-pulse rounded-2xl bg-slate-100"
                aria-label="Đang tải giao dịch gần đây"
              />
            ) : recentTxnGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4 sm:p-5 text-center">
                <p className="text-sm font-black text-slate-700">
                  Chưa có giao dịch trong kỳ
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Thêm thu nhập hoặc chi tiêu để Tổng quan cập nhật.
                </p>
              </div>
            ) : (
              recentTxnGroups.map((group) => (
                <div key={group.dayLabel}>
                  <p className="mb-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">
                    {group.dayLabel}
                  </p>
                  <div className="divide-y divide-slate-100">
                    {group.items.map((transaction) => (
                      <div
                        key={transaction.id}
                        className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center"
                      >
                        <div
                          className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${getRecentIconClass(transaction.kind)}`}
                        >
                          {transaction.kind === "income" ? (
                            <ArrowUpRight size={16} />
                          ) : transaction.kind === "expense" ? (
                            <ArrowDownRight size={16} />
                          ) : transaction.kind === "forex-in" ? (
                            <ArrowDownLeft size={16} />
                          ) : transaction.kind === "forex-out" ? (
                            <ArrowUpRight size={16} />
                          ) : (
                            <Wallet size={16} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#23466F]">
                            {transaction.title}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1"><CategoryIcon category={transaction.category} size="inline" /><WalletIdentity wallet={transaction.wallet} label={transaction.subtitle + (transaction.timeLabel ? ` · ${transaction.timeLabel}` : "")} /></span>
                          </p>
                        </div>
                        <p
                          className={`col-start-2 min-w-0 whitespace-nowrap text-[clamp(11px,3.1vw,14px)] font-black tracking-[-0.035em] tabular-nums sm:col-start-auto sm:shrink-0 ${getRecentAmountClass(transaction.kind)}`}
                        >
                          {getRecentAmountPrefix(transaction.kind)}
                          {formatVND(transaction.amount)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              router.push(
                buildTransactionsHref(dashboardTransactionPeriodNavigation),
              )
            }
            className="mt-5 flex min-h-11 w-full min-w-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-3 py-3 text-center text-sm font-black leading-5 text-blue-700 transition-all duration-200 hover:border-blue-300 hover:bg-blue-100 sm:px-4"
          >
            <span className="max-w-full wrap-break-word">
              Xem tất cả giao dịch
            </span>
          </button>
        </Panel>
      </section>

      {/* UI-DASH-1: today's daily pulse is LOW/supporting priority per the
          audit (a single day's numbers rarely change a decision) — moved
          from leading the page to the end. Content/semantics unchanged. */}
      {/* Today's summary */}
      <section
        data-dashboard-section="today"
        style={{
          order: getDashboardSectionOrder(dashboardCustomization, "today"),
          display: isDashboardSectionVisible(dashboardCustomization, "today")
            ? undefined
            : "none",
        }}
      >
        <div data-dashboard-depth-card="panel" data-dashboard-reveal="true" className="relative overflow-hidden rounded-3xl sm:rounded-4xl border border-slate-200/80 bg-white/95 p-4 shadow-sm transition-all duration-200 hover:shadow-md sm:p-6">
          <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-blue-600 via-sky-500 to-cyan-400" />
          <div className="pointer-events-none absolute -right-16 -top-20 hidden size-48 rounded-full bg-blue-50 blur-3xl sm:block" />

          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-blue-600">
                Tổng quan tài chính
              </p>
              <h1 className="mt-2 text-2xl font-black tracking-tight text-[#334E68] sm:text-3xl">
                Tổng quan hôm nay
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Bản ghi vận hành, dự báo cuối tháng và việc cần ưu tiên.
              </p>
            </div>
          </div>

          {cashMovementReady ? (
            <>
              <div className="relative mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <DailyMetric
                  label="Thu vào hôm nay"
                  value={formatVND(todaySnapshot.operatingCashIn)}
                  tone="good"
                />
                <DailyMetric
                  label="Chi ra hôm nay"
                  value={formatVND(todaySnapshot.operatingCashOut)}
                  tone="danger"
                />
                <DailyMetric
                  label="Đã phân bổ"
                  value={formatVND(todaySnapshot.allocation)}
                  tone="saving"
                />
                <DailyMetric
                  label="Ròng hôm nay"
                  value={`${todaySnapshot.operatingNetCashFlow >= 0 ? "+" : ""}${formatVND(todaySnapshot.operatingNetCashFlow)}`}
                  tone={todaySnapshot.operatingNetCashFlow >= 0 ? "good" : "danger"}
                />
              </div>

              {todaySnapshot.capitalMovementIn > 0 ||
              todaySnapshot.capitalMovementOut > 0 ? (
                <div
                  data-dashboard-today-capital-movement="true"
                  className="relative mt-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-black text-[#23466F]">
                      Dịch chuyển tài sản hôm nay
                    </p>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Không tính vào Thu vào / Chi ra
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-white px-3 py-2.5">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Từ Tiết kiệm/Ngoại hối về ví
                      </p>
                      <p className="mt-1 text-sm font-black text-cyan-700">
                        {formatVND(todaySnapshot.capitalMovementIn)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white px-3 py-2.5">
                      <p className="text-[11px] font-semibold text-slate-500">
                        Từ ví sang Tiết kiệm/Ngoại hối
                      </p>
                      <p className="mt-1 text-sm font-black text-indigo-700">
                        {formatVND(todaySnapshot.capitalMovementOut)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div
              data-dashboard-today-loading="true"
              className="relative mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4"
              aria-label="Đang tải tổng quan hôm nay"
            >
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-20 animate-pulse rounded-2xl bg-slate-100" />
            </div>
          )}
        </div>
      </section>
      </div>
      </div>
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function DailyMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "good" | "danger" | "saving";
}) {
  const styles =
    tone === "good"
      ? {
          card: "border-[#DCE8F1] bg-[#FCFEFF]",
          label: "text-[#47715F]",
          value: "text-emerald-600",
          dot: "bg-emerald-500",
        }
      : tone === "danger"
        ? {
            card: "border-[#DCE8F1] bg-[#FCFEFF]",
            label: "text-[#8A5B64]",
            value: "text-rose-500",
            dot: "bg-rose-500",
          }
        : {
            card: "border-[#DCE8F1] bg-[#FCFEFF]",
            label: "text-[#4C718A]",
            value: "text-cyan-700",
            dot: "bg-cyan-500",
          };

  return (
    <div
      data-dashboard-depth-surface="daily-metric"
      className={`min-w-0 rounded-2xl border p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${styles.card}`}
    >
      <div className="flex items-center gap-2">
        <span className={`size-2 shrink-0 rounded-full ${styles.dot}`} />
        <p className={`truncate text-[11px] font-bold ${styles.label}`}>
          {label}
        </p>
      </div>
      <p
        data-dashboard-number="daily-metric"
        className={`mt-2 whitespace-normal [overflow-wrap:anywhere] text-[clamp(10px,3.15vw,16px)] font-black leading-none tracking-[-0.04em] tabular-nums ${styles.value}`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

// Financial buckets use stable identity colors, independent of seasonal themes.
const HERO_MINI_TONES = {
  liquidity: "[--hero-mini-surface:#EFF6FF] [--hero-mini-border:#BED8FA] [--hero-mini-icon-bg:#DCEAFE] [--hero-mini-ink:#1D5DB5] [--hero-mini-accent:#93C5FD] [html[data-theme=dark]_&]:[--hero-mini-surface:#1C3045] [html[data-theme=dark]_&]:[--hero-mini-border:#345574] [html[data-theme=dark]_&]:[--hero-mini-icon-bg:#284460] [html[data-theme=dark]_&]:[--hero-mini-ink:#93C5FD] [html[data-theme=dark]_&]:[--hero-mini-accent:#5B97D8]",
  savings: "[--hero-mini-surface:#ECFDF5] [--hero-mini-border:#B7E2CB] [--hero-mini-icon-bg:#CFF5DF] [--hero-mini-ink:#08794D] [--hero-mini-accent:#6EE7B7] [html[data-theme=dark]_&]:[--hero-mini-surface:#1B362F] [html[data-theme=dark]_&]:[--hero-mini-border:#35634E] [html[data-theme=dark]_&]:[--hero-mini-icon-bg:#285747] [html[data-theme=dark]_&]:[--hero-mini-ink:#86E6B2] [html[data-theme=dark]_&]:[--hero-mini-accent:#4AA87D]",
  investment: "[--hero-mini-surface:#F5F3FF] [--hero-mini-border:#D9CCF8] [--hero-mini-icon-bg:#E9E1FF] [--hero-mini-ink:#7042B5] [--hero-mini-accent:#C4B5FD] [html[data-theme=dark]_&]:[--hero-mini-surface:#302943] [html[data-theme=dark]_&]:[--hero-mini-border:#51436D] [html[data-theme=dark]_&]:[--hero-mini-icon-bg:#443560] [html[data-theme=dark]_&]:[--hero-mini-ink:#D0B8FF] [html[data-theme=dark]_&]:[--hero-mini-accent:#9A7DD5]",
  debt: "[--hero-mini-surface:#FFF1F2] [--hero-mini-border:#F3C7D0] [--hero-mini-icon-bg:#FFE0E5] [--hero-mini-ink:#BE3653] [--hero-mini-accent:#FDA4AF] [html[data-theme=dark]_&]:[--hero-mini-surface:#3D2932] [html[data-theme=dark]_&]:[--hero-mini-border:#68404F] [html[data-theme=dark]_&]:[--hero-mini-icon-bg:#57313E] [html[data-theme=dark]_&]:[--hero-mini-ink:#FDA4AF] [html[data-theme=dark]_&]:[--hero-mini-accent:#B76B80]",
} as const;

function HeroMini({
  icon,
  tone,
  label,
  value,
  valueClass = "text-[color:var(--hero-mini-ink)]",
  isLoading = false,
  className = "",
}: {
  icon: React.ReactNode;
  tone: keyof typeof HERO_MINI_TONES;
  label: string;
  value: string;
  valueClass?: string;
  isLoading?: boolean;
  className?: string;
}) {
  return (
    <div
      data-dashboard-surface="hero-mini"
      data-dashboard-depth-surface="hero-mini"
      data-hero-mini-tone={tone}
      className={`relative isolate min-h-[64px] min-w-0 overflow-hidden rounded-xl border border-[color:var(--hero-mini-border)] bg-[var(--hero-mini-surface)] p-2.5 shadow-[0_3px_10px_rgba(45,76,102,0.06)] before:pointer-events-none before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:via-[var(--hero-mini-accent)] before:to-transparent sm:min-h-0 sm:overflow-visible sm:rounded-2xl sm:px-2.5 sm:py-3 sm:transition-all sm:duration-200 sm:hover:-translate-y-0.5 sm:hover:border-[color:var(--hero-mini-accent)] sm:hover:shadow-[0_10px_24px_rgba(45,76,102,0.13)] ${HERO_MINI_TONES[tone]} ${className}`}
    >
      <div className="flex h-full min-w-0 items-center gap-2 sm:h-auto sm:gap-2">
        <div
          data-dashboard-surface="hero-mini-icon"
          className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--hero-mini-icon-bg)] text-[color:var(--hero-mini-ink)] shadow-[inset_0_0_0_1px_var(--hero-mini-border)] sm:size-7"
        >
          {icon}
        </div>

        <div className="min-w-0 flex-1">
          <p
            data-dashboard-ink="hero-mini-label"
            className="whitespace-nowrap text-[11.5px] font-bold leading-tight tracking-[-0.01em] text-[#506A82] sm:font-semibold sm:line-clamp-1 sm:text-[9px] sm:leading-3.5 sm:tracking-normal xl:text-[8px] 2xl:text-[10px]"
          >
            {label}
          </p>
          {isLoading ? (
            <div className="mt-1.5 h-4 w-16 animate-pulse rounded-md bg-slate-200/80 sm:mt-1 sm:h-3.5" />
          ) : (
            <p
              data-dashboard-number="hero-mini"
              className={`mt-1 whitespace-normal [overflow-wrap:anywhere] text-[clamp(12px,3.3vw,15px)] font-extrabold leading-5 tracking-[-0.03em] tabular-nums sm:font-bold sm:mt-0.5 sm:text-[clamp(8px,2.35vw,13px)] sm:leading-4 sm:tracking-[-0.04em] ${valueClass}`}
              title={value}
            >
              {value}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  note,
  icon: Icon,
  tone,
  isLoading = false,
  onClick,
}: {
  title: string;
  value: string;
  note: string;
  icon: React.ElementType;
  tone: "good" | "warning" | "danger" | "neutral";
  isLoading?: boolean;
  /** UI-DASH-3: when present, the whole card becomes a single semantic
   * interactive element. Omit (or pass undefined) to keep the card
   * non-interactive — some KPIs legitimately have no unambiguous
   * destination (see kpiCards' own per-card comments). */
  onClick?: () => void;
}) {
  const toneStyles = {
    good: {
      value: "text-[#214967]",
      note: "text-[#188766]",
      icon: "bg-[#E8F8F0] text-[#159A73]",
      surface: "from-white to-[#F5FCF9]",
      border: "border-[#D6E8DF]",
    },
    warning: {
      value: "text-[#214967]",
      note: "text-[#9B742C]",
      icon: "bg-[#FFF3E2] text-[#C88834]",
      surface: "from-white to-[#FFF9F0]",
      border: "border-[#EADFCF]",
    },
    danger: {
      value: "text-[#214967]",
      note: "text-[#C44D66]",
      icon: "bg-[#FDEAEF] text-[#D75B73]",
      surface: "from-white to-[#FFF7F9]",
      border: "border-[#EBD9E2]",
    },
    neutral: {
      value: "text-[#214967]",
      note: "text-[#5D788D]",
      icon: "bg-[#EAF2FF] text-[#357EE1]",
      surface: "from-white to-[#F5F9FF]",
      border: "border-[#D7E5F3]",
    },
  } as const;
  const styles = toneStyles[tone];

  // iPhone: the icon/title occupy the first row and the full VND amount
  // owns the second row. The previous one-line flex layout left only ~70px
  // beside the icon on 320-390px screens, breaking a number before "đ".
  // Desktop keeps the original icon-left, metric-right hierarchy.
  const content = (
    <div
      data-dashboard-kpi-layout="mobile-compact"
      className="grid min-w-0 grid-cols-[36px_minmax(0,1fr)] items-start gap-x-2 gap-y-1.5 sm:grid-cols-[44px_minmax(0,1fr)] sm:gap-x-3"
    >
      <span
        aria-hidden="true"
        className={"col-start-1 row-start-1 flex size-9 shrink-0 items-center justify-center rounded-xl sm:row-span-2 sm:size-11 sm:rounded-2xl " + styles.icon}
      >
        <Icon size={19} strokeWidth={2} />
      </span>
      <p
        data-dashboard-kpi-title="true"
        className="col-start-2 row-start-1 min-w-0 break-words text-[11px] font-bold leading-4 tracking-[-0.02em] text-[#567088] sm:text-xs sm:tracking-normal"
        title={title}
      >
        {title}
      </p>
      <div className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2">
        {isLoading ? (
          <>
            <div className="mt-1 h-5 w-20 max-w-full animate-pulse rounded-lg bg-slate-200/80" />
            <div className="mt-2 h-3 w-28 max-w-full animate-pulse rounded-md bg-slate-100" />
          </>
        ) : (
          <>
            <p
              data-dashboard-number="kpi"
              data-dashboard-kpi-value="full-vnd"
              className={"mt-0.5 block max-w-full overflow-x-auto whitespace-nowrap text-[clamp(12px,3.4vw,17px)] font-black leading-6 tracking-[-0.04em] tabular-nums [scrollbar-width:none] sm:mt-1 sm:text-[clamp(15px,1.3vw,20px)] " + styles.value}
              title={value}
            >
              {value}
            </p>
            <p
              data-dashboard-kpi-note="true"
              className={"mt-1 min-w-0 break-words text-[10px] font-semibold leading-4 sm:line-clamp-2 sm:text-[11px] " + styles.note}
              title={note}
            >
              {note}
            </p>
          </>
        )}
      </div>
    </div>
  );

  if (onClick && !isLoading) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Xem chi tiết: ${title}`}
        data-dashboard-depth-card="kpi"
        data-dashboard-polish-kpi="true"
        className={`min-w-0 max-w-full cursor-pointer overflow-hidden last:col-span-2 md:last:col-span-1 rounded-2xl border bg-[#FCFEFF] bg-linear-to-br p-3 text-left shadow-[0_7px_22px_-16px_rgba(45,76,102,0.32)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-18px_rgba(45,76,102,0.38)] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 sm:p-4 ${styles.border} ${styles.surface}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      data-dashboard-depth-card="kpi"
      data-dashboard-polish-kpi="true"
      className={`min-w-0 max-w-full overflow-hidden last:col-span-2 md:last:col-span-1 rounded-2xl border bg-[#FCFEFF] bg-linear-to-br p-3 shadow-[0_7px_22px_-16px_rgba(45,76,102,0.32)] transition-all duration-200 sm:p-4 ${styles.border} ${styles.surface}`}
    >
      {content}
    </div>
  );
}

function ComparisonMetricRow({
  label,
  current,
  previous,
  lowerIsBetter = false,
}: {
  label: string;
  current: number;
  previous: number;
  lowerIsBetter?: boolean;
}) {
  const delta = current - previous;
  const favorable = delta === 0 ? null : lowerIsBetter ? delta < 0 : delta > 0;
  const toneClass = favorable === null ? "text-[#60778D] bg-slate-100" : favorable ? "text-emerald-700 bg-emerald-50" : "text-amber-700 bg-amber-50";

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#DCE8F1] bg-[#FCFEFF] px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-xs font-bold text-[#60778D]">{label}</p>
        <p className="mt-1 text-sm font-black tabular-nums text-[#31536F]">{formatVND(current)}</p>
        <p className="mt-0.5 text-[10px] font-semibold text-[#8297A9]">Trước {formatVND(previous)}</p>
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black tabular-nums ${toneClass}`}>
        {formatComparisonPercent(current, previous)}
      </span>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div data-dashboard-depth-card="panel" data-dashboard-reveal="true" className="flex h-full min-w-0 max-w-full flex-col overflow-hidden rounded-3xl border border-slate-200/80 bg-white/95 p-4 shadow-sm transition-all duration-200 hover:shadow-md sm:rounded-4xl sm:p-6">
      <div>
        <h3 className="wrap-break-word text-lg font-black leading-tight text-[#23466F]">
          {title}
        </h3>
        <p className="mt-1 max-w-full wrap-break-word text-sm leading-5 text-slate-600 xl:min-h-10">
          {subtitle}
        </p>
      </div>
      <div className="flex min-w-0 max-w-full flex-1 flex-col">{children}</div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  color,
  className = "",
}: {
  label: string;
  value: string;
  color: string;
  className?: string;
}) {
  return (
    <div
      data-dashboard-depth-surface="mini-stat"
      className={`min-w-0 max-w-full overflow-hidden rounded-2xl bg-slate-50/80 px-2.5 py-3 sm:px-3 ${className}`}
    >
      <p className="truncate text-xs text-slate-600">{label}</p>
      <p
        data-dashboard-number="mini-stat"
        className={`mt-1 whitespace-normal [overflow-wrap:anywhere] text-[clamp(10px,2.9vw,14px)] font-black leading-5 tracking-[-0.04em] tabular-nums ${color}`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}
