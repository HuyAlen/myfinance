"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/src/lib/supabase";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Brain,
  BriefcaseBusiness,
  CalendarDays,
  ChevronDown,
  Download,
  FileText,
  Landmark,
  PieChart as PieChartIcon,
  ShieldCheck,
  Sparkles,
  Target,
  WalletCards,
  TrendingDown,
  TrendingUp,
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
  Transaction,
  Wallet,
  SavingAccount,
} from "@/src/types/finance";
import {
  getBudgets,
  getCategories,
  getDebts,
  getForexAccounts,
  getForexCashTransactions,
  getGoals,
  getInvestments,
  getTransactions,
  getWallets,
  initFinanceDemoData,
} from "@/src/services/finance/financeStorage";
import {
  calculateBalanceSheetSnapshot,
  calculateFinanceFlowSnapshot,
  calculateGoalFundingSnapshot,
  filterByDateRange,
  formatVND,
  getGoalScore,
  getRealExpenseTransactions,
  getTotalExpense,
  getTotalIncome,
  type SavingAllocationMovement,
} from "@/src/services/finance/financeCalculations";
import { computeHealthScoreV2 } from "@/src/services/finance/analytics/healthScore";
import { computeRiskScore } from "@/src/services/finance/analytics/riskAnalytics";
import { computeFinancialForecast } from "@/src/services/finance/analytics/forecastEngine";
import { computeSmartBudget } from "@/src/services/finance/analytics/smartBudget";

// ─── Constants ────────────────────────────────────────────────────────────────
const COLORS = [
  "#2563eb",
  "#10b981",
  "#f43f5e",
  "#f97316",
  "#6366f1",
  "#14b8a6",
  "#94a3b8",
];

const INV_TYPE_COLORS: Record<string, string> = {
  stock: "#2563eb",
  crypto: "#f97316",
  fund: "#10b981",
  gold: "#f59e0b",
  other: "#94a3b8",
};
const INV_TYPE_LABEL: Record<string, string> = {
  stock: "Cổ phiếu",
  crypto: "Crypto",
  fund: "Quỹ đầu tư",
  gold: "Vàng",
  other: "Khác",
};

// A single finance mutation can emit several postgres_changes events (for
// example saving/forex movement + balance updates). Reports reloads a broad
// cross-domain snapshot, so fold those bursts into one refresh instead of
// racing multiple full Promise.all cycles against each other.
const REPORTS_REALTIME_REFRESH_DEBOUNCE_MS = 120;

type SavingRow = {
  id: string;
  name: string;
  type?: SavingAccount["type"] | string | null;
  balance?: number | string | null;
  principal?: number | string | null;
  principal_amount?: number | string | null;
  initial_amount?: number | string | null;
  opening_amount?: number | string | null;
  deposit_amount?: number | string | null;
  interest_rate?: number | string | null;
  maturity_date?: string | null;
  notes?: string | null;
  created_at?: string | null;
};

type SavingTransactionRow = {
  type: string;
  amount: number | string | null;
  wallet_id: string | null;
  transaction_date: string | null;
  created_at?: string | null;
};

function mapSavingAllocationMovement(
  row: SavingTransactionRow,
): SavingAllocationMovement {
  return {
    type: row.type,
    amount: toNumber(row.amount),
    walletId: row.wallet_id,
    date: row.transaction_date ?? row.created_at ?? "",
  };
}

type ReportSaving = SavingAccount & {
  principal?: number;
  initialAmount?: number;
  createdAt?: string;
};

function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function getSavingPrincipal(row: SavingRow | ReportSaving): number {
  const source = row as SavingRow & ReportSaving;
  return toNumber(
    source.principal ??
      source.principal_amount ??
      source.initialAmount ??
      source.initial_amount ??
      source.opening_amount ??
      source.deposit_amount ??
      source.balance,
  );
}

function mapSavingRow(row: SavingRow): ReportSaving {
  const principal = getSavingPrincipal(row);
  return {
    id: row.id,
    name: row.name,
    type: (row.type ?? "saving") as SavingAccount["type"],
    balance: toNumber(row.balance),
    principal,
    initialAmount: principal,
    interestRate:
      row.interest_rate === null || row.interest_rate === undefined
        ? undefined
        : toNumber(row.interest_rate),
    maturityDate: row.maturity_date ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: row.created_at ?? undefined,
  };
}

function formatCompactVND(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    return sign + (abs / 1_000_000_000).toFixed(1).replace(".0", "") + "B đ";
  }
  if (abs >= 1_000_000) {
    return sign + (abs / 1_000_000).toFixed(1).replace(".0", "") + "M đ";
  }
  if (abs >= 1_000) {
    return sign + Math.round(abs / 1_000) + "K đ";
  }
  return formatVND(value);
}

function formatMillionTooltip(value: unknown): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0 đ";
  return formatVND(Math.round(n * 1_000_000));
}

// ─── Period helpers (preserved) ───────────────────────────────────────────────
type PeriodMode = "month" | "quarter" | "year" | "custom";
type ReportTab =
  | "overview"
  | "income"
  | "expense"
  | "cashflow"
  | "investment"
  | "goals"
  | "ai";

function filterByPeriod(
  txns: Transaction[],
  mode: PeriodMode,
  year: string,
  month: string,
  quarter: string,
  customStart: string,
  customEnd: string,
): Transaction[] {
  switch (mode) {
    case "month":
      return txns.filter((t) => t.date.startsWith(year + "-" + month));
    case "quarter": {
      const q = Number(quarter);
      const months = [
        String((q - 1) * 3 + 1).padStart(2, "0"),
        String((q - 1) * 3 + 2).padStart(2, "0"),
        String((q - 1) * 3 + 3).padStart(2, "0"),
      ];
      return txns.filter((t) =>
        months.some((m) => t.date.startsWith(year + "-" + m)),
      );
    }
    case "year":
      return txns.filter((t) => t.date.startsWith(year));
    case "custom":
      if (!isValidCustomRange(customStart, customEnd)) return [];
      return txns.filter((t) => t.date >= customStart && t.date <= customEnd);
  }
}

function isValidCustomRange(customStart: string, customEnd: string) {
  return Boolean(customStart && customEnd && customStart <= customEnd);
}

function getPeriodMonthKeys(
  mode: PeriodMode,
  year: string,
  month: string,
  quarter: string,
  customStart: string,
  customEnd: string,
): string[] {
  if (mode === "month") return [year + "-" + month];
  if (mode === "quarter") {
    const q = Number(quarter);
    return [0, 1, 2].map((offset) =>
      year +
      "-" +
      String((q - 1) * 3 + 1 + offset).padStart(2, "0"),
    );
  }
  if (mode === "year") {
    return Array.from({ length: 12 }, (_, index) =>
      year + "-" + String(index + 1).padStart(2, "0"),
    );
  }
  if (!isValidCustomRange(customStart, customEnd)) return [];

  const keys: string[] = [];
  let cursorYear = Number(customStart.slice(0, 4));
  let cursorMonth = Number(customStart.slice(5, 7));
  const endYear = Number(customEnd.slice(0, 4));
  const endMonth = Number(customEnd.slice(5, 7));
  while (
    cursorYear < endYear ||
    (cursorYear === endYear && cursorMonth <= endMonth)
  ) {
    keys.push(
      String(cursorYear) + "-" + String(cursorMonth).padStart(2, "0"),
    );
    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
  }
  return keys;
}

function shiftIsoDateByYears(dateValue: string, years: number) {
  const year = Number(dateValue.slice(0, 4)) + years;
  const month = Number(dateValue.slice(5, 7));
  const day = Number(dateValue.slice(8, 10));
  const lastDay = new Date(year, month, 0).getDate();
  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(Math.min(day, lastDay)).padStart(2, "0"),
  ].join("-");
}

function getComparisonAnchor(
  mode: PeriodMode,
  year: string,
  month: string,
  quarter: string,
  customEnd: string,
) {
  if (mode === "month") {
    return { year: Number(year), month: Number(month) };
  }
  if (mode === "quarter") {
    return { year: Number(year), month: Number(quarter) * 3 };
  }
  if (mode === "year") {
    return { year: Number(year), month: 12 };
  }
  return {
    year: Number(customEnd.slice(0, 4)),
    month: Number(customEnd.slice(5, 7)),
  };
}

function getReportFileToken(
  mode: PeriodMode,
  year: string,
  month: string,
  quarter: string,
  customStart: string,
  customEnd: string,
) {
  if (mode === "month") return year + "-" + month;
  if (mode === "quarter") return year + "-Q" + quarter;
  if (mode === "year") return year;
  return customStart + "_to_" + customEnd;
}

function escapeCsvCell(value: string | number) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

function getCategoryOfTransaction(
  transaction: Transaction,
  categories: Category[],
): Category | undefined {
  return categories.find((category) => category.id === transaction.categoryId);
}

// FINANCE-FLOW-SSOT-1: flow classification lives in financeCalculations.ts.
// Reports may aggregate the canonical real-expense collection for charts, but
// it must not reconstruct saving/investment allocation semantics locally.
function sumTransactions(transactions: Transaction[]): number {
  return transactions.reduce((sum, transaction) => sum + transaction.amount, 0);
}

function getRealExpenseTotal(
  transactions: Transaction[],
  categories: Category[],
): number {
  return getTotalExpense(transactions, categories);
}

