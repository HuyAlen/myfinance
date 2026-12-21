"use client";

import { WalletIdentity, WalletSelectPreview, type WalletLogoIdentity } from "@/src/components/wallets/WalletBrandLogo";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BriefcaseBusiness,
  Edit3,
  Landmark,
  Plus,
  RefreshCw,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import FinanceOverviewKpiCard from "@/src/components/ui/FinanceOverviewKpiCard";
import ConfirmDialog, {
  type PendingConfirm,
} from "@/src/components/ui/ConfirmDialog";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import {
  calculateForexPerformanceAsOf,
  calculateForexPerformanceSnapshot,
} from "@/src/services/finance/financeCalculations";
import { getEndOfISODateInTimeZone } from "@/src/lib/date/calendarDate";
import { parseFocusId } from "@/src/lib/navigation/financeNavigation";
import {
  getInvestmentCapitalMovementInvestmentId,
  getInvestmentCapitalMovementKind,
} from "@/src/lib/transactions/transactionClassification";
import {
  addForexAccount,
  addForexCashTransaction,
  addInvestment,
  createInvestmentCapitalMovement,
  deleteForexAccount,
  deleteForexCashTransaction,
  deleteInvestment,
  getForexAccounts,
  getForexBalanceSnapshotsUpTo,
  getForexCashTransactions,
  getInvestmentCapitalMovements,
  getInvestments,
  getWallets,
  updateForexAccount,
  updateForexCashTransaction,
  updateInvestment,
} from "@/src/services/finance/financeStorage";
import type {
  ForexAccount,
  ForexAccountStatus,
  ForexBalanceSnapshot,
  ForexCashTransaction,
  ForexCashTransactionType,
  Investment,
  InvestmentType,
  Transaction,
  Wallet as FinanceWallet,
} from "@/src/types/finance";

type AccountFormState = {
  id: string;
  name: string;
  broker: string;
  accountNumber: string;
  status: ForexAccountStatus;
  openedAt: string;
  notes: string;
  currentEquity: string;
};

type TransactionFormState = {
  id: string;
  forexAccountId: string;
  walletId: string;
  type: ForexCashTransactionType;
  amount: string;
  fee: string;
  transactionDate: string;
  transactionTime: string;
  notes: string;
};

type PortfolioFormState = {
  id: string;
  name: string;
  type: InvestmentType;
  symbol: string;
  investedAmount: string;
  currentValue: string;
  purchaseDate: string;
  notes: string;
};

type PortfolioCapitalFormState = {
  investmentId: string;
  walletId: string;
  type: "deposit" | "withdraw";
  amount: string;
  transactionDate: string;
  note: string;
};

type AccountCashMetric = ForexAccount & {
  deposits: number;
  withdrawals: number;
  tradingProfitLoss: number | null;
  transactionCount: number;
  periodBalance: number | null;
  hasAsOfPerformance: boolean;
  historicalBalanceMissing: boolean;
};

type InvestmentPageData = {
  investments: Investment[];
  capitalMovements: Transaction[];
  accounts: ForexAccount[];
  transactions: ForexCashTransaction[];
  balanceSnapshots: ForexBalanceSnapshot[];
  wallets: FinanceWallet[];
  periodKey: string;
  loadError: string | null;
};

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

