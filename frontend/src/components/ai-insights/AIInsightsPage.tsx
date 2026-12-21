"use client";

import { CategoryLabel } from "@/src/components/categories/CategoryIcon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { getFinanceScopeRevision } from "@/src/services/finance/householdService";
import { buildFinanceDecisionPlan, getForecastWindowEnd } from "@/src/services/finance/analytics/decisionIntelligence";
import FinanceDecisionPanel from "./FinanceDecisionPanel";

import {
  Activity,
  AlertTriangle,
  BarChart2,
  Brain,
  CheckCircle2,
  Flame,
  Lightbulb,
  PiggyBank,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from "lucide-react";

import type {
  Budget,
  Category,
  Debt,
  ForexAccount,
  ForexCashTransaction,
  Goal,
  Investment,
  SavingAccount,
  Transaction,
  Wallet as WalletData,
} from "@/src/types/finance";

import {
  getBudgets,
  getCategories,
  getDebts,
  getGoalFundingTransactions,
  getGoals,
  getInvestments,
  getForexAccounts,
  getForexCashTransactions,
  getSavings,
  getTransactionsInRange,
  getRecurringScheduleTransactions,
  getWallets,
} from "@/src/services/finance/financeStorage";

import { formatVND } from "@/src/services/finance/financeCalculations";

import {
  runAdvisor,
  type InsightData,
  type InsightIconType,
} from "@/src/services/finance/analytics";

// UI-only: Insight enriches InsightData with a React node icon.
type Insight = InsightData & { icon: React.ReactNode };

// Map engine icon-type tokens → React nodes (kept in UI layer intentionally).
const INSIGHTS_LOAD_TIMEOUT_MS = 10_000;
const INSIGHTS_INITIAL_RETRY_MS = 750;
const INSIGHTS_TRANSACTION_WINDOW_MONTHS = 24;

function toLocalDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getAnalyticsTransactionRange(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth() - (INSIGHTS_TRANSACTION_WINDOW_MONTHS - 1), 1);
  return {
    startDate: toLocalDateKey(start),
    endDate: toLocalDateKey(now),
  };
}