function getRealSpendingByCategory(
  transactions: Transaction[],
  categories: Category[],
) {
  const realExpenses = getRealExpenseTransactions(transactions, categories);
  const total = sumTransactions(realExpenses);
  const map = new Map<string, number>();

  for (const transaction of realExpenses) {
    const category = getCategoryOfTransaction(transaction, categories);
    const name = category?.name ?? "Khác";
    map.set(name, (map.get(name) ?? 0) + transaction.amount);
  }

  return Array.from(map.entries())
    .map(([name, value]) => ({
      name,
      value,
      percent: total > 0 ? Math.round((value / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.value - a.value);
}

function buildMonthlyReportRow(
  monthKey: string,
  transactions: Transaction[],
  categories: Category[],
  savingMovements: SavingAllocationMovement[],
  forexCashTransactions: ForexCashTransaction[],
) {
  const rowYear = monthKey.slice(0, 4);
  const rowMonth = monthKey.slice(5, 7);
  const monthStart = monthKey + "-01";
  const monthEnd = monthKey + "-31";
  const flow = calculateFinanceFlowSnapshot({
    transactions,
    categories,
    savingMovements,
    forexCashTransactions,
    dateRange: { startDate: monthStart, endDate: monthEnd },
  });

  return {
    key: monthKey,
    month: "T" + Number(rowMonth),
    periodLabel: "T" + Number(rowMonth) + "/" + rowYear,
    // Existing financial semantics, retained for Income/Expense reports.
    thu: flow.income / 1e6,
    chi: flow.realExpense / 1e6,
    tietKiem: flow.savingAllocation / 1e6,
    dauTu: flow.investmentAllocation / 1e6,
    tichLuy: flow.futureAllocation / 1e6,
    dongTienRong: flow.netCashFlow / 1e6,
    income: flow.income,
    expense: flow.realExpense,
    savingAllocation: flow.savingAllocation,
    investmentAllocation: flow.investmentAllocation,
    futureAllocation: flow.futureAllocation,
    cashFlow: flow.netCashFlow,
    // DASHBOARD-CASHFLOW-SEMANTICS-2 primary operating semantics.
    operatingCashIn: flow.operatingCashIn / 1e6,
    operatingCashOut: flow.operatingCashOut / 1e6,
    operatingNetCashFlow: flow.operatingNetCashFlow / 1e6,
    operatingCashInRaw: flow.operatingCashIn,
    operatingCashOutRaw: flow.operatingCashOut,
    operatingNetCashFlowRaw: flow.operatingNetCashFlow,
    capitalMovementIn: flow.capitalMovementIn / 1e6,
    capitalMovementOut: flow.capitalMovementOut / 1e6,
    netCapitalMovement: flow.netCapitalMovement / 1e6,
    capitalMovementInRaw: flow.capitalMovementIn,
    capitalMovementOutRaw: flow.capitalMovementOut,
    netCapitalMovementRaw: flow.netCapitalMovement,
    // CASH-MOVEMENT-SSOT-1 liquidity semantics retained for reconciliation.
    cashIn: flow.cashIn / 1e6,
    cashOut: flow.cashOut / 1e6,
    netCashMovement: flow.netCashMovement / 1e6,
    cashInRaw: flow.cashIn,
    cashOutRaw: flow.cashOut,
    netCashMovementRaw: flow.netCashMovement,
  };
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function ReportsPage() {
  // FINANCE-DATA-1B: every KPI/chart on this page (net worth, income,
  // expense, allocation pies, ...) is derived from the ten arrays below,
  // all starting at []/0-equivalent — indistinguishable from "genuinely
  // no data yet" if the very first load actually FAILED (these readers
  // now reject instead of silently resolving []). Rather than gate every
  // individual chart/number, the whole report body renders only after
  // the first load has succeeded; until then, one page-level
  // loading/error placeholder takes its place — see the early return
  // right before "─── RENDER ───" below.
  const [isLoadingReports, setIsLoadingReports] = useState(true);
  const [reportsLoadError, setReportsLoadError] = useState<string | null>(
    null,
  );
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [savings, setSavings] = useState<ReportSaving[]>([]);
  const [savingMovements, setSavingMovements] = useState<
    SavingAllocationMovement[]
  >([]);
  const [forexAccounts, setForexAccounts] = useState<ForexAccount[]>([]);
  const [forexCashTransactions, setForexCashTransactions] = useState<
    ForexCashTransaction[]
  >([]);

  // MYFINANCE-CROSSPAGE-1: Reports no longer owns a second period engine.
  // Its controls are another UI surface for the same DateFilterProvider state
  // used by Header, Dashboard, Transactions and Budgets.
  const {
    filterMode: periodMode,
    setFilterMode: setPeriodMode,
    selectedMonth,
    selectedQuarter,
    selectedYear,
    customStart,
    customEnd,
    setSelectedMonth,
    setSelectedQuarter,
    setSelectedYearFilter,
    setCustomRange,
    filterLabel: canonicalPeriodLabel,
    dateRange,
  } = useDateFilter();
  const year = String(selectedYear);
  const month = selectedMonth.slice(5, 7);
  const quarter = selectedQuarter.split("-Q")[1] ?? "1";

  function setYear(nextYear: string) {
    if (periodMode === "month") {
      setSelectedMonth(`${nextYear}-${month}`);
      return;
    }
    if (periodMode === "quarter") {
      setSelectedQuarter(`${nextYear}-Q${quarter}`);
      return;
    }
    setSelectedYearFilter(Number(nextYear));
  }

  function setMonth(nextMonth: string) {
    setSelectedMonth(`${year}-${nextMonth}`);
  }

  function setQuarter(nextQuarter: string) {
    setSelectedQuarter(`${year}-Q${nextQuarter}`);
  }

  function setCustomStart(nextStart: string) {
    if (!nextStart) return;
    setCustomRange(nextStart, nextStart > customEnd ? nextStart : customEnd);
  }

  function setCustomEnd(nextEnd: string) {
    if (!nextEnd) return;
    setCustomRange(nextEnd < customStart ? nextEnd : customStart, nextEnd);
  }

  // UI state
  const [stmtTab, setStmtTab] = useState<"income" | "cashflow" | "networth">(
    "cashflow",
  );
  const [reportTab, setReportTab] = useState<ReportTab>("overview");

  const load = useCallback(
    async function load() {
      // FINANCE-DATA-1: these readers now reject on a genuine query failure
      // instead of silently resolving to [] — caught here so a failure never
      // becomes an unhandled rejection. Leaves the report page at its default
      // (empty) state rather than crashing; a page refresh retries.
      try {
        const [
          w,
          inv,
          cat,
          txn,
          dbt,
          gls,
          bdg,
          fxAcc,
          fxTxn,
          savingResult,
          savingMovementResult,
        ] = await Promise.all([
          getWallets(),
          getInvestments(),
          getCategories(),
          getTransactions(),
          getDebts(),
          getGoals(),
          getBudgets(),
          getForexAccounts(),
          getForexCashTransactions(),
          supabase
            ? supabase
                .from("savings")
                .select("*")
                .order("created_at", { ascending: false })
            : Promise.resolve({ data: [], error: null }),
          supabase
            ? supabase
                .from("saving_transactions")
                .select("type, amount, wallet_id, transaction_date, created_at")
            : Promise.resolve({ data: [], error: null }),
        ]);

        // FINANCE-DATA-1C: this raw "savings" read is a mandatory
        // dependency of this load cycle too — savings-derived report
        // sections treat `savings` as validated data, so a failed read
        // here must not be treated as a successful load (which previously
        // left `savings` at its stale/initial [] while clearing
        // reportsLoadError to null).
        if (savingResult.error) {
          throw savingResult.error;
        }
        if (savingMovementResult.error) {
          throw savingMovementResult.error;
        }

        setWallets(w);
        setInvestments(inv);
        setCategories(cat);
        setTransactions(txn);
        setDebts(dbt);
        setGoals(gls);
        setBudgets(bdg);
        setForexAccounts(fxAcc);
        setForexCashTransactions(fxTxn);
        setSavings(
          ((savingResult.data ?? []) as SavingRow[]).map(mapSavingRow),
        );
        setSavingMovements(
          ((savingMovementResult.data ?? []) as SavingTransactionRow[]).map(
            mapSavingAllocationMovement,
          ),
        );
        setReportsLoadError(null);
      } catch (error) {
        console.error("[ReportsPage] load failed:", error);
        setReportsLoadError(
          "Không thể tải dữ liệu báo cáo. Vui lòng tải lại trang.",
        );
      } finally {
        setIsLoadingReports(false);
      }
    },
    [],
  );

  const isReportsReloadingRef = useRef(false);
  const hasPendingReportsReloadRef = useRef(false);
  const runReportsReload = useCallback(async () => {
    if (isReportsReloadingRef.current) {
      hasPendingReportsReloadRef.current = true;
      return;
    }
    isReportsReloadingRef.current = true;
    try {
      do {
        hasPendingReportsReloadRef.current = false;
        await load();
      } while (hasPendingReportsReloadRef.current);
    } finally {
      isReportsReloadingRef.current = false;
    }
  }, [load]);

  useEffect(() => {
    // Demo seeding is an initial-load concern only. Running the seed RPC from
    // a realtime callback can itself emit table changes and feed back into the
    // subscription that requested the refresh.
    void (async () => {
      await initFinanceDemoData();
      await runReportsReload();
    })();
  }, [runReportsReload]);

  const reportsRealtimeTimerRef = useRef<number | null>(null);
  const requestReportsRealtimeRefresh = useCallback(() => {
    if (reportsRealtimeTimerRef.current) {
      window.clearTimeout(reportsRealtimeTimerRef.current);
    }
    reportsRealtimeTimerRef.current = window.setTimeout(() => {
      reportsRealtimeTimerRef.current = null;
      void runReportsReload();
    }, REPORTS_REALTIME_REFRESH_DEBOUNCE_MS);
  }, [runReportsReload]);

  // REALTIME-NAV-INTEGRITY-1: every table consumed by the report snapshot is
  // part of its realtime dependency contract. This keeps Net Worth, flow,
  // goals, budgets and analytics in one coherent refresh boundary.
  useRealtimeTable(
    [
      "wallets",
      "investments",
      "categories",
      "transactions",
      "debts",
      "goals",
      "budgets",
      "forex_accounts",
      "forex_cash_transactions",
      "savings",
      "saving_transactions",
    ],
    requestReportsRealtimeRefresh,
  );

  useEffect(() => {
    return () => {
      if (reportsRealtimeTimerRef.current) {
        window.clearTimeout(reportsRealtimeTimerRef.current);
      }
    };
  }, []);

  // ── Filtered transactions (preserved) ────────────────────────────────────
  const filtered = useMemo(
    () =>
      transactions.filter((transaction) => {
        const day = transaction.date.slice(0, 10);
        return day >= dateRange.startDate && day <= dateRange.endDate;
      }),
    [dateRange.endDate, dateRange.startDate, transactions],
  );

  // ── Canonical current balance sheet ───────────────────────────────────────
  const balanceSheet = useMemo(
    () =>
      calculateBalanceSheetSnapshot({
        wallets,
        savings,
        investments,
        debts,
        forexAccounts,
        forexCashTransactions,
      }),
    [wallets, savings, investments, debts, forexAccounts, forexCashTransactions],
  );

  // ── Core summary ──────────────────────────────────────────────────────────
  const summary = useMemo(() => {
    const flow = calculateFinanceFlowSnapshot({
      transactions: filtered,
      categories,
      savingMovements,
      forexCashTransactions,
      dateRange,
    });
    const income = flow.income;
    const expense = flow.realExpense;
    const savingAllocation = flow.savingAllocation;
    const investmentAllocation = flow.investmentAllocation;
    const futureAllocation = flow.futureAllocation;
    const cashFlowAfterExpense = flow.netCashFlow;
    const operatingCashIn = flow.operatingCashIn;
    const operatingCashOut = flow.operatingCashOut;
    const operatingNetCashFlow = flow.operatingNetCashFlow;
    const capitalMovementIn = flow.capitalMovementIn;
    const capitalMovementOut = flow.capitalMovementOut;
    const netCapitalMovement = flow.netCapitalMovement;
    const availableAfterFutureAllocation =
      cashFlowAfterExpense - futureAllocation;
    const cashFlowRate =
      income > 0
        ? Math.round((cashFlowAfterExpense / income) * 1000) / 10
        : 0;
    const allocationRate = flow.futureAllocationRate;
    const investmentAssets = balanceSheet.investments;
    const savingAssets = balanceSheet.savings;
    const totalAssets = balanceSheet.totalAssets;
    const totalDebt = balanceSheet.totalDebt;
    const netWorth = balanceSheet.netWorth;
    const debtRatio = balanceSheet.debtRatio;
    const goalScore = getGoalScore(goals, transactions, savings);

    return {
      income,
      expense,
      cashFlowAfterExpense,
      operatingCashIn,
      operatingCashOut,
      operatingNetCashFlow,
      capitalMovementIn,
      capitalMovementOut,
      netCapitalMovement,
      savingAllocation,
      investmentAllocation,
      futureAllocation,
      availableAfterFutureAllocation,
      cashFlowRate,
      allocationRate,
      totalAssets,
      totalDebt,
      netWorth,
      investmentAssets,
      savingAssets,
      debtRatio,
      goalScore,
    };
  }, [
    filtered,
    categories,
    savingMovements,
    forexCashTransactions,
    dateRange,
    balanceSheet,
    goals,
    transactions,
    savings,
  ]);

  const incomeExpenseGap = summary.income - summary.expense;

  // ── Monthly breakdown ────────────────────────────────────────────────────
  const monthly = useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) =>
        buildMonthlyReportRow(
          year + "-" + String(index + 1).padStart(2, "0"),
          transactions,
          categories,
          savingMovements,
          forexCashTransactions,
        ),
      ),
    [
      transactions,
      year,
      categories,
      savingMovements,
      forexCashTransactions,
    ],
  );

  const periodMonthKeys = useMemo(
    () =>
      getPeriodMonthKeys(
        periodMode,
        year,
        month,
        quarter,
        customStart,
        customEnd,
      ),
    [periodMode, year, month, quarter, customStart, customEnd],
  );

  const periodSavingMovements = useMemo(
    () =>
      filterByDateRange(
        savingMovements,
        dateRange,
        (movement) => movement.date,
      ),
    [dateRange, savingMovements],
  );

  const periodForexCashTransactions = useMemo(
    () =>
      filterByDateRange(
        forexCashTransactions,
        dateRange,
        (transaction) => transaction.transactionDate,
      ),
    [dateRange, forexCashTransactions],
  );

  const periodMonthly = useMemo(
    () =>
      periodMonthKeys.map((monthKey) =>
        buildMonthlyReportRow(
          monthKey,
          filtered,
          categories,
          periodSavingMovements,
          periodForexCashTransactions,
        ),
      ),
    [
      periodMonthKeys,
      filtered,
      categories,
      periodSavingMovements,
      periodForexCashTransactions,
    ],
  );

  // ── Spending breakdown (preserved) ────────────────────────────────────────
  const spendingByCategory = useMemo(
    () => getRealSpendingByCategory(filtered, categories),
    [filtered, categories],
  );
  const spendingPieData = useMemo(
    () =>
      spendingByCategory.map((item, i) => ({
        ...item,
        color: COLORS[i % COLORS.length],
      })),
    [spendingByCategory],
  );

  // ── Comparisons: anchored to the selected report period ──────────────────
  const comparisons = useMemo(() => {
    if (periodMode === "custom" && !isValidCustomRange(customStart, customEnd)) {
      const unavailable = { income: null, expense: null, cashFlow: null };
      return { mom: unavailable, qoq: unavailable, yoy: unavailable };
    }

    const anchor = getComparisonAnchor(
      periodMode,
      year,
      month,
      quarter,
      customEnd,
    );
    const anchorMonth = String(anchor.month).padStart(2, "0");
    const previousMonthNumber = anchor.month === 1 ? 12 : anchor.month - 1;
    const previousMonthYear =
      anchor.month === 1 ? anchor.year - 1 : anchor.year;

    const curMonthTxns = filterByPeriod(
      transactions,
      "month",
      String(anchor.year),
      anchorMonth,
      "1",
      "",
      "",
    );
    const prevMonthTxns = filterByPeriod(
      transactions,
      "month",
      String(previousMonthYear),
      String(previousMonthNumber).padStart(2, "0"),
      "1",
      "",
      "",
    );

    const curQ = Math.floor((anchor.month - 1) / 3) + 1;
    const prevQ = curQ === 1 ? 4 : curQ - 1;
    const prevQYear = curQ === 1 ? anchor.year - 1 : anchor.year;
    const curQTxns = filterByPeriod(
      transactions,
      "quarter",
      String(anchor.year),
      "01",
      String(curQ),
      "",
      "",
    );
    const prevQTxns = filterByPeriod(
      transactions,
      "quarter",
      String(prevQYear),
      "01",
      String(prevQ),
      "",
      "",
    );

    const previousEquivalentPeriodTxns =
      periodMode === "custom"
        ? filterByPeriod(
            transactions,
            "custom",
            year,
            month,
            quarter,
            shiftIsoDateByYears(customStart, -1),
            shiftIsoDateByYears(customEnd, -1),
          )
        : filterByPeriod(
            transactions,
            periodMode,
            String(Number(year) - 1),
            month,
            quarter,
            customStart,
            customEnd,
          );

    function delta(cur: number, prev: number) {
      if (prev === 0) return null;
      return Math.round(((cur - prev) / prev) * 1000) / 10;
    }

    function monthRange(targetYear: number, targetMonth: number) {
      const mm = String(targetMonth).padStart(2, "0");
      const lastDay = new Date(targetYear, targetMonth, 0).getDate();
      return {
        startDate: String(targetYear) + "-" + mm + "-01",
        endDate: String(targetYear) + "-" + mm + "-" + String(lastDay).padStart(2, "0"),
      };
    }

    function quarterRange(targetYear: number, targetQuarter: number) {
      const startMonth = (targetQuarter - 1) * 3 + 1;
      const endMonth = startMonth + 2;
      const startMm = String(startMonth).padStart(2, "0");
      const endMm = String(endMonth).padStart(2, "0");
      const lastDay = new Date(targetYear, endMonth, 0).getDate();
      return {
        startDate: String(targetYear) + "-" + startMm + "-01",
        endDate: String(targetYear) + "-" + endMm + "-" + String(lastDay).padStart(2, "0"),
      };
    }

    function flowForRange(range: { startDate: string; endDate: string }) {
      return calculateFinanceFlowSnapshot({
        transactions,
        categories,
        savingMovements,
        forexCashTransactions,
        dateRange: range,
      });
    }

    const curMonthFlow = flowForRange(monthRange(anchor.year, anchor.month));
    const prevMonthFlow = flowForRange(
      monthRange(previousMonthYear, previousMonthNumber),
    );
    const curQuarterFlow = flowForRange(quarterRange(anchor.year, curQ));
    const prevQuarterFlow = flowForRange(quarterRange(prevQYear, prevQ));
    const currentPeriodFlow = flowForRange(dateRange);
    const previousEquivalentFlow = flowForRange({
      startDate: shiftIsoDateByYears(dateRange.startDate, -1),
      endDate: shiftIsoDateByYears(dateRange.endDate, -1),
    });

    return {
      mom: {
        income: delta(
          getTotalIncome(curMonthTxns),
          getTotalIncome(prevMonthTxns),
        ),
        expense: delta(
          getRealExpenseTotal(curMonthTxns, categories),
          getRealExpenseTotal(prevMonthTxns, categories),
        ),
        cashFlow: delta(
          curMonthFlow.operatingNetCashFlow,
          prevMonthFlow.operatingNetCashFlow,
        ),
      },
      qoq: {
        income: delta(getTotalIncome(curQTxns), getTotalIncome(prevQTxns)),
        expense: delta(
          getRealExpenseTotal(curQTxns, categories),
          getRealExpenseTotal(prevQTxns, categories),
        ),
        cashFlow: delta(
          curQuarterFlow.operatingNetCashFlow,
          prevQuarterFlow.operatingNetCashFlow,
        ),
      },
      yoy: {
        income: delta(
          getTotalIncome(filtered),
          getTotalIncome(previousEquivalentPeriodTxns),
        ),
        expense: delta(
          getRealExpenseTotal(filtered, categories),
          getRealExpenseTotal(previousEquivalentPeriodTxns, categories),
        ),
        cashFlow: delta(
          currentPeriodFlow.operatingNetCashFlow,
          previousEquivalentFlow.operatingNetCashFlow,
        ),
      },
    };
  }, [
    transactions,
    categories,
    filtered,
    savingMovements,
    forexCashTransactions,
    dateRange,
    periodMode,
    year,
    month,
    quarter,
    customStart,
    customEnd,
  ]);

  // ── Analytics engine (preserved) ─────────────────────────────────────────
  const healthV2 = useMemo(
    () =>
      computeHealthScoreV2(
        wallets,
        debts,
        goals,
        investments,
        transactions,
        budgets,
        categories,
        3,
        forexCashTransactions,
        savings,
        forexAccounts,
      ),
    [
      wallets,
      debts,
      goals,
      investments,
      transactions,
      budgets,
      categories,
      savings,
      forexAccounts,
      forexCashTransactions,
    ],
  );
  const riskData = useMemo(
    () =>
      computeRiskScore(
        wallets,
        debts,
        goals,
        transactions,
        investments,
        3,
        categories,
        savings,
        balanceSheet.forex,
      ),
    [wallets, debts, goals, transactions, investments, categories, savings, balanceSheet.forex],
  );
  const forecast = useMemo(
    () =>
      computeFinancialForecast(
        wallets,
        debts,
        investments,
        transactions,
        6,
        categories,
        savings,
        balanceSheet.forex,
      ),
    [wallets, debts, investments, transactions, categories, savings, balanceSheet.forex],
  );
  const smartBudget = useMemo(
    () => computeSmartBudget(transactions, categories, budgets),
    [transactions, categories, budgets],
  );

  // ── Investment analytics (NEW) ────────────────────────────────────────────
  const totalInvested = useMemo(
    () => investments.reduce((s, inv) => s + inv.investedAmount, 0),
    [investments],
  );
  const investmentROI = useMemo(
    () =>
      totalInvested > 0
        ? Math.round(
            ((summary.investmentAssets - totalInvested) / totalInvested) * 100,
          )
        : 0,
    [totalInvested, summary.investmentAssets],
  );
  const invPieData = useMemo(() => {
    const types = ["stock", "crypto", "fund", "gold", "other"] as const;
    return types
      .map((t) => ({
        name: INV_TYPE_LABEL[t],
        value: investments
          .filter((inv) => inv.type === t)
          .reduce((s, inv) => s + inv.currentValue, 0),
        color: INV_TYPE_COLORS[t],
      }))
      .filter((d) => d.value > 0);
  }, [investments]);

  // ── Professional report center data ───────────────────────────────────────
  const monthlyAverages = useMemo(() => {
    const monthsWithData = periodMonthly.filter(
      (m) =>
        m.income > 0 ||
        m.expense > 0 ||
        m.futureAllocation > 0 ||
        m.cashInRaw > 0 ||
        m.cashOutRaw > 0,
    );
    const divisor = Math.max(monthsWithData.length, 1);
    return {
      income: monthsWithData.reduce((sum, m) => sum + m.income, 0) / divisor,
      expense: monthsWithData.reduce((sum, m) => sum + m.expense, 0) / divisor,
      cashFlow:
        monthsWithData.reduce((sum, m) => sum + m.cashFlow, 0) / divisor,
      cashMovement:
        monthsWithData.reduce((sum, m) => sum + m.netCashMovementRaw, 0) /
        divisor,
      allocation:
        monthsWithData.reduce((sum, m) => sum + m.futureAllocation, 0) /
        divisor,
      months: monthsWithData.length,
    };
  }, [periodMonthly]);

  const assetAllocationData = useMemo(() => {
    const rows = [
      { name: "Thanh khoản", value: balanceSheet.cashAndWallets, color: "#2563eb" },
      { name: "Tiết kiệm", value: balanceSheet.savings, color: "#06b6d4" },
      { name: "Đầu tư", value: balanceSheet.investments, color: "#8b5cf6" },
      { name: "Ngoại hối", value: balanceSheet.forex, color: "#14b8a6" },
    ];
    return rows.filter((item) => item.value > 0);
  }, [balanceSheet]);

  const assetAllocationTotal = useMemo(
    () => assetAllocationData.reduce((sum, item) => sum + item.value, 0),
    [assetAllocationData],
  );

  const goalMeta = useMemo(
    () =>
      goals.map((goal) => {
        const funding = calculateGoalFundingSnapshot({
          goal,
          transactions,
          savings,
        });
        const effectiveCurrentAmount = funding.effectiveCurrentAmount;
        const remaining = funding.remainingAmount;
        const pct = funding.progressPercent;
        const suggestedMonthly =
          remaining > 0 ? Math.ceil(remaining / 12 / 1000) * 1000 : 0;
        const monthsLeft =
          suggestedMonthly > 0 ? Math.ceil(remaining / suggestedMonthly) : 0;
        const status =
          pct >= 100
            ? "Hoàn thành"
            : pct >= 75
              ? "Gần hoàn thành"
              : pct >= 30
                ? "Đang tiến triển"
                : "Đang chậm";
        return {
          ...goal,
          effectiveCurrentAmount,
          remaining,
          pct,
          suggestedMonthly,
          monthsLeft,
          status,
        };
      }),
    [goals, savings, transactions],
  );

  const goalReportScore = useMemo(() => {
    const totalTarget = goalMeta.reduce(
      (sum, goal) => sum + goal.targetAmount,
      0,
    );
    const totalCurrent = goalMeta.reduce(
      (sum, goal) => sum + goal.effectiveCurrentAmount,
      0,
    );
    return totalTarget > 0
      ? Math.min(Math.round((totalCurrent / totalTarget) * 100), 100)
      : 0;
  }, [goalMeta]);

  const strongestIncomeMonth = useMemo(
    () =>
      [...periodMonthly].sort((a, b) => b.income - a.income)[0] ?? {
        month: "—",
        periodLabel: "—",
        income: 0,
      },
    [periodMonthly],
  );

  const priorityGoal = useMemo(
    () => [...goalMeta].sort((a, b) => a.pct - b.pct)[0] ?? null,
    [goalMeta],
  );

  const topExpenseCategory = spendingByCategory[0];

  const completedGoals = goalMeta.filter((goal) => goal.pct >= 100).length;
  const goalRemainingTotal = goalMeta.reduce(
    (sum, goal) => sum + goal.remaining,
    0,
  );

  const label = canonicalPeriodLabel;
  const isReportPeriodValid =
    periodMode !== "custom" || isValidCustomRange(customStart, customEnd);
  const reportFileToken = getReportFileToken(
    periodMode,
    year,
    month,
    quarter,
    customStart,
    customEnd,
  );

  // REPORTS-CORRECTNESS-1: exports use the selected report period instead of
  // silently exporting all 12 months of the selected year. Snapshot fields
  // are explicitly labelled as current-state data.
  function exportCSV() {
    if (!isReportPeriodValid) return;
    const rows: (string | number)[][] = [
      ["Báo cáo", label],
      ["Phạm vi dòng tiền", label],
      ["Tài sản / nợ / mục tiêu", "Bản ghi hiện tại"],
      [],
      [
        "Kỳ",
        "Thu nhập (đ)",
        "Chi phí thật (đ)",
        "Tiết kiệm + Đầu tư (đ)",
        "Dòng tiền sau chi phí (đ)",
        "Thu vào hoạt động (đ)",
        "Chi ra hoạt động (đ)",
        "Dòng tiền hoạt động ròng (đ)",
        "Dịch chuyển tài sản vào (đ)",
        "Dịch chuyển tài sản ra (đ)",
        "Dịch chuyển tài sản ròng (đ)",
        "Thanh khoản ví vào (đ)",
        "Thanh khoản ví ra (đ)",
        "Biến động thanh khoản ròng (đ)",
      ],
      ...periodMonthly.map((row) => [
        row.periodLabel,
        Math.round(row.thu * 1e6),
        Math.round(row.chi * 1e6),
        Math.round((row.tichLuy ?? 0) * 1e6),
        Math.round(row.dongTienRong * 1e6),
        Math.round(row.operatingCashInRaw),
        Math.round(row.operatingCashOutRaw),
        Math.round(row.operatingNetCashFlowRaw),
        Math.round(row.capitalMovementInRaw),
        Math.round(row.capitalMovementOutRaw),
        Math.round(row.netCapitalMovementRaw),
        Math.round(row.cashInRaw),
        Math.round(row.cashOutRaw),
        Math.round(row.netCashMovementRaw),
      ]),
    ];
    const csv =
      "\uFEFF" +
      rows
        .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
        .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "myfinance-report-" + reportFileToken + ".csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportPDF() {
    if (!isReportPeriodValid) return;
    window.print();
  }

  const currentYearNumber = new Date().getFullYear();
  const dataYears = transactions
    .map((transaction) => transaction.date.slice(0, 4))
    .filter((candidate) => /^\d{4}$/.test(candidate));
  const YEARS = Array.from(
    new Set([
      String(currentYearNumber - 2),
      String(currentYearNumber - 1),
      String(currentYearNumber),
      String(currentYearNumber + 1),
      ...dataYears,
    ]),
  ).sort((a, b) => Number(a) - Number(b));
  const MONTHS = Array.from({ length: 12 }, (_, i) => ({
    value: String(i + 1).padStart(2, "0"),
    label: "Tháng " + (i + 1),
  }));
  const QUARTERS = [
    { value: "1", label: "Q1 (T1-T3)" },
    { value: "2", label: "Q2 (T4-T6)" },
    { value: "3", label: "Q3 (T7-T9)" },
    { value: "4", label: "Q4 (T10-T12)" },
  ];

  const healthGrade =
    healthV2.grade === "A"
      ? { gradient: "from-emerald-500 to-green-500", label: healthV2.label }
      : healthV2.grade === "B"
        ? { gradient: "from-cyan-500 to-cyan-600", label: healthV2.label }
        : healthV2.grade === "C"
          ? { gradient: "from-amber-400 to-orange-500", label: healthV2.label }
          : { gradient: "from-rose-500 to-red-500", label: healthV2.label };

  const REPORT_TABS: { id: ReportTab; label: string }[] = [
    { id: "overview", label: "Tổng quan" },
    { id: "income", label: "Thu nhập" },
    { id: "expense", label: "Chi tiêu" },
    { id: "cashflow", label: "Dòng tiền" },
    { id: "investment", label: "Đầu tư" },
    { id: "goals", label: "Mục tiêu" },
    { id: "ai", label: "Phân tích AI" },
  ];

  const REPORT_TAB_META: Record<
    ReportTab,
    { title: string; description: string }
  > = {
    overview: {
      title: "Tổng quan tài chính",
      description:
        "Dòng tiền theo kỳ đã chọn; tài sản, nợ, sức khỏe và mục tiêu là bản ghi hiện tại.",
    },
    income: {
      title: "Phân tích thu nhập",
      description:
        "Theo dõi quy mô, xu hướng và hiệu quả tạo thu nhập theo kỳ báo cáo.",
    },
    expense: {
      title: "Phân tích chi tiêu",
      description:
        "Xác định nhóm chi tiêu lớn, tỷ trọng và xu hướng chi phí theo thời gian.",
    },
    cashflow: {
      title: "Báo cáo dòng tiền",
      description:
        "Thu nhập và chi phí thật là dòng tiền chính; Tiết kiệm/Ngoại hối được tách riêng thành dịch chuyển tài sản.",
    },
    investment: {
      title: "Hiệu quả đầu tư",
      description:
        "Giá trị và Tỷ suất lợi nhuận là bản ghi hiện tại; vốn phân bổ được tính theo kỳ báo cáo.",
    },
    goals: {
      title: "Tiến độ mục tiêu",
      description:
        "Theo dõi bản ghi hiện tại của số tiền đã tích lũy, phần còn thiếu và mức góp đề xuất.",
    },
    ai: {
      title: "Phân tích và khuyến nghị",
      description:
        "Tổng hợp tín hiệu từ sức khỏe tài chính, ngân sách, dự báo và rủi ro.",
    },
  };

  // ─── RENDER ───────────────────────────────────────────────────────────────
  // FINANCE-DATA-1B: the entire report body below is derived from the ten
  // arrays loaded above. Rather than gate every individual chart/KPI, the
  // whole body is withheld until the first load has succeeded at least
  // once — an initial failure must never render as "0 income / 0 expense /
  // no data" everywhere. A later refresh failure just keeps this same
  // gate (isLoadingReports never resets after the first attempt), so the
  // last-known-good report stays visible rather than being blanked again.
  if (isLoadingReports) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-4xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-12 text-center">
        <FileText className="mb-4 h-10 w-10 text-slate-400" />
        <h3 className="text-lg font-bold text-slate-600">
          Đang tải dữ liệu báo cáo...
        </h3>
      </div>
    );
  }
  if (reportsLoadError) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-4xl border-2 border-dashed border-rose-200 bg-rose-50/40 p-12 text-center">
        <FileText className="mb-4 h-10 w-10 text-rose-400" />
        <h3 className="text-lg font-bold text-rose-600">
          Không thể tải dữ liệu báo cáo
        </h3>
        <p className="mt-1 text-sm text-rose-400">{reportsLoadError}</p>
      </div>
    );
  }
  return (
    <div className="space-y-5 overflow-x-hidden md:space-y-6 print:space-y-4">
      {/* ══════════════════════════════════════════════════════════════════
          SECTION 1 · Bright Hero + 5 KPI cards
          ══════════════════════════════════════════════════════════════════ */}
      <section
        data-seasonal-page-surface="primary"
        className="overflow-hidden rounded-3xl border border-blue-100 shadow-sm sm:rounded-4xl">
        <div className="bg-linear-to-br from-blue-50 via-white to-cyan-50 px-4 pb-4 pt-4 sm:px-8 sm:pb-7 sm:pt-6">
          <div className="flex items-start justify-between gap-3 sm:flex-wrap sm:gap-4">
            <div className="min-w-0">
              <p className="hidden text-[11px] font-black uppercase tracking-widest text-blue-500 sm:block">
                Trung tâm báo cáo tài chính
              </p>
              <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:mt-1 sm:text-4xl">
                Báo cáo tài chính
              </h1>
              <p className="mt-1 flex items-center gap-1.5 text-xs font-bold text-blue-700 sm:hidden">
                <CalendarDays size={13} />
                {label}
                <span className="font-medium text-slate-400">· dòng tiền</span>
              </p>
              <p className="mt-1 hidden text-sm text-slate-500 sm:block">
                Dòng tiền theo {label} · Tài sản, nợ, đầu tư, mục tiêu và sức
                khỏe tài chính là bản ghi hiện tại
              </p>
            </div>

            <div className="print:hidden">
              <details className="group relative sm:hidden">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-2xl border border-blue-100 bg-white px-3 text-sm font-black text-blue-700 shadow-sm [&::-webkit-details-marker]:hidden">
                  <Download size={15} />
                  Xuất
                  <ChevronDown size={14} className="transition group-open:rotate-180" />
                </summary>
                <div className="absolute right-0 top-12 z-30 w-36 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={exportCSV}
                    disabled={!isReportPeriodValid}
                    className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-bold text-slate-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download size={14} />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={exportPDF}
                    disabled={!isReportPeriodValid}
                    className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-bold text-slate-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <FileText size={14} />
                    PDF
                  </button>
                </div>
              </details>

              <div className="hidden gap-2 sm:flex">
                <button
                  onClick={exportCSV}
                  disabled={!isReportPeriodValid}
                  className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 shadow-sm hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download size={15} />
                  CSV
                </button>
                <button
                  onClick={exportPDF}
                  disabled={!isReportPeriodValid}
                  className="flex items-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-200/60 hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <FileText size={15} />
                  PDF
                </button>
              </div>
            </div>
          </div>

          {/* 5 KPI cards */}
          <div className="no-scrollbar -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:mt-6 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-5">
            <KpiCard
              label="Tài sản ròng"
              value={formatVND(summary.netWorth)}
              sub="Bản ghi hiện tại · Tài sản − Nợ"
              gradient={
                summary.netWorth >= 0
                  ? "from-blue-500 to-blue-600"
                  : "from-rose-500 to-red-500"
              }
              iconBg="bg-white/20"
              icon={<Landmark size={16} />}
            />
            <KpiCard
              label="Dòng tiền sau chi phí"
              value={formatVND(summary.cashFlowAfterExpense)}
              sub={
                "TB " + formatCompactVND(monthlyAverages.cashFlow) + "/tháng"
              }
              gradient="from-indigo-500 to-indigo-600"
              iconBg="bg-indigo-400/30"
              icon={<WalletCards size={16} />}
            />
            <KpiCard
              label="Tiết kiệm hiện tại"
              value={formatVND(summary.savingAssets)}
              sub={"Phân bổ kỳ " + formatCompactVND(summary.savingAllocation)}
              gradient="from-emerald-500 to-teal-500"
              iconBg="bg-white/20"
              icon={<ShieldCheck size={16} />}
            />
            <KpiCard
              label="Danh mục đầu tư hiện tại"
              value={formatVND(summary.investmentAssets)}
              sub={
                "Hiện tại · Tỷ suất lợi nhuận " +
                (investmentROI >= 0 ? "+" : "") +
                investmentROI +
                "%"
              }
              gradient="from-cyan-500 to-cyan-600"
              iconBg="bg-cyan-400/30"
              icon={<TrendingUp size={16} />}
            />
            {/* Health Score card */}
            <div
              className={
                "w-[168px] shrink-0 snap-start rounded-2xl bg-linear-to-br p-3 shadow-sm sm:w-auto sm:p-4 " +
                healthGrade.gradient
              }
            >
              <p className="text-[10px] font-black uppercase tracking-wide text-white/80">
                Sức khỏe tài chính · hiện tại
              </p>
              <p className="mt-1 text-3xl font-black text-white">
                {healthV2.total}
                <span className="text-lg opacity-70">/100</span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-1.5 rounded-full bg-white"
                  style={{ width: Math.min(healthV2.total, 100) + "%" }}
                />
              </div>
              <p className="mt-1.5 text-[10px] text-white/80">
                {healthV2.grade} — {healthGrade.label}
              </p>
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <details className="group border-t border-slate-100 bg-slate-50/80 print:hidden sm:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 items-center gap-2">
              <CalendarDays size={15} className="shrink-0 text-blue-600" />
              <span className="text-xs font-bold text-slate-500">Kỳ báo cáo</span>
              <span className="whitespace-nowrap font-black text-slate-900">{label}</span>
            </span>
            <ChevronDown size={16} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
          </summary>
          <div className="border-t border-slate-100 px-4 pb-4 pt-3">
            <div className="grid grid-cols-4 gap-2">
              {(["month", "quarter", "year", "custom"] as PeriodMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPeriodMode(m)}
                  className={
                    "min-h-10 rounded-xl px-2 text-[11px] font-black transition " +
                    (periodMode === m
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600")
                  }
                >
                  {m === "month"
                    ? "Tháng"
                    : m === "quarter"
                      ? "Quý"
                      : m === "year"
                        ? "Năm"
                        : "Tuỳ chọn"}
                </button>
              ))}
            </div>

            <div className="mt-3 grid gap-2">
              {periodMode !== "custom" && (
                <select
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-bold text-slate-700 outline-none"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              )}
              {periodMode === "month" && (
                <select
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-bold text-slate-700 outline-none"
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
              {periodMode === "quarter" && (
                <select
                  value={quarter}
                  onChange={(e) => setQuarter(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-bold text-slate-700 outline-none"
                >
                  {QUARTERS.map((q) => (
                    <option key={q.value} value={q.value}>
                      {q.label}
                    </option>
                  ))}
                </select>
              )}
              {periodMode === "custom" && (
                <div className="grid gap-2">
                  <input
                    type="date"
                    value={customStart}
                    max={customEnd || undefined}
                    aria-invalid={!isReportPeriodValid}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-700 outline-none"
                  />
                  <input
                    type="date"
                    value={customEnd}
                    min={customStart || undefined}
                    aria-invalid={!isReportPeriodValid}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-700 outline-none"
                  />
                </div>
              )}
            </div>
          </div>
        </details>

        <div className="hidden flex-wrap items-center gap-3 border-t border-slate-100 bg-slate-50/80 px-6 py-4 print:hidden sm:flex">
          <span className="text-xs font-bold text-slate-500">Kỳ báo cáo:</span>
          {(["month", "quarter", "year", "custom"] as PeriodMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setPeriodMode(m)}
              className={
                "rounded-xl px-3 py-1.5 text-xs font-bold transition " +
                (periodMode === m
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300")
              }
            >
              {m === "month"
                ? "Tháng"
                : m === "quarter"
                  ? "Quý"
                  : m === "year"
                    ? "Năm"
                    : "Tuỳ chọn"}
            </button>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {periodMode !== "custom" && (
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
              >
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            )}
            {periodMode === "month" && (
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}
            {periodMode === "quarter" && (
              <select
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 outline-none"
              >
                {QUARTERS.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </select>
            )}
            {periodMode === "custom" && (
              <>
                <input
                  type="date"
                  value={customStart}
                  max={customEnd || undefined}
                  aria-invalid={!isReportPeriodValid}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none"
                />
                <span className="text-xs text-slate-400">→</span>
                <input
                  type="date"
                  value={customEnd}
                  min={customStart || undefined}
                  aria-invalid={!isReportPeriodValid}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none"
                />
              </>
            )}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 2 · Report Tab Navigation
          ══════════════════════════════════════════════════════════════════ */}
      <section className="sticky top-0 z-20 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-sm backdrop-blur print:hidden sm:rounded-3xl sm:p-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {REPORT_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setReportTab(tab.id)}
              className={
                "shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition-all sm:rounded-2xl sm:px-4 sm:py-2.5 sm:text-sm " +
                (reportTab === tab.id
                  ? "border-blue-300 bg-blue-600 text-white shadow-sm shadow-blue-200"
                  : "border-transparent bg-transparent text-slate-600 hover:bg-blue-50 hover:text-blue-700")
              }
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section className="hidden rounded-3xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:block">
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-blue-600">
          {REPORT_TAB_META[reportTab].title}
        </p>
        <p className="mt-1 text-sm leading-6 text-slate-500">
          {REPORT_TAB_META[reportTab].description}
        </p>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          TAB: Tổng Quan
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "overview" && (
        <>
          <section className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-3">
            <InsightSummaryCard
              icon={<WalletCards size={18} />}
              title="Tài sản ròng"
              value={formatVND(summary.netWorth)}
              note={`Tổng tài sản ${formatVND(summary.totalAssets)} · Nợ ${formatVND(summary.totalDebt)}.`}
              tone={summary.netWorth >= 0 ? "good" : "danger"}
            />
            <InsightSummaryCard
              icon={<ShieldCheck size={18} />}
              title="Sức khỏe tài chính"
              value={healthV2.total + "/100"}
              note={`${healthV2.grade} — ${healthGrade.label}. Tỷ lệ nợ ${Math.round(summary.debtRatio)}% · Tỷ lệ tích lũy ${summary.allocationRate}%.`}
              tone={
                healthV2.total >= 75
                  ? "good"
                  : healthV2.total >= 50
                    ? "warning"
                    : "danger"
              }
            />
            <InsightSummaryCard
              icon={<Target size={18} />}
              title="Tiến độ mục tiêu"
              value={goalReportScore + "%"}
              note={`${completedGoals}/${goals.length} mục tiêu đã hoàn thành · Còn ${formatVND(goalRemainingTotal)}.`}
              tone={
                goalReportScore >= 70
                  ? "good"
                  : goalReportScore >= 30
                    ? "warning"
                    : "danger"
              }
            />
          </section>

          {/* Overview mini-stat row */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatMini
              label="Thu nhập"
              value={formatVND(summary.income)}
              color="text-emerald-600"
              bg="bg-emerald-50"
              border="border-emerald-100"
            />
            <StatMini
              label="Chi phí thật"
              value={formatVND(summary.expense)}
              color="text-rose-500"
              bg="bg-rose-50"
              border="border-rose-100"
            />
            <StatMini
              label="Dòng tiền sau chi phí"
              value={formatVND(summary.cashFlowAfterExpense)}
              color={summary.cashFlowAfterExpense >= 0 ? "text-blue-600" : "text-rose-500"}
              bg="bg-blue-50"
              border="border-blue-100"
            />
            <StatMini
              label="Tỷ lệ tích lũy"
              value={summary.allocationRate + "%"}
              color={
                summary.allocationRate >= 20
                  ? "text-emerald-600"
                  : summary.allocationRate >= 10
                    ? "text-amber-500"
                    : "text-rose-500"
              }
              bg="bg-slate-50"
              border="border-slate-200"
            />
          </section>

          <section className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
              <SectionHeader
                icon={<PieChartIcon size={20} />}
                title="Cấu trúc tài sản"
                subtitle="Bản ghi hiện tại · Thanh khoản · Tiết kiệm · Đầu tư · Ngoại hối"
              />
              <div className="mt-5 grid gap-5 lg:grid-cols-[240px_1fr]">
                <div className="relative mx-auto h-56 w-56">
                  {assetAllocationData.length > 0 ? (
                    <PieChart width={224} height={224}>
                      <Pie
                        data={assetAllocationData}
                        dataKey="value"
                        innerRadius={64}
                        outerRadius={98}
                        paddingAngle={4}
                      >
                        {assetAllocationData.map((item) => (
                          <Cell key={item.name} fill={item.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v) => [
                          formatVND(Number(v ?? 0)),
                          "Giá trị",
                        ]}
                      />
                    </PieChart>
                  ) : (
                    <div className="flex h-full items-center justify-center rounded-full bg-slate-50 text-sm text-slate-400">
                      Chưa có dữ liệu
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-black text-blue-600">
                      {formatCompactVND(summary.totalAssets)}
                    </span>
                    <span className="text-xs text-slate-500">Tổng tài sản</span>
                  </div>
                </div>
                <div className="space-y-3">
                  {assetAllocationData.map((item) => {
                    const pct =
                      assetAllocationTotal > 0
                        ? Math.round((item.value / assetAllocationTotal) * 100)
                        : 0;
                    return (
                      <div key={item.name}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="flex items-center gap-2 font-bold text-slate-700">
                            <span
                              className="size-2.5 rounded-full"
                              style={{ background: item.color }}
                            />
                            {item.name}
                          </span>
                          <span className="font-black text-slate-900">
                            {formatVND(item.value)}
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-slate-100">
                          <div
                            className="h-2.5 rounded-full"
                            style={{ width: pct + "%", background: item.color }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          {pct}% tổng tài sản
                        </p>
                      </div>
                    );
                  })}
                  {summary.totalDebt > 0 && (
                    <div className="rounded-2xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-bold text-rose-700">
                          Nợ phải trả · ngoài cơ cấu tài sản
                        </span>
                        <span className="shrink-0 font-black text-rose-700">
                          {formatVND(summary.totalDebt)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
              <SectionHeader
                icon={<Brain size={20} />}
                title="Tóm tắt điều hành"
                subtitle="Điểm chính cần chú ý trong kỳ"
              />
              <div className="mt-5 grid gap-3">
                <ReportSignal
                  label="Thu nhập sau chi phí"
                  value={formatVND(incomeExpenseGap)}
                  note={
                    incomeExpenseGap >= 0
                      ? "Thu nhập đang lớn hơn chi phí thật."
                      : "Chi phí thật đang vượt thu nhập."
                  }
                  tone={incomeExpenseGap >= 0 ? "good" : "danger"}
                />
                <ReportSignal
                  label="Tích lũy tương lai"
                  value={formatVND(summary.futureAllocation)}
                  note="Gồm tiền đưa vào tiết kiệm và đầu tư trong kỳ."
                  tone={summary.futureAllocation > 0 ? "good" : "warning"}
                />
                <ReportSignal
                  label="Mục tiêu ưu tiên"
                  value={
                    priorityGoal ? priorityGoal.name : "Chưa có"
                  }
                  note={
                    goalMeta.length
                      ? "Mục tiêu có tiến độ thấp nhất cần được ưu tiên."
                      : "Tạo mục tiêu để báo cáo có kế hoạch rõ hơn."
                  }
                  tone={
                    goalMeta.length && goalMeta.some((goal) => goal.pct < 30)
                      ? "warning"
                      : "good"
                  }
                />
              </div>
            </div>
          </section>

          {/* Trend sparklines */}
          <section>
            <SectionHeader
              icon={<TrendingUp size={20} />}
              title="Phân tích xu hướng"
              subtitle={"12 tháng năm " + year}
            />
            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <TrendCard
                title="Thu nhập"
                color="#10b981"
                data={monthly.map((m) => ({ v: m.thu }))}
                unit="M"
                positive
              />
              <TrendCard
                title="Chi phí thật"
                color="#f43f5e"
                data={monthly.map((m) => ({ v: m.chi }))}
                unit="M"
                positive={false}
              />
              <TrendCard
                title="Tiết kiệm"
                color="#2563eb"
                data={monthly.map((m) => ({ v: m.tietKiem }))}
                unit="M"
                positive
              />
              <TrendCard
                title="Đầu tư"
                color="#10b981"
                data={investments.map((inv) => ({ v: inv.currentValue / 1e6 }))}
                unit="M"
                positive
              />
              <TrendCard
                title="Nợ phải trả"
                color="#f97316"
                data={debts.map((d) => ({ v: d.remainingAmount / 1e6 }))}
                unit="M"
                positive={false}
              />
              <TrendCard
                title="Mục tiêu"
                color="#6366f1"
                data={goalMeta.map((g) => ({ v: g.pct }))}
                unit="%"
                positive
              />
            </div>
          </section>

          {/* MoM / QoQ / YoY comparisons */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <SectionHeader
              icon={<BarChart3 size={20} />}
              title="So sánh kỳ"
              subtitle="Tháng · Quý · Cùng kỳ năm trước"
            />
            <div className="mt-5 space-y-6">
              <CompareSection
                title="So với tháng trước (MoM)"
                data={comparisons.mom}
              />
              <CompareSection
                title="So với quý trước (QoQ)"
                data={comparisons.qoq}
              />
              <CompareSection
                title="So với cùng kỳ năm trước (YoY)"
                data={comparisons.yoy}
              />
            </div>
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: Thu Nhập
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "income" && (
        <>
          {/* Summary mini-stats */}
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatMini
              label="Tổng thu nhập"
              value={formatVND(summary.income)}
              color="text-emerald-600"
              bg="bg-emerald-50"
              border="border-emerald-100"
            />
            <StatMini
              label="Thu nhập TB/tháng"
              value={formatVND(monthlyAverages.income)}
              color="text-blue-600"
              bg="bg-blue-50"
              border="border-blue-100"
            />
            <StatMini
              label="Tháng cao nhất"
              value={strongestIncomeMonth.periodLabel ?? strongestIncomeMonth.month}
              secondaryValue={formatVND(strongestIncomeMonth.income)}
              variant="periodAmount"
              color="text-indigo-600"
              bg="bg-indigo-50"
              border="border-indigo-100"
            />
            <StatMini
              label="Dòng tiền sau chi phí"
              value={formatVND(summary.cashFlowAfterExpense)}
              color={summary.cashFlowAfterExpense >= 0 ? "text-emerald-600" : "text-rose-500"}
              bg="bg-slate-50"
              border="border-slate-200"
            />
          </section>

          {/* 12-month area chart */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <SectionHeader
              icon={<TrendingUp size={20} />}
              title="Xu hướng thu nhập"
              subtitle={"12 tháng năm " + year}
            />
            <div className="mt-4 h-[220px] sm:mt-5 sm:h-[280px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart
                  data={monthly}
                  margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
                >
                  <defs>
                    <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor="#10b981"
                        stopOpacity={0.15}
                      />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2e8f0"
                  />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={12}
                    fontSize={10}
                  />
                  <YAxis axisLine={false} tickLine={false} fontSize={11} />
                  <Tooltip formatter={(value) => formatMillionTooltip(value)} />
                  <Area
                    type="monotone"
                    dataKey="thu"
                    name="Thu nhập"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#incGrad)"
                  />
                  <Line
                    type="monotone"
                    dataKey="dongTienRong"
                    name="Dòng tiền ròng"
                    stroke="#f59e0b"
                    strokeWidth={2.5}
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 sm:mt-4 sm:gap-4">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-500" />
                  Thu nhập (M)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-amber-500" />
                  Dòng tiền ròng (M)
                </span>
              </div>
          </section>

          {/* Income Statement table */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <SectionHeader
              icon={<FileText size={20} />}
              title="Kết quả kinh doanh"
              subtitle={label}
            />
            <div className="mt-5 overflow-x-auto">
              <table className="min-w-[520px] w-full text-sm sm:min-w-0">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="pb-3 text-left font-black text-slate-700">
                      Khoản mục
                    </th>
                    <th className="pb-3 text-right font-black text-slate-700">
                      Số tiền
                    </th>
                    <th className="pb-3 text-right font-black text-slate-700">
                      %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  <tr className="bg-emerald-50/40">
                    <td className="py-3 font-black text-slate-900">
                      Tổng thu nhập
                    </td>
                    <td className="py-3 text-right font-black text-emerald-600">
                      {formatVND(summary.income)}
                    </td>
                    <td className="py-3 text-right text-emerald-600">100%</td>
                  </tr>
                  <tr className="bg-rose-50/40">
                    <td className="py-3 font-black text-slate-900">
                      Chi phí thật
                    </td>
                    <td className="py-3 text-right font-black text-rose-500">
                      {formatVND(summary.expense)}
                    </td>
                    <td className="py-3 text-right text-rose-500">
                      {summary.income > 0
                        ? Math.round((summary.expense / summary.income) * 100)
                        : 0}
                      %
                    </td>
                  </tr>
                  <tr className="font-black">
                    <td className="py-3 text-slate-900">Dòng tiền sau chi phí</td>
                    <td
                      className={
                        "py-3 text-right " +
                        (summary.cashFlowAfterExpense >= 0
                          ? "text-blue-600"
                          : "text-rose-500")
                      }
                    >
                      {formatVND(summary.cashFlowAfterExpense)}
                    </td>
                    <td
                      className={
                        "py-3 text-right " +
                        (summary.cashFlowAfterExpense >= 0
                          ? "text-blue-600"
                          : "text-rose-500")
                      }
                    >
                      {summary.cashFlowRate}%
                    </td>
                  </tr>
                  <tr className="border-t-2 border-slate-200 bg-slate-50">
                    <td className="py-3 text-slate-500" colSpan={3}>
                      <p className="font-bold mb-1">Chi tiết theo danh mục</p>
                    </td>
                  </tr>
                  {spendingByCategory.map((item, i) => (
                    <tr key={item.name}>
                      <td className="flex items-center gap-2 py-2 pl-4 text-slate-600">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: COLORS[i % COLORS.length] }}
                        />
                        {item.name}
                      </td>
                      <td className="py-2 text-right text-slate-700">
                        {formatVND(item.value)}
                      </td>
                      <td className="py-2 text-right text-slate-400">
                        {item.percent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: Chi Tiêu
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "expense" && (
        <>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatMini
              label="Tổng chi phí thật"
              value={formatVND(summary.expense)}
              color="text-rose-600"
              bg="bg-rose-50"
              border="border-rose-100"
            />
            <StatMini
              label="Chi phí TB/tháng"
              value={formatVND(monthlyAverages.expense)}
              color="text-orange-600"
              bg="bg-orange-50"
              border="border-orange-100"
            />
            <StatMini
              label="Danh mục lớn nhất"
              value={topExpenseCategory ? topExpenseCategory.name : "Chưa có"}
              variant="descriptive"
              color="text-slate-700"
              bg="bg-slate-50"
              border="border-slate-200"
            />
            <StatMini
              label="Tỷ lệ chi / thu"
              value={
                summary.income > 0
                  ? `${Math.round((summary.expense / summary.income) * 100)}%`
                  : "0%"
              }
              color="text-blue-600"
              bg="bg-blue-50"
              border="border-blue-100"
            />
          </section>

          <section className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
            {/* Pie chart */}
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
              <SectionHeader
                icon={<PieChartIcon size={20} />}
                title="Chi tiêu theo danh mục"
                subtitle="Tỷ trọng từng nhóm"
              />
              <div className="relative mx-auto mt-5 h-56 w-56">
                <PieChart width={224} height={224}>
                  <Pie
                    data={spendingPieData}
                    dataKey="value"
                    innerRadius={65}
                    outerRadius={100}
                    paddingAngle={4}
                  >
                    {spendingPieData.map((e) => (
                      <Cell key={e.name} fill={e.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v) => [formatVND(Number(v ?? 0)), "Chi tiêu"]}
                  />
                </PieChart>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-black text-rose-500">
                    {Math.round(summary.expense / 1e6)}M
                  </span>
                  <span className="text-xs text-slate-500">Tổng chi</span>
                </div>
              </div>
              <div className="mt-5 space-y-3">
                {spendingPieData.map((item) => (
                  <div key={item.name}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span className="flex items-center gap-2 font-bold text-slate-700">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: item.color }}
                        />
                        {item.name}
                      </span>
                      <span className="text-slate-500">
                        {formatVND(item.value)}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100">
                      <div
                        className="h-2.5 rounded-full transition-all"
                        style={{
                          width: item.percent + "%",
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {item.percent}%
                    </p>
                  </div>
                ))}
                {spendingPieData.length === 0 && (
                  <p className="py-6 text-center text-sm text-slate-400">
                    Không có dữ liệu chi tiêu cho kỳ này.
                  </p>
                )}
              </div>
            </div>

            {/* Monthly comparison bar chart */}
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
              <SectionHeader
                icon={<BarChart3 size={20} />}
                title="Thu chi theo tháng"
                subtitle={"Đơn vị: triệu đồng — Năm " + year}
              />
              <div className="mt-4 h-[220px] sm:mt-5 sm:h-[300px]">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={monthly}
                    barGap={3}
                    barCategoryGap={12}
                    margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e2e8f0"
                    />
                    <XAxis
                      dataKey="month"
                      axisLine={false}
                      tickLine={false}
                    minTickGap={12}
                    fontSize={10}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      fontSize={11}
                      tickFormatter={(value) => String(value) + "M"}
                    />
                    <Tooltip
                      formatter={(value) => formatMillionTooltip(value)}
                      labelFormatter={(label) => String(label)}
                    />
                    <Bar
                      dataKey="chi"
                      name="Chi tiêu"
                      fill="#f43f5e"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 sm:mt-4">
                  <span className="size-2 rounded-full bg-rose-500" />
                  Chi phí thật theo từng tháng
                </div>
            </div>
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: Dòng Tiền
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "cashflow" && (
        <>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatMini
              label="Thu vào"
              value={formatVND(summary.operatingCashIn)}
              color="text-emerald-600"
              bg="bg-emerald-50"
              border="border-emerald-100"
            />
            <StatMini
              label="Chi ra"
              value={formatVND(summary.operatingCashOut)}
              color="text-rose-600"
              bg="bg-rose-50"
              border="border-rose-100"
            />
            <StatMini
              label="Dòng tiền ròng"
              value={formatVND(summary.operatingNetCashFlow)}
              color={summary.operatingNetCashFlow >= 0 ? "text-blue-600" : "text-rose-600"}
              bg="bg-blue-50"
              border="border-blue-100"
            />
            <StatMini
              label="Dịch chuyển tài sản"
              value={formatVND(summary.netCapitalMovement)}
              color={summary.netCapitalMovement >= 0 ? "text-cyan-700" : "text-indigo-600"}
              bg="bg-indigo-50"
              border="border-indigo-100"
            />
          </section>

          {/* Cash flow statement tabs */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <SectionHeader
              icon={<FileText size={20} />}
              title="Báo cáo tài chính"
              subtitle="Kết quả kinh doanh · Dòng tiền · Tài sản ròng"
            />
            <div className="no-scrollbar mt-4 flex gap-1.5 overflow-x-auto border-b border-slate-100 pb-0 sm:mt-5 sm:gap-2">
              {(
                [
                  ["income", "Kết quả kinh doanh"],
                  ["cashflow", "Dòng tiền"],
                  ["networth", "Tài sản ròng"],
                ] as [typeof stmtTab, string][]
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  onClick={() => setStmtTab(id)}
                  className={
                    "shrink-0 whitespace-nowrap rounded-t-xl px-3 py-2 text-xs font-bold transition sm:px-4 sm:py-2.5 sm:text-sm " +
                    (stmtTab === id
                      ? "bg-blue-50 text-blue-700 border-b-2 border-blue-600"
                      : "text-slate-500 hover:text-slate-700")
                  }
                >
                  {lbl}
                </button>
              ))}
            </div>

            {stmtTab === "cashflow" && (
              <div className="mt-4 sm:mt-5">
                <div className="h-[220px] sm:h-[280px]">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      data={monthly}
                      barGap={3}
                      barCategoryGap={10}
                      margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#e2e8f0"
                      />
                      <XAxis
                        dataKey="month"
                        axisLine={false}
                        tickLine={false}
                        minTickGap={12}
                        fontSize={10}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        fontSize={11}
                        tickFormatter={(value) => String(value) + "M"}
                      />
                      <Tooltip
                        formatter={(value) => formatMillionTooltip(value)}
                        labelFormatter={(label) => String(label)}
                      />
                      <Bar
                        dataKey="operatingCashIn"
                        name="Thu vào"
                        fill="#10b981"
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="operatingCashOut"
                        name="Chi ra"
                        fill="#f43f5e"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 sm:mt-4 sm:gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-500" />
                    Thu vào
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-rose-500" />
                    Chi ra
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-100 bg-slate-50/80 p-3">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">Dịch chuyển tài sản vào</p>
                    <p className="mt-1 text-sm font-black text-cyan-700">
                      {formatVND(summary.capitalMovementIn)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500">Dịch chuyển tài sản ra</p>
                    <p className="mt-1 text-sm font-black text-indigo-700">
                      {formatVND(summary.capitalMovementOut)}
                    </p>
                  </div>
                  <p className="col-span-2 text-[11px] font-semibold text-slate-500">
                    Tiết kiệm/Ngoại hối không tính vào Thu vào / Chi ra phía trên.
                  </p>
                </div>
                <div className="mt-6 overflow-x-auto">
                  <table className="min-w-[460px] w-full text-xs sm:min-w-0">
                    <thead>
                      <tr className="border-b border-slate-100">
                        {["Tháng", "Thu vào (M)", "Chi ra (M)", "Dòng tiền ròng (M)"].map(
                          (h) => (
                            <th
                              key={h}
                              className="pb-2 text-right font-bold text-slate-500 first:text-left"
                            >
                              {h}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {monthly
                        .filter((m) => m.operatingCashIn > 0 || m.operatingCashOut > 0)
                        .map((m) => (
                          <tr key={m.month}>
                            <td className="py-1.5 font-bold text-slate-700">
                              {m.month}
                            </td>
                            <td className="py-1.5 text-right text-emerald-600">
                              {m.operatingCashIn.toFixed(1)}
                            </td>
                            <td className="py-1.5 text-right text-rose-500">
                              {m.operatingCashOut.toFixed(1)}
                            </td>
                            <td
                              className={
                                "py-1.5 text-right font-bold " +
                                (m.operatingNetCashFlow >= 0
                                  ? "text-blue-600"
                                  : "text-rose-500")
                              }
                            >
                              {m.operatingNetCashFlow.toFixed(1)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {stmtTab === "income" && (
              <div className="mt-5 overflow-x-auto">
                <table className="min-w-[520px] w-full text-sm sm:min-w-0">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="pb-3 text-left font-black text-slate-700">
                        Khoản mục
                      </th>
                      <th className="pb-3 text-right font-black text-slate-700">
                        Số tiền
                      </th>
                      <th className="pb-3 text-right font-black text-slate-700">
                        %
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    <tr className="bg-emerald-50/40">
                      <td className="py-3 font-black text-slate-900">
                        Tổng thu nhập
                      </td>
                      <td className="py-3 text-right font-black text-emerald-600">
                        {formatVND(summary.income)}
                      </td>
                      <td className="py-3 text-right text-emerald-600">100%</td>
                    </tr>
                    <tr className="bg-rose-50/40">
                      <td className="py-3 font-black text-slate-900">
                        Chi phí thật
                      </td>
                      <td className="py-3 text-right font-black text-rose-500">
                        {formatVND(summary.expense)}
                      </td>
                      <td className="py-3 text-right text-rose-500">
                        {summary.income > 0
                          ? Math.round((summary.expense / summary.income) * 100)
                          : 0}
                        %
                      </td>
                    </tr>
                    <tr className="font-black">
                      <td className="py-3 text-slate-900">Dòng tiền sau chi phí</td>
                      <td
                        className={
                          "py-3 text-right " +
                          (summary.cashFlowAfterExpense >= 0
                            ? "text-blue-600"
                            : "text-rose-500")
                        }
                      >
                        {formatVND(summary.cashFlowAfterExpense)}
                      </td>
                      <td
                        className={
                          "py-3 text-right " +
                          (summary.cashFlowAfterExpense >= 0
                            ? "text-blue-600"
                            : "text-rose-500")
                        }
                      >
                        {summary.cashFlowRate}%
                      </td>
                    </tr>
                    {spendingByCategory.map((item, i) => (
                      <tr key={item.name}>
                        <td className="flex items-center gap-2 py-2 pl-4 text-slate-600">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ background: COLORS[i % COLORS.length] }}
                          />
                          {item.name}
                        </td>
                        <td className="py-2 text-right text-slate-700">
                          {formatVND(item.value)}
                        </td>
                        <td className="py-2 text-right text-slate-400">
                          {item.percent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {stmtTab === "networth" && (
              <div className="mt-5 grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="mb-3 text-sm font-black text-slate-700">
                    Tài sản
                  </p>
                  <div className="space-y-2">
                    {wallets.map((w) => (
                      <div
                        key={w.id}
                        className="flex justify-between rounded-2xl bg-slate-50 px-4 py-3 text-sm"
                      >
                        <span className="text-slate-600">{w.name}</span>
                        <span className="font-black text-blue-600">
                          {formatVND(w.balance)}
                        </span>
                      </div>
                    ))}
                    {investments.map((inv) => (
                      <div
                        key={inv.id}
                        className="flex justify-between rounded-2xl bg-slate-50 px-4 py-3 text-sm"
                      >
                        <span className="text-slate-600">{inv.name}</span>
                        <span className="font-black text-emerald-600">
                          {formatVND(inv.currentValue)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between rounded-2xl bg-blue-50 px-4 py-3 text-sm font-black">
                      <span className="text-blue-700">Tổng tài sản</span>
                      <span className="text-blue-700">
                        {formatVND(summary.totalAssets)}
                      </span>
                    </div>
                  </div>
                </div>
                <div>
                  <p className="mb-3 text-sm font-black text-slate-700">
                    Nợ phải trả
                  </p>
                  <div className="space-y-2">
                    {debts.map((d) => (
                      <div
                        key={d.id}
                        className="flex justify-between rounded-2xl bg-slate-50 px-4 py-3 text-sm"
                      >
                        <span className="text-slate-600">{d.name}</span>
                        <span className="font-black text-rose-500">
                          {formatVND(d.remainingAmount)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between rounded-2xl bg-rose-50 px-4 py-3 text-sm font-black">
                      <span className="text-rose-700">Tổng nợ</span>
                      <span className="text-rose-700">
                        {formatVND(summary.totalDebt)}
                      </span>
                    </div>
                    <div className="mt-4 flex justify-between rounded-2xl bg-linear-to-r from-blue-600 to-cyan-500 px-4 py-4 text-sm font-black text-white">
                      <span>Tài sản ròng</span>
                      <span>{formatVND(summary.netWorth)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: Đầu Tư
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "investment" && (
        <>
          {/* Investment KPIs */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatMini
              label="Danh mục đầu tư"
              value={formatVND(summary.investmentAssets)}
              color="text-blue-600"
              bg="bg-blue-50"
              border="border-blue-100"
            />
            <StatMini
              label="Vốn phân bổ kỳ này"
              value={formatVND(summary.investmentAllocation)}
              color="text-slate-600"
              bg="bg-slate-50"
              border="border-slate-200"
            />
            <StatMini
              label="Tỷ suất lợi nhuận"
              value={(investmentROI >= 0 ? "+" : "") + investmentROI + "%"}
              color={investmentROI >= 0 ? "text-emerald-600" : "text-rose-500"}
              bg={investmentROI >= 0 ? "bg-emerald-50" : "bg-rose-50"}
              border={
                investmentROI >= 0 ? "border-emerald-100" : "border-rose-100"
              }
            />
            <StatMini
              label="Số lượng tài sản"
              value={String(investments.length)}
              color="text-indigo-600"
              bg="bg-indigo-50"
              border="border-indigo-100"
            />
          </section>

          <section className="grid gap-6 xl:grid-cols-[1.4fr_0.6fr]">
            {/* Per-investment cards */}
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
              <SectionHeader
                icon={<BriefcaseBusiness size={20} />}
                title="Chi tiết danh mục đầu tư"
                subtitle={investments.length + " tài sản đầu tư"}
              />
              <div className="mt-5 space-y-3">
                {investments.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-400">
                    Chưa có tài sản đầu tư nào.
                  </p>
                ) : (
                  investments.map((inv) => {
                    const roi =
                      inv.investedAmount > 0
                        ? Math.round(
                            ((inv.currentValue - inv.investedAmount) /
                              inv.investedAmount) *
                              100,
                          )
                        : 0;
                    const color = INV_TYPE_COLORS[inv.type] ?? "#94a3b8";
                    const pct =
                      summary.investmentAssets > 0
                        ? Math.round(
                            (inv.currentValue / summary.investmentAssets) * 100,
                          )
                        : 0;
                    return (
                      <div
                        key={inv.id}
                        className="rounded-2xl border border-slate-100 bg-slate-50 p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="size-3 shrink-0 rounded-full mt-0.5"
                              style={{ background: color }}
                            />
                            <div className="min-w-0">
                              <p className="font-black leading-snug text-slate-900 break-words">
                                {inv.name}
                              </p>
                              <span
                                className="mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                                style={{ background: color }}
                              >
                                {INV_TYPE_LABEL[inv.type] ?? inv.type}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-black text-blue-700">
                              {formatVND(inv.currentValue)}
                            </p>
                            <p
                              className={
                                "text-xs font-bold " +
                                (roi >= 0
                                  ? "text-emerald-600"
                                  : "text-rose-500")
                              }
                            >
                              {roi >= 0 ? "+" : ""}
                              {roi}% Tỷ suất lợi nhuận
                            </p>
                          </div>
                        </div>
                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-xs">
                            <span className="text-slate-400">
                              Tỷ trọng danh mục
                            </span>
                            <span className="font-bold text-slate-600">
                              {pct}%
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-2 rounded-full transition-all"
                              style={{ width: pct + "%", background: color }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Allocation pie */}
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
              <h2 className="mb-4 text-base font-black text-slate-900">
                Phân bổ loại tài sản
              </h2>
              {invPieData.length > 0 ? (
                <>
                  <div className="flex justify-center">
                    <PieChart width={160} height={160}>
                      <Pie
                        data={invPieData}
                        dataKey="value"
                        innerRadius={48}
                        outerRadius={72}
                        paddingAngle={4}
                        startAngle={90}
                        endAngle={-270}
                      >
                        {invPieData.map((e, i) => (
                          <Cell key={i} fill={e.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </div>
                  <div className="mt-4 space-y-2">
                    {invPieData.map((d) => (
                      <div
                        key={d.name}
                        className="flex items-center gap-2 text-xs"
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ background: d.color }}
                        />
                        <span className="flex-1 font-bold text-slate-600">
                          {d.name}
                        </span>
                        <span className="font-black text-slate-900">
                          {summary.investmentAssets > 0
                            ? Math.round(
                                (d.value / summary.investmentAssets) * 100,
                              )
                            : 0}
                          %
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="py-4 text-center text-sm text-slate-400">
                  Chưa có dữ liệu
                </p>
              )}
            </div>
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: Mục Tiêu
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "goals" && (
        <>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatMini
              label="Tổng mục tiêu"
              value={String(goals.length)}
              color="text-blue-600"
              bg="bg-blue-50"
              border="border-blue-100"
            />
            <StatMini
              label="Đã hoàn thành"
              value={String(completedGoals)}
              color="text-emerald-600"
              bg="bg-emerald-50"
              border="border-emerald-100"
            />
            <StatMini
              label="Tiến độ chung"
              value={`${goalReportScore}%`}
              color="text-indigo-600"
              bg="bg-indigo-50"
              border="border-indigo-100"
            />
            <StatMini
              label="Còn phải tích lũy"
              value={formatVND(goalRemainingTotal)}
              color="text-rose-600"
              bg="bg-rose-50"
              border="border-rose-100"
            />
          </section>

          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <SectionHeader
              icon={<Target size={20} />}
              title="Tiến độ mục tiêu"
              subtitle="Trạng thái từng mục tiêu tài chính"
            />
            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {goalMeta.length === 0 ? (
                <p className="col-span-3 py-6 text-center text-sm text-slate-400">
                  Chưa có mục tiêu nào.
                </p>
              ) : (
                goalMeta.map((g) => {
                  const effectiveCurrentAmount = g.effectiveCurrentAmount;
                  const remainingAmount = g.remaining;
                  const pct = g.pct;
                  const isComplete = pct >= 100;
                  const isNear = pct >= 75;
                  return (
                    <div
                      key={g.id}
                      className={
                        "rounded-2xl border p-4 " +
                        (isComplete
                          ? "border-emerald-100 bg-emerald-50/50"
                          : isNear
                            ? "border-blue-100 bg-blue-50/50"
                            : "border-slate-100 bg-slate-50")
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-black text-slate-900">{g.name}</p>
                        <span
                          className={
                            "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold " +
                            (isComplete
                              ? "bg-emerald-100 text-emerald-700"
                              : isNear
                                ? "bg-blue-100 text-blue-700"
                                : "bg-amber-100 text-amber-700")
                          }
                        >
                          {pct}%
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatVND(effectiveCurrentAmount)} /{" "}
                        {formatVND(g.targetAmount)}
                      </p>
                      <div className="mt-3 h-3 overflow-hidden rounded-full bg-white">
                        <div
                          className="h-3 rounded-full transition-all"
                          style={{
                            width: pct + "%",
                            background: isComplete
                              ? "#10b981"
                              : isNear
                                ? "#2563eb"
                                : "#f59e0b",
                          }}
                        />
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] font-bold">
                        <div className="rounded-xl bg-white px-2 py-1.5 text-slate-500">
                          Còn lại
                          <p className="mt-0.5 text-slate-900">
                            {formatVND(remainingAmount)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white px-2 py-1.5 text-slate-500">
                          Góp đề xuất
                          <p className="mt-0.5 text-blue-600">
                            {isComplete
                              ? "Đã xong"
                              : formatVND(g.suggestedMonthly) + "/tháng"}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB: AI Insights
          ══════════════════════════════════════════════════════════════════ */}
      {reportTab === "ai" && (
        <>
          {/* 4 engine insight blocks */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-linear-to-br from-violet-600 to-indigo-500 text-white shadow-lg shadow-violet-100">
                <Bot size={20} />
              </div>
              <div>
                <h2 className="text-lg font-black text-slate-900">
                  AI Financial Insights
                </h2>
                <p className="text-sm text-slate-500">
                  Phân tích thông minh từ dữ liệu thực tế
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <InsightBlock
                icon={<PieChartIcon size={18} />}
                title="Phân tích chi tiêu"
                tone={
                  smartBudget.adherenceScore >= 80
                    ? "good"
                    : smartBudget.adherenceScore >= 60
                      ? "warning"
                      : "danger"
                }
              >
                <p className="text-xs leading-5 opacity-80">
                  Điểm tuân thủ ngân sách:{" "}
                  <strong>{smartBudget.adherenceScore}/100</strong>.{" "}
                  {smartBudget.violations.length > 0
                    ? "Có " +
                      smartBudget.violations.length +
                      " danh mục vượt ngân sách. " +
                      smartBudget.violations
                        .map((v) => v.categoryName)
                        .join(", ") +
                      "."
                    : "Tất cả danh mục trong giới hạn ngân sách."}
                </p>
              </InsightBlock>

              <InsightBlock
                icon={<Sparkles size={18} />}
                title="Sức khoẻ tài chính"
                tone={
                  healthV2.grade === "A" || healthV2.grade === "B"
                    ? "good"
                    : healthV2.grade === "C"
                      ? "warning"
                      : "danger"
                }
              >
                <p className="text-xs leading-5 opacity-80">
                  Điểm: <strong>{healthV2.total}/100</strong> · Xếp hạng{" "}
                  <strong>{healthV2.grade}</strong> ({healthV2.label}).{" "}
                  {healthV2.factors
                    .slice(0, 2)
                    .map((f) => f.note)
                    .join(" ")}
                </p>
              </InsightBlock>

              <InsightBlock
                icon={<Brain size={18} />}
                title="Dự báo tài chính"
                tone={
                  forecast.expected.projectedSaving >= 0 ? "good" : "danger"
                }
              >
                <p className="text-xs leading-5 opacity-80">
                  Tháng tới: Thu{" "}
                  <strong>
                    {formatVND(forecast.expected.projectedIncome)}
                  </strong>{" "}
                  · Chi{" "}
                  <strong>
                    {formatVND(forecast.expected.projectedExpense)}
                  </strong>
                  . Dự kiến tiết kiệm{" "}
                  <strong>
                    {formatVND(forecast.expected.projectedSaving)}
                  </strong>
                  . Độ tin cậy: <strong>{forecast.confidenceLabel}</strong>.
                </p>
              </InsightBlock>

              <InsightBlock
                icon={<ShieldCheck size={18} />}
                title="Phân tích rủi ro"
                tone={
                  riskData.level === "low"
                    ? "good"
                    : riskData.level === "medium"
                      ? "warning"
                      : "danger"
                }
              >
                <p className="text-xs leading-5 opacity-80">
                  Rủi ro: <strong>{riskData.total}/100</strong> (
                  {riskData.label}).{" "}
                  {riskData.recommendations.slice(0, 1).join("")}
                </p>
              </InsightBlock>
            </div>
          </section>

          {/* Health score factors */}
          <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-6">
            <SectionHeader
              icon={<Zap size={20} />}
              title="Chi tiết điểm sức khoẻ tài chính"
              subtitle={
                "Tổng điểm: " + healthV2.total + "/100 · Hạng " + healthV2.grade
              }
            />
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {healthV2.factors.map((f) => (
                <div key={f.label} className="rounded-2xl bg-slate-50 p-4">
                  <div className="mb-2 flex justify-between text-xs">
                    <span className="font-bold text-slate-700">{f.label}</span>
                    <span className="font-black text-slate-900">
                      {f.score * f.weight}/{10 * f.weight}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200">
                    <div
                      className={
                        "h-2 rounded-full transition-all " +
                        (f.score >= 7
                          ? "bg-emerald-500"
                          : f.score >= 4
                            ? "bg-amber-400"
                            : "bg-rose-500")
                      }
                      style={{ width: (f.score / 10) * 100 + "%" }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{f.note}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Budget violations (conditional) */}
          {smartBudget.violations.length > 0 && (
            <section className="rounded-4xl border border-rose-100 bg-rose-50/50 p-6 shadow-sm">
              <SectionHeader
                icon={<AlertTriangle size={20} />}
                title={
                  "Vượt ngân sách · " +
                  smartBudget.violations.length +
                  " danh mục"
                }
                subtitle="Cần điều chỉnh chi tiêu ngay"
              />
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {smartBudget.violations.map((v) => (
                  <div
                    key={v.categoryId}
                    className="rounded-2xl border border-rose-200 bg-white p-4"
                  >
                    <p className="text-sm font-black text-rose-700">
                      {v.categoryName}
                    </p>
                    <p className="mt-1 text-xs text-rose-500">
                      Vượt {formatVND(v.overage)} (+
                      {Math.round(v.overagePercent)}%)
                    </p>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
                      <span>Hạn mức: {formatVND(v.budgetLimit)}</span>
                      <span className="font-bold text-rose-600">
                        Thực tế: {formatVND(v.actualSpend)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Risk recommendations */}
          {riskData.recommendations.length > 0 && (
            <section className="rounded-4xl border border-amber-100 bg-amber-50/50 p-6 shadow-sm">
              <SectionHeader
                icon={<ShieldCheck size={20} />}
                title="Khuyến nghị quản lý rủi ro"
                subtitle={
                  "Mức rủi ro: " +
                  riskData.label +
                  " (" +
                  riskData.total +
                  "/100)"
                }
              />
              <div className="mt-4 space-y-2">
                {riskData.recommendations.map((rec, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-2xl bg-white p-3"
                  >
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[10px] font-black text-amber-700">
                      {i + 1}
                    </span>
                    <p className="text-sm text-slate-600">{rec}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          Trung tâm xuất dữ liệu (always visible)
          ══════════════════════════════════════════════════════════════════ */}
      <section className="hidden rounded-4xl border border-slate-200 bg-white p-4 shadow-sm sm:block sm:p-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-linear-to-br from-slate-600 to-slate-700 text-white shadow-sm">
              <Download size={17} />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                Trung tâm xuất dữ liệu
              </h2>
              <p className="text-xs text-slate-500">
                CSV theo kỳ {label} · PDF in tab báo cáo đang mở
              </p>
            </div>
          </div>
          <div className="flex w-full gap-2 sm:w-auto sm:gap-3">
            <button
              onClick={exportCSV}
              disabled={!isReportPeriodValid}
              className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-bold text-slate-600 shadow-sm hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              <Download size={15} />
              Xuất CSV
            </button>
            <button
              onClick={exportPDF}
              disabled={!isReportPeriodValid}
              className="flex items-center gap-2 rounded-2xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-200/60 hover:bg-blue-700"
            >
              <FileText size={15} />
              Xuất PDF
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  sub,
  gradient,
  iconBg,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  gradient: string;
  iconBg: string;
  icon: React.ReactNode;
}) {
  // formatVND() output is unbounded in length (large net worth / investment
  // capital can produce a long digit string). Past a threshold, the normal
  // mobile clamp can no longer fit the value in a 2-column 375px card at a
  // readable size, so it steps down to a smaller (still legible) tier
  // instead of ever wrapping/clipping. Current real report values are well
  // under this threshold and use the normal tier.
  const amountSizeClass =
    value.length > 13
      ? "text-[clamp(0.72rem,3vw,0.95rem)]"
      : "text-[clamp(0.95rem,4.2vw,1.125rem)]";

  return (
    <div
      className={
        "w-[168px] shrink-0 snap-start rounded-2xl bg-linear-to-br p-3 shadow-sm sm:w-auto sm:min-w-0 sm:p-4 " +
        gradient
      }
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-wide text-white/80">
          {label}
        </p>
        <div
          className={
            "flex size-6 shrink-0 items-center justify-center rounded-lg text-white " +
            iconBg
          }
        >
          {icon}
        </div>
      </div>
      <p
        className={
          "mt-2 w-full whitespace-nowrap font-black leading-none tabular-nums text-white sm:text-lg " +
          amountSizeClass
        }
      >
        {value}
      </p>
      <p className="mt-1 min-h-8 whitespace-normal break-words text-[10px] leading-4 text-white/75 sm:min-h-0">
        {sub}
      </p>
    </div>
  );
}

function StatMini({
  label,
  value,
  secondaryValue,
  variant = "numeric",
  color,
  bg,
  border,
}: {
  label: string;
  value: string;
  secondaryValue?: string;
  variant?: "numeric" | "descriptive" | "periodAmount";
  color: string;
  bg: string;
  border: string;
}) {
  const numericSizeClass =
    value.length > 13
      ? "text-[clamp(0.72rem,3.3vw,1rem)]"
      : "text-[clamp(0.8rem,3.8vw,1.25rem)]";

  return (
    <div
      className={
        "@container min-w-0 rounded-2xl border p-3 sm:p-4 " + bg + " " + border
      }
    >
      <p className="text-[10px] font-bold leading-4 text-slate-500 sm:text-xs">
        {label}
      </p>

      {variant === "periodAmount" ? (
        <div className="mt-1.5 flex min-w-0 flex-col gap-0.5 sm:mt-2 @[220px]:flex-row @[220px]:items-baseline @[220px]:gap-1.5">
          <span className={"shrink-0 whitespace-nowrap text-sm font-black leading-tight sm:text-xs 2xl:text-sm " + color}>
            {value}
          </span>
          {secondaryValue && (
            <span
              className={
                "whitespace-nowrap text-[clamp(0.72rem,3.3vw,1rem)] font-black leading-tight tracking-tight tabular-nums sm:text-sm 2xl:text-base " +
                color
              }
            >
              <span aria-hidden="true" className="mr-1 hidden @[220px]:inline">·</span>
              {secondaryValue}
            </span>
          )}
        </div>
      ) : variant === "descriptive" ? (
        <p
          className={
            "mt-1.5 whitespace-normal break-words text-[clamp(0.9rem,4vw,1.1rem)] font-black leading-snug tracking-tight sm:mt-2 sm:text-xl sm:tracking-normal " +
            color
          }
        >
          {value}
        </p>
      ) : (
        <p
          className={
            "mt-1.5 whitespace-nowrap font-black leading-tight tracking-tight tabular-nums sm:mt-2 sm:text-xl sm:tracking-normal " +
            numericSizeClass +
            " " +
            color
          }
        >
          {value}
        </p>
      )}
    </div>
  );
}

function SectionHeader({
  icon,
  title,
  subtitle,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-blue-600 to-cyan-500 text-white shadow-sm shadow-blue-100 sm:size-11 sm:rounded-2xl sm:shadow-lg">
        {icon}
      </div>
      <div className="min-w-0">
        <h2 className="text-base font-black leading-tight text-slate-900 sm:text-lg">{title}</h2>
        <p className="mt-0.5 text-xs leading-4 text-slate-500 sm:mt-0 sm:text-sm sm:leading-normal">{subtitle}</p>
      </div>
    </div>
  );
}

function TrendCard({
  title,
  color,
  data,
  unit,
  positive,
}: {
  title: string;
  color: string;
  data: { v: number }[];
  unit: string;
  positive: boolean;
}) {
  const meaningfulData = data.filter((item) => item.v !== 0);
  const last = meaningfulData.at(-1)?.v ?? data.at(-1)?.v ?? 0;
  const prev = meaningfulData.at(-2)?.v ?? 0;
  const delta =
    prev !== 0 ? Math.round(((last - prev) / prev) * 1000) / 10 : null;
  const up = delta !== null && delta > 0;
  const chartData = data.map((d, i) => ({ i, v: d.v }));
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:rounded-4xl sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-black text-slate-900">{title}</p>
        {delta !== null && (
          <span
            className={
              "flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold " +
              (up === positive
                ? "bg-emerald-50 text-emerald-600"
                : "bg-rose-50 text-rose-500")
            }
          >
            {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      <p className="mt-3 text-2xl font-black" style={{ color }}>
        {last.toFixed(1)}
        {unit}
      </p>
      <div className="mt-3 h-16">
        {chartData.length > 1 ? (
          <ResponsiveContainer width="100%" height={64} minWidth={0}>
            <LineChart
              data={chartData}
              margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
            >
              <Line
                type="monotone"
                dataKey="v"
                stroke={color}
                strokeWidth={2.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            Không đủ dữ liệu
          </div>
        )}
      </div>
    </div>
  );
}

function CompareSection({
  title,
  data,
}: {
  title: string;
  data: {
    income: number | null;
    expense: number | null;
    cashFlow: number | null;
  };
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-black text-slate-500">{title}</p>
      <div className="grid grid-cols-3 gap-2">
        <DeltaChip label="Thu nhập" delta={data.income} positive />
        <DeltaChip label="Chi phí thật" delta={data.expense} positive={false} />
        <DeltaChip
          label="Dòng tiền thanh khoản"
          delta={data.cashFlow}
          positive
        />
      </div>
    </div>
  );
}

function DeltaChip({
  label,
  delta,
  positive,
}: {
  label: string;
  delta: number | null;
  positive: boolean;
}) {
  if (delta === null)
    return (
      <div className="rounded-2xl bg-slate-50 p-3 text-center">
        <p className="text-xs font-bold text-slate-400">{label}</p>
        <p className="mt-1 text-sm font-black text-slate-400">—</p>
      </div>
    );
  const up = delta > 0;
  const good = up === positive;
  return (
    <div
      className={
        "rounded-2xl p-3 text-center " + (good ? "bg-emerald-50" : "bg-rose-50")
      }
    >
      <p
        className={
          "text-xs font-bold " + (good ? "text-emerald-600" : "text-rose-500")
        }
      >
        {label}
      </p>
      <p
        className={
          "mt-1 flex items-center justify-center gap-0.5 text-sm font-black " +
          (good ? "text-emerald-600" : "text-rose-500")
        }
      >
        {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
        {up ? "+" : ""}
        {delta}%
      </p>
    </div>
  );
}

function ReportSignal({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone: "good" | "warning" | "danger";
}) {
  const styles = {
    good: "border-emerald-100 bg-emerald-50 text-emerald-700",
    warning: "border-amber-100 bg-amber-50 text-amber-700",
    danger: "border-rose-100 bg-rose-50 text-rose-700",
  };

  return (
    <div className={"rounded-2xl border p-4 " + styles[tone]}>
      <p className="text-[10px] font-black uppercase tracking-wide opacity-70">
        {label}
      </p>
      <p className="mt-1 text-lg font-black">{value}</p>
      <p className="mt-1 text-xs leading-5 opacity-80">{note}</p>
    </div>
  );
}

function InsightSummaryCard({
  icon,
  title,
  value,
  note,
  tone,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  note: string;
  tone: "good" | "warning" | "danger";
}) {
  const styles = {
    good: "border-emerald-100 bg-emerald-50 text-emerald-700",
    warning: "border-amber-100 bg-amber-50 text-amber-700",
    danger: "border-rose-100 bg-rose-50 text-rose-700",
  };

  return (
    <div className={"w-[252px] shrink-0 snap-start rounded-3xl border p-4 shadow-sm sm:w-auto sm:p-5 " + styles[tone]}>
      <div className="flex items-center gap-2.5 sm:gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/70 sm:size-10 sm:rounded-2xl">
          {icon}
        </div>
        <div>
          <p className="text-xs font-black uppercase tracking-wide opacity-70">
            {title}
          </p>
          <p className="mt-0.5 whitespace-nowrap text-xl font-black tabular-nums sm:text-2xl">{value}</p>
        </div>
      </div>
      <p className="mt-2 line-clamp-2 text-xs leading-5 opacity-90 sm:mt-3 sm:line-clamp-none sm:text-sm sm:leading-6">{note}</p>
    </div>
  );
}

function InsightBlock({
  icon,
  title,
  tone,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  tone: "good" | "warning" | "danger";
  children: React.ReactNode;
}) {
  const styles = {
    good: "border-emerald-100 bg-emerald-50 text-emerald-700",
    warning: "border-amber-100 bg-amber-50 text-amber-700",
    danger: "border-rose-100 bg-rose-50 text-rose-700",
  };
  return (
    <div className={"rounded-2xl border p-4 " + styles[tone]}>
      <div className="mb-2 flex items-center gap-2">
        <div className="mt-0.5 shrink-0">{icon}</div>
        <p className="text-sm font-black">{title}</p>
      </div>
      {children}
    </div>
  );
}