const INVESTMENT_DOMAIN_LOAD_TIMEOUT_MS = 10_000;
const INVESTMENT_DOMAIN_INITIAL_RETRY_DELAY_MS = 750;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function withInvestmentDomainLoadTimeout<T>(
  label: string,
  request: PromiseLike<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} phản hồi quá lâu. Vui lòng thử lại.`));
    }, INVESTMENT_DOMAIN_LOAD_TIMEOUT_MS);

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

function toLocalDateInputValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function today(): string {
  return toLocalDateInputValue();
}

function nowTime(): string {
  return new Date().toTimeString().slice(0, 5);
}

function createEmptyAccountForm(): AccountFormState {
  return {
    id: "",
    name: "",
    broker: "",
    accountNumber: "",
    status: "active",
    openedAt: today(),
    notes: "",
    currentEquity: "",
  };
}

function createEmptyTransactionForm(
  forexAccountId = "",
  walletId = "",
): TransactionFormState {
  return {
    id: "",
    forexAccountId,
    walletId,
    type: "deposit",
    amount: "",
    fee: "0",
    transactionDate: today(),
    transactionTime: nowTime(),
    notes: "",
  };
}

function createEmptyPortfolioForm(): PortfolioFormState {
  return {
    id: "",
    name: "",
    type: "stock",
    symbol: "",
    investedAmount: "",
    currentValue: "",
    purchaseDate: today(),
    notes: "",
  };
}

function createEmptyPortfolioCapitalForm(
  investmentId = "",
  walletId = "",
  type: "deposit" | "withdraw" = "deposit",
): PortfolioCapitalFormState {
  return {
    investmentId,
    walletId,
    type,
    amount: "",
    transactionDate: today(),
    note: "",
  };
}

function getInvestmentTypeLabel(type: InvestmentType): string {
  if (type === "stock") return "Cổ phiếu";
  if (type === "crypto") return "Tài sản mã hóa";
  if (type === "fund") return "Quỹ / ETF";
  if (type === "gold") return "Vàng";
  return "Khác";
}

function formatMoney(value: number, currency = "VND"): string {
  try {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "VND" ? 0 : 2,
    }).format(value);
  } catch {
    return `${value.toLocaleString("vi-VN")} ${currency}`;
  }
}

function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function formatTransactionDateTime(transaction: ForexCashTransaction): string {
  const [year, month, day] = transaction.transactionDate.split("-");
  const date =
    year && month && day
      ? `${day}/${month}/${year}`
      : transaction.transactionDate;
  return `${date} · ${transaction.transactionTime}`;
}

function normalizeTimeInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function validatePortfolioForm(form: PortfolioFormState): string | null {
  if (!form.name.trim()) return "Vui lòng nhập tên khoản đầu tư.";
  const investedAmount = Number(form.investedAmount);
  const currentValue = Number(form.currentValue);
  if (!Number.isFinite(investedAmount) || investedAmount < 0) {
    return "Vốn đầu tư phải là số không âm.";
  }
  if (!Number.isFinite(currentValue) || currentValue < 0) {
    return "Giá trị hiện tại phải là số không âm.";
  }
  return null;
}

function validatePortfolioCapitalForm(
  form: PortfolioCapitalFormState,
): string | null {
  if (!form.investmentId) return "Không tìm thấy khoản đầu tư.";
  if (!form.walletId) return "Vui lòng chọn ví nguồn hoặc ví nhận.";
  const amount = Number(form.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Số tiền phải lớn hơn 0.";
  }
  if (!form.transactionDate) return "Vui lòng chọn ngày giao dịch.";
  return null;
}

function validateAccountForm(form: AccountFormState): string | null {
  if (!form.name.trim()) return "Vui lòng nhập tên tài khoản.";
  if (!form.broker.trim()) return "Vui lòng nhập sàn hoặc nền tảng.";
  if (form.currentEquity.trim()) {
    const balance = Number(form.currentEquity);
    if (!Number.isFinite(balance) || balance < 0) {
      return "Số dư hiện tại phải là số không âm.";
    }
  }
  return null;
}

function validateTransactionForm(form: TransactionFormState): string | null {
  if (!form.forexAccountId) return "Vui lòng chọn tài khoản ngoại hối.";
  if (!form.walletId) return "Vui lòng chọn ví nguồn hoặc ví nhận.";
  const amount = Number(form.amount);
  const fee = Number(form.fee || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Số tiền phải lớn hơn 0.";
  }
  if (!Number.isFinite(fee) || fee < 0) {
    return "Phí không hợp lệ.";
  }
  if (!form.transactionDate) return "Vui lòng chọn ngày giao dịch.";
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(form.transactionTime);
  if (!timeMatch) {
    return "Giờ giao dịch phải theo định dạng HH:mm.";
  }
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour > 23 || minute > 59) {
    return "Giờ giao dịch không hợp lệ.";
  }
  if (form.type === "withdrawal" && fee > amount) {
    return "Phí rút không được lớn hơn số tiền rút.";
  }
  return null;
}

function getAccountStatusLabel(status: ForexAccount["status"]) {
  if (status === "active") return "Đang hoạt động";
  if (status === "inactive") return "Tạm ngưng";
  return "Đã lưu trữ";
}

export default function InvestmentsPage() {
  const searchParams = useSearchParams();
  const { dateRange, filterLabel } = useDateFilter();
  const periodCutoffAt = useMemo(
    () => getEndOfISODateInTimeZone(dateRange.endDate),
    [dateRange.endDate],
  );
  const periodKey = `${dateRange.startDate}:${dateRange.endDate}:${periodCutoffAt}`;
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [capitalMovements, setCapitalMovements] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<ForexAccount[]>([]);
  const [transactions, setTransactions] = useState<ForexCashTransaction[]>([]);
  const [balanceSnapshots, setBalanceSnapshots] = useState<ForexBalanceSnapshot[]>([]);
  const [loadedPeriodKey, setLoadedPeriodKey] = useState<string | null>(null);
  const [wallets, setWallets] = useState<FinanceWallet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [portfolioForm, setPortfolioForm] = useState<PortfolioFormState>(
    createEmptyPortfolioForm,
  );
  const [portfolioCapitalForm, setPortfolioCapitalForm] =
    useState<PortfolioCapitalFormState>(() => createEmptyPortfolioCapitalForm());
  const [accountForm, setAccountForm] = useState<AccountFormState>(
    createEmptyAccountForm,
  );
  const [transactionForm, setTransactionForm] = useState<TransactionFormState>(
    () => createEmptyTransactionForm(),
  );
  const [portfolioModalOpen, setPortfolioModalOpen] = useState(false);
  const [portfolioCapitalModalOpen, setPortfolioCapitalModalOpen] =
    useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [transactionModalOpen, setTransactionModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingConfirm | null>(
    null,
  );
  const hasLoadedSnapshotRef = useRef(false);
  const periodRequestRef = useRef({
    cutoffAt: periodCutoffAt,
    periodKey,
  });
  useEffect(() => {
    periodRequestRef.current = { cutoffAt: periodCutoffAt, periodKey };
  }, [periodCutoffAt, periodKey]);
  const isReloadingRef = useRef(false);
  const pendingReloadRef = useRef(false);
  const pendingReloadAttemptsRef = useRef(1);
  const mountedRef = useRef(true);
  const { toast } = useToast();

  const fetchInvestmentPageData = useCallback(async (): Promise<InvestmentPageData> => {
    const requestedPeriod = periodRequestRef.current;

    if (!isSupabaseConfigured) {
      return {
        investments: [],
        capitalMovements: [],
        accounts: [],
        transactions: [],
        balanceSnapshots: [],
        wallets: [],
        periodKey: requestedPeriod.periodKey,
        loadError: "Supabase chưa được cấu hình.",
      };
    }

    const investmentsRequest = withInvestmentDomainLoadTimeout(
      "Danh mục đầu tư",
      getInvestments(),
    );
    const capitalMovementsRequest = withInvestmentDomainLoadTimeout(
      "Lịch sử nạp/rút vốn đầu tư",
      getInvestmentCapitalMovements(),
    );
    const walletsRequest = withInvestmentDomainLoadTimeout("Danh sách ví", getWallets());
    const accountsRequest = withInvestmentDomainLoadTimeout(
      "Tài khoản ngoại hối",
      getForexAccounts(),
    );
    const transactionsRequest = withInvestmentDomainLoadTimeout(
      "Lịch sử nạp/rút ngoại hối",
      getForexCashTransactions(),
    );
    const balanceSnapshotsRequest = withInvestmentDomainLoadTimeout(
      "Lịch sử số dư ngoại hối",
      getForexBalanceSnapshotsUpTo(requestedPeriod.cutoffAt),
    );

    const [
      loadedInvestments,
      loadedCapitalMovements,
      loadedWallets,
      loadedAccounts,
      loadedTransactions,
      loadedBalanceSnapshots,
    ] = await Promise.all([
      investmentsRequest,
      capitalMovementsRequest,
      walletsRequest,
      accountsRequest,
      transactionsRequest,
      balanceSnapshotsRequest,
    ]);

    return {
      investments: loadedInvestments,
      capitalMovements: loadedCapitalMovements,
      accounts: loadedAccounts,
      transactions: loadedTransactions,
      balanceSnapshots: loadedBalanceSnapshots,
      wallets: loadedWallets,
      periodKey: requestedPeriod.periodKey,
      loadError: null,
    };
  }, []);

  const applyInvestmentPageData = useCallback((data: InvestmentPageData) => {
    setInvestments(data.investments);
    setCapitalMovements(data.capitalMovements);
    setAccounts(data.accounts);
    setTransactions(data.transactions);
    setBalanceSnapshots(data.balanceSnapshots);
    setLoadedPeriodKey(data.periodKey);
    setWallets(data.wallets);
    setLoadError(data.loadError);
    if (!data.loadError) hasLoadedSnapshotRef.current = true;
  }, []);

  const reload = useCallback(
    async (attempts = 1): Promise<boolean> => {
      if (isReloadingRef.current) {
        pendingReloadRef.current = true;
        pendingReloadAttemptsRef.current = Math.max(
          pendingReloadAttemptsRef.current,
          attempts,
        );
        return false;
      }

      isReloadingRef.current = true;
      let finalSuccess = false;

      try {
        let requestedAttempts = attempts;
        do {
          pendingReloadRef.current = false;
          pendingReloadAttemptsRef.current = 1;

          if (!hasLoadedSnapshotRef.current) setIsLoading(true);
          setLoadError(null);

          let lastError: unknown = null;
          let succeeded = false;

          for (let attempt = 0; attempt < requestedAttempts; attempt += 1) {
            try {
              const data = await fetchInvestmentPageData();
              if (!mountedRef.current) return false;
              if (data.loadError) throw new Error(data.loadError);

              applyInvestmentPageData(data);
              succeeded = true;
              finalSuccess = true;
              break;
            } catch (error) {
              lastError = error;
              if (attempt + 1 < requestedAttempts) {
                await sleep(INVESTMENT_DOMAIN_INITIAL_RETRY_DELAY_MS);
                if (!mountedRef.current) return false;
              }
            }
          }

          if (!succeeded && mountedRef.current) {
            setLoadError(
              lastError instanceof Error
                ? lastError.message
                : "Không thể tải dữ liệu đầu tư.",
            );
          }

          if (mountedRef.current) setIsLoading(false);

          requestedAttempts = pendingReloadAttemptsRef.current;
        } while (pendingReloadRef.current && mountedRef.current);
      } finally {
        isReloadingRef.current = false;
      }

      return finalSuccess;
    },
    [applyInvestmentPageData, fetchInvestmentPageData],
  );

  useEffect(() => {
    mountedRef.current = true;
    void reload(2);

    return () => {
      mountedRef.current = false;
    };
  }, [periodKey, reload]);

  useEffect(() => {
    const recover = () => {
      void reload(1);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") recover();
    };

    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [reload]);

  // REALTIME-NAV-INTEGRITY-1: reuse the app-level, user-scoped realtime
  // channel instead of owning a second unfiltered Supabase subscription.
  // Wallets are a direct dependency too: Forex deposit/withdraw previews and
  // selectors must refresh when a wallet changes elsewhere in the app.
  const requestInvestmentRealtimeRefresh = useCallback(() => {
    void reload();
  }, [reload]);
  useRealtimeTable(
    [
      "investments",
      "transactions",
      "forex_accounts",
      "forex_cash_transactions",
      "wallets",
    ],
    requestInvestmentRealtimeRefresh,
  );

  const focusQuery = searchParams.toString();
  const focusParams = useMemo(
    () => new URLSearchParams(focusQuery),
    [focusQuery],
  );
  const focusedInvestmentId = parseFocusId(focusParams, "investmentId");
  const focusedForexAccountId = parseFocusId(focusParams, "forexAccountId");

  useEffect(() => {
    if (isLoading) return;
    const targetId = focusedInvestmentId
      ? `investment-${focusedInvestmentId}`
      : focusedForexAccountId
        ? `forex-account-${focusedForexAccountId}`
        : null;
    if (!targetId) return;

    const target = document.getElementById(targetId);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusedForexAccountId, focusedInvestmentId, isLoading]);

  const portfolioSummary = useMemo(() => {
    const invested = investments.reduce(
      (sum, investment) => sum + investment.investedAmount,
      0,
    );
    const currentValue = investments.reduce(
      (sum, investment) => sum + investment.currentValue,
      0,
    );
    const profitLoss = currentValue - invested;
    const roi = invested > 0 ? (profitLoss / invested) * 100 : null;

    return {
      count: investments.length,
      invested,
      currentValue,
      profitLoss,
      roi,
    };
  }, [investments]);

  const periodPortfolioCapitalMovements = useMemo(
    () =>
      capitalMovements.filter(
        (movement) =>
          movement.date >= dateRange.startDate &&
          movement.date <= dateRange.endDate,
      ),
    [capitalMovements, dateRange.endDate, dateRange.startDate],
  );

  const portfolioCapitalByInvestmentId = useMemo(() => {
    const metrics = new Map<
      string,
      { deposits: number; withdrawals: number; count: number }
    >();

    for (const movement of periodPortfolioCapitalMovements) {
      const investmentId =
        getInvestmentCapitalMovementInvestmentId(movement);
      const kind = getInvestmentCapitalMovementKind(movement);
      if (!investmentId || !kind) continue;
      const current = metrics.get(investmentId) ?? {
        deposits: 0,
        withdrawals: 0,
        count: 0,
      };
      if (kind === "deposit") current.deposits += movement.amount;
      else current.withdrawals += movement.amount;
      current.count += 1;
      metrics.set(investmentId, current);
    }

    return metrics;
  }, [periodPortfolioCapitalMovements]);

  const portfolioCapitalHistoryByInvestmentId = useMemo(() => {
    const history = new Map<string, Transaction[]>();
    for (const movement of capitalMovements) {
      const investmentId =
        getInvestmentCapitalMovementInvestmentId(movement);
      if (!investmentId) continue;
      const rows = history.get(investmentId) ?? [];
      rows.push(movement);
      history.set(investmentId, rows);
    }
    return history;
  }, [capitalMovements]);

  const portfolioFormHasCapitalHistory = Boolean(
    portfolioForm.id &&
      (portfolioCapitalHistoryByInvestmentId.get(portfolioForm.id)?.length ??
        0) > 0,
  );

  const activePortfolioCapitalInvestment =
    investments.find(
      (investment) => investment.id === portfolioCapitalForm.investmentId,
    ) ?? null;

  // FOREX-BALANCE-ASOF-1C: the combined investment headline remains an
  // explicitly current value because Portfolio has no historical snapshot
  // model yet. Forex Balance/Profit below are period-aware and never borrow
  // today's currentEquity for a historical cutoff.
  const currentForexPerformance = useMemo(
    () => calculateForexPerformanceSnapshot(accounts, transactions),
    [accounts, transactions],
  );

  const periodDataReady = loadedPeriodKey === periodKey;

  const periodTransactions = useMemo(
    () =>
      transactions.filter(
        (transaction) =>
          transaction.transactionDate >= dateRange.startDate &&
          transaction.transactionDate <= dateRange.endDate,
      ),
    [dateRange.endDate, dateRange.startDate, transactions],
  );

  const forexPerformance = useMemo(
    () =>
      periodDataReady
        ? calculateForexPerformanceAsOf({
            forexAccounts: accounts,
            forexCashTransactions: transactions,
            balanceSnapshots,
            asOfDate: dateRange.endDate,
            cutoffAt: periodCutoffAt,
          })
        : null,
    [
      accounts,
      balanceSnapshots,
      dateRange.endDate,
      periodCutoffAt,
      periodDataReady,
      transactions,
    ],
  );

  const accountMetrics = useMemo<AccountCashMetric[]>(() => {
    const performanceByAccountId = new Map(
      (forexPerformance?.accounts ?? []).map((metric) => [
        metric.accountId,
        metric,
      ]),
    );
    const periodCashByAccountId = new Map<
      string,
      { deposits: number; withdrawals: number; transactionCount: number }
    >();

    for (const transaction of periodTransactions) {
      const metric = periodCashByAccountId.get(transaction.forexAccountId) ?? {
        deposits: 0,
        withdrawals: 0,
        transactionCount: 0,
      };
      if (transaction.type === "deposit") metric.deposits += transaction.amount;
      else metric.withdrawals += transaction.amount;
      metric.transactionCount += 1;
      periodCashByAccountId.set(transaction.forexAccountId, metric);
    }

    return accounts.map((account) => {
      const metric = performanceByAccountId.get(account.id);
      const periodCash = periodCashByAccountId.get(account.id);
      return {
        ...account,
        deposits: periodCash?.deposits ?? 0,
        withdrawals: periodCash?.withdrawals ?? 0,
        tradingProfitLoss: metric?.profitLoss ?? null,
        transactionCount: periodCash?.transactionCount ?? 0,
        periodBalance: metric?.balance ?? null,
        hasAsOfPerformance: Boolean(metric),
        historicalBalanceMissing: Boolean(metric && metric.balance === null),
      };
    });
  }, [accounts, forexPerformance?.accounts, periodTransactions]);

  const summary = useMemo(
    () => ({
      accountCount: forexPerformance?.accountCount ?? 0,
      totalBalance: forexPerformance?.totalBalance ?? null,
      currentExposure: currentForexPerformance.assetValue,
      totalProfitLoss: forexPerformance?.profitLoss ?? null,
      hasCompleteBalance: forexPerformance?.hasCompleteBalance ?? false,
      accountsMissingBalance: forexPerformance?.accountsMissingBalance ?? 0,
      periodDataReady,
    }),
    [currentForexPerformance.assetValue, forexPerformance, periodDataReady],
  );

  function openCreatePortfolioInvestment() {
    setPortfolioForm(createEmptyPortfolioForm());
    setSaveError(null);
    setPortfolioModalOpen(true);
  }

  function openEditPortfolioInvestment(investment: Investment) {
    setPortfolioForm({
      id: investment.id,
      name: investment.name,
      type: investment.type,
      symbol: investment.symbol ?? "",
      investedAmount: String(investment.investedAmount),
      currentValue: String(investment.currentValue),
      purchaseDate: investment.purchaseDate ?? "",
      notes: investment.notes ?? "",
    });
    setSaveError(null);
    setPortfolioModalOpen(true);
  }

  async function submitPortfolioInvestment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    const validationError = validatePortfolioForm(portfolioForm);
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    const existing = investments.find(
      (investment) => investment.id === portfolioForm.id,
    );
    const payload: Investment = {
      ...existing,
      id: portfolioForm.id || crypto.randomUUID(),
      name: portfolioForm.name.trim(),
      type: portfolioForm.type,
      symbol: portfolioForm.symbol.trim() || undefined,
      investedAmount: Number(portfolioForm.investedAmount),
      currentValue: Number(portfolioForm.currentValue),
      purchaseDate: portfolioForm.purchaseDate || undefined,
      notes: portfolioForm.notes.trim() || undefined,
    };

    setIsSaving(true);
    setSaveError(null);

    try {
      const result = portfolioForm.id
        ? await updateInvestment(payload)
        : await addInvestment(payload);
      if (result.error) throw new Error(result.error);

      await reload();
      setPortfolioModalOpen(false);
      toast({
        variant: "success",
        message: portfolioForm.id
          ? "Đã cập nhật khoản đầu tư."
          : "Đã thêm khoản đầu tư.",
      });
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Không thể lưu khoản đầu tư.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function openPortfolioCapitalMovement(
    investment: Investment,
    type: "deposit" | "withdraw",
  ) {
    setPortfolioCapitalForm(
      createEmptyPortfolioCapitalForm(
        investment.id,
        wallets[0]?.id ?? "",
        type,
      ),
    );
    setSaveError(null);
    setPortfolioCapitalModalOpen(true);
  }

  async function submitPortfolioCapitalMovement(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (isSaving) return;

    const validationError =
      validatePortfolioCapitalForm(portfolioCapitalForm);
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    const investment = investments.find(
      (item) => item.id === portfolioCapitalForm.investmentId,
    );
    const wallet = wallets.find(
      (item) => item.id === portfolioCapitalForm.walletId,
    );
    if (!investment) {
      setSaveError("Không tìm thấy khoản đầu tư.");
      return;
    }
    if (!wallet) {
      setSaveError("Không tìm thấy ví nguồn hoặc ví nhận.");
      return;
    }

    const amount = Number(portfolioCapitalForm.amount);
    if (
      portfolioCapitalForm.type === "deposit" &&
      wallet.balance < amount
    ) {
      setSaveError("Số dư ví không đủ để nạp vốn đầu tư.");
      return;
    }
    if (
      portfolioCapitalForm.type === "withdraw" &&
      (investment.investedAmount < amount ||
        investment.currentValue < amount)
    ) {
      setSaveError(
        "Vốn hoặc giá trị hiện tại của khoản đầu tư không đủ để rút số tiền này.",
      );
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const result = await createInvestmentCapitalMovement({
        transactionId: crypto.randomUUID(),
        investmentId: investment.id,
        walletId: wallet.id,
        type: portfolioCapitalForm.type,
        amount,
        date: portfolioCapitalForm.transactionDate,
        note: portfolioCapitalForm.note.trim() || null,
      });
      if (result.error) throw new Error(result.error);

      await reload();
      setPortfolioCapitalModalOpen(false);
      toast({
        variant: "success",
        message:
          portfolioCapitalForm.type === "deposit"
            ? "Đã nạp vốn đầu tư và cập nhật số dư ví."
            : "Đã rút vốn đầu tư và cập nhật số dư ví.",
      });
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Không thể ghi nhận dòng vốn đầu tư.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function requestDeletePortfolioInvestment(investment: Investment) {
    setPendingAction({
      title: "Xóa khoản đầu tư?",
      description: `${investment.name} sẽ bị xóa khỏi danh mục đầu tư. Dữ liệu Ngoại hối không bị ảnh hưởng.`,
      variant: "danger",
      onConfirm: async () => {
        const result = await deleteInvestment(investment.id);
        if (result.error) {
          toast({ variant: "error", message: result.error });
          return;
        }

        await reload();
        toast({ variant: "success", message: "Đã xóa khoản đầu tư." });
      },
    });
  }

  function openCreateAccount() {
    setAccountForm(createEmptyAccountForm());
    setSaveError(null);
    setAccountModalOpen(true);
  }

  function openEditAccount(account: ForexAccount) {
    setAccountForm({
      id: account.id,
      name: account.name,
      broker: account.broker,
      accountNumber: account.accountNumber ?? "",
      status: account.status,
      openedAt: account.openedAt ?? "",
      notes: account.notes ?? "",
      currentEquity:
        account.currentEquity == null ? "" : String(account.currentEquity),
    });
    setSaveError(null);
    setAccountModalOpen(true);
  }

  function openCreateTransaction(
    accountId = accounts[0]?.id ?? "",
    type: ForexCashTransactionType = "deposit",
  ) {
    setTransactionForm({
      ...createEmptyTransactionForm(accountId, wallets[0]?.id ?? ""),
      type,
    });
    setSaveError(null);
    setTransactionModalOpen(true);
  }

  function openEditTransaction(transaction: ForexCashTransaction) {
    setTransactionForm({
      id: transaction.id,
      forexAccountId: transaction.forexAccountId,
      walletId: transaction.walletId,
      type: transaction.type,
      amount: String(transaction.amount),
      fee: String(transaction.fee),
      transactionDate: transaction.transactionDate,
      transactionTime: transaction.transactionTime,
      notes: transaction.notes ?? "",
    });
    setSaveError(null);
    setTransactionModalOpen(true);
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    const validationError = validateAccountForm(accountForm);
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      const account = {
        id: accountForm.id || crypto.randomUUID(),
        name: accountForm.name.trim(),
        broker: accountForm.broker.trim(),
        accountNumber: accountForm.accountNumber.trim() || undefined,
        currency: "VND",
        status: accountForm.status,
        openedAt: accountForm.openedAt || undefined,
        notes: accountForm.notes.trim() || undefined,
        currentEquity:
          accountForm.currentEquity.trim() === ""
            ? null
            : Number(accountForm.currentEquity),
      };

      // DATA-INTEGRITY-2: account ownership/user_id mapping lives in the
      // storage boundary. Direct table inserts here previously omitted the
      // required user_id and bypassed the canonical write path.
      const result = accountForm.id
        ? await updateForexAccount(account)
        : await addForexAccount(account);

      if (result.error) throw new Error(result.error);

      await reload();
      setAccountModalOpen(false);
      toast({
        variant: "success",
        message: accountForm.id
          ? "Đã cập nhật tài khoản ngoại hối."
          : "Đã thêm tài khoản ngoại hối.",
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Không thể lưu tài khoản ngoại hối.";

      if (
        message.toLowerCase().includes("current_equity") ||
        message.toLowerCase().includes("column")
      ) {
        setSaveError(
          "Cột current_equity chưa tồn tại trong bảng forex_accounts. Hãy chạy tập lệnh SQL cập nhật cơ sở dữ liệu được cung cấp bên dưới.",
        );
      } else {
        setSaveError(message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    const validationError = validateTransactionForm(transactionForm);
    if (validationError) {
      setSaveError(validationError);
      return;
    }

    const amount = Number(transactionForm.amount);
    const fee = Number(transactionForm.fee || 0);
    const id = transactionForm.id || crypto.randomUUID();

    setIsSaving(true);
    setSaveError(null);

    try {
      const transaction: ForexCashTransaction = {
        id,
        forexAccountId: transactionForm.forexAccountId,
        walletId: transactionForm.walletId,
        type: transactionForm.type,
        amount,
        currency: "VND",
        fee,
        transactionDate: transactionForm.transactionDate,
        transactionTime: transactionForm.transactionTime,
        notes: transactionForm.notes.trim() || undefined,
      };
      const result = transactionForm.id
        ? await updateForexCashTransaction(transaction)
        : await addForexCashTransaction(transaction);

      if (result.error) throw new Error(result.error);

      await reload();
      setTransactionModalOpen(false);
      toast({
        variant: "success",
        message: transactionForm.id
          ? "Đã cập nhật giao dịch ngoại hối."
          : transactionForm.type === "deposit"
            ? "Đã ghi nhận nạp tiền vào ngoại hối."
            : "Đã ghi nhận rút tiền từ ngoại hối.",
      });
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Không thể lưu giao dịch ngoại hối.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function requestDeleteAccount(account: ForexAccount) {
    setPendingAction({
      title: "Xóa tài khoản ngoại hối?",
      description: `Tài khoản ${account.name} và lịch sử liên quan sẽ được xóa trong một giao dịch an toàn; số dư ví được hoàn tác tương ứng.`,
      variant: "danger",
      onConfirm: async () => {
        // Correctness boundary is centralized in financeStorage: the storage
        // method is fail-closed and routes exclusively through the atomic RPC.
        const result = await deleteForexAccount(account.id);

        if (result.error) {
          toast({ variant: "error", message: result.error });
          return;
        }

        await reload();
        toast({ variant: "success", message: "Đã xóa tài khoản ngoại hối." });
      },
    });
  }

  function requestDeleteTransaction(transaction: ForexCashTransaction) {
    setPendingAction({
      title: "Xóa giao dịch nạp/rút?",
      description:
        "Giao dịch sẽ bị xóa và số dư ví liên kết được hoàn tác theo RPC.",
      variant: "danger",
      onConfirm: async () => {
        const result = await deleteForexCashTransaction(transaction.id);

        if (result.error) {
          toast({ variant: "error", message: result.error });
          return;
        }

        await reload();
        toast({ variant: "success", message: "Đã xóa giao dịch ngoại hối." });
      },
    });
  }

  return (
    <section className="space-y-3.5 overflow-x-hidden sm:space-y-6">
      <section data-investments-overview="true" className="overflow-hidden rounded-2xl border border-[#DCE6EF] bg-white shadow-[0_6px_18px_rgba(54,83,107,0.07)] sm:rounded-4xl">
        <div className="bg-linear-to-br from-white via-[#F9FCFF] to-[#F1F6FB] px-3.5 py-3.5 sm:px-7 sm:py-7">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-widest text-blue-500">
                    Quản lý đầu tư
                  </p>
                  <h1 className="mt-1 text-[22px] font-black tracking-tight text-[#36536B] sm:text-4xl">
                    Đầu tư
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={() => void reload()}
                  aria-label="Làm mới dữ liệu đầu tư"
                  title="Làm mới"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE6EF] bg-white text-[#2F80ED] transition hover:bg-[#F3F8FF]"
                >
                  <RefreshCw size={16} aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 hidden text-sm text-[#61788F] sm:block">
                Quản lý danh mục đầu tư và ngoại hối trong cùng một không gian đầu tư.
              </p>
            </div>

            <div data-investments-overview-actions="true" className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={openCreatePortfolioInvestment}
                className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#CFE1F2] bg-white px-2.5 py-2 text-[#2F80ED] transition hover:bg-[#EAF3FC] sm:min-h-12 sm:rounded-2xl sm:px-4"
              >
                <BriefcaseBusiness size={15} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 text-[12px] font-bold leading-4 sm:text-sm">Thêm tài sản</span>
              </button>
              <button
                type="button"
                onClick={openCreateAccount}
                className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[#2F80ED] px-2.5 py-2 text-white shadow-[0_5px_14px_rgba(47,128,237,0.20)] transition hover:bg-[#2676DE] active:scale-[.98] sm:min-h-12 sm:rounded-2xl sm:px-4"
              >
                <Plus size={16} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 text-[12px] font-bold leading-4 sm:text-sm">Thêm ngoại hối</span>
              </button>
            </div>
          </div>

          {loadError ? (
            <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 sm:flex-row sm:items-center sm:justify-between">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void reload(1)}
                disabled={isLoading}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-3 text-sm font-black text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw size={15} className={isLoading ? "animate-spin" : ""} />
                Thử lại
              </button>
            </div>
          ) : null}

          <div data-investments-overview-grid="true" className="mt-3.5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:gap-3 xl:grid-cols-4">
            <FinanceOverviewKpiCard
              label="Tổng giá trị hiện tại"
              value={formatMoney(
                portfolioSummary.currentValue + summary.currentExposure,
              )}
              sub="Danh mục đầu tư + Ngoại hối hiện tại · không theo bộ lọc kỳ"
              tone="blue"
              icon={<WalletCards size={16} />}
            />
            <FinanceOverviewKpiCard
              label="Danh mục đầu tư"
              value={formatMoney(portfolioSummary.currentValue)}
              sub={`${portfolioSummary.count} tài sản`}
              tone="violet"
              icon={<BriefcaseBusiness size={16} />}
            />
            <FinanceOverviewKpiCard
              label="Số dư ngoại hối"
              value={
                !summary.periodDataReady
                  ? "Đang tải..."
                  : summary.accountCount === 0
                    ? "Chưa có dữ liệu"
                    : summary.hasCompleteBalance && summary.totalBalance !== null
                      ? formatMoney(summary.totalBalance)
                      : "Chưa đủ dữ liệu"
              }
              sub={
                !summary.periodDataReady
                  ? `Đang tải ${filterLabel}`
                  : summary.accountsMissingBalance > 0
                    ? `${summary.accountsMissingBalance} tài khoản thiếu lịch sử số dư`
                    : `Số dư tại cuối ${filterLabel}`
              }
              tone="blue"
              icon={<Landmark size={16} />}
            />
            <FinanceOverviewKpiCard
              label="Lợi nhuận ngoại hối"
              value={
                !summary.periodDataReady
                  ? "Đang tải..."
                  : summary.accountCount === 0
                    ? "Chưa có dữ liệu"
                    : summary.hasCompleteBalance &&
                        summary.totalProfitLoss !== null
                      ? formatMoney(summary.totalProfitLoss)
                      : "Chưa đủ dữ liệu"
              }
              sub={
                !summary.periodDataReady
                  ? `Đang tải ${filterLabel}`
                  : summary.hasCompleteBalance
                    ? `Lợi nhuận tại cuối ${filterLabel} · không gồm phí nạp/rút`
                    : "Không suy đoán lợi nhuận khi thiếu lịch sử số dư"
              }
              tone={
                !summary.periodDataReady ||
                !summary.hasCompleteBalance ||
                summary.totalProfitLoss === null
                  ? "amber"
                  : summary.totalProfitLoss >= 0
                    ? "emerald"
                    : "rose"
              }
              icon={<Activity size={16} />}
            />
          </div>
        </div>
      </section>

      <div className="min-w-0 rounded-2xl border border-[#DCE6EF] bg-white p-3.5 shadow-sm sm:rounded-4xl sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-black text-[#36536B] sm:text-lg">
              Danh mục đầu tư
            </h2>
            <p className="mt-1 hidden text-xs font-medium text-[#61788F] sm:block">
              Cổ phiếu, quỹ/ETF, tài sản mã hóa, vàng và các tài sản đầu tư khác.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[#EAF3FC] px-2 py-1 text-[11px] font-black text-[#2F80ED]">
            {investments.length} tài sản
          </span>
        </div>

        {isLoading && investments.length === 0 ? (
          <div className="mt-4 rounded-3xl bg-slate-50 p-8 text-center text-sm font-semibold text-slate-500">
            Đang tải danh mục đầu tư...
          </div>
        ) : null}

        {!isLoading && loadError && investments.length === 0 ? (
          <div className="mt-4 rounded-3xl border border-dashed border-rose-200 bg-rose-50/40 p-8 text-center">
            <BriefcaseBusiness size={24} className="mx-auto text-rose-500" />
            <p className="mt-4 text-lg font-black text-rose-700">
              Không thể tải danh mục đầu tư
            </p>
            <p className="mt-1 text-sm text-slate-500">{loadError}</p>
          </div>
        ) : null}

        {!isLoading && !loadError && investments.length === 0 ? (
          <button
            type="button"
            onClick={openCreatePortfolioInvestment}
            data-ui="portfolio-empty-compact"
            className="mt-3 flex w-full min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-sky-200 bg-sky-50/35 p-3 text-left transition hover:border-sky-300 hover:bg-sky-50/70 sm:p-4"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-sky-600 shadow-sm ring-1 ring-sky-100">
                <BriefcaseBusiness size={19} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-black leading-5 text-sky-900">
                  Chưa có tài sản đầu tư
                </span>
                <span className="mt-0.5 block text-[11px] font-medium leading-4 text-slate-500 sm:text-sm">
                  Thêm cổ phiếu, quỹ/ETF, tài sản mã hóa hoặc vàng để bắt đầu theo dõi.
                </span>
              </span>
            </span>
            <span className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-3 text-xs font-black text-sky-700 shadow-sm ring-1 ring-sky-100">
              <Plus size={15} />
              Thêm tài sản
            </span>
          </button>
        ) : null}

        {investments.length > 0 ? (
          <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-2">
            {investments.map((investment) => {
              const profitLoss =
                investment.currentValue - investment.investedAmount;
              const roi =
                investment.investedAmount > 0
                  ? (profitLoss / investment.investedAmount) * 100
                  : null;
              const periodCapital =
                portfolioCapitalByInvestmentId.get(investment.id) ?? {
                  deposits: 0,
                  withdrawals: 0,
                  count: 0,
                };
              const capitalHistory =
                portfolioCapitalHistoryByInvestmentId.get(investment.id) ?? [];

              return (
                <article
                  id={`investment-${investment.id}`}
                  key={investment.id}
                  data-finance-depth-card="asset"
                  className={`min-w-0 rounded-2xl border bg-white p-3 transition sm:rounded-3xl sm:p-5 ${
                    focusedInvestmentId === investment.id
                      ? "border-sky-400 ring-4 ring-sky-100 shadow-md"
                      : "border-[#DCE6EF] hover:border-sky-200 hover:shadow-md"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="min-w-0 break-words text-[15px] font-bold leading-5 text-[#36536B] sm:text-base">
                          {investment.name}
                        </h3>
                        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-black uppercase text-sky-700">
                          {getInvestmentTypeLabel(investment.type)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-500">
                        {investment.symbol
                          ? investment.symbol
                          : "Không có mã tài sản"}
                        {investment.purchaseDate
                          ? ` · ${investment.purchaseDate}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditPortfolioInvestment(investment)}
                        aria-label={`Sửa ${investment.name}`}
                        className="flex size-11 items-center justify-center rounded-xl border border-[#DCE6EF] text-[#687E93] hover:bg-sky-50 hover:text-sky-600 sm:size-10"
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestDeletePortfolioInvestment(investment)
                        }
                        aria-label={`Xóa ${investment.name}`}
                        className="flex size-11 items-center justify-center rounded-xl border border-[#DCE6EF] text-[#687E93] hover:bg-rose-50 hover:text-rose-600 sm:size-10"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-4">
                    <Metric
                      label="Vốn đầu tư"
                      value={formatMoney(investment.investedAmount)}
                      tone="violet"
                    />
                    <Metric
                      label="Giá trị hiện tại"
                      value={formatMoney(investment.currentValue)}
                      tone="blue"
                      depth
                    />
                    <Metric
                      label="Lời / lỗ"
                      value={formatMoney(profitLoss)}
                      tone={profitLoss >= 0 ? "emerald" : "rose"}
                    />
                    <Metric
                      label="Tỷ suất lợi nhuận"
                      value={formatPercent(roi)}
                      tone={roi === null || roi >= 0 ? "emerald" : "rose"}
                    />
                  </div>

                  <div
                    data-ui={`portfolio-capital-flow-${investment.id}`}
                    className="mt-3 rounded-2xl border border-sky-100 bg-sky-50/40 p-3"
                  >
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[10px] font-black uppercase tracking-[0.12em] text-sky-700">
                        Dòng vốn {filterLabel}
                      </p>
                      <p className="text-xs font-black tabular-nums text-[#36536B]">
                        Nạp {formatMoney(periodCapital.deposits)} · Rút{" "}
                        {formatMoney(periodCapital.withdrawals)}
                      </p>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          openPortfolioCapitalMovement(investment, "deposit")
                        }
                        disabled={wallets.length === 0}
                        className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 text-sm font-black text-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <ArrowDownToLine size={15} />
                        Nạp vốn
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openPortfolioCapitalMovement(investment, "withdraw")
                        }
                        disabled={
                          wallets.length === 0 ||
                          investment.investedAmount <= 0 ||
                          investment.currentValue <= 0
                        }
                        className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-50 px-3 text-sm font-black text-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <ArrowUpFromLine size={15} />
                        Rút vốn
                      </button>
                    </div>

                    {capitalHistory.length > 0 ? (
                      <div className="mt-3 border-t border-sky-100 pt-2.5">
                        <p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-400">
                          Lịch sử gần đây
                        </p>
                        <div className="mt-1.5 space-y-1.5">
                          {capitalHistory.slice(0, 3).map((movement) => {
                            const kind =
                              getInvestmentCapitalMovementKind(movement);
                            const movementWallet = wallets.find((wallet) => wallet.id === movement.walletId);
                            const walletName = movementWallet?.name ?? "Ví";
                            return (
                              <div
                                key={movement.id}
                                className="flex items-center justify-between gap-3 text-xs"
                              >
                                <span className="min-w-0 truncate font-semibold text-slate-500">
                                  <WalletIdentity wallet={movementWallet} label={`${movement.date} · ${walletName}`} />
                                </span>
                                <span
                                  className={`shrink-0 font-black tabular-nums ${
                                    kind === "deposit"
                                      ? "text-emerald-700"
                                      : "text-blue-700"
                                  }`}
                                >
                                  {kind === "deposit" ? "+" : "-"}
                                  {formatMoney(movement.amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2.5 text-[11px] font-semibold leading-5 text-slate-500">
                        Chưa có lịch sử nạp/rút vốn. Vốn hiện tại được xem là số dư mở đầu; các thay đổi mới nên dùng Nạp vốn hoặc Rút vốn.
                      </p>
                    )}
                  </div>

                  {investment.notes ? (
                    <p className="mt-3 break-words rounded-xl bg-[#F6F9FC] px-3 py-2 text-[11px] font-semibold leading-5 text-[#687E93]">
                      {investment.notes}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : null}
      </div>

      <div
        data-ui="forex-workstation"
        className="min-w-0 rounded-2xl border border-[#DCE6EF] bg-white p-3.5 shadow-sm sm:rounded-4xl sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-black text-[#36536B] sm:text-lg">
              Tài khoản ngoại hối
            </h2>
            <p className="mt-1 text-[11px] font-medium leading-4 text-[#61788F] sm:text-sm">
              Nạp/rút theo kỳ · Số dư và lợi nhuận tại cuối kỳ.
            </p>
          </div>
          <span className="max-w-full rounded-full bg-[#EAF3FC] px-2 py-1 text-[11px] font-black text-[#2F80ED]">
            {filterLabel}
          </span>
        </div>

        {summary.periodDataReady && summary.accountsMissingBalance > 0 ? (
          <div
            data-ui="forex-historical-balance-missing"
            className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold leading-5 text-amber-800 sm:mt-4 sm:text-sm"
          >
            Chưa có dữ liệu lịch sử số dư cho {summary.accountsMissingBalance}
            /{summary.accountCount} tài khoản tại {filterLabel}. Tổng số dư và
            tổng lợi nhuận được để trống thay vì suy đoán từ dòng tiền.
          </div>
        ) : null}

        <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4">
          {isLoading && accounts.length === 0 ? (
            <div className="col-span-full rounded-3xl bg-slate-50 p-8 text-center text-sm font-semibold text-slate-500">
              Đang tải dữ liệu ngoại hối...
            </div>
          ) : null}

          {/* FINANCE-DATA-1B: an initial load failure (loadError set, no
              accounts ever loaded) must not fall into the "add your first
              account" empty state below — that's a legitimate-zero claim,
              not what "we couldn't load your data" means. */}
          {!isLoading && loadError && accounts.length === 0 ? (
            <div className="col-span-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-rose-200 bg-rose-50/40 p-4 text-center sm:p-6">
              <Landmark size={24} className="text-rose-500" />
              <p className="mt-4 text-lg font-black text-rose-700">
                Không thể tải dữ liệu ngoại hối
              </p>
              <p className="mt-1 text-sm text-slate-500">{loadError}</p>
            </div>
          ) : null}

          {!isLoading && !loadError && accounts.length === 0 ? (
            <button
              type="button"
              onClick={openCreateAccount}
              data-ui="forex-empty-compact"
              className="col-span-full flex min-w-0 items-center gap-3 rounded-2xl border border-dashed border-sky-200 bg-sky-50/35 p-3 text-left transition hover:border-sky-300 hover:bg-sky-50/70 sm:p-4"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-sky-600 shadow-sm ring-1 ring-sky-100">
                <Landmark size={19} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black leading-5 text-sky-900">Chưa có tài khoản ngoại hối</span>
                <span className="mt-0.5 block text-[11px] font-medium leading-4 text-slate-500 sm:text-sm">
                  Tạo tài khoản đầu tiên để bắt đầu quản lý vốn và lời/lỗ.
                </span>
              </span>
              <Plus size={18} aria-hidden="true" className="shrink-0 text-sky-600" />
            </button>
          ) : null}

          {accountMetrics.map((account) => (
            <article
              id={`forex-account-${account.id}`}
              key={account.id}
              data-ui="forex-account-workstation"
              data-finance-depth-card="forex"
              className={`min-w-0 rounded-2xl border bg-white p-3 transition sm:rounded-3xl sm:p-5 ${
                focusedForexAccountId === account.id
                  ? "border-sky-400 ring-4 ring-sky-100 shadow-md"
                  : "border-[#DCE6EF] hover:border-sky-200 hover:shadow-md"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 break-words text-[15px] font-bold leading-5 text-[#36536B] sm:text-base">
                      {account.name}
                    </h3>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${
                        account.status === "active"
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {getAccountStatusLabel(account.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    {account.broker}
                    {account.accountNumber ? ` · ${account.accountNumber}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditAccount(account)}
                    aria-label={`Sửa ${account.name}`}
                    className="flex size-11 items-center justify-center rounded-xl border border-[#DCE6EF] text-[#687E93] hover:bg-sky-50 hover:text-sky-600 sm:size-10"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteAccount(account)}
                    aria-label={`Xóa ${account.name}`}
                    className="flex size-11 items-center justify-center rounded-xl border border-[#DCE6EF] text-[#687E93] hover:bg-rose-50 hover:text-rose-600 sm:size-10"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div
                data-dark-surface="investment-capital-summary"
                className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:grid-cols-[minmax(0,1.35fr)_repeat(3,minmax(0,1fr))] sm:gap-3"
              >
                <div data-finance-depth-value="forex" className="min-w-0 rounded-xl border border-blue-100 bg-blue-50/65 p-2.5 sm:rounded-2xl sm:p-4">
                  <p className="text-[9px] font-black uppercase tracking-[0.12em] text-blue-600/75">
                    Số dư
                  </p>
                  <p
                    className="mt-1.5 min-w-0 wrap-anywhere text-[14px] font-black leading-tight tabular-nums text-blue-700 sm:text-xl"
                    title={
                      !summary.periodDataReady
                        ? "Đang tải dữ liệu kỳ"
                        : account.historicalBalanceMissing
                          ? "Chưa có dữ liệu lịch sử số dư"
                          : account.hasAsOfPerformance && account.periodBalance !== null
                            ? formatMoney(account.periodBalance)
                            : `Không có dữ liệu tại ${filterLabel}`
                    }
                  >
                    {!summary.periodDataReady
                      ? "Đang tải..."
                      : account.historicalBalanceMissing
                        ? "Chưa có lịch sử"
                        : account.hasAsOfPerformance && account.periodBalance !== null
                          ? formatMoney(account.periodBalance)
                          : "Ngoài kỳ"}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold text-blue-600/60">
                    {!summary.periodDataReady
                      ? `Đang tải ${filterLabel}`
                      : account.historicalBalanceMissing
                        ? "Chưa có dữ liệu lịch sử số dư"
                        : account.hasAsOfPerformance
                          ? `Tại cuối ${filterLabel}`
                          : `Không có dữ liệu tại ${filterLabel}`}
                  </p>
                </div>
                <Metric
                  label="Nạp trong kỳ"
                  value={formatMoney(account.deposits)}
                  tone="slate"
                />
                <Metric
                  label="Rút trong kỳ"
                  value={formatMoney(account.withdrawals)}
                  tone="slate"
                />
                <Metric
                  label="Lợi nhuận tại kỳ"
                  value={
                    account.tradingProfitLoss === null
                      ? "—"
                      : formatMoney(account.tradingProfitLoss)
                  }
                  tone={
                    account.tradingProfitLoss === null ||
                    account.tradingProfitLoss >= 0
                      ? "emerald"
                      : "rose"
                  }
                />
              </div>

              <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] font-semibold text-[#7C91A6] sm:text-xs">
                  {account.transactionCount} giao dịch trong {filterLabel}
                </p>
                <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
                  <button
                    type="button"
                    onClick={() => openEditAccount(account)}
                    className="min-h-11 rounded-xl border border-[#D9E7F4] bg-white px-3 text-xs font-bold text-[#2F80ED] transition hover:bg-[#F3F8FF] sm:px-4"
                  >
                    {account.currentEquity == null
                      ? "Nhập số dư"
                      : "Cập nhật số dư"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateTransaction(account.id, "deposit")}
                    className="min-h-11 rounded-xl bg-emerald-50 px-3 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 sm:px-4"
                  >
                    Nạp
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openCreateTransaction(account.id, "withdrawal")
                    }
                    className="min-h-11 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-200 sm:px-4"
                  >
                    Rút
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div
        data-ui="forex-history-workstation"
        className="min-w-0 rounded-2xl border border-[#DCE6EF] bg-white p-3.5 shadow-sm sm:rounded-4xl sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-black text-[#36536B] sm:text-lg">
              Lịch sử nạp/rút
            </h2>
          </div>
          <span className="max-w-full rounded-full bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-600">
            {periodTransactions.length} giao dịch · {filterLabel}
          </span>
        </div>

        {periodTransactions.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs font-semibold text-slate-500 sm:p-6 sm:text-sm">
            Không có giao dịch nạp/rút trong {filterLabel}.
          </div>
        ) : (
          <div className="mt-3 overflow-hidden rounded-2xl border border-[#DCE6EF] sm:mt-4 sm:rounded-3xl">
            <div className="hidden grid-cols-[110px_minmax(0,1fr)_180px_160px_88px] items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[10px] font-black uppercase tracking-[0.12em] text-slate-400 md:grid">
              <span>Loại</span>
              <span>Tài khoản / Ví</span>
              <span>Thời gian</span>
              <span className="text-right">Số tiền</span>
              <span className="text-right">Thao tác</span>
            </div>
            <div className="divide-y divide-slate-100">
              {periodTransactions.slice(0, 30).map((transaction) => {
                const account = accounts.find(
                  (item) => item.id === transaction.forexAccountId,
                );
                const wallet = wallets.find(
                  (item) => item.id === transaction.walletId,
                );
                const isDeposit = transaction.type === "deposit";

                return (
                  <div
                    key={transaction.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-3 md:grid-cols-[110px_minmax(0,1fr)_180px_160px_88px] md:px-4 md:py-3.5"
                  >
                    <div className="min-w-0 md:contents">
                      <div>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-black ${
                            isDeposit
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-blue-50 text-blue-700"
                          }`}
                        >
                          {isDeposit ? "Nạp" : "Rút"}
                        </span>
                      </div>
                      <div className="mt-2 min-w-0 md:mt-0">
                        <p className="break-words text-sm font-bold leading-5 text-slate-800">
                          {account?.name ?? "Tài khoản đã xóa"}
                        </p>
                        <p className="mt-0.5 break-words text-[11px] leading-4 text-[#687E93]">
                          <WalletIdentity wallet={wallet} label={wallet?.name ?? "Ví đã xóa"} />
                        </p>
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-[#687E93] md:mt-0 md:text-xs">
                        {formatTransactionDateTime(transaction)}
                      </p>
                    </div>

                    <div className="flex min-w-0 flex-col items-end justify-end gap-1.5 md:contents">
                      <div className="text-right">
                        <p
                          className={`max-w-full wrap-anywhere text-xs font-black tabular-nums sm:text-sm ${
                            isDeposit ? "text-emerald-600" : "text-blue-700"
                          }`}
                        >
                          {isDeposit ? "+" : "-"}
                          {formatMoney(transaction.amount)}
                        </p>
                        {(transaction.fee ?? 0) > 0 ? (
                          <p className="text-[10px] text-slate-400">
                            Phí {formatMoney(transaction.fee ?? 0)}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditTransaction(transaction)}
                          aria-label="Sửa giao dịch ngoại hối"
                          className="flex size-11 items-center justify-center rounded-xl border border-[#DCE6EF] text-[#687E93] transition hover:bg-sky-50 hover:text-sky-600 md:size-9"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => requestDeleteTransaction(transaction)}
                          aria-label="Xóa giao dịch ngoại hối"
                          className="flex size-11 items-center justify-center rounded-xl border border-[#DCE6EF] text-[#687E93] transition hover:bg-rose-50 hover:text-rose-600 md:size-9"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {portfolioModalOpen ? (
        <Modal
          title={
            portfolioForm.id
              ? "Cập nhật tài sản đầu tư"
              : "Thêm tài sản đầu tư"
          }
          description="Danh mục đầu tư dành cho cổ phiếu, quỹ/ETF, tài sản mã hóa, vàng và các tài sản không thuộc tài khoản ngoại hối."
          onClose={() => !isSaving && setPortfolioModalOpen(false)}
        >
          <form onSubmit={submitPortfolioInvestment} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Field
                label="Tên tài sản *"
                value={portfolioForm.name}
                onChange={(value) =>
                  setPortfolioForm((current) => ({ ...current, name: value }))
                }
                placeholder="FPT"
              />
              <SelectField
                label="Loại tài sản *"
                value={portfolioForm.type}
                onChange={(value) =>
                  setPortfolioForm((current) => ({
                    ...current,
                    type: value as InvestmentType,
                  }))
                }
                options={[
                  { value: "stock", label: "Cổ phiếu" },
                  { value: "fund", label: "Quỹ / ETF" },
                  { value: "crypto", label: "Tài sản mã hóa" },
                  { value: "gold", label: "Vàng" },
                  { value: "other", label: "Khác" },
                ]}
              />
              <Field
                label="Mã tài sản"
                value={portfolioForm.symbol}
                onChange={(value) =>
                  setPortfolioForm((current) => ({
                    ...current,
                    symbol: value.toUpperCase(),
                  }))
                }
                placeholder="FPT / BTC / ETF"
              />
              <label>
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ngày mua
                </span>
                <input
                  type="date"
                  value={portfolioForm.purchaseDate}
                  onChange={(event) =>
                    setPortfolioForm((current) => ({
                      ...current,
                      purchaseDate: event.target.value,
                    }))
                  }
                  className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold sm:text-sm"
                />
              </label>
              {portfolioFormHasCapitalHistory ? (
                <label>
                  <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                    Vốn đầu tư
                  </span>
                  <div className="flex min-h-11 items-center rounded-2xl border border-slate-200 bg-slate-100 px-4 text-base font-black tabular-nums text-slate-600 sm:text-sm">
                    {formatMoney(Number(portfolioForm.investedAmount) || 0)}
                  </div>
                  <span className="mt-1 block text-[10px] font-semibold leading-4 text-slate-500">
                    Được quản lý bởi lịch sử Nạp vốn / Rút vốn và không thể sửa trực tiếp.
                  </span>
                </label>
              ) : (
                <CurrencyField
                  label={portfolioForm.id ? "Vốn đầu tư *" : "Vốn mở đầu *"}
                  value={portfolioForm.investedAmount}
                  onChange={(value) =>
                    setPortfolioForm((current) => ({
                      ...current,
                      investedAmount: value,
                    }))
                  }
                />
              )}
              <CurrencyField
                label="Giá trị hiện tại *"
                value={portfolioForm.currentValue}
                onChange={(value) =>
                  setPortfolioForm((current) => ({
                    ...current,
                    currentValue: value,
                  }))
                }
              />
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ghi chú
                </span>
                <textarea
                  value={portfolioForm.notes}
                  onChange={(event) =>
                    setPortfolioForm((current) => ({
                      ...current,
                      notes: event.target.value,
                    }))
                  }
                  rows={3}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-semibold sm:text-sm"
                />
              </label>
            </div>

            {!portfolioFormHasCapitalHistory ? (
              <p className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-[11px] font-semibold leading-5 text-amber-800">
                Vốn mở đầu dùng để nhập tài sản đã có trước khi theo dõi dòng vốn. Sau lần Nạp vốn / Rút vốn đầu tiên, vốn gốc sẽ được quản lý tự động từ lịch sử giao dịch.
              </p>
            ) : null}

            <FormActions
              isSaving={isSaving}
              saveError={saveError}
              onDismissError={() => setSaveError(null)}
              onCancel={() => setPortfolioModalOpen(false)}
            />
          </form>
        </Modal>
      ) : null}

      {portfolioCapitalModalOpen && activePortfolioCapitalInvestment ? (
        <Modal
          title={
            portfolioCapitalForm.type === "deposit"
              ? "Nạp vốn đầu tư"
              : "Rút vốn đầu tư"
          }
          description="Dòng vốn sẽ đồng bộ số dư ví, vốn đầu tư và lịch sử giao dịch trong cùng một thao tác."
          onClose={() => !isSaving && setPortfolioCapitalModalOpen(false)}
        >
          <form
            onSubmit={submitPortfolioCapitalMovement}
            className="space-y-4"
          >
            <div className="rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-xs font-semibold leading-5 text-sky-800">
              <span className="font-black">
                {activePortfolioCapitalInvestment.name}
              </span>
              {" · "}Vốn {formatMoney(activePortfolioCapitalInvestment.investedAmount)}
              {" · "}Giá trị hiện tại{" "}
              {formatMoney(activePortfolioCapitalInvestment.currentValue)}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Loại dòng vốn
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1">
                  {(["deposit", "withdraw"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() =>
                        setPortfolioCapitalForm((current) => ({
                          ...current,
                          type,
                        }))
                      }
                      className={`min-h-12 rounded-xl text-sm font-black ${
                        portfolioCapitalForm.type === type
                          ? type === "deposit"
                            ? "bg-emerald-500 text-white"
                            : "bg-blue-600 text-white"
                          : "text-slate-500"
                      }`}
                    >
                      {type === "deposit" ? "Nạp từ ví" : "Rút về ví"}
                    </button>
                  ))}
                </div>
              </label>

              <SelectField
                label={
                  portfolioCapitalForm.type === "deposit"
                    ? "Ví dùng để nạp *"
                    : "Ví nhận tiền rút *"
                }
                value={portfolioCapitalForm.walletId}
                wallet={wallets.find((wallet) => wallet.id === portfolioCapitalForm.walletId)}
                onChange={(value) =>
                  setPortfolioCapitalForm((current) => ({
                    ...current,
                    walletId: value,
                  }))
                }
                options={wallets.map((wallet) => ({
                  value: wallet.id,
                  label: `${wallet.name} · ${formatMoney(wallet.balance)}`,
                }))}
              />

              <CurrencyField
                label="Số tiền (VND) *"
                value={portfolioCapitalForm.amount}
                onChange={(value) =>
                  setPortfolioCapitalForm((current) => ({
                    ...current,
                    amount: value,
                  }))
                }
              />

              <label>
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ngày giao dịch *
                </span>
                <input
                  type="date"
                  value={portfolioCapitalForm.transactionDate}
                  onChange={(event) =>
                    setPortfolioCapitalForm((current) => ({
                      ...current,
                      transactionDate: event.target.value,
                    }))
                  }
                  className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold sm:text-sm"
                />
              </label>

              <label className="md:col-span-2">
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ghi chú
                </span>
                <textarea
                  value={portfolioCapitalForm.note}
                  onChange={(event) =>
                    setPortfolioCapitalForm((current) => ({
                      ...current,
                      note: event.target.value,
                    }))
                  }
                  rows={3}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-semibold sm:text-sm"
                />
              </label>
            </div>

            <FormActions
              isSaving={isSaving}
              saveError={saveError}
              onDismissError={() => setSaveError(null)}
              onCancel={() => setPortfolioCapitalModalOpen(false)}
            />
          </form>
        </Modal>
      ) : null}

      {accountModalOpen ? (
        <Modal
          title={
            accountForm.id ? "Cập nhật tài khoản ngoại hối" : "Thêm tài khoản ngoại hối"
          }
          description="Nhập số dư đang hiển thị trên Exness, MT4/MT5 hoặc ứng dụng của sàn để theo dõi lợi nhuận."
          onClose={() => !isSaving && setAccountModalOpen(false)}
        >
          <form onSubmit={submitAccount} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Field
                label="Tên tài khoản *"
                value={accountForm.name}
                onChange={(value) =>
                  setAccountForm((current) => ({
                    ...current,
                    name: value,
                  }))
                }
                placeholder="Tài khoản ngoại hối chính"
              />
              <Field
                label="Sàn / nền tảng *"
                value={accountForm.broker}
                onChange={(value) =>
                  setAccountForm((current) => ({
                    ...current,
                    broker: value,
                  }))
                }
                placeholder="Exness"
              />
              <Field
                label="Số tài khoản"
                value={accountForm.accountNumber}
                onChange={(value) =>
                  setAccountForm((current) => ({
                    ...current,
                    accountNumber: value,
                  }))
                }
              />
              <CurrencyField
                label="Số dư hiện tại *"
                value={accountForm.currentEquity}
                onChange={(value) =>
                  setAccountForm((current) => ({
                    ...current,
                    currentEquity: value,
                  }))
                }
              />
              <div className="md:col-span-2 -mt-1 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-xs font-semibold leading-5 text-sky-700">
                Nhập số dư đang hiển thị trên Exness, MT4/MT5 hoặc ứng dụng của sàn. Không dùng giá trị có bao gồm lời/lỗ lệnh đang mở.
                <span className="font-black">
                  {" "}
                  Lợi nhuận = Số dư - Tổng nạp + Tổng rút
                </span>
                .
              </div>
              <label>
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Trạng thái
                </span>
                <select
                  value={accountForm.status}
                  onChange={(event) =>
                    setAccountForm((current) => ({
                      ...current,
                      status: event.target.value as ForexAccountStatus,
                    }))
                  }
                  className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold sm:text-sm"
                >
                  <option value="active">Đang hoạt động</option>
                  <option value="inactive">Tạm ngưng</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </label>
              <label>
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ngày mở
                </span>
                <input
                  type="date"
                  value={accountForm.openedAt}
                  onChange={(event) =>
                    setAccountForm((current) => ({
                      ...current,
                      openedAt: event.target.value,
                    }))
                  }
                  className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold sm:text-sm"
                />
              </label>
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ghi chú
                </span>
                <textarea
                  value={accountForm.notes}
                  onChange={(event) =>
                    setAccountForm((current) => ({
                      ...current,
                      notes: event.target.value,
                    }))
                  }
                  rows={3}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-semibold sm:text-sm"
                />
              </label>
            </div>
            <FormActions
              isSaving={isSaving}
              saveError={saveError}
              onDismissError={() => setSaveError(null)}
              onCancel={() => setAccountModalOpen(false)}
            />
          </form>
        </Modal>
      ) : null}

      {transactionModalOpen ? (
        <Modal
          title={
            transactionForm.id
              ? "Cập nhật giao dịch ngoại hối"
              : "Ghi nhận nạp/rút ngoại hối"
          }
          description="Giao dịch sẽ đồng bộ trực tiếp với số dư ví liên kết."
          onClose={() => !isSaving && setTransactionModalOpen(false)}
        >
          <form onSubmit={submitTransaction} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="md:col-span-2">
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Loại giao dịch
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1">
                  {(["deposit", "withdrawal"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() =>
                        setTransactionForm((current) => ({
                          ...current,
                          type,
                        }))
                      }
                      className={`min-h-12 rounded-xl text-sm font-black ${
                        transactionForm.type === type
                          ? type === "deposit"
                            ? "bg-emerald-500 text-white"
                            : "bg-blue-600 text-white"
                          : "text-slate-500"
                      }`}
                    >
                      {type === "deposit" ? "Nạp vào ngoại hối" : "Rút từ ngoại hối"}
                    </button>
                  ))}
                </div>
              </label>

              <SelectField
                label="Tài khoản ngoại hối *"
                value={transactionForm.forexAccountId}
                onChange={(value) =>
                  setTransactionForm((current) => ({
                    ...current,
                    forexAccountId: value,
                  }))
                }
                options={accounts.map((account) => ({
                  value: account.id,
                  label: `${account.name} · ${account.broker}`,
                }))}
              />

              <SelectField
                label={
                  transactionForm.type === "deposit"
                    ? "Ví dùng để nạp *"
                    : "Ví nhận tiền rút *"
                }
                value={transactionForm.walletId}
                wallet={wallets.find((wallet) => wallet.id === transactionForm.walletId)}
                onChange={(value) =>
                  setTransactionForm((current) => ({
                    ...current,
                    walletId: value,
                  }))
                }
                options={wallets.map((wallet) => ({
                  value: wallet.id,
                  label: `${wallet.name} · ${formatMoney(wallet.balance)}`,
                }))}
              />

              <CurrencyField
                label="Số tiền (VND) *"
                value={transactionForm.amount}
                onChange={(value) =>
                  setTransactionForm((current) => ({
                    ...current,
                    amount: value,
                  }))
                }
              />
              <CurrencyField
                label="Phí (VND)"
                value={transactionForm.fee}
                onChange={(value) =>
                  setTransactionForm((current) => ({
                    ...current,
                    fee: value,
                  }))
                }
              />

              <label>
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ngày giao dịch *
                </span>
                <input
                  type="date"
                  value={transactionForm.transactionDate}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      transactionDate: event.target.value,
                    }))
                  }
                  className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold sm:text-sm"
                />
              </label>

              <label>
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Giờ giao dịch *
                </span>
                <input
                  value={transactionForm.transactionTime}
                  inputMode="numeric"
                  maxLength={5}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      transactionTime: normalizeTimeInput(event.target.value),
                    }))
                  }
                  className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 font-mono text-base font-semibold sm:text-sm"
                />
              </label>

              <label className="md:col-span-2">
                <span className="mb-1.5 block text-[13px] font-black text-slate-700">
                  Ghi chú
                </span>
                <textarea
                  value={transactionForm.notes}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      notes: event.target.value,
                    }))
                  }
                  rows={3}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base font-semibold sm:text-sm"
                />
              </label>
            </div>

            <FormActions
              isSaving={isSaving}
              saveError={saveError}
              onDismissError={() => setSaveError(null)}
              onCancel={() => setTransactionModalOpen(false)}
            />
          </form>
        </Modal>
      ) : null}

      <ConfirmDialog
        action={pendingAction}
        onCancel={() => setPendingAction(null)}
      />
    </section>
  );
}