function withInsightsLoadTimeout<T>(request: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`[AIInsightsPage] ${label} timed out`));
    }, INSIGHTS_LOAD_TIMEOUT_MS);

    Promise.resolve(request).then(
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

const INSIGHT_ICON_MAP: Record<InsightIconType, React.ReactNode> = {
  "trending-up": <TrendingUp size={20} />,
  "trending-down": <TrendingDown size={20} />,
  "piggy-bank": <PiggyBank size={20} />,
  "shield-check": <ShieldCheck size={20} />,
  "alert-triangle": <AlertTriangle size={20} />,
  lightbulb: <Lightbulb size={20} />,
  target: <Target size={20} />,
  flame: <Flame size={20} />,
  "bar-chart": <BarChart2 size={20} />,
  wallet: <Wallet size={20} />,
};

export default function AIInsightsPage() {
  const { user } = useAuth();
  const { loading, financeOwnerUserId, context } = useHousehold();
  if (loading || !user || !financeOwnerUserId) {
    return <div className="rounded-3xl border border-slate-200 bg-white p-6 text-sm font-semibold text-slate-600" role="status">Đang xác minh không gian tài chính...</div>;
  }
  return <AIInsightsWorkspace key={JSON.stringify([user.id,financeOwnerUserId,context?.activeHouseholdId])} />;
}

function AIInsightsWorkspace() {
  // FINANCE-DATA-1B: every insight/score/section below is derived from
  // the eleven arrays loaded here, all starting at [] — indistinguishable
  // from "genuinely no data" if the very first load actually FAILED.
  // Rather than gate every individual section, the whole body renders
  // only after the first load has succeeded once; see the early return
  // right before "return (" below.
  const [isLoadingInsights, setIsLoadingInsights] = useState(true);
  const [insightsLoadError, setInsightsLoadError] = useState<string | null>(
    null,
  );
  const [isInsightsDataReady, setIsInsightsDataReady] = useState(false);
  const [wallets, setWallets] = useState<WalletData[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goalFundingTransactions, setGoalFundingTransactions] = useState<
    Transaction[]
  >([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [savings, setSavings] = useState<SavingAccount[]>([]);
  const [forexAccounts, setForexAccounts] = useState<ForexAccount[]>([]);
  const [forexCashTransactions, setForexCashTransactions] = useState<
    ForexCashTransaction[]
  >([]);

  const [snapshotPeriod, setSnapshotPeriod] = useState<{startDate:string;endDate:string}|null>(null);
  const [forecastTransactions, setForecastTransactions] = useState<Transaction[]>([]);
  const [legacyScheduleTransactions, setLegacyScheduleTransactions] = useState<Transaction[]>([]);
  const mountedRef = useRef(false);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const hasLoadedInsightsDataRef = useRef(false);
  const isReloadingRef = useRef(false);
  const hasPendingReloadRef = useRef(false);

  const reloadData = useCallback(async (): Promise<boolean> => {
    const { startDate, endDate } = getAnalyticsTransactionRange();
    const revision = getFinanceScopeRevision();
    const isCurrent = () => mountedRef.current && revision === getFinanceScopeRevision();
    const forecastEndDate = getForecastWindowEnd(endDate);
    try {
      const [
        nextWallets,
        nextCategories,
        nextForecastTransactions,
        nextLegacyScheduleTransactions,
        nextGoalFundingTransactions,
        nextDebts,
        nextGoals,
        nextInvestments,
        nextBudgets,
        nextSavings,
        nextForexAccounts,
        nextForexCashTransactions,
      ] = await Promise.all([
        withInsightsLoadTimeout(getWallets(), "wallets"),
        withInsightsLoadTimeout(getCategories(), "categories"),
        withInsightsLoadTimeout(
          getTransactionsInRange(startDate, forecastEndDate),
          "transactions",
        ),
        withInsightsLoadTimeout(getRecurringScheduleTransactions(), "recurring-schedules"),
        withInsightsLoadTimeout(
          getGoalFundingTransactions(),
          "goal-funding-transactions",
        ),
        withInsightsLoadTimeout(getDebts(), "debts"),
        withInsightsLoadTimeout(getGoals(), "goals"),
        withInsightsLoadTimeout(getInvestments(), "investments"),
        withInsightsLoadTimeout(getBudgets(), "budgets"),
        withInsightsLoadTimeout(getSavings(), "savings"),
        withInsightsLoadTimeout(getForexAccounts(), "forex-accounts"),
        withInsightsLoadTimeout(
          getForexCashTransactions(),
          "forex-cash-transactions",
        ),
      ]);

      if (!isCurrent()) return false;
      // The extended reconciliation window includes already posted future
      // dates; do not feed them into realized history or historical models.
      const nextTransactions = nextForecastTransactions.filter(row => row.date.slice(0,10) <= endDate);
      setSnapshotPeriod({startDate,endDate});
      setForecastTransactions(nextForecastTransactions);
      setLegacyScheduleTransactions(nextLegacyScheduleTransactions);
      // Publish the complete same-scope snapshot only after all reads succeed.
      setWallets(nextWallets);
      setCategories(nextCategories);
      setTransactions(nextTransactions);
      setGoalFundingTransactions(nextGoalFundingTransactions);
      setDebts(nextDebts);
      setGoals(nextGoals);
      setInvestments(nextInvestments);
      setBudgets(nextBudgets);
      setSavings(nextSavings);
      setForexAccounts(nextForexAccounts);
      setForexCashTransactions(nextForexCashTransactions);
      setInsightsLoadError(null);
      setIsInsightsDataReady(true);
      hasLoadedInsightsDataRef.current = true;
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      console.error("[AIInsightsPage] reloadData failed:", error);
      setInsightsLoadError(
        "Không thể đồng bộ dữ liệu phân tích. Vui lòng thử lại.",
      );
      // Never clear a successful snapshot on a later refresh failure.
      if (hasLoadedInsightsDataRef.current) setIsInsightsDataReady(true);
      return false;
    } finally {
      if (isCurrent()) setIsLoadingInsights(false);
    }
  }, []);

  const runReload = useCallback(async (): Promise<boolean> => {
    if (isReloadingRef.current) {
      hasPendingReloadRef.current = true;
      return false;
    }

    isReloadingRef.current = true;
    let lastResult = false;
    try {
      do {
        hasPendingReloadRef.current = false;
        lastResult = await reloadData();
      } while (hasPendingReloadRef.current);
      return lastResult;
    } finally {
      isReloadingRef.current = false;
    }
  }, [reloadData]);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: number | null = null;
    const timer = window.setTimeout(() => {
      void (async () => {
        const ok = await runReload();
        if (!ok && !cancelled) {
          retryTimer = window.setTimeout(() => {
            void runReload();
          }, INSIGHTS_INITIAL_RETRY_MS);
        }
      })();
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [runReload]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void runReload();
    };
    const handleOnline = () => void runReload();

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
    };
  }, [runReload]);

  useRealtimeTable(
    [
      "wallets",
      "categories",
      "transactions",
      "debts",
      "goals",
      "investments",
      "budgets",
      "savings",
      "forex_accounts",
      "forex_cash_transactions",
    ],
    async () => {
      await runReload();
    },
  );

  // ─── Single engine call — all analytics run here, no logic in the UI ────────

  const advisor = useMemo(
    () =>
      runAdvisor({
        asOf: snapshotPeriod?.endDate,
        analysisDateRange: snapshotPeriod ?? undefined,
        wallets,
        categories,
        transactions,
        goalFundingTransactions,
        debts,
        goals,
        investments,
        budgets,
        savings,
        forexAccounts,
        forexCashTransactions,
      }),
    [
      snapshotPeriod,
      wallets,
      categories,
      transactions,
      goalFundingTransactions,
      debts,
      goals,
      investments,
      budgets,
      savings,
      forexAccounts,
      forexCashTransactions,
    ],
  );

  // Aliases that keep the JSX references unchanged
  const analysis = advisor;
  const {
    actionItems,
    healthV2,
    riskScore,
    emergencyFund,
    fire,
    smartBudget,
    financialForecast,
    anomalies,
    forecast,
    goalPredictions,
  } = advisor;

  const decisionPlan = useMemo(() => snapshotPeriod && isInsightsDataReady ? buildFinanceDecisionPlan({
    asOf:snapshotPeriod.endDate, wallets,categories,transactions,goalFundingTransactions,debts,goals,investments,budgets,savings,
    forexAccounts,forexCashTransactions,forecastTransactions,legacyScheduleTransactions,
  }) : null,[snapshotPeriod,isInsightsDataReady,wallets,categories,transactions,goalFundingTransactions,debts,goals,investments,budgets,savings,forexAccounts,forexCashTransactions,forecastTransactions,legacyScheduleTransactions]);
  const transactionCoverage = decisionPlan?.coverage ?? {monthCount:0,hasForecastHistory:false,recentThreeReady:false};

  // Map engine InsightData (no React nodes) → UI Insight (with icon)
  const insights: Insight[] = advisor.insights.filter(d => transactionCoverage.hasForecastHistory || !d.key.startsWith("forecast-")).map((d) => ({
    ...d,
    icon: INSIGHT_ICON_MAP[d.iconType],
  }));

  // FINANCE-DATA-1B: withhold the whole analysis body until the first load
  // has succeeded at least once. A later refresh failure keeps this same
  // gate from re-triggering (isLoadingInsights never resets after the
  // first attempt), so a last-known-good analysis stays visible.
  if (isLoadingInsights && !isInsightsDataReady) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-4xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-12 text-center">
        <Brain className="mb-4 h-10 w-10 text-slate-400" />
        <h3 className="text-lg font-bold text-slate-600">
          Đang tải dữ liệu phân tích...
        </h3>
      </div>
    );
  }
  if (insightsLoadError && !isInsightsDataReady) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-4xl border-2 border-dashed border-rose-200 bg-rose-50/40 p-12 text-center">
        <Brain className="mb-4 h-10 w-10 text-rose-400" />
        <h3 className="text-lg font-bold text-rose-600">
          Không thể tải dữ liệu phân tích
        </h3>
        <p className="mt-1 text-sm text-rose-400">{insightsLoadError}</p>
        <button
          type="button"
          onClick={() => void runReload()}
          className="mt-5 min-h-11 rounded-2xl bg-rose-600 px-5 text-sm font-bold text-white"
        >
          Thử lại
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {insightsLoadError && isInsightsDataReady && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-800">
            Đang hiển thị dữ liệu gần nhất đã tải thành công.
          </p>
          <button
            type="button"
            onClick={() => void runReload()}
            className="min-h-11 shrink-0 rounded-xl border border-amber-300 bg-white px-3 text-sm font-bold text-amber-800"
          >
            Thử lại
          </button>
        </div>
      )}
      {decisionPlan && <FinanceDecisionPanel plan={decisionPlan} stale={Boolean(insightsLoadError)} />}
      {!transactionCoverage.recentThreeReady ? (
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">Chưa đủ ba tháng liên tiếp đã kết thúc có giao dịch thu/chi để hiển thị điểm sức khỏe và các mô hình lịch sử. Các khoản đã ghi nhận và lịch định kỳ vẫn có thể xem ở trên.</section>
      ) : <>
      <section className="rounded-[1.75rem] border border-blue-100 bg-linear-to-br from-blue-50 via-white to-cyan-50 p-4 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex items-start justify-between gap-3 sm:gap-5 xl:items-end">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-blue-600">
              Phân tích tài chính thông minh
            </p>
            <h1 className="mt-1 text-[1.55rem] font-black tracking-tight text-slate-800 sm:mt-2 sm:text-3xl">
              Phân tích tài chính cá nhân
            </h1>
            <p className="mt-1 max-w-xl text-xs leading-5 text-slate-500 sm:mt-2 sm:text-sm">
              Phân tích lịch sử theo quy tắc, dựa trên giao dịch, ví tiền, mục tiêu và khoản nợ đã ghi nhận. Điểm số chỉ mang tính tham khảo; một số mô hình dùng cả tháng đang diễn ra.
            </p>
          </div>

          <div className="shrink-0 rounded-2xl border border-blue-100 bg-white/90 px-3 py-2.5 text-right shadow-sm sm:rounded-3xl sm:px-5 sm:py-4">
            <p className="hidden text-xs font-bold text-slate-500 sm:block">Điểm sức khỏe tài chính</p>
            <p className="text-2xl font-black leading-none text-blue-600 sm:mt-1 sm:text-4xl">
              {healthV2.total}/100
            </p>
            <p className="mt-1 max-w-[8rem] text-[10px] font-bold leading-4 text-slate-500 sm:max-w-none sm:text-sm">
              {healthV2.grade} — {healthV2.label}
            </p>
          </div>
        </div>
      </section>

      <section data-mobile-kpi-rail className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 md:pb-0">
        <MetricCard
          title="Thu nhập lịch sử"
          value={formatVND(analysis.income)}
          tone="good"
        />
        <MetricCard
          title="Chi tiêu lịch sử"
          value={formatVND(analysis.expense)}
          tone="danger"
        />
        <MetricCard
          title="Thu trừ chi lịch sử"
          value={formatVND(analysis.saving)}
          tone={analysis.saving >= 0 ? "good" : "danger"}
        />
        <MetricCard
          title="Tỷ lệ nợ"
          value={`${analysis.debtRatio}%`}
          tone="info"
        />
      </section>

      <section className="grid gap-4 sm:gap-6 xl:grid-cols-[1fr_0.8fr]">
        <div data-insight-list className="order-2 rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6 xl:order-1">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-100 sm:size-12">
              <Brain size={22} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">
                Nhận xét từ dữ liệu
              </h2>
              <p className="text-sm text-slate-500">
                Các điểm đáng chú ý từ dữ liệu tài chính của bạn.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4">
            {insights.map((insight) => (
              <InsightCard key={insight.title} insight={insight} />
            ))}
          </div>
        </div>

        <div data-next-actions className="order-1 space-y-4 sm:space-y-6 xl:order-2">
          <div className="rounded-[1.75rem] border border-blue-100 bg-blue-50/40 p-4 shadow-sm sm:rounded-4xl sm:bg-white sm:p-6">
            <h2 className="text-xl font-black text-slate-900">
              Việc nên làm tiếp theo
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Gợi ý hành động đơn giản, dễ thực hiện.
            </p>

            <div className="mt-4 space-y-2.5 sm:mt-6 sm:space-y-3">
              {actionItems.map((item, index) => (
                <div
                  key={item}
                  className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-blue-100 sm:rounded-3xl sm:bg-slate-50 sm:p-4 sm:shadow-none sm:ring-0"
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-black text-white">
                    {index + 1}
                  </div>
                  <p className="text-sm font-medium leading-6 text-slate-700">
                    {item}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-blue-100 bg-linear-to-br from-blue-50/70 to-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <h2 className="text-xl font-black text-slate-900">Tóm tắt nhanh</h2>

            <div className="mt-5 space-y-4">
              <SummaryRow
                label="Tỷ lệ tiết kiệm"
                value={`${analysis.savingRate}%`}
              />
              <SummaryRow label="Tỷ lệ nợ" value={`${analysis.debtRatio}%`} />
              <SummaryRow
                label="Tiến độ mục tiêu"
                value={`${analysis.goalScore}%`}
              />
              <SummaryRow
                label="Danh mục chi lớn nhất"
                value={analysis.topSpending?.name ?? "Chưa có"}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Health Score V2 ──────────────────────────────────────────────── */}
      <section className="grid gap-4 sm:gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-emerald-500 to-teal-400 text-white shadow-lg shadow-emerald-100">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">
                Điểm sức khỏe tài chính
              </h2>
              <p className="text-sm text-slate-500">
                Tổng hợp 10 yếu tố từ dữ liệu hiện có.
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-5">
            <div
              className={`flex size-20 flex-col items-center justify-center rounded-full p-1 shadow-md sm:size-24 sm:shadow-lg ${
                healthV2.grade === "A"
                  ? "bg-linear-to-br from-emerald-400 to-teal-500 shadow-emerald-100"
                  : healthV2.grade === "B"
                    ? "bg-linear-to-br from-blue-400 to-cyan-500 shadow-blue-100"
                    : healthV2.grade === "C"
                      ? "bg-linear-to-br from-amber-400 to-orange-400 shadow-amber-100"
                      : "bg-linear-to-br from-rose-400 to-rose-600 shadow-rose-100"
              }`}
            >
              <div className="flex size-full flex-col items-center justify-center rounded-full bg-white">
                <span className="text-3xl font-black text-slate-900">
                  {healthV2.total}
                </span>
                <span className="text-xs font-bold text-slate-500">
                  {healthV2.grade}
                </span>
              </div>
            </div>
            <div>
              <p className="text-2xl font-black text-slate-900">
                {healthV2.label}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Tổng hợp từ 10 yếu tố tài chính
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {healthV2.factors.map((f) => (
              <div key={f.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">{f.label}</span>
                  <span className="text-slate-500">{f.note}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className={`h-2 rounded-full transition-all ${
                      f.score >= 8
                        ? "bg-linear-to-r from-emerald-500 to-teal-400"
                        : f.score >= 5
                          ? "bg-linear-to-r from-blue-500 to-cyan-400"
                          : f.score >= 3
                            ? "bg-linear-to-r from-amber-400 to-orange-400"
                            : "bg-linear-to-r from-rose-500 to-rose-400"
                    }`}
                    style={{ width: `${f.score * 10}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Risk Score */}
        <div className="rounded-4xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-rose-500 to-orange-400 text-white shadow-lg shadow-rose-100">
              <Zap size={22} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">
                Điểm rủi ro tài chính
              </h2>
              <p className="text-sm text-slate-500">
                5 yếu tố — thấp hơn là tốt hơn.
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-5">
            <div
              className={`flex size-20 flex-col items-center justify-center rounded-full p-1 shadow-md sm:size-24 sm:shadow-lg ${
                riskScore.level === "low"
                  ? "bg-linear-to-br from-emerald-400 to-teal-500 shadow-emerald-100"
                  : riskScore.level === "medium"
                    ? "bg-linear-to-br from-amber-400 to-orange-400 shadow-amber-100"
                    : "bg-linear-to-br from-rose-400 to-rose-600 shadow-rose-100"
              }`}
            >
              <div className="flex size-full flex-col items-center justify-center rounded-full bg-white">
                <span className="text-3xl font-black text-slate-900">
                  {riskScore.total}
                </span>
                <span className="text-xs font-bold text-slate-500">/100</span>
              </div>
            </div>
            <div>
              <p className="text-2xl font-black text-slate-900">
                {riskScore.label}
              </p>
              <p className="mt-1 text-sm text-slate-500">Mức rủi ro tổng thể</p>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {riskScore.factors.map((f) => (
              <div key={f.label} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-700">{f.label}</p>
                  <p className="text-xs text-slate-500">{f.note}</p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    f.riskScore <= 5
                      ? "bg-emerald-50 text-emerald-700"
                      : f.riskScore <= 12
                        ? "bg-amber-50 text-amber-700"
                        : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {f.riskScore}/20
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Emergency Fund Intelligence ───────────────────────────────────── */}
      <section className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-teal-500 to-emerald-400 text-white shadow-lg shadow-teal-100">
            <PiggyBank size={22} />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-900">Quỹ khẩn cấp</h2>
            <p className="text-sm text-slate-500">
              Phân tích mức độ dự phòng tài chính khi gặp rủi ro.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-start">
          {/* Score dial */}
          <div className="flex shrink-0 flex-col items-center gap-2">
            <div
              className={`flex size-20 flex-col items-center justify-center rounded-full p-1 shadow-md sm:size-24 sm:shadow-lg ${
                emergencyFund.status === "excellent"
                  ? "bg-linear-to-br from-emerald-400 to-teal-500 shadow-emerald-100"
                  : emergencyFund.status === "good"
                    ? "bg-linear-to-br from-blue-400 to-cyan-500 shadow-blue-100"
                    : emergencyFund.status === "low"
                      ? "bg-linear-to-br from-amber-400 to-orange-400 shadow-amber-100"
                      : "bg-linear-to-br from-rose-400 to-rose-600 shadow-rose-100"
              }`}
            >
              <div className="flex size-full flex-col items-center justify-center rounded-full bg-white">
                <span className="text-3xl font-black text-slate-900">
                  {emergencyFund.score}
                </span>
                <span className="text-xs font-bold text-slate-500">/100</span>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-black ${
                emergencyFund.status === "excellent"
                  ? "bg-emerald-50 text-emerald-700"
                  : emergencyFund.status === "good"
                    ? "bg-blue-50 text-blue-700"
                    : emergencyFund.status === "low"
                      ? "bg-amber-50 text-amber-700"
                      : "bg-rose-50 text-rose-700"
              }`}
            >
              {emergencyFund.statusLabel}
            </span>
          </div>

          {/* Detail column */}
          <div className="flex-1 space-y-4">
            {/* Coverage progress bar */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600">
                <span>Độ bao phủ</span>
                <span>
                  {emergencyFund.monthsCovered} / {emergencyFund.targetMonths}{" "}
                  tháng
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-100">
                <div
                  className={`h-3 rounded-full transition-all ${
                    emergencyFund.status === "excellent"
                      ? "bg-linear-to-r from-emerald-500 to-teal-400"
                      : emergencyFund.status === "good"
                        ? "bg-linear-to-r from-blue-500 to-cyan-400"
                        : emergencyFund.status === "low"
                          ? "bg-linear-to-r from-amber-400 to-orange-400"
                          : "bg-linear-to-r from-rose-500 to-rose-400"
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      (emergencyFund.monthsCovered /
                        emergencyFund.targetMonths) *
                        100,
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* 3 metric tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-500">Hiện có</p>
                <p className="mt-1 break-words text-[13px] font-black leading-5 text-slate-900 sm:text-sm">
                  {formatVND(emergencyFund.liquidCash)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-500">Mục tiêu (6 tháng)</p>
                <p className="mt-1 break-words text-[13px] font-black leading-5 text-slate-900 sm:text-sm">
                  {formatVND(emergencyFund.targetAmount)}
                </p>
              </div>
              <div
                className={`rounded-2xl p-3 text-center ${
                  emergencyFund.shortfall > 0 ? "bg-rose-50" : "bg-emerald-50"
                }`}
              >
                <p
                  className={`text-xs ${emergencyFund.shortfall > 0 ? "text-rose-500" : "text-emerald-600"}`}
                >
                  {emergencyFund.shortfall > 0 ? "Còn thiếu" : "Vượt mục tiêu"}
                </p>
                <p
                  className={`mt-1 break-words text-[13px] font-black leading-5 sm:text-sm ${emergencyFund.shortfall > 0 ? "text-rose-700" : "text-emerald-700"}`}
                >
                  {formatVND(emergencyFund.shortfall)}
                </p>
              </div>
            </div>

            {/* Recommendation row */}
            {emergencyFund.recommendedMonthlyContribution > 0 && (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-100 bg-amber-50 p-3">
                <CheckCircle2 size={18} className="shrink-0 text-amber-600" />
                <p className="text-xs font-medium text-amber-700">
                  Đóng góp{" "}
                  <span className="font-black">
                    {formatVND(emergencyFund.recommendedMonthlyContribution)}
                    /tháng
                  </span>{" "}
                  trong 12 tháng để đủ quỹ khẩn cấp 6 tháng.
                </p>
              </div>
            )}

            {/* Chi tiêu trung bình */}
            <p className="text-xs text-slate-400">
              Chi tiêu trung bình:{" "}
              <span className="font-bold text-slate-600">
                {formatVND(emergencyFund.monthlyAvgExpense)}/tháng
              </span>{" "}
              (6 tháng gần nhất)
            </p>
          </div>
        </div>
      </section>

      {/* ── Spending Anomalies ────────────────────────────────────────────── */}
      {transactionCoverage.hasForecastHistory && anomalies.length > 0 && (
        <section className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-orange-400 to-rose-500 text-white shadow-lg shadow-orange-100">
              <Activity size={22} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">
                Phát hiện chi tiêu bất thường
              </h2>
              <p className="text-sm text-slate-500">
                Các tháng có mức chi vượt ngưỡng thống kê thông thường (1.5× độ
                lệch chuẩn).
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {anomalies.slice(0, 6).map((a) => (
              <div
                key={`${a.categoryId}-${a.month}`}
                className={`rounded-3xl border p-4 ${
                  a.severity === "high"
                    ? "border-rose-100 bg-rose-50"
                    : "border-orange-100 bg-orange-50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p
                      className={`font-black text-sm ${
                        a.severity === "high"
                          ? "text-rose-700"
                          : "text-orange-700"
                      }`}
                    >
                      <CategoryLabel category={{ name: a.categoryName, type: "expense" }} wrap />
                    </p>
                    <p
                      className={`mt-0.5 text-xs ${
                        a.severity === "high"
                          ? "text-rose-500"
                          : "text-orange-500"
                      }`}
                    >
                      Tháng {a.month}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${
                      a.severity === "high"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-orange-100 text-orange-700"
                    }`}
                  >
                    +{a.deviationPercent}%
                  </span>
                </div>
                <p
                  className={`mt-2 text-xs ${
                    a.severity === "high" ? "text-rose-600" : "text-orange-600"
                  }`}
                >
                  {formatVND(a.amount)} vs trung bình{" "}
                  {formatVND(a.averageAmount)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Monthly Forecast ──────────────────────────────────────────────── */}
      <section data-forecast-section className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-100 sm:size-12">
            <TrendingUp size={22} />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-900">
              Dự báo tháng tới
            </h2>
            <p className="text-sm text-slate-500">
              {transactionCoverage.hasForecastHistory
                ? "Ước lượng theo sáu tháng đã kết thúc; ngoại suy đến tháng tới, không phải lịch thu/chi chắc chắn. Số dư giả định cộng dòng tiền của một tháng dự báo vào số dư hiện tại, không tính các biến động còn lại của tháng này."
                : `Mới có ${transactionCoverage.monthCount}/6 tháng dữ liệu; dự báo chỉ mang tính tham khảo.`}
            </p>
          </div>
        </div>

        {!transactionCoverage.hasForecastHistory && (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Chưa đủ 6 tháng dữ liệu giao dịch đã kết thúc; ẩn số dự báo và điểm tin cậy để tránh hiểu nhầm.
          </div>
        )}

        {transactionCoverage.hasForecastHistory && <>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <ForecastCard
            label="Thu nhập dự kiến"
            value={formatVND(forecast.projectedIncome)}
            confidence={forecast.incomeConfidence}
            positive
          />
          <ForecastCard
            label="Chi tiêu dự kiến"
            value={formatVND(forecast.projectedExpense)}
            confidence={forecast.expenseConfidence}
            positive={false}
          />
          <ForecastCard
            label="Tiết kiệm dự kiến"
            value={formatVND(forecast.projectedSaving)}
            confidence={
              forecast.incomeConfidence === "low" || forecast.expenseConfidence === "low"
                ? "low" : forecast.incomeConfidence === "high" && forecast.expenseConfidence === "high"
                ? "high" : "medium"
            }
            positive={forecast.projectedSaving >= 0}
          />
        </div>

        {/* ── Forecast Confidence Score ── */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-600">
              Độ tin cậy dự báo
            </span>
            <span
              className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                financialForecast.confidenceScore >= 70
                  ? "bg-emerald-100 text-emerald-700"
                  : financialForecast.confidenceScore >= 40
                    ? "bg-amber-100 text-amber-700"
                    : "bg-rose-100 text-rose-700"
              }`}
            >
              {financialForecast.confidenceScore}/100 —{" "}
              {financialForecast.confidenceLabel}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-2.5 rounded-full transition-all ${
                financialForecast.confidenceScore >= 70
                  ? "bg-emerald-500"
                  : financialForecast.confidenceScore >= 40
                    ? "bg-amber-400"
                    : "bg-rose-400"
              }`}
              style={{ width: `${financialForecast.confidenceScore}%` }}
            />
          </div>
          <div className="mt-1.5 flex gap-4 text-xs text-slate-400">
            <span>
              Biến động thu nhập:{" "}
              {Math.round(financialForecast.incomeVolatility * 100)}%
            </span>
            <span>
              Biến động chi tiêu:{" "}
              {Math.round(financialForecast.expenseVolatility * 100)}%
            </span>
          </div>
        </div>

        {/* ── Scenario Comparison Table ── */}
        <div className="mt-6">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-500">
            Ba kịch bản dự báo — Tháng {financialForecast.forecastMonth}
          </h3>
          <div data-mobile-scenario-cards className="grid gap-2.5 sm:hidden">
            {([
              { s: financialForecast.best, label: "Tốt nhất", surface: "border-emerald-100 bg-emerald-50/60" },
              { s: financialForecast.expected, label: "Kỳ vọng", surface: "border-blue-100 bg-blue-50/50" },
              { s: financialForecast.worst, label: "Thận trọng", surface: "border-rose-100 bg-rose-50/50" },
            ] as const).map(({ s, label, surface }) => (
              <div key={s.scenarioKey} className={`rounded-2xl border p-3 ${surface}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-700">{label}</span>
                  <span className={`text-sm font-black ${s.projectedSaving >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                    {s.projectedSaving >= 0 ? "+" : ""}{formatVND(s.projectedSaving)}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>Thu nhập</span><strong className="text-right text-slate-700">{formatVND(s.projectedIncome)}</strong>
                  <span>Chi tiêu</span><strong className="text-right text-slate-700">{formatVND(s.projectedExpense)}</strong>
                  <span>Số dư giả định</span><strong className="text-right text-slate-700">{formatVND(s.endOfMonthBalance)}</strong>
                  <span>Thu trừ chi / tài sản ròng</span><strong className="text-right text-slate-700">{s.netWorthGrowthPercent !== null ? `${s.netWorthGrowthPercent >= 0 ? "+" : ""}${s.netWorthGrowthPercent}%` : "—"}</strong>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Kịch bản</th>
                  <th className="px-4 py-3 text-right">Thu nhập</th>
                  <th className="px-4 py-3 text-right">Chi tiêu</th>
                  <th className="px-4 py-3 text-right">Tiết kiệm</th>
                  <th className="px-4 py-3 text-right">Số dư giả định</th>
                  <th className="px-4 py-3 text-right">Thu trừ chi / tài sản ròng</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    {
                      s: financialForecast.best,
                      bg: "bg-emerald-50",
                      badge: "bg-emerald-100 text-emerald-700",
                      icon: <TrendingUp size={12} className="inline" />,
                    },
                    {
                      s: financialForecast.expected,
                      bg: "bg-white",
                      badge: "bg-blue-100 text-blue-700",
                      icon: null,
                    },
                    {
                      s: financialForecast.worst,
                      bg: "bg-rose-50",
                      badge: "bg-rose-100 text-rose-700",
                      icon: <TrendingDown size={12} className="inline" />,
                    },
                  ] as const
                ).map(({ s, bg, badge, icon }) => (
                  <tr key={s.scenarioKey} className={bg}>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold ${
                          badge
                        }`}
                      >
                        {icon}
                        {s.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-700">
                      {formatVND(s.projectedIncome)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-700">
                      {formatVND(s.projectedExpense)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-bold ${
                        s.projectedSaving >= 0
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {s.projectedSaving >= 0 ? "+" : ""}
                      {formatVND(s.projectedSaving)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">
                      {formatVND(s.endOfMonthBalance)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right text-xs font-bold ${
                        s.netWorthGrowthPercent !== null &&
                        s.netWorthGrowthPercent >= 0
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {s.netWorthGrowthPercent !== null
                        ? `${s.netWorthGrowthPercent >= 0 ? "+" : ""}${s.netWorthGrowthPercent}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Số dư hiện tại (tiền mặt / ngân hàng / ví):{" "}
            {formatVND(financialForecast.currentLiquidBalance)} — Tài sản ròng:{" "}
            {formatVND(financialForecast.currentNetWorth)}
          </p>
        </div>
        </>}
      </section>

      {/* ── Goal Predictions ──────────────────────────────────────────────── */}
      {goalPredictions.length > 0 && (
        <section className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-violet-500 to-indigo-500 text-white shadow-lg shadow-violet-100">
              <Target size={22} />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">
                Dự đoán đạt mục tiêu
              </h2>
              <p className="text-sm text-slate-500">
                Ước tính dựa trên tốc độ tiết kiệm hiện tại.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {goalPredictions.map((p) => (
              <div
                key={p.goalId}
                className="rounded-3xl border border-slate-100 bg-slate-50 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-black text-slate-900">{p.goalName}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatVND(p.currentAmount)} / {formatVND(p.targetAmount)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-black ${
                      p.status === "completed"
                        ? "bg-emerald-50 text-emerald-700"
                        : p.status === "on-track"
                          ? "bg-blue-50 text-blue-700"
                          : p.status === "at-risk"
                            ? "bg-orange-50 text-orange-700"
                            : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {p.status === "completed"
                      ? "Đã hoàn thành"
                      : p.status === "on-track"
                        ? `~${p.estimatedMonthsLeft} tháng`
                        : p.status === "at-risk"
                          ? `~${p.estimatedMonthsLeft} tháng (chậm)`
                          : "Chưa đủ dữ liệu"}
                  </span>
                </div>

                <div className="mt-3 h-2 rounded-full bg-slate-200">
                  <div
                    className={`h-2 rounded-full transition-all ${
                      p.status === "completed"
                        ? "bg-linear-to-r from-emerald-500 to-teal-400"
                        : p.status === "on-track"
                          ? "bg-linear-to-r from-blue-500 to-cyan-400"
                          : "bg-linear-to-r from-orange-400 to-amber-400"
                    }`}
                    style={{ width: `${p.progressPercent}%` }}
                  />
                </div>

                {p.projectedCompletionMonth && p.status !== "completed" && (
                  <p className="mt-2 text-xs text-slate-400">
                    Dự kiến hoàn thành: {p.projectedCompletionMonth} · Đóng góp{" "}
                    {formatVND(p.monthlyContribution)}/tháng
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Smart Budget AI ───────────────────────────────────────────────── */}
      <section data-budget-section className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="mb-4 flex items-center gap-3 sm:mb-6">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-violet-500 to-purple-600 text-white shadow-lg shadow-violet-100">
            <BarChart2 size={22} />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-900">
              Phân tích ngân sách thông minh
            </h2>
            <p className="text-sm text-slate-500">
              Tháng {smartBudget.currentMonth} — Tuân thủ ngân sách:{" "}
              <span
                className={
                  smartBudget.adherenceScore >= 80
                    ? "font-bold text-emerald-600"
                    : smartBudget.adherenceScore >= 60
                      ? "font-bold text-amber-600"
                      : "font-bold text-rose-600"
                }
              >
                {smartBudget.adherenceScore}%
              </span>
            </p>
          </div>
        </div>

        {/* ── Budget Violations ── */}
        {smartBudget.violations.length > 0 && (
          <div className="mb-6">
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-500">
              Vượt ngân sách tháng này ({smartBudget.violations.length})
            </h3>
            <div className="space-y-2">
              {smartBudget.violations.map((v) => (
                <div
                  key={v.categoryId}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-rose-100 bg-rose-50 p-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="font-semibold text-slate-800">
                      <CategoryLabel category={{ name: v.categoryName, type: "expense" }} wrap />
                    </span>
                    <span className="ml-2 text-xs text-slate-500">
                      Ngân sách: {formatVND(v.budgetLimit)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-slate-700">
                      Thực tế: {formatVND(v.actualSpend)}
                    </span>
                    <span className="rounded-lg bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                      +{v.overagePercent}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Category Analysis Table ── */}
        <div className="mb-6">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-500">
            Chi tiết danh mục
          </h3>
          <div data-mobile-budget-cards className="grid gap-2.5 sm:hidden">
            {smartBudget.categoryAnalysis
              .filter((c) => c.actualSpend > 0 || c.budgetLimit > 0)
              .sort((a, b) => b.actualSpend - a.actualSpend)
              .slice(0, 8)
              .map((c) => (
                <div key={c.categoryId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-sm font-black text-slate-800"><CategoryLabel category={{ name: c.categoryName, type: "expense" }} wrap /></p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${c.status === "over" ? "bg-rose-100 text-rose-700" : c.status === "at-limit" ? "bg-orange-100 text-orange-700" : c.status === "near" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>
                      {c.status === "over" ? "Vượt" : c.status === "at-limit" ? "Đạt giới hạn" : c.status === "near" ? "Gần giới hạn" : c.status === "on-track" ? "Tốt" : "Theo dõi"}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div><span className="text-slate-400">Ngân sách</span><p className="font-bold text-slate-700">{c.budgetLimit > 0 ? formatVND(c.budgetLimit) : "—"}</p></div>
                    <div className="text-right"><span className="text-slate-400">Thực tế</span><p className="font-black text-slate-800">{formatVND(c.actualSpend)}</p></div>
                  </div>
                  {c.budgetLimit > 0 && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div className={`h-full rounded-full ${c.status === "over" ? "bg-rose-500" : c.status === "at-limit" ? "bg-orange-500" : c.status === "near" ? "bg-amber-400" : "bg-blue-500"}`} style={{ width: `${Math.min(100, c.usagePercent)}%` }} />
                    </div>
                  )}
                </div>
              ))}
          </div>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Danh mục</th>
                  <th className="px-4 py-3 text-right">Ngân sách</th>
                  <th className="px-4 py-3 text-right">Thực tế</th>
                  <th className="px-4 py-3 text-center">Sử dụng</th>
                  <th className="px-4 py-3 text-center">Xu hướng</th>
                  <th className="px-4 py-3 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {smartBudget.categoryAnalysis
                  .filter((c) => c.actualSpend > 0 || c.budgetLimit > 0)
                  .sort((a, b) => b.actualSpend - a.actualSpend)
                  .slice(0, 8)
                  .map((c, i) => (
                    <tr
                      key={c.categoryId}
                      className={i % 2 === 0 ? "bg-white" : "bg-slate-50/60"}
                    >
                      <td className="px-4 py-3 font-medium text-slate-800">
                        <CategoryLabel category={{ name: c.categoryName, type: "expense" }} wrap />
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">
                        {c.budgetLimit > 0 ? formatVND(c.budgetLimit) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-800">
                        {formatVND(c.actualSpend)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {c.budgetLimit > 0 ? (
                          <div className="flex items-center gap-1">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-1.5 rounded-full ${
                                  c.status === "over"
                                    ? "bg-rose-500"
                                    : c.status === "at-limit"
                                      ? "bg-orange-500"
                                      : c.status === "near"
                                        ? "bg-amber-400"
                                        : "bg-emerald-500"
                                }`}
                                style={{
                                  width: `${Math.min(100, c.usagePercent)}%`,
                                }}
                              />
                            </div>
                            <span className="text-xs text-slate-500">
                              {c.usagePercent}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Chưa đặt
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {c.trend === "increasing" ? (
                          <span className="inline-flex items-center gap-0.5 rounded-lg bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-600">
                            <TrendingUp size={11} /> Tăng
                          </span>
                        ) : c.trend === "decreasing" ? (
                          <span className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-600">
                            <TrendingDown size={11} /> Giảm
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">
                            Ổn định
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {c.status === "over" ? (
                          <span className="rounded-lg bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">
                            Vượt
                          </span>
                        ) : c.status === "at-limit" ? (
                          <span className="rounded-lg bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">
                            Đạt giới hạn
                          </span>
                        ) : c.status === "near" ? (
                          <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-700">
                            Gần giới hạn
                          </span>
                        ) : c.status === "on-track" ? (
                          <span className="rounded-lg bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
                            Tốt
                          </span>
                        ) : c.status === "no-budget" ? (
                          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">
                            Chưa ngân sách
                          </span>
                        ) : (
                          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs text-slate-400">
                            Không chi
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Recommended Budgets ── */}
        {smartBudget.recommendedBudgets.length > 0 && (
          <div>
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-500">
              Đề xuất ngân sách
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {smartBudget.recommendedBudgets.map((rec) => (
                <div
                  key={rec.categoryId}
                  className="rounded-2xl border border-violet-100 bg-violet-50 p-4"
                >
                  <div className="mb-1 flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      <CategoryLabel category={{ name: rec.categoryName, type: "expense" }} wrap />
                    </span>
                    <span className="whitespace-nowrap rounded-lg bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-700">
                      {formatVND(rec.recommended)}
                    </span>
                  </div>
                  {rec.currentLimit > 0 && (
                    <p className="mb-1 text-xs text-slate-400">
                      Hiện tại: {formatVND(rec.currentLimit)}
                    </p>
                  )}
                  <p className="text-xs text-slate-600">{rec.reasoning}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ── FIRE Calculator ───────────────────────────────────────────────── */}
      <section data-fire-section className="rounded-[1.75rem] border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 sm:size-12">
            <Flame size={22} />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-900">
              Lộ trình FIRE
            </h2>
            <p className="text-sm text-slate-500">
              Financial Independence, Retire Early — SWR{" "}
              {(fire.safeWithdrawalRate * 100).toFixed(0)}%, lợi suất{" "}
              {(fire.annualReturn * 100).toFixed(0)}%/năm.
            </p>
          </div>
        </div>

        {/* Score + Status */}
        <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-start">
          <div className="flex shrink-0 flex-col items-center gap-2">
            <div
              className={`flex size-20 flex-col items-center justify-center rounded-full p-1 shadow-md sm:size-24 sm:shadow-lg ${
                fire.status === "achieved"
                  ? "bg-linear-to-br from-emerald-400 to-teal-500 shadow-emerald-100"
                  : fire.status === "close"
                    ? "bg-linear-to-br from-blue-400 to-cyan-500 shadow-blue-100"
                    : fire.status === "near"
                      ? "bg-linear-to-br from-violet-400 to-indigo-500 shadow-violet-100"
                      : fire.status === "mid"
                        ? "bg-linear-to-br from-amber-400 to-orange-400 shadow-amber-100"
                        : "bg-linear-to-br from-rose-400 to-rose-600 shadow-rose-100"
              }`}
            >
              <div className="flex size-full flex-col items-center justify-center rounded-full bg-white">
                <span className="text-2xl font-black text-slate-900">
                  {fire.score}%
                </span>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-black ${
                fire.status === "achieved"
                  ? "bg-emerald-50 text-emerald-700"
                  : fire.status === "close"
                    ? "bg-blue-50 text-blue-700"
                    : fire.status === "near"
                      ? "bg-violet-50 text-violet-700"
                      : fire.status === "mid"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-rose-50 text-rose-700"
              }`}
            >
              {fire.statusLabel}
            </span>
          </div>

          {/* Key metrics */}
          <div className="flex-1 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-500">Tài sản ròng</p>
                <p className="mt-1 text-sm font-black text-slate-900">
                  {formatVND(fire.netWorth)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-500">Mục tiêu FIRE</p>
                <p className="mt-1 text-sm font-black text-slate-900">
                  {formatVND(fire.fireTarget)}
                </p>
              </div>
              <div
                className={`rounded-2xl p-3 text-center ${
                  fire.gap > 0 ? "bg-rose-50" : "bg-emerald-50"
                }`}
              >
                <p
                  className={`text-xs ${fire.gap > 0 ? "text-rose-500" : "text-emerald-600"}`}
                >
                  {fire.gap > 0 ? "Còn thiếu" : "Đạt mục tiêu"}
                </p>
                <p
                  className={`mt-1 text-sm font-black ${fire.gap > 0 ? "text-rose-700" : "text-emerald-700"}`}
                >
                  {formatVND(fire.gap)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-3 text-center">
                <p className="text-xs text-slate-500">Thời gian</p>
                <p className="mt-1 text-sm font-black text-slate-900">
                  {fire.estimatedYearsToFire !== null
                    ? `${fire.estimatedYearsToFire} năm`
                    : "—"}
                </p>
              </div>
            </div>

            {/* FIRE progress bar */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600">
                <span>Tiến độ đến FIRE</span>
                <span>{fire.progressPercent}%</span>
              </div>
              <div className="h-3 rounded-full bg-slate-100">
                <div
                  className={`h-3 rounded-full transition-all ${
                    fire.status === "achieved"
                      ? "bg-linear-to-r from-emerald-500 to-teal-400"
                      : fire.status === "close"
                        ? "bg-linear-to-r from-blue-500 to-cyan-400"
                        : fire.status === "near"
                          ? "bg-linear-to-r from-violet-500 to-indigo-400"
                          : fire.status === "mid"
                            ? "bg-linear-to-r from-amber-400 to-orange-400"
                            : "bg-linear-to-r from-rose-500 to-rose-400"
                  }`}
                  style={{ width: `${fire.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Milestone timeline */}
        <div className="mt-6">
          <p className="mb-3 text-sm font-bold text-slate-600">
            Các cột mốc trên hành trình FIRE
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {fire.milestones.map((m) => (
              <div
                key={m.targetPercent}
                className={`rounded-3xl border p-4 text-center transition-all ${
                  m.achieved
                    ? "border-emerald-100 bg-emerald-50"
                    : "border-slate-100 bg-slate-50"
                }`}
              >
                <p
                  className={`text-lg font-black ${
                    m.achieved ? "text-emerald-700" : "text-slate-700"
                  }`}
                >
                  {m.label}
                </p>
                <p
                  className={`mt-1 text-xs font-bold ${
                    m.achieved ? "text-emerald-600" : "text-slate-500"
                  }`}
                >
                  {m.achieved
                    ? "Đã đạt ✓"
                    : m.yearsFromNow !== null
                      ? `~${m.yearsFromNow} năm`
                      : "Chưa xác định"}
                </p>
                <p className="mt-2 text-xs text-slate-400">
                  {formatVND(m.projectedNetWorth)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Monthly contribution info */}
        {fire.monthlyContribution > 0 && (
          <div className="mt-4 flex items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-3">
            <TrendingUp size={18} className="shrink-0 text-blue-600" />
            <p className="text-xs font-medium text-blue-700">
              Đầu tư{" "}
              <span className="font-black">
                {formatVND(fire.monthlyContribution)}/tháng
              </span>{" "}
              (tiết kiệm hiện tại) với lợi suất{" "}
              {(fire.annualReturn * 100).toFixed(0)}%/năm.
            </p>
          </div>
        )}
      </section>
      </>}
    </div>
  );
}

function MetricCard({
  title,
  value,
  tone,
}: {
  title: string;
  value: string;
  tone: "good" | "danger" | "info";
}) {
  const color =
    tone === "good"
      ? "text-emerald-600"
      : tone === "danger"
        ? "text-rose-500"
        : "text-blue-600";

  return (
    <div className="min-w-[10.25rem] snap-start rounded-2xl border border-blue-100 bg-white p-4 shadow-sm md:min-w-0 md:rounded-[1.7rem] md:border-slate-200 md:p-5">
      <p className="text-sm font-bold text-slate-500">{title}</p>
      <p className={`mt-2 whitespace-nowrap text-[clamp(1rem,4.2vw,1.35rem)] font-black tracking-tight md:mt-3 md:text-2xl ${color}`}>{value}</p>
    </div>
  );
}

function InsightCard({ insight }: { insight: Insight }) {
  const className =
    insight.tone === "good"
      ? "border-emerald-100 bg-emerald-50 text-emerald-700"
      : insight.tone === "danger"
        ? "border-rose-100 bg-rose-50 text-rose-700"
        : insight.tone === "warning"
          ? "border-orange-100 bg-orange-50 text-orange-700"
          : "border-blue-100 bg-blue-50 text-blue-700";

  return (
    <div className={`rounded-2xl border p-4 sm:rounded-3xl sm:p-5 ${className}`}>
      <div className="flex gap-3 sm:gap-4">
        <div className="mt-0.5">{insight.icon}</div>

        <div>
          <h3 className="font-black">{insight.title}</h3>
          <p className="mt-1.5 text-sm leading-5 opacity-85 sm:mt-2 sm:leading-6">{insight.text}</p>
        </div>
      </div>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-white/80 px-4 py-3">
      <span className="text-sm text-slate-500">{label}</span>
      <span className="font-black text-slate-900">{value}</span>
    </div>
  );
}

function ForecastCard({
  label,
  value,
  confidence,
  positive,
}: {
  label: string;
  value: string;
  confidence: "low" | "medium" | "high";
  positive: boolean;
}) {
  const confLabel =
    confidence === "high"
      ? "Độ tin cậy cao"
      : confidence === "medium"
        ? "Độ tin cậy trung bình"
        : "Độ tin cậy thấp";
  const confClass =
    confidence === "high"
      ? "bg-emerald-50 text-emerald-700"
      : confidence === "medium"
        ? "bg-amber-50 text-amber-700"
        : "bg-slate-100 text-slate-500";
  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3.5 sm:rounded-3xl sm:p-4">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p
        className={`mt-2 break-words text-lg font-black leading-6 sm:text-2xl ${positive ? "text-emerald-600" : "text-rose-500"}`}
      >
        {value}
      </p>
      <span
        className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-bold ${confClass}`}
      >
        {confLabel}
      </span>
    </div>
  );
}