function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 overflow-x-hidden z-100 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex h-dvh w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-4xl">
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-4 pb-3 pt-[calc(0.875rem+env(safe-area-inset-top))] sm:px-6 sm:py-4">
          <div>
            <h3 className="text-xl font-bold tracking-tight text-[#36536B]">
              {title}
            </h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 sm:size-9"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6">
          {children}
        </div>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
  depth = false,
}: {
  label: string;
  value: string;
  tone: "emerald" | "blue" | "violet" | "rose" | "slate";
  depth?: boolean;
}) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-700",
    blue: "bg-blue-50 text-blue-700",
    violet: "bg-violet-50 text-violet-700",
    rose: "bg-rose-50 text-rose-700",
    slate: "bg-slate-50 text-slate-700",
  };

  return (
    <div data-finance-depth-value={depth ? "asset" : undefined} className={`min-w-0 rounded-xl p-2.5 sm:rounded-2xl sm:p-3 ${tones[tone]}`}>
      <p className="text-[9px] font-black uppercase opacity-65">{label}</p>
      <p className="mt-1 min-w-0 wrap-anywhere text-[12px] font-black leading-tight tabular-nums sm:text-sm" title={value}>{value}</p>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label>
      <span className="mb-1.5 block text-[13px] font-black text-slate-700">
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold outline-none sm:text-sm"
      />
    </label>
  );
}

function CurrencyField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const numericValue = value.replace(/\D/g, "");
  const formattedValue = numericValue
    ? new Intl.NumberFormat("vi-VN").format(Number(numericValue))
    : "";

  return (
    <label>
      <span className="mb-1.5 block text-[13px] font-black text-slate-700">
        {label}
      </span>

      <div className="relative">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={formattedValue}
          placeholder="0"
          onChange={(event) => {
            const rawValue = event.target.value.replace(/\D/g, "");
            onChange(rawValue);
          }}
          className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 pr-12 text-base font-semibold tabular-nums outline-none transition focus:border-sky-400 focus:bg-white focus:ring-4 focus:ring-sky-100 sm:text-sm"
        />

        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-black text-slate-400">
          ₫
        </span>
      </div>
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  wallet,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  wallet?: WalletLogoIdentity;
}) {
  return (
    <label>
      <span className="mb-1.5 block text-[13px] font-black text-slate-700">
        {label}
      </span>
      <WalletSelectPreview wallet={wallet}>
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-base font-semibold outline-none sm:text-sm"
        >
          <option value="">Chọn</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </WalletSelectPreview>
    </label>
  );
}

function FormActions({
  isSaving,
  saveError,
  onDismissError,
  onCancel,
}: {
  isSaving: boolean;
  saveError: string | null;
  onDismissError: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <SaveError message={saveError} onDismiss={onDismissError} />
      <div className="sticky bottom-0 -mx-4 mt-5 flex gap-2 border-t border-slate-100 bg-white/95 px-4 pb-[calc(0.875rem+env(safe-area-inset-bottom))] pt-3 sm:-mx-6 sm:px-6 sm:pb-0">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="min-h-11 flex-1 rounded-2xl border border-slate-200 px-4 text-sm font-black text-slate-600"
        >
          Hủy
        </button>
        <button
          type="submit"
          disabled={isSaving}
          className="min-h-11 flex-1 rounded-2xl bg-sky-600 px-4 text-sm font-black text-white disabled:opacity-60"
        >
          {isSaving ? "Đang lưu..." : "Lưu"}
        </button>
      </div>
    </>
  );
}
