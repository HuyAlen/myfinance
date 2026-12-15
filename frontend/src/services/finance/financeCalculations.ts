import type {
  Budget,
  Category,
  CategoryPlanningGroup,

  Debt,
  ForexAccount,
  ForexCashTransaction,
  ForexBalanceSnapshot,
  Goal,
  Investment,
  SavingAccount,
  Transaction,
  Wallet,
} from "@/src/types/finance";
import {
  buildBudgetsHref,
  buildGoalsHref,
} from "@/src/lib/navigation/financeNavigation";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { indexRowsByRequestedMonth } from "@/src/lib/finance/monthIndex";
import { getInvestmentCapitalMovementKind } from "@/src/lib/transactions/transactionClassification";

const VND_FORMATTER = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

export function formatVND(value: number) {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return (
    VND_FORMATTER.format(normalized) + " \u0111"
  );
}

export type DateRangeInput = {
  startDate: string;
  endDate: string;
};

function normalizeDateKey(value: string | null | undefined) {
  if (!value) return "";
  return value.slice(0, 10);
}

export function isDateInRange(
  value: string | null | undefined,
  range: DateRangeInput,
) {
  const date = normalizeDateKey(value);
  if (!date) return false;
  return date >= range.startDate && date <= range.endDate;
}

export function filterByDateRange<T>(
  items: T[],
  range: DateRangeInput,
  getDate: (item: T) => string | null | undefined,
): T[] {
  return items.filter((item) => isDateInRange(getDate(item), range));
}

export function filterTransactionsByDateRange(
  transactions: Transaction[],
  range: DateRangeInput,
): Transaction[] {
  return filterByDateRange(
    transactions,
    range,
    (transaction) => transaction.date,
  );
}

export function filterBudgetsByDateRange(
  budgets: Budget[],
  range: DateRangeInput,
): Budget[] {
  return budgets.filter((budget) => {
    const budgetStart = `${budget.month}-01`;
    const budgetEnd = `${budget.month}-31`;
    return budgetEnd >= range.startDate && budgetStart <= range.endDate;
  });
}

export function doesDateRangeIncludeToday(range: DateRangeInput) {
  const today = formatLocalISODate();
  return today >= range.startDate && today <= range.endDate;
}

export function getFinancialGrade(score: number) {
  if (score >= 90) {
    return {
      grade: "A+",
      label: "Xuất sắc",
      color: "text-emerald-600",
      bg: "bg-emerald-50",
      border: "border-emerald-100",
      ring: "ring-emerald-100",
      gradient: "from-emerald-500 to-teal-400",
    };
  }

  if (score >= 80) {
    return {
      grade: "A",
      label: "Rất tốt",
      color: "text-green-600",
      bg: "bg-green-50",
      border: "border-green-100",
      ring: "ring-green-100",
      gradient: "from-green-500 to-emerald-400",
    };
  }

  if (score >= 70) {
    return {
      grade: "B",
      label: "Tốt",
      color: "text-blue-600",
      bg: "bg-blue-50",
      border: "border-blue-100",
      ring: "ring-blue-100",
      gradient: "from-blue-500 to-sky-400",
    };
  }

  if (score >= 60) {
    return {
      grade: "C",
      label: "Khá",
      color: "text-amber-600",
      bg: "bg-amber-50",
      border: "border-amber-100",
      ring: "ring-amber-100",
      gradient: "from-amber-400 to-orange-400",
    };
  }

  if (score >= 50) {
    return {
      grade: "D",
      label: "Cần cải thiện",
      color: "text-orange-600",
      bg: "bg-orange-50",
      border: "border-orange-100",
      ring: "ring-orange-100",
      gradient: "from-orange-500 to-amber-400",
    };
  }

  return {
    grade: "F",
    label: "Nguy cơ cao",
    color: "text-rose-600",
    bg: "bg-rose-50",
    border: "border-rose-100",
    ring: "ring-rose-100",
    gradient: "from-rose-500 to-red-600",
  };
}

export function normalizePlanningGroup(
  value: CategoryPlanningGroup | string | null | undefined,
): CategoryPlanningGroup | undefined {
  if (
    value === "income" ||
    value === "fixed" ||
    value === "variable" ||
    value === "saving" ||
    value === "investment"
  ) {
    return value;
  }

  return undefined;
}

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export function inferCategoryPlanningGroup(
  category: Pick<Category, "name" | "type">,
): CategoryPlanningGroup {
  if (category.type === "income") return "income";

  const name = normalizeText(category.name);

  if (
    name.includes("nha") ||
    name.includes("thue nha") ||
    name.includes("dien") ||
    name.includes("nuoc") ||
    name.includes("internet") ||
    name.includes("wifi") ||
    name.includes("gui xe") ||
    name.includes("phi quan ly") ||
    name.includes("bao hiem") ||
    name.includes("hoc phi") ||
    name.includes("tra gop") ||
    name.includes("subscription") ||
    name.includes("dang ky")
  ) {
    return "fixed";
  }

  if (
    name.includes("tiet kiem") ||
    name.includes("quy") ||
    name.includes("khan cap") ||
    name.includes("du phong")
  ) {
    return "saving";
  }

  if (
    name.includes("dau tu") ||
    name.includes("trading") ||
    name.includes("capital") ||
    name.includes("crypto") ||
    name.includes("coin") ||
    name.includes("co phieu") ||
    name.includes("chung khoan") ||
    name.includes("etf") ||
    name.includes("vang")
  ) {
    return "investment";
  }

  return "variable";
}

export function getCategoryPlanningGroup(
  category: Pick<Category, "name" | "type" | "planningGroup"> | undefined,
): CategoryPlanningGroup {
  if (!category) return "variable";

  return (
    normalizePlanningGroup(category.planningGroup) ??
    inferCategoryPlanningGroup(category)
  );
}

export function getPlanningGroupLabel(group: CategoryPlanningGroup) {
  switch (group) {
    case "income":
      return "Thu nhập";
    case "fixed":
      return "Chi phí cố định";
    case "variable":
      return "Chi phí biến đổi";
    case "saving":
      return "Tiết kiệm";
    case "investment":
      return "Đầu tư";
    default:
      return "Chi phí biến đổi";
  }
}

export function isControllableExpenseCategory(
  category: Pick<Category, "name" | "type" | "planningGroup"> | undefined,
) {
  const group = getCategoryPlanningGroup(category);
  return group === "variable";
}

export function isFixedExpenseCategory(
  category: Pick<Category, "name" | "type" | "planningGroup"> | undefined,
) {
  return getCategoryPlanningGroup(category) === "fixed";
}

export type GoalFundingSource =
  | "manual"
  | "linked-saving"
  | "legacy-category"
  | "heuristic-saving";

export type GoalFundingLinks = {
  /** Explicit Saving-account links, including legacy unprefixed IDs that match a Saving row. */
  linkedSavingIds: string[];
  /** Legacy category links retained only for backward-compatible goal funding. */
  legacyCategoryIds: string[];
};

export type GoalFundingSnapshot = GoalFundingLinks & {
  manualAmount: number;
  linkedSavingAmount: number;
  legacyCategoryAmount: number;
  heuristicSavingAmount: number;
  autoFundedAmount: number;
  effectiveCurrentAmount: number;
  remainingAmount: number;
  progressPercent: number;
  source: GoalFundingSource;
};

function normalizeGoalFundingText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

function uniqueIds(values: readonly string[]) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * GOAL-SAVINGS-SSOT-1 migration boundary.
 *
 * New Goal rows expose `linkedSavingIds` explicitly. Older rows used the
 * single `saving_category_ids` array for both category IDs and Saving-account
 * IDs. Any unprefixed legacy ID that matches a real Saving row is therefore
 * migrated in-memory to `linkedSavingIds`; the rest stay legacy category IDs.
 */
export function resolveGoalFundingLinks(input: {
  goal: Pick<Goal, "linkedSavingIds" | "savingCategoryIds">;
  savings: Array<Pick<SavingAccount, "id">>;
}): GoalFundingLinks {
  const savingIds = new Set(input.savings.map((saving) => saving.id));
  const linkedSavingIds: string[] = [];
  const legacyCategoryIds: string[] = [];

  for (const rawId of input.goal.linkedSavingIds ?? []) {
    const id = rawId.startsWith("saving:") ? rawId.slice("saving:".length) : rawId;
    if (id) linkedSavingIds.push(id);
  }

  for (const rawId of input.goal.savingCategoryIds ?? []) {
    if (rawId.startsWith("saving:")) {
      linkedSavingIds.push(rawId.slice("saving:".length));
      continue;
    }
    if (rawId.startsWith("category:")) {
      legacyCategoryIds.push(rawId.slice("category:".length));
      continue;
    }

    // Unprefixed rows predate GOAL-SAVINGS-SSOT-1 and are ambiguous. A live
    // Saving-row match is enough to migrate them safely; unknown/deleted IDs
    // stay legacy category links so no historical funding rule is discarded.
    if (savingIds.has(rawId)) linkedSavingIds.push(rawId);
    else legacyCategoryIds.push(rawId);
  }

  return {
    linkedSavingIds: uniqueIds(linkedSavingIds),
    legacyCategoryIds: uniqueIds(legacyCategoryIds),
  };
}

export function getGoalLinkedSavingAmount(input: {
  goal: Pick<Goal, "savingCategoryIds">;
  transactions: Transaction[];
}) {
  const linkedCategoryIds = new Set(input.goal.savingCategoryIds ?? []);
  if (linkedCategoryIds.size === 0) return 0;

  return input.transactions.reduce((sum, transaction) => {
    const transactionType = String(transaction.type);
    if (
      linkedCategoryIds.has(transaction.categoryId) &&
      (transactionType === "expense" || transactionType === "saving")
    ) {
      return sum + transaction.amount;
    }

    return sum;
  }, 0);
}

function getGoalHeuristicSavingAmount(
  goal: Pick<Goal, "name">,
  savings: SavingAccount[],
) {
  const goalName = normalizeGoalFundingText(goal.name);
  if (!goalName) return 0;

  return savings.reduce((sum, saving) => {
    const savingName = normalizeGoalFundingText(saving.name);
    const isEmergencyGoal =
      goalName.includes("khan cap") ||
      goalName.includes("emergency") ||
      goalName.includes("du phong");
    const isEmergencySaving = saving.type === "emergency_fund";
    const isNameMatched =
      savingName.length > 0 &&
      (goalName.includes(savingName) || savingName.includes(goalName));

    return (isEmergencyGoal && isEmergencySaving) || isNameMatched
      ? sum + saving.balance
      : sum;
  }, 0);
}

/**
 * Canonical Goal funding snapshot used by Goals, Dashboard, Reports, Header
 * notifications and AI. Funding-source precedence is deliberate:
 *
 *   explicit Saving links > legacy category links > name heuristic > manual.
 *
 * An explicit Saving link is authoritative even when its balance is zero, so
 * we never silently fall through and attach an unrelated similarly-named
 * Saving account. Legacy category links are also authoritative over the old
 * heuristic to keep historical goal rules deterministic.
 */
export function calculateGoalFundingSnapshot(input: {
  goal: Goal;
  transactions: Transaction[];
  savings: SavingAccount[];
}): GoalFundingSnapshot {
  const links = resolveGoalFundingLinks({
    goal: input.goal,
    savings: input.savings,
  });
  const linkedSavingIds = new Set(links.linkedSavingIds);
  const linkedSavingAmount = input.savings.reduce(
    (sum, saving) =>
      linkedSavingIds.has(saving.id) ? sum + saving.balance : sum,
    0,
  );
  const legacyCategoryAmount = getGoalLinkedSavingAmount({
    goal: { savingCategoryIds: links.legacyCategoryIds },
    transactions: input.transactions,
  });
  const heuristicSavingAmount =
    links.linkedSavingIds.length === 0 && links.legacyCategoryIds.length === 0
      ? getGoalHeuristicSavingAmount(input.goal, input.savings)
      : 0;

  let source: GoalFundingSource = "manual";
  let autoFundedAmount = 0;
  if (links.linkedSavingIds.length > 0) {
    source = "linked-saving";
    autoFundedAmount = linkedSavingAmount;
  } else if (links.legacyCategoryIds.length > 0) {
    source = "legacy-category";
    autoFundedAmount = legacyCategoryAmount;
  } else if (heuristicSavingAmount > 0) {
    source = "heuristic-saving";
    autoFundedAmount = heuristicSavingAmount;
  }

  const manualAmount = Number(input.goal.currentAmount || 0);
  const effectiveCurrentAmount = manualAmount + autoFundedAmount;
  const remainingAmount = Math.max(
    Number(input.goal.targetAmount || 0) - effectiveCurrentAmount,
    0,
  );
  const progressPercent =
    input.goal.targetAmount > 0
      ? Math.min(
          100,
          Math.round((effectiveCurrentAmount / input.goal.targetAmount) * 100),
        )
      : 0;

  return {
    ...links,
    manualAmount,
    linkedSavingAmount,
    legacyCategoryAmount,
    heuristicSavingAmount,
    autoFundedAmount,
    effectiveCurrentAmount,
    remainingAmount,
    progressPercent,
    source,
  };
}

export function getGoalEffectiveCurrentAmount(input: {
  goal: Goal;
  transactions: Transaction[];
  savings?: SavingAccount[];
}) {
  if (input.savings) {
    return calculateGoalFundingSnapshot({
      goal: input.goal,
      transactions: input.transactions,
      savings: input.savings,
    }).effectiveCurrentAmount;
  }

  // Backward-compatible category-only path for older pure callers that do
  // not yet own Saving-account data. Cross-page product surfaces must pass
  // `savings` and consume calculateGoalFundingSnapshot directly.
  return (
    input.goal.currentAmount +
    getGoalLinkedSavingAmount({
      goal: input.goal,
      transactions: input.transactions,
    })
  );
}

export function getGoalEffectiveProgress(input: {
  goal: Goal;
  transactions: Transaction[];
  savings?: SavingAccount[];
}) {
  if (input.goal.targetAmount <= 0) return 0;

  const effectiveCurrentAmount = getGoalEffectiveCurrentAmount(input);
  return Math.min(
    100,
    Math.round((effectiveCurrentAmount / input.goal.targetAmount) * 100),
  );
}

export function getTotalAssets(wallets: Wallet[]) {
  return wallets.reduce((sum, wallet) => sum + wallet.balance, 0);
}

/**
 * Canonical spendable/liquid Wallet balance — cash, bank, and e-wallet
 * balances, EXCLUDING the legacy "investment" `WalletType`.
 *
 * Product evidence for this definition (see WalletsPage.tsx): the Wallets
 * domain itself only lets users create/manage `cash`/`bank`/`ewallet`
 * accounts and explicitly documents all three as "liquid, transferable
 * accounts" — "investment" is a legacy `WalletType` value hidden from that
 * UI, kept only so old rows stay additive in Net Worth. Every current-state
 * consumer of "how much immediately-spendable money does the user have"
 * (Dashboard's `liquidBalance`, Risk's liquidity dimension, Forecast's
 * opening cash) should use this instead of re-deriving its own wallet-type
 * filter.
 *
 * Explicitly NOT included (these are current assets, not spendable Wallet
 * cash — see canonical Net Worth): Savings accounts (some Saving types are
 * locked, e.g. `term_deposit`/`certificate`), Investments, and Forex
 * broker Balance stored in `currentEquity`.
 */
export function getSpendableWalletBalance(wallets: Wallet[]) {
  return wallets
    .filter((wallet) => wallet.type !== "investment")
    .reduce((sum, wallet) => sum + wallet.balance, 0);
}

export function getTotalDebt(debts: Debt[]) {
  return debts.reduce((sum, debt) => sum + debt.remainingAmount, 0);
}

export function getTotalInvestmentValue(investments: Investment[]) {
  return investments.reduce((sum, item) => sum + item.currentValue, 0);
}

export function getTotalSavings(savings: SavingAccount[] = []) {
  return savings.reduce((sum, item) => sum + item.balance, 0);
}

/**
 * FOREX-PERFORMANCE-SSOT-1
 *
 * Canonical Forex semantics shared by Investments, Dashboard, Net Worth and
 * analytics:
 * - broker Balance is the manually-entered `currentEquity` compatibility field;
 * - trading Profit = Balance - deposits + withdrawals;
 * - transfer fees are cash expenses, never trading profit/cost basis;
 * - archived accounts are historical only and contribute 0 to current assets;
 * - a current account without Balance falls back to gross net funding
 *   (deposits - withdrawals), clamped at 0 so an asset can never be negative.
 */
export type ForexPerformanceAccountInput = Pick<
  ForexAccount,
  "id" | "currentEquity"
> &
  Partial<Pick<ForexAccount, "status">>;

type ForexPerformanceTransactionInput = Pick<
  ForexCashTransaction,
  "forexAccountId" | "type" | "amount" | "fee"
>;

export type ForexAccountPerformanceSnapshot = {
  accountId: string;
  status: ForexAccount["status"];
  isCurrent: boolean;
  deposits: number;
  withdrawals: number;
  fees: number;
  /** Gross broker funding, deliberately excluding transfer fees. */
  netFunding: number;
  /** Net wallet cash consumed by funding + fees. */
  walletCashImpact: number;
  balance: number | null;
  assetValue: number;
  profitLoss: number | null;
  roi: number | null;
  transactionCount: number;
  usesFundingFallback: boolean;
};

export type ForexPerformanceSnapshot = {
  accounts: ForexAccountPerformanceSnapshot[];
  accountCount: number;
  currentAccountCount: number;
  activeAccountCount: number;
  archivedAccountCount: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalFees: number;
  netFunding: number;
  walletCashImpact: number;
  totalBalance: number;
  assetValue: number;
  profitLoss: number | null;
  roi: number | null;
  accountsWithBalance: number;
  accountsUsingFallback: number;
  hasBalance: boolean;
  hasCompleteBalance: boolean;
};

function normalizeForexMoney(value: number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function normalizeForexBalance(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
}

export function calculateForexPerformanceSnapshot(
  forexAccounts: ForexPerformanceAccountInput[],
  forexCashTransactions: ForexPerformanceTransactionInput[],
): ForexPerformanceSnapshot {
  const transactionsByAccount = new Map<
    string,
    ForexPerformanceTransactionInput[]
  >();

  for (const transaction of forexCashTransactions) {
    const list = transactionsByAccount.get(transaction.forexAccountId) ?? [];
    list.push(transaction);
    transactionsByAccount.set(transaction.forexAccountId, list);
  }

  const accountSnapshots = forexAccounts.map((account) => {
    const related = transactionsByAccount.get(account.id) ?? [];
    let deposits = 0;
    let withdrawals = 0;
    let fees = 0;

    for (const transaction of related) {
      const amount = normalizeForexMoney(transaction.amount);
      const fee = normalizeForexMoney(transaction.fee);
      fees += fee;
      if (transaction.type === "deposit") deposits += amount;
      else withdrawals += amount;
    }

    const status = account.status ?? "active";
    const isCurrent = status !== "archived";
    const netFunding = deposits - withdrawals;
    const walletCashImpact = netFunding + fees;
    const balance = normalizeForexBalance(account.currentEquity);
    const profitLoss = balance === null ? null : balance - netFunding;
    const roi =
      profitLoss !== null && netFunding > 0
        ? Math.round((profitLoss / netFunding) * 1000) / 10
        : null;
    const usesFundingFallback = isCurrent && balance === null;
    const assetValue = isCurrent
      ? balance ?? Math.max(0, netFunding)
      : 0;

    return {
      accountId: account.id,
      status,
      isCurrent,
      deposits,
      withdrawals,
      fees,
      netFunding,
      walletCashImpact,
      balance,
      assetValue,
      profitLoss,
      roi,
      transactionCount: related.length,
      usesFundingFallback,
    } satisfies ForexAccountPerformanceSnapshot;
  });

  const currentAccounts = accountSnapshots.filter((account) => account.isCurrent);
  const accountsWithKnownBalance = currentAccounts.filter(
    (account) => account.balance !== null,
  );
  const totalDeposited = currentAccounts.reduce(
    (sum, account) => sum + account.deposits,
    0,
  );
  const totalWithdrawn = currentAccounts.reduce(
    (sum, account) => sum + account.withdrawals,
    0,
  );
  const totalFees = currentAccounts.reduce(
    (sum, account) => sum + account.fees,
    0,
  );
  const netFunding = currentAccounts.reduce(
    (sum, account) => sum + account.netFunding,
    0,
  );
  const walletCashImpact = currentAccounts.reduce(
    (sum, account) => sum + account.walletCashImpact,
    0,
  );
  const totalBalance = accountsWithKnownBalance.reduce(
    (sum, account) => sum + (account.balance ?? 0),
    0,
  );
  const assetValue = currentAccounts.reduce(
    (sum, account) => sum + account.assetValue,
    0,
  );
  const profitLoss =
    accountsWithKnownBalance.length > 0
      ? accountsWithKnownBalance.reduce(
          (sum, account) => sum + (account.profitLoss ?? 0),
          0,
        )
      : null;
  const roiBasis = accountsWithKnownBalance.reduce(
    (sum, account) => sum + Math.max(0, account.netFunding),
    0,
  );
  const roi =
    profitLoss !== null && roiBasis > 0
      ? Math.round((profitLoss / roiBasis) * 1000) / 10
      : null;

  return {
    accounts: accountSnapshots,
    accountCount: accountSnapshots.length,
    currentAccountCount: currentAccounts.length,
    activeAccountCount: accountSnapshots.filter(
      (account) => account.status === "active",
    ).length,
    archivedAccountCount: accountSnapshots.filter(
      (account) => account.status === "archived",
    ).length,
    totalDeposited,
    totalWithdrawn,
    totalFees,
    netFunding,
    walletCashImpact,
    totalBalance,
    assetValue,
    profitLoss,
    roi,
    accountsWithBalance: accountsWithKnownBalance.length,
    accountsUsingFallback: currentAccounts.filter(
      (account) => account.usesFundingFallback,
    ).length,
    hasBalance: accountsWithKnownBalance.length > 0,
    hasCompleteBalance:
      currentAccounts.length > 0 &&
      accountsWithKnownBalance.length === currentAccounts.length,
  };
}

export type ForexPerformanceAsOfAccountInput = Pick<
  ForexAccount,
  "id" | "status" | "openedAt"
>;

type ForexPerformanceAsOfTransactionInput = Pick<
  ForexCashTransaction,
  "forexAccountId" | "type" | "amount" | "fee" | "transactionDate"
>;

export type ForexAccountPerformanceAsOfSnapshot = {
  accountId: string;
  status: ForexAccount["status"];
  deposits: number;
  withdrawals: number;
  fees: number;
  netFunding: number;
  walletCashImpact: number;
  balance: number | null;
  assetValue: number | null;
  profitLoss: number | null;
  roi: number | null;
  transactionCount: number;
  balanceSnapshotId: string | null;
  balanceCapturedAt: string | null;
};

export type ForexPerformanceAsOfSnapshot = {
  asOfDate: string;
  cutoffAt: string;
  accounts: ForexAccountPerformanceAsOfSnapshot[];
  accountCount: number;
  totalDeposited: number;
  totalWithdrawn: number;
  totalFees: number;
  netFunding: number;
  walletCashImpact: number;
  /** Sum of balances that are actually known, even if the aggregate is partial. */
  knownBalanceTotal: number;
  /** Authoritative total only when every participating account has a snapshot. */
  totalBalance: number | null;
  /** Historical asset value; never falls back to funding when Balance is missing. */
  assetValue: number | null;
  profitLoss: number | null;
  roi: number | null;
  accountsWithBalance: number;
  accountsMissingBalance: number;
  hasBalance: boolean;
  hasCompleteBalance: boolean;
};

function normalizeAsOfDate(value: string) {
  const normalized = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error("Invalid Forex as-of date.");
  }
  return normalized;
}

function parseSnapshotTimestamp(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Returns the latest observed broker Balance at or before the exact cutoff.
 * A future snapshot is never pulled backwards into history.
 */
export function getForexBalanceAsOf(
  snapshots: ForexBalanceSnapshot[],
  accountId: string,
  cutoffAt: string,
): ForexBalanceSnapshot | null {
  const cutoff = parseSnapshotTimestamp(cutoffAt);
  if (cutoff === null) throw new Error("Invalid Forex as-of cutoff.");

  let latest: ForexBalanceSnapshot | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;

  for (const snapshot of snapshots) {
    if (snapshot.forexAccountId !== accountId) continue;
    const capturedAt = parseSnapshotTimestamp(snapshot.capturedAt);
    if (capturedAt === null || capturedAt > cutoff) continue;

    if (
      capturedAt > latestTime ||
      (capturedAt === latestTime && latest !== null && snapshot.id > latest.id)
    ) {
      latest = snapshot;
      latestTime = capturedAt;
    }
  }

  return latest;
}

/**
 * FOREX-BALANCE-ASOF-1
 *
 * Historical Forex performance is based only on observed Balance snapshots.
 * It never reverses today's Balance and never substitutes deposits-withdrawals
 * when historical Balance is unknown. Cash funding is cut off by economic
 * transaction date; Balance is cut off by the exact recorded snapshot time.
 *
 * Current account status does not erase historical evidence: an archived
 * account still participates in an old period when it had opened and has
 * historical cash/snapshot data for that cutoff.
 */
export function calculateForexPerformanceAsOf(input: {
  forexAccounts: ForexPerformanceAsOfAccountInput[];
  forexCashTransactions: ForexPerformanceAsOfTransactionInput[];
  balanceSnapshots: ForexBalanceSnapshot[];
  asOfDate: string;
  cutoffAt: string;
}): ForexPerformanceAsOfSnapshot {
  const asOfDate = normalizeAsOfDate(input.asOfDate);
  if (parseSnapshotTimestamp(input.cutoffAt) === null) {
    throw new Error("Invalid Forex as-of cutoff.");
  }

  const transactionsByAccount = new Map<
    string,
    ForexPerformanceAsOfTransactionInput[]
  >();

  for (const transaction of input.forexCashTransactions) {
    if (normalizeAsOfDate(transaction.transactionDate) > asOfDate) continue;
    const list = transactionsByAccount.get(transaction.forexAccountId) ?? [];
    list.push(transaction);
    transactionsByAccount.set(transaction.forexAccountId, list);
  }

  const accounts = input.forexAccounts.flatMap((account) => {
    const related = transactionsByAccount.get(account.id) ?? [];
    const balanceSnapshot = getForexBalanceAsOf(
      input.balanceSnapshots,
      account.id,
      input.cutoffAt,
    );
    const openedAt = account.openedAt ? normalizeAsOfDate(account.openedAt) : null;
    const hadOpened = openedAt ? openedAt <= asOfDate : related.length > 0 || balanceSnapshot !== null;

    if (!hadOpened) return [];

    let deposits = 0;
    let withdrawals = 0;
    let fees = 0;

    for (const transaction of related) {
      const amount = normalizeForexMoney(transaction.amount);
      const fee = normalizeForexMoney(transaction.fee);
      fees += fee;
      if (transaction.type === "deposit") deposits += amount;
      else withdrawals += amount;
    }

    const netFunding = deposits - withdrawals;
    const walletCashImpact = netFunding + fees;
    const balance = balanceSnapshot
      ? normalizeForexBalance(balanceSnapshot.balance)
      : null;
    const assetValue = balance;
    const profitLoss = balance === null ? null : balance - netFunding;
    const roi =
      profitLoss !== null && netFunding > 0
        ? Math.round((profitLoss / netFunding) * 1000) / 10
        : null;

    return [
      {
        accountId: account.id,
        status: account.status,
        deposits,
        withdrawals,
        fees,
        netFunding,
        walletCashImpact,
        balance,
        assetValue,
        profitLoss,
        roi,
        transactionCount: related.length,
        balanceSnapshotId: balanceSnapshot?.id ?? null,
        balanceCapturedAt: balanceSnapshot?.capturedAt ?? null,
      } satisfies ForexAccountPerformanceAsOfSnapshot,
    ];
  });

  const accountsWithBalance = accounts.filter(
    (account) => account.balance !== null,
  );
  const knownBalanceTotal = accountsWithBalance.reduce(
    (sum, account) => sum + (account.balance ?? 0),
    0,
  );
  const hasCompleteBalance =
    accounts.length === 0 || accountsWithBalance.length === accounts.length;
  const totalBalance = hasCompleteBalance ? knownBalanceTotal : null;
  const assetValue = totalBalance;
  const totalDeposited = accounts.reduce(
    (sum, account) => sum + account.deposits,
    0,
  );
  const totalWithdrawn = accounts.reduce(
    (sum, account) => sum + account.withdrawals,
    0,
  );
  const totalFees = accounts.reduce((sum, account) => sum + account.fees, 0);
  const netFunding = accounts.reduce(
    (sum, account) => sum + account.netFunding,
    0,
  );
  const walletCashImpact = accounts.reduce(
    (sum, account) => sum + account.walletCashImpact,
    0,
  );
  const profitLoss =
    accounts.length === 0
      ? null
      : hasCompleteBalance
        ? accounts.reduce((sum, account) => sum + (account.profitLoss ?? 0), 0)
        : null;
  const roiBasis = accounts.reduce(
    (sum, account) => sum + Math.max(0, account.netFunding),
    0,
  );
  const roi =
    profitLoss !== null && roiBasis > 0
      ? Math.round((profitLoss / roiBasis) * 1000) / 10
      : null;

  return {
    asOfDate,
    cutoffAt: input.cutoffAt,
    accounts,
    accountCount: accounts.length,
    totalDeposited,
    totalWithdrawn,
    totalFees,
    netFunding,
    walletCashImpact,
    knownBalanceTotal,
    totalBalance,
    assetValue,
    profitLoss,
    roi,
    accountsWithBalance: accountsWithBalance.length,
    accountsMissingBalance: accounts.length - accountsWithBalance.length,
    hasBalance: accountsWithBalance.length > 0,
    hasCompleteBalance,
  };
}
/**
 * Gross Forex funding contributed to broker accounts: deposits - withdrawals.
 * Transfer fees are intentionally excluded; they are cash expenses rather than
 * invested capital or trading performance.
 */
export function getForexNetCapital(
  forexCashTransactions: Array<
    Pick<ForexCashTransaction, "type" | "amount" | "fee">
  >,
) {
  return forexCashTransactions.reduce((sum, transaction) => {
    const amount = normalizeForexMoney(transaction.amount);
    return sum + (transaction.type === "deposit" ? amount : -amount);
  }, 0);
}

/** Gross Forex funding per account, excluding transfer fees. */
export function getForexNetCapitalByAccount(
  forexCashTransactions: Array<
    Pick<
      ForexCashTransaction,
      "forexAccountId" | "type" | "amount" | "fee"
    >
  >,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const transaction of forexCashTransactions) {
    const current = result.get(transaction.forexAccountId) ?? 0;
    const amount = normalizeForexMoney(transaction.amount);
    result.set(
      transaction.forexAccountId,
      current + (transaction.type === "deposit" ? amount : -amount),
    );
  }
  return result;
}

/**
 * Canonical Forex current-asset value. Prefer
 * `calculateForexPerformanceSnapshot` when a caller also needs Profit/ROI.
 */
export function getForexAssetValue(
  forexAccounts: ForexPerformanceAccountInput[],
  forexCashTransactions: ForexPerformanceTransactionInput[],
): number {
  return calculateForexPerformanceSnapshot(
    forexAccounts,
    forexCashTransactions,
  ).assetValue;
}

export interface NetWorthBreakdown {
  cashAndWallets: number;
  savings: number;
  investments: number;
  forex: number;
  totalAssets: number;
  totalDebt: number;
  netWorth: number;
}

/**
 * Canonical LIVE net worth breakdown — the ONLY TypeScript implementation of
 * the assets-minus-liabilities equation. Dashboard, Reports, and any future
 * page/AI tool must call this instead of re-deriving current Net Worth locally.
 *
 * NETWORTH-HISTORY-1 persists the same breakdown at the PostgreSQL mutation
 * boundary in capture_current_net_worth_snapshot(). Historical consumers read
 * those recorded snapshots; they never reverse transactions from today's value.
 *
 * Assets:
 * - every wallet's balance, unconditionally (this matches every existing
 *   consumer of wallet totals — including legacy "investment"-typed wallet
 *   rows, which are additive here; no evidence was found that their balance
 *   duplicates an `investments` table entry)
 * - savings account balances
 * - investment portfolio current value
 * - Forex CURRENT ASSET VALUE (see `getForexAssetValue`, not funding basis) —
 *   optional, defaults to 0 for callers that don't track Forex, since it
 *   isn't part of the core finance domain fetched by every page
 *
 * Liabilities:
 * - total outstanding debt (`Debt.remainingAmount`)
 */
export function calculateNetWorth(input: {
  wallets: Wallet[];
  savings?: SavingAccount[];
  investments: Investment[];
  debts: Debt[];
  /** Forex current asset value — see `getForexAssetValue`. */
  forexAssetValue?: number;
}): NetWorthBreakdown {
  const cashAndWallets = getTotalAssets(input.wallets);
  const savings = getTotalSavings(input.savings ?? []);
  const investments = getTotalInvestmentValue(input.investments);
  const forex = input.forexAssetValue ?? 0;
  const totalDebt = getTotalDebt(input.debts);
  const totalAssets = cashAndWallets + savings + investments + forex;
  const netWorth = totalAssets - totalDebt;

  return {
    cashAndWallets,
    savings,
    investments,
    forex,
    totalAssets,
    totalDebt,
    netWorth,
  };
}

export interface BalanceSheetSnapshot extends NetWorthBreakdown {
  /** Immediately-spendable wallet cash/bank/e-wallet balance. */
  liquidAssets: number;
  /** Outstanding debt as a percentage of all current assets. */
  debtRatio: number;
}

/**
 * Canonical FULL current balance-sheet snapshot.
 *
 * This is the boundary consumers should use when they have the actual domain
 * rows for Wallets + Savings + Investments + Forex + Debts. It resolves Forex
 * current asset value once (Balance with gross-funding fallback) and then
 * delegates the assets-minus-liabilities equation to `calculateNetWorth`.
 *
 * `forexAssetValue` is an escape hatch for pure analytics callers that already
 * received a precomputed canonical Forex asset value. Product/UI callers should
 * normally pass `forexAccounts` + `forexCashTransactions` instead.
 */
export function calculateBalanceSheetSnapshot(input: {
  wallets: Wallet[];
  savings?: SavingAccount[];
  investments?: Investment[];
  debts?: Debt[];
  forexAccounts?: ForexPerformanceAccountInput[];
  forexCashTransactions?: ForexCashTransaction[];
  forexAssetValue?: number;
}): BalanceSheetSnapshot {
  const forexAssetValue =
    input.forexAssetValue ??
    getForexAssetValue(
      input.forexAccounts ?? [],
      input.forexCashTransactions ?? [],
    );
  const breakdown = calculateNetWorth({
    wallets: input.wallets,
    savings: input.savings ?? [],
    investments: input.investments ?? [],
    debts: input.debts ?? [],
    forexAssetValue,
  });

  return {
    ...breakdown,
    liquidAssets: getSpendableWalletBalance(input.wallets),
    debtRatio: getDebtRatio(breakdown.totalDebt, breakdown.totalAssets),
  };
}

export function getNetWorth(
  wallets: Wallet[],
  debts: Debt[],
  investments: Investment[] = [],
  savings: SavingAccount[] = [],
) {
  return calculateNetWorth({ wallets, debts, investments, savings }).netWorth;
}

export function getTotalIncome(transactions: Transaction[]) {
  return transactions
    .filter((item) => item.type === "income")
    .reduce((sum, item) => sum + item.amount, 0);
}

export function getTotalTransferAmount(transactions: Transaction[]) {
  return transactions
    .filter((transaction) => transaction.type === "transfer")
    .reduce((sum, transaction) => sum + transaction.amount, 0);
}

export function getWalletTransferStats(
  transactions: Transaction[],
  wallets: Wallet[],
) {
  const stats = new Map<
    string,
    {
      wallet: Wallet;
      sent: number;
      received: number;
      count: number;
    }
  >();

  for (const wallet of wallets) {
    stats.set(wallet.id, {
      wallet,
      sent: 0,
      received: 0,
      count: 0,
    });
  }

  for (const transaction of transactions) {
    if (transaction.type !== "transfer") continue;

    const fromWallet = stats.get(transaction.walletId);
    if (fromWallet) {
      fromWallet.sent += transaction.amount;
      fromWallet.count += 1;
    }

    if (transaction.transferToWalletId) {
      const toWallet = stats.get(transaction.transferToWalletId);
      if (toWallet) {
        toWallet.received += transaction.amount;
        toWallet.count += 1;
      }
    }
  }

  return Array.from(stats.values()).sort((a, b) => b.count - a.count);
}

export function getWalletTransferInsight(
  transactions: Transaction[],
  wallets: Wallet[],
) {
  const [mostActive] = getWalletTransferStats(transactions, wallets).filter(
    (item) => item.count > 0,
  );

  if (!mostActive) {
    return "Chưa có dữ liệu chuyển tiền giữa các ví.";
  }

  if (mostActive.count >= 2) {
    return `Ví ${mostActive.wallet.name} tham gia ${mostActive.count} lần chuyển tiền. Cân nhắc giữ số dư dự phòng ở ví này để giảm thao tác chuyển qua lại.`;
  }

  return `Ví ${mostActive.wallet.name} có phát sinh chuyển tiền trong kỳ. Tiếp tục theo dõi để tối ưu phân bổ số dư.`;
}

function buildCategoryMap(categories: Category[] = []) {
  return new Map(categories.map((category) => [category.id, category]));
}

function getTransactionPlanningGroup(
  transaction: Transaction,
  categoryById?: Map<string, Category>,
): CategoryPlanningGroup | undefined {
  const category = categoryById?.get(transaction.categoryId);
  return category ? getCategoryPlanningGroup(category) : undefined;
}

export function isSavingAllocationTransaction(
  transaction: Transaction,
  categoryById?: Map<string, Category>,
) {
  const transactionType = String(transaction.type);
  return (
    transactionType === "saving" ||
    (transactionType === "expense" &&
      getTransactionPlanningGroup(transaction, categoryById) === "saving")
  );
}

export function isInvestmentAllocationTransaction(
  transaction: Transaction,
  categoryById?: Map<string, Category>,
) {
  const transactionType = String(transaction.type);
  return (
    transactionType === "investment" ||
    (transactionType === "expense" &&
      getTransactionPlanningGroup(transaction, categoryById) === "investment")
  );
}

export function isFutureAllocationTransaction(
  transaction: Transaction,
  categoryById?: Map<string, Category>,
) {
  return (
    isSavingAllocationTransaction(transaction, categoryById) ||
    isInvestmentAllocationTransaction(transaction, categoryById)
  );
}

export function isRealExpenseTransaction(
  transaction: Transaction,
  categoryById?: Map<string, Category>,
) {
  const transactionType = String(transaction.type);
  if (transactionType !== "expense") return false;

  const group = getTransactionPlanningGroup(transaction, categoryById);
  return group !== "saving" && group !== "investment";
}

export function getRealExpenseTransactions(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  const categoryById = buildCategoryMap(categories);
  return transactions.filter((item) =>
    isRealExpenseTransaction(item, categoryById),
  );
}

export function getTotalExpense(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  return getRealExpenseTransactions(transactions, categories).reduce(
    (sum, item) => sum + item.amount,
    0,
  );
}

export function getTotalSavingAllocation(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  const categoryById = buildCategoryMap(categories);
  return transactions
    .filter((item) => isSavingAllocationTransaction(item, categoryById))
    .reduce((sum, item) => sum + item.amount, 0);
}

export function getTotalInvestmentAllocation(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  const categoryById = buildCategoryMap(categories);
  return transactions
    .filter((item) => isInvestmentAllocationTransaction(item, categoryById))
    .reduce((sum, item) => sum + item.amount, 0);
}

export function getTotalFutureAllocation(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  const categoryById = buildCategoryMap(categories);
  return transactions
    .filter((item) => isFutureAllocationTransaction(item, categoryById))
    .reduce((sum, item) => sum + item.amount, 0);
}

/**
 * Minimal normalized Savings-ledger movement consumed by cross-page flow
 * analytics. The Savings UI/DB may carry more metadata; flow semantics only
 * need movement type, amount and local calendar date.
 */
export type SavingAllocationMovement = {
  type: string;
  amount: number;
  date: string;
  /**
   * Wallet touched by this Savings movement. Internal Savings-to-Savings
   * transfers deliberately persist wallet_id = null and must not inflate
   * gross wallet liquidity.
   */
  walletId?: string | null;
};

export type FinanceFlowSnapshot = {
  /** Personal-finance semantics. Never includes Savings/Portfolio/Forex principal movement. */
  income: number;
  realExpense: number;
  realExpenseCount: number;
  netCashFlow: number;

  /** Operating flow shown as Thu vào / Chi ra in primary UI surfaces. */
  operatingCashIn: number;
  operatingCashOut: number;
  operatingNetCashFlow: number;

  /** Principal moved between spendable Wallets and Savings/Portfolio/Forex. */
  capitalMovementIn: number;
  capitalMovementOut: number;
  netCapitalMovement: number;

  /** Liquidity semantics: actual money entering/leaving spendable wallets. */
  cashIn: number;
  cashOut: number;
  netCashMovement: number;
  ordinaryCashIn: number;
  ordinaryCashOut: number;
  savingCashIn: number;
  savingCashOut: number;
  forexCashIn: number;
  forexCashOut: number;

  /** Gross principal moved from spendable Wallets into Savings in the period. */
  savingContribution: number;
  /** Gross principal returned from Savings to spendable Wallets in the period. */
  savingWithdrawal: number;
  /** Signed external Savings allocation: contribution - withdrawal. */
  savingNetAllocation: number;
  /** Gross principal moved from spendable Wallets into Portfolio/Forex investments. */
  investmentContribution: number;
  /** Gross principal returned from Portfolio/Forex investments to Wallets. */
  investmentWithdrawal: number;
  /** Signed investment allocation: contribution - withdrawal. */
  investmentNetAllocation: number;
  /** Gross Savings + Investment contributions in the period. */
  futureContribution: number;
  /** Gross Savings + Investment withdrawals in the period. */
  futureWithdrawal: number;
  /** Signed Savings + Investment allocation: contribution - withdrawal. */
  futureNetAllocation: number;

  /** Manual/legacy saving allocations recorded in the main transactions ledger. */
  transactionSavingAllocation: number;
  /** Signed net movement from saving_transactions (deposit - withdraw - settlement). */
  savingLedgerNet: number;
  /** Positive net saving capital allocated in the period. */
  savingAllocation: number;
  /** Manual/legacy investment allocations recorded in the main transactions ledger. */
  transactionInvestmentAllocation: number;
  /** Forex transfer fees are real cash expenses, not invested capital. */
  forexFees: number;
  /** Signed gross Forex funding movement (deposits - withdrawals), excluding fees. */
  forexInvestmentLedgerNet: number;
  /** Signed Portfolio capital movement from the main transaction ledger. */
  portfolioInvestmentLedgerNet: number;
  /** Combined signed Portfolio + Forex investment funding movement. */
  investmentLedgerNet: number;
  /** Portfolio capital returned to spendable Wallets. */
  portfolioInvestmentCashIn: number;
  /** Portfolio capital moved out of spendable Wallets. */
  portfolioInvestmentCashOut: number;
  /** Positive net investment capital allocated in the period. */
  investmentAllocation: number;
  futureAllocation: number;
  futureAllocationRate: number;
};

function scopeFlowTransactions(
  transactions: Transaction[],
  dateRange?: DateRangeInput,
) {
  return dateRange
    ? filterTransactionsByDateRange(transactions, dateRange)
    : transactions;
}

function scopeSavingMovements(
  movements: SavingAllocationMovement[],
  dateRange?: DateRangeInput,
) {
  return dateRange
    ? filterByDateRange(movements, dateRange, (movement) => movement.date)
    : movements;
}

function scopeForexCashTransactions(
  transactions: ForexCashTransaction[],
  dateRange?: DateRangeInput,
) {
  return dateRange
    ? filterByDateRange(
        transactions,
        dateRange,
        (transaction) => transaction.transactionDate,
      )
    : transactions;
}

/**
 * Savings allocation is capital intentionally moved from spendable cash into
 * Savings. Deposits allocate capital; withdrawals and settlement de-allocate
 * it; interest is investment return and must not be misreported as a fresh
 * user allocation.
 */
export function getNetSavingAllocationFromLedger(
  movements: SavingAllocationMovement[],
  dateRange?: DateRangeInput,
) {
  return scopeSavingMovements(movements, dateRange).reduce((sum, movement) => {
    const amount = Math.max(0, Number(movement.amount) || 0);
    if (movement.type === "deposit") return sum + amount;
    if (movement.type === "withdraw" || movement.type === "settlement") {
      return sum - amount;
    }
    return sum;
  }, 0);
}

/**
 * Forex investment allocation is gross broker funding only. Transfer fees are
 * intentionally excluded here and reported as real expenses by
 * `calculateFinanceFlowSnapshot`, preventing the same fee from becoming both
 * "investment" and "expense".
 */
export function getNetInvestmentAllocationFromLedger(
  transactions: ForexCashTransaction[],
  dateRange?: DateRangeInput,
) {
  return scopeForexCashTransactions(transactions, dateRange).reduce(
    (sum, transaction) => {
      const amount = normalizeForexMoney(transaction.amount);
      return sum + (transaction.type === "deposit" ? amount : -amount);
    },
    0,
  );
}

export type PortfolioInvestmentCapitalMovementSnapshot = {
  deposits: number;
  withdrawals: number;
  net: number;
  cashIn: number;
  cashOut: number;
};

/**
 * Portfolio capital SSOT reuses the main transaction ledger. Only transfer rows
 * with explicit investment ownership + valid wallet<->investment direction
 * participate; legacy manual investment allocations remain a separate additive
 * compatibility source.
 */
export function getPortfolioInvestmentCapitalMovementSnapshot(
  transactions: Transaction[],
  dateRange?: DateRangeInput,
): PortfolioInvestmentCapitalMovementSnapshot {
  let deposits = 0;
  let withdrawals = 0;

  for (const transaction of scopeFlowTransactions(transactions, dateRange)) {
    const kind = getInvestmentCapitalMovementKind(transaction);
    const amount = Math.max(0, Number(transaction.amount) || 0);
    if (!kind || amount <= 0) continue;
    if (kind === "deposit") deposits += amount;
    else withdrawals += amount;
  }

  return {
    deposits,
    withdrawals,
    net: deposits - withdrawals,
    cashIn: withdrawals,
    cashOut: deposits,
  };
}

export function getForexFeesFromLedger(
  transactions: ForexCashTransaction[],
  dateRange?: DateRangeInput,
) {
  return scopeForexCashTransactions(transactions, dateRange).reduce(
    (sum, transaction) => sum + normalizeForexMoney(transaction.fee),
    0,
  );
}

export type SavingCashMovementSnapshot = {
  deposits: number;
  withdrawals: number;
  settlements: number;
  cashIn: number;
  cashOut: number;
};

/**
 * Actual spendable-wallet movement caused by the Savings ledger.
 * Interest stays inside Savings until a withdraw/settlement moves it back to cash.
 */
export function getSavingCashMovementFromLedger(
  movements: SavingAllocationMovement[],
  dateRange?: DateRangeInput,
): SavingCashMovementSnapshot {
  let deposits = 0;
  let withdrawals = 0;
  let settlements = 0;

  for (const movement of scopeSavingMovements(movements, dateRange)) {
    // SAVINGS-INTERNAL-TRANSFER-1 writes paired saving_transactions rows with
    // wallet_id = null because no spendable Wallet changes. Those rows remain
    // part of the Savings ledger/allocation history, but they are not gross
    // wallet cash-in/cash-out and therefore stay out of this liquidity view.
    if (!movement.walletId) continue;

    const amount = Math.max(0, Number(movement.amount) || 0);
    if (movement.type === "deposit") deposits += amount;
    else if (movement.type === "withdraw") withdrawals += amount;
    else if (movement.type === "settlement") settlements += amount;
  }

  return {
    deposits,
    withdrawals,
    settlements,
    cashIn: withdrawals + settlements,
    cashOut: deposits,
  };
}

export type ForexCashMovementSnapshot = {
  deposits: number;
  withdrawals: number;
  fees: number;
  cashIn: number;
  cashOut: number;
};

/**
 * Actual wallet movement caused by Forex funding.
 * Principal remains an asset transfer, while fees remain realExpense. For
 * liquidity reporting, fees are still cash leaving the wallet, so cashOut is
 * gross deposits + fees and withdrawals remain gross cashIn.
 */
export function getForexCashMovementFromLedger(
  transactions: ForexCashTransaction[],
  dateRange?: DateRangeInput,
): ForexCashMovementSnapshot {
  let deposits = 0;
  let withdrawals = 0;
  let fees = 0;
  let cashIn = 0;
  let cashOut = 0;

  for (const transaction of scopeForexCashTransactions(transactions, dateRange)) {
    const amount = normalizeForexMoney(transaction.amount);
    const fee = normalizeForexMoney(transaction.fee);
    fees += fee;

    if (transaction.type === "deposit") {
      deposits += amount;
      // DB wallet delta for a Forex deposit is -(amount + fee).
      cashOut += amount + fee;
    } else {
      withdrawals += amount;
      // DB wallet delta for a Forex withdrawal is amount - fee. Represent the
      // actual wallet receipt directly instead of fabricating equal gross
      // cash-in/cash-out fee legs that leave net unchanged but inflate bars.
      cashIn += Math.max(0, amount - fee);
    }
  }

  return {
    deposits,
    withdrawals,
    fees,
    cashIn,
    cashOut,
  };
}

/**
 * FINANCE-FLOW-SSOT-1 cross-page flow contract.
 *
 * Main transactions remain authoritative for income and ordinary real expense.
 * Forex transfer fees are additive real expenses because the mirrored
 * Forex principal movement is an internal transfer, not spending. Savings/Forex
 * principal movements remain allocation ledgers: signed withdrawals can reduce
 * same-period allocations, and UI-facing allocation values are clamped at zero
 * so a de-allocation never masquerades as negative "saving".
 */
export function calculateFinanceFlowSnapshot(input: {
  transactions: Transaction[];
  categories?: Category[];
  savingMovements?: SavingAllocationMovement[];
  forexCashTransactions?: ForexCashTransaction[];
  dateRange?: DateRangeInput;
}): FinanceFlowSnapshot {
  const categories = input.categories ?? [];
  const transactions = scopeFlowTransactions(
    input.transactions,
    input.dateRange,
  );
  const income = getTotalIncome(transactions);
  const realExpenses = getRealExpenseTransactions(transactions, categories);
  const ordinaryRealExpense = realExpenses.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const scopedSavingMovements = scopeSavingMovements(
    input.savingMovements ?? [],
    input.dateRange,
  );
  const scopedForexCashTransactions = scopeForexCashTransactions(
    input.forexCashTransactions ?? [],
    input.dateRange,
  );
  const savingCashMovement = getSavingCashMovementFromLedger(
    scopedSavingMovements,
  );
  const forexCashMovement = getForexCashMovementFromLedger(
    scopedForexCashTransactions,
  );
  // Keep the established FOREX-PERFORMANCE-SSOT-1 fee contract explicit:
  // fees are real expenses, while principal stays outside income/expense.
  const forexFees = getForexFeesFromLedger(
    scopedForexCashTransactions,
  );
  const forexFeeCount = scopedForexCashTransactions.filter(
    (transaction) => normalizeForexMoney(transaction.fee) > 0,
  ).length;
  const realExpense =
    realExpenses.reduce((sum, item) => sum + item.amount, 0) + forexFees;
  const transactionSavingAllocation = getTotalSavingAllocation(
    transactions,
    categories,
  );
  const savingLedgerNet = getNetSavingAllocationFromLedger(
    scopedSavingMovements,
  );
  // Financial Structure needs gross period activity, not only a positive
  // clamped net. Use wallet-backed Savings rows so Savings-to-Savings internal
  // transfers (wallet_id = null) never inflate contribution/withdrawal totals.
  const savingContribution =
    transactionSavingAllocation + savingCashMovement.deposits;
  const savingWithdrawal =
    savingCashMovement.withdrawals + savingCashMovement.settlements;
  const savingNetAllocation = savingContribution - savingWithdrawal;
  const savingAllocation = Math.max(
    0,
    transactionSavingAllocation + savingLedgerNet,
  );
  const transactionInvestmentAllocation = getTotalInvestmentAllocation(
    transactions,
    categories,
  );
  const forexInvestmentLedgerNet = getNetInvestmentAllocationFromLedger(
    scopedForexCashTransactions,
  );
  const portfolioInvestmentCapital =
    getPortfolioInvestmentCapitalMovementSnapshot(transactions);
  const portfolioInvestmentLedgerNet = portfolioInvestmentCapital.net;
  const investmentLedgerNet =
    forexInvestmentLedgerNet + portfolioInvestmentLedgerNet;
  const investmentContribution =
    transactionInvestmentAllocation +
    forexCashMovement.deposits +
    portfolioInvestmentCapital.deposits;
  const investmentWithdrawal =
    forexCashMovement.withdrawals + portfolioInvestmentCapital.withdrawals;
  const investmentNetAllocation =
    investmentContribution - investmentWithdrawal;
  const investmentAllocation = Math.max(
    0,
    transactionInvestmentAllocation + investmentLedgerNet,
  );
  const futureAllocation = savingAllocation + investmentAllocation;
  const futureContribution = savingContribution + investmentContribution;
  const futureWithdrawal = savingWithdrawal + investmentWithdrawal;
  const futureNetAllocation = futureContribution - futureWithdrawal;

  // CASH-MOVEMENT-SSOT-1: liquidity is deliberately parallel to personal-
  // finance semantics. Savings/Portfolio/Forex principal movement changes spendable
  // cash, but never becomes income/realExpense. Legacy/manual allocation
  // transactions are wallet outflows and therefore participate in cashOut.
  const ordinaryCashIn = income;
  const ordinaryCashOut =
    ordinaryRealExpense +
    transactionSavingAllocation +
    transactionInvestmentAllocation;
  const savingCashIn = savingCashMovement.cashIn;
  const savingCashOut = savingCashMovement.cashOut;
  const forexCashIn = forexCashMovement.cashIn;
  const forexCashOut = forexCashMovement.cashOut;
  const portfolioInvestmentCashIn = portfolioInvestmentCapital.cashIn;
  const portfolioInvestmentCashOut = portfolioInvestmentCapital.cashOut;
  const cashIn =
    ordinaryCashIn + savingCashIn + forexCashIn + portfolioInvestmentCashIn;
  const cashOut =
    ordinaryCashOut + savingCashOut + forexCashOut + portfolioInvestmentCashOut;
  const netCashMovement = cashIn - cashOut;

  // DASHBOARD-CASHFLOW-SEMANTICS-2: primary cash-flow UI is operating flow.
  // Savings/Portfolio/Forex principal is a capital movement, not income or real expense.
  // Forex fees remain realExpense; principal stays in the capital bucket.
  const operatingCashIn = income;
  const operatingCashOut = realExpense;
  const operatingNetCashFlow = operatingCashIn - operatingCashOut;
  const capitalMovementIn = futureWithdrawal;
  const capitalMovementOut = futureContribution;
  const netCapitalMovement = capitalMovementIn - capitalMovementOut;

  return {
    income,
    realExpense,
    realExpenseCount: realExpenses.length + forexFeeCount,
    netCashFlow: income - realExpense,
    operatingCashIn,
    operatingCashOut,
    operatingNetCashFlow,
    capitalMovementIn,
    capitalMovementOut,
    netCapitalMovement,
    cashIn,
    cashOut,
    netCashMovement,
    ordinaryCashIn,
    ordinaryCashOut,
    savingCashIn,
    savingCashOut,
    forexCashIn,
    forexCashOut,
    savingContribution,
    savingWithdrawal,
    savingNetAllocation,
    investmentContribution,
    investmentWithdrawal,
    investmentNetAllocation,
    futureContribution,
    futureWithdrawal,
    futureNetAllocation,
    transactionSavingAllocation,
    savingLedgerNet,
    savingAllocation,
    transactionInvestmentAllocation,
    forexFees,
    forexInvestmentLedgerNet,
    portfolioInvestmentLedgerNet,
    investmentLedgerNet,
    portfolioInvestmentCashIn,
    portfolioInvestmentCashOut,
    investmentAllocation,
    futureAllocation,
    futureAllocationRate:
      income > 0 ? Math.round((futureAllocation / income) * 1000) / 10 : 0,
  };
}

export type WalletCashMovementSnapshot = {
  cashIn: number;
  cashOut: number;
  netCashMovement: number;
  transferIn: number;
  transferOut: number;
};

/**
 * WALLETS-CASH-MOVEMENT-SSOT-1
 *
 * Projects the canonical finance-flow liquidity fields onto one Wallet card.
 * Wallet-to-wallet transfers are intentionally supplied separately: they are
 * excluded from whole-Wallet-domain liquidity because they net to zero across
 * owned Wallets, but they DO change the balance of each individual Wallet.
 */
export function calculateWalletCashMovementSnapshot(input: {
  transactions: Transaction[];
  categories?: Category[];
  savingMovements?: SavingAllocationMovement[];
  forexCashTransactions?: ForexCashTransaction[];
  dateRange?: DateRangeInput;
  transferIn?: number;
  transferOut?: number;
}): WalletCashMovementSnapshot {
  const flow = calculateFinanceFlowSnapshot({
    transactions: input.transactions,
    categories: input.categories,
    savingMovements: input.savingMovements,
    forexCashTransactions: input.forexCashTransactions,
    dateRange: input.dateRange,
  });
  const transferIn = Math.max(0, Number(input.transferIn) || 0);
  const transferOut = Math.max(0, Number(input.transferOut) || 0);
  const cashIn = flow.cashIn + transferIn;
  const cashOut = flow.cashOut + transferOut;

  return {
    cashIn,
    cashOut,
    netCashMovement: cashIn - cashOut,
    transferIn,
    transferOut,
  };
}

export type WalletActivityTransactionLink = {
  walletId: string;
  transferToWalletId?: string | null;
  transferReference?: string | null;
  transferReferenceType?: string | null;
};

export type WalletActivityForexLink = {
  walletId: string;
};

export type WalletActivitySavingLink = {
  walletId: string;
  savingId: string;
};

function getSavingMirrorPairKey(link: WalletActivityTransactionLink) {
  if (link.transferReferenceType !== "saving" || !link.transferReference) {
    return null;
  }

  const match = /^(?:saving_deposit|saving_withdraw|saving_close):([^:]+):/.exec(
    link.transferReference,
  );
  if (!match?.[1]) return null;

  return JSON.stringify([link.walletId, match[1]]);
}

/**
 * WALLETS-LINKED-ACTIVITY-COUNT-SSOT-1
 *
 * Counts user-visible Wallet-linked activities rather than raw ledger rows.
 * Later Savings movements are mirrored in both transactions and
 * saving_transactions, while initial Savings funding exists only in the
 * Savings ledger. Pairing by wallet + saving lets us count the mirror once
 * without letting an unrelated saving consume another saving's unmatched row.
 */
export function calculateWalletLinkedActivityCounts(input: {
  transactionLinks: WalletActivityTransactionLink[];
  forexLinks: WalletActivityForexLink[];
  savingLinks: WalletActivitySavingLink[];
}): Map<string, number> {
  const counts = new Map<string, number>();
  const mirroredSavingCounts = new Map<string, number>();
  const savingRowsByPair = new Map<
    string,
    { walletId: string; count: number }
  >();

  const increment = (walletId: string, amount = 1) => {
    if (!walletId || amount <= 0) return;
    counts.set(walletId, (counts.get(walletId) ?? 0) + amount);
  };

  for (const link of input.transactionLinks) {
    increment(link.walletId);
    if (link.transferToWalletId) increment(link.transferToWalletId);

    const mirrorKey = getSavingMirrorPairKey(link);
    if (mirrorKey) {
      mirroredSavingCounts.set(
        mirrorKey,
        (mirroredSavingCounts.get(mirrorKey) ?? 0) + 1,
      );
    }
  }

  for (const link of input.forexLinks) {
    increment(link.walletId);
  }

  for (const link of input.savingLinks) {
    if (!link.walletId || !link.savingId) continue;
    const key = JSON.stringify([link.walletId, link.savingId]);
    const current = savingRowsByPair.get(key);
    savingRowsByPair.set(key, {
      walletId: link.walletId,
      count: (current?.count ?? 0) + 1,
    });
  }

  for (const [key, savingRows] of savingRowsByPair) {
    const unmatchedSavingsRows = Math.max(
      0,
      savingRows.count - (mirroredSavingCounts.get(key) ?? 0),
    );
    increment(savingRows.walletId, unmatchedSavingsRows);
  }

  return counts;
}

export function getDisposableCashFlow(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  return (
    getTotalIncome(transactions) - getTotalExpense(transactions, categories)
  );
}

// ─── Canonical Budget Spending Engine ──────────────────────────────────────
//
// One Budget row (categoryId + month + limitAmount) must produce the same
// spent/remaining/usagePercent/status result everywhere it is shown.
// Transaction-type inclusion mirrors BudgetsPage's original getSpent(): a
// budget on a "saving"/"investment" planning-group category also counts
// actual saving/investment-typed transactions in that category, since those
// represent real progress against that budget line, not just "expense" rows.
// Ordinary wallet transfers and Savings Finance Engine transfers
// (type === "transfer") are never matched by any branch below.

export type BudgetSpendingStatus =
  | "over"
  | "at-limit"
  | "near"
  | "on-track"
  | "no-budget"
  | "no-spend";

export type BudgetSpending = {
  budgetId: string;
  categoryId: string;
  month: string;
  limit: number;
  spent: number;
  remaining: number;
  usagePercent: number;
  isOverBudget: boolean;
  overAmount: number;
  status: BudgetSpendingStatus;
};

function matchesBudgetSpending(
  transaction: Transaction,
  budget: Pick<Budget, "categoryId" | "month">,
  planningGroup: CategoryPlanningGroup,
): boolean {
  if (
    transaction.categoryId !== budget.categoryId ||
    !transaction.date.startsWith(budget.month)
  ) {
    return false;
  }

  const transactionType = String(transaction.type);

  if (planningGroup === "saving") {
    return transactionType === "expense" || transactionType === "saving";
  }

  if (planningGroup === "investment") {
    return (
      transactionType === "expense" ||
      transactionType === "saving" ||
      transactionType === "investment"
    );
  }

  return transactionType === "expense";
}

export function deriveBudgetSpendingStatus(
  spent: number,
  limit: number,
): BudgetSpendingStatus {
  if (limit === 0) return spent === 0 ? "no-spend" : "no-budget";
  if (spent > limit) return "over";
  if (spent === limit) return "at-limit";
  if (spent >= limit * 0.85) return "near";
  if (spent === 0) return "no-spend";
  return "on-track";
}

/**
 * Canonical spend/remaining/usage/over-budget calculation for a single
 * Budget row. Pure, deterministic, no React/Supabase dependency.
 */
export function getBudgetSpendingTransactions(input: {
  budget: Pick<Budget, "categoryId" | "month">;
  transactions: Transaction[];
  categories: Category[];
}): Transaction[] {
  const categoryById = buildCategoryMap(input.categories);
  const group = getCategoryPlanningGroup(categoryById.get(input.budget.categoryId));
  return input.transactions.filter(transaction => matchesBudgetSpending(transaction, input.budget, group));
}

export function calculateBudgetSpending(input: {
  budget: Budget;
  transactions: Transaction[];
  categories: Category[];
}): BudgetSpending {
  const { budget } = input;
  const spent = getBudgetSpendingTransactions(input).reduce(
    (sum, transaction) => sum + transaction.amount, 0,
  );

  const limit = budget.limitAmount;
  const remaining = limit - spent;
  const usagePercent = limit > 0 ? Math.round((spent / limit) * 100) : 0;
  const isOverBudget = spent > limit;
  const overAmount = Math.max(0, spent - limit);

  return {
    budgetId: budget.id,
    categoryId: budget.categoryId,
    month: budget.month,
    limit,
    spent,
    remaining,
    usagePercent,
    isOverBudget,
    overAmount,
    status: deriveBudgetSpendingStatus(spent, limit),
  };
}

/** Canonical spend calculation for every Budget row in the collection. */
export function calculateBudgetSpendingCollection(input: {
  budgets: Budget[];
  transactions: Transaction[];
  categories: Category[];
}): BudgetSpending[] {
  return input.budgets.map((budget) =>
    calculateBudgetSpending({
      budget,
      transactions: input.transactions,
      categories: input.categories,
    }),
  );
}

export function getAvailableAfterFutureAllocation(
  transactions: Transaction[],
  categories: Category[] = [],
) {
  return (
    getDisposableCashFlow(transactions, categories) -
    getTotalFutureAllocation(transactions, categories)
  );
}

export function getSavingRate(income: number, expense: number) {
  if (income <= 0) return 0;

  return Math.round(((income - expense) / income) * 1000) / 10;
}

export function getDebtRatio(totalDebt: number, totalAssets: number) {
  if (totalAssets <= 0) return 0;

  return Math.round((totalDebt / totalAssets) * 1000) / 10;
}

export function getGoalScore(
  goals: Goal[],
  transactions: Transaction[] = [],
  savings: SavingAccount[] = [],
) {
  if (goals.length === 0) return 0;

  const progressScore = goals.reduce((sum, goal) => {
    if (goal.targetAmount <= 0) return sum;

    const currentAmount =
      savings.length > 0 || transactions.length > 0
        ? getGoalEffectiveCurrentAmount({ goal, transactions, savings })
        : goal.currentAmount;

    return sum + Math.min((currentAmount / goal.targetAmount) * 100, 100);
  }, 0);

  return Math.round(progressScore / goals.length);
}

export function getMonthlyExpenseEstimate(
  transactions: Transaction[],
  months = 6,
  categories: Category[] = [],
) {
  const categoryById = buildCategoryMap(categories);
  const expenseTransactions = transactions.filter((item) =>
    isRealExpenseTransaction(item, categoryById),
  );

  if (expenseTransactions.length === 0) return 0;

  const monthKeys = new Set(
    expenseTransactions
      .map((transaction) => transaction.date.slice(0, 7))
      .filter((month) => /^\d{4}-\d{2}$/.test(month)),
  );

  const divisor = Math.max(1, Math.min(months, monthKeys.size || months));
  const totalExpense = expenseTransactions.reduce(
    (sum, transaction) => sum + transaction.amount,
    0,
  );

  return totalExpense / divisor;
}

export function getEmergencyMonths(
  liquidBalance: number,
  monthlyExpense: number,
) {
  if (monthlyExpense <= 0) return 0;

  const months = liquidBalance / monthlyExpense;
  return Math.max(0, Math.round(months * 10) / 10);
}

export function getEmergencyScore(emergencyMonths: number) {
  if (emergencyMonths <= 0) return 0;
  if (emergencyMonths >= 6) return 100;

  return Math.round((emergencyMonths / 6) * 100);
}

export function getDebtScore(totalDebt: number, totalAssets: number) {
  if (totalDebt <= 0) return 100;
  if (totalAssets <= 0) return 0;

  const debtRatio = totalDebt / totalAssets;

  if (debtRatio <= 0.2) return 90;
  if (debtRatio <= 0.35) return 75;
  if (debtRatio <= 0.5) return 55;

  return 30;
}

export function getSavingScore(savingRate: number) {
  if (savingRate <= 0) return 0;
  if (savingRate >= 40) return 100;

  return Math.round((savingRate / 40) * 100);
}

export function getFinancialHealthScore(input: {
  savingRate: number;
  totalDebt: number;
  totalAssets: number;
  emergencyMonths: number;
  goalScore: number;
}) {
  const savingScore = getSavingScore(input.savingRate);
  const debtScore = getDebtScore(input.totalDebt, input.totalAssets);
  const emergencyScore = getEmergencyScore(input.emergencyMonths);

  return Math.round(
    savingScore * 0.3 +
      debtScore * 0.25 +
      emergencyScore * 0.25 +
      input.goalScore * 0.2,
  );
}

export function getSpendingByCategory(
  transactions: Transaction[],
  categories: Category[],
) {
  return buildCategorySpendingData(transactions, categories);
}

export interface DashboardSummary {
  walletAssets: number;
  savingAssets: number;
  investmentAssets: number;
  investedAmount: number;
  investmentPL: number;
  investmentReturn: number;
  totalAssets: number;
  totalDebt: number;
  netWorth: number;
  liquidBalance: number;
  income: number;
  expense: number;
  monthlyExpense: number;
  saving: number;
  futureAllocation: number;
  savingRate: number;
  debtRatio: number;
  goalScore: number;
  emergencyMonths: number;
  financialHealthScore: number;
}

export function calculateDashboardSummary(input: {
  wallets: Wallet[];
  savings?: SavingAccount[];
  investments: Investment[];
  debts: Debt[];
  transactions: Transaction[];
  /** Cumulative transactions used only by Goal funding; defaults to transactions. */
  goalFundingTransactions?: Transaction[];
  categories?: Category[];
  goals: Goal[];
  /** Forex current asset value (see `getForexAssetValue`); omit if not tracked. */
  forexAssetValue?: number;
  forexCashTransactions?: ForexCashTransaction[];
  dateRange?: DateRangeInput;
}): DashboardSummary {
  const categories = input.categories ?? [];

  /**
   * Snapshot data: current asset position. Delegates the actual
   * assets-minus-liabilities equation to `calculateNetWorth` so this summary
   * can never silently diverge from the canonical net worth calculation.
   */
  const netWorthBreakdown = calculateBalanceSheetSnapshot({
    wallets: input.wallets,
    savings: input.savings,
    investments: input.investments,
    debts: input.debts,
    forexAssetValue: input.forexAssetValue,
  });
  const walletAssets = netWorthBreakdown.cashAndWallets;
  const liquidBalance = netWorthBreakdown.liquidAssets;
  const savingAssets = netWorthBreakdown.savings;
  const investmentAssets = netWorthBreakdown.investments;
  const investedAmount = input.investments.reduce(
    (sum, item) => sum + item.investedAmount,
    0,
  );
  const investmentPL = investmentAssets - investedAmount;
  const totalDebt = netWorthBreakdown.totalDebt;
  const totalAssets = netWorthBreakdown.totalAssets;
  const netWorth = netWorthBreakdown.netWorth;

  /**
   * Flow data: period movement from the already filtered transactions.
   * Transfer transactions only move money between wallets, so they are never
   * included in income, expense, or net cash flow.
   */
  const financeFlow = calculateFinanceFlowSnapshot({
    transactions: input.transactions,
    categories,
    forexCashTransactions: input.forexCashTransactions,
    dateRange: input.dateRange,
  });
  const income = financeFlow.income;
  const expense = financeFlow.realExpense;
  const netCashFlow = financeFlow.netCashFlow;
  const futureAllocation = financeFlow.futureAllocation;
  const monthlyExpense = getMonthlyExpenseEstimate(
    input.transactions,
    6,
    categories,
  );
  const savingRate =
    income > 0 ? Math.round((netCashFlow / income) * 1000) / 10 : 0;
  const emergencyMonths = getEmergencyMonths(liquidBalance, monthlyExpense);
  const goalScore = getGoalScore(
    input.goals,
    input.goalFundingTransactions ?? input.transactions,
    input.savings ?? [],
  );

  return {
    walletAssets,
    savingAssets,
    investmentAssets,
    investedAmount,
    investmentPL,
    investmentReturn:
      investedAmount > 0
        ? Math.round((investmentPL / investedAmount) * 1000) / 10
        : 0,
    totalAssets,
    totalDebt,
    netWorth,
    liquidBalance,
    income,
    expense,
    monthlyExpense,
    saving: netCashFlow,
    futureAllocation,
    savingRate,
    debtRatio: netWorthBreakdown.debtRatio,
    goalScore,
    emergencyMonths,
    financialHealthScore: getFinancialHealthScore({
      savingRate,
      totalDebt,
      totalAssets,
      emergencyMonths,
      goalScore,
    }),
  };
}

export interface CategorySpending {
  id: string;
  name: string;
  value: number;
  percent: number;
  planningGroup: CategoryPlanningGroup;
}

export function buildCategorySpendingData(
  transactions: Transaction[],
  categories: Category[],
): CategorySpending[] {
  const categoryById = buildCategoryMap(categories);
  const expenseTransactions = transactions.filter((item) =>
    isRealExpenseTransaction(item, categoryById),
  );
  const totalExpense = expenseTransactions.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const totals = new Map<
    string,
    {
      id: string;
      name: string;
      value: number;
      planningGroup: CategoryPlanningGroup;
    }
  >();

  for (const transaction of expenseTransactions) {
    const category = categoryById.get(transaction.categoryId);
    const id = category?.id ?? "__uncategorized__";
    const name = category?.name ?? "Khac";
    const planningGroup = getCategoryPlanningGroup(category);
    const current = totals.get(id) ?? { id, name, value: 0, planningGroup };
    current.value += transaction.amount;
    totals.set(id, current);
  }

  return [...totals.values()]
    .map((item) => ({
      ...item,
      percent:
        totalExpense > 0 ? Math.round((item.value / totalExpense) * 100) : 0,
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);
}

export interface PlanningGroupSpending {
  group: CategoryPlanningGroup;
  label: string;
  value: number;
  percentOfIncome: number;
  percentOfExpense: number;
}

export function buildPlanningGroupSpendingData(input: {
  transactions: Transaction[];
  categories: Category[];
  income?: number;
}): PlanningGroupSpending[] {
  const income = input.income ?? getTotalIncome(input.transactions);
  const totalExpense = getTotalExpense(input.transactions, input.categories);
  const categoryById = new Map(
    input.categories.map((category) => [category.id, category]),
  );
  const totals = new Map<CategoryPlanningGroup, number>([
    ["fixed", 0],
    ["variable", 0],
    ["saving", 0],
    ["investment", 0],
  ]);

  for (const transaction of input.transactions) {
    const transactionType = String(transaction.type);

    if (transactionType === "income" || transactionType === "transfer") {
      continue;
    }

    if (transactionType === "saving") {
      totals.set("saving", (totals.get("saving") ?? 0) + transaction.amount);
      continue;
    }

    if (transactionType === "investment") {
      totals.set(
        "investment",
        (totals.get("investment") ?? 0) + transaction.amount,
      );
      continue;
    }

    if (transactionType !== "expense") {
      continue;
    }

    const category = categoryById.get(transaction.categoryId);
    const group = getCategoryPlanningGroup(category);

    if (group === "income") continue;

    totals.set(group, (totals.get(group) ?? 0) + transaction.amount);
  }

  return (
    ["fixed", "variable", "saving", "investment"] as CategoryPlanningGroup[]
  ).map((group) => {
    const value = totals.get(group) ?? 0;

    return {
      group,
      label: getPlanningGroupLabel(group),
      value,
      percentOfIncome: income > 0 ? Math.round((value / income) * 100) : 0,
      percentOfExpense:
        totalExpense > 0 && (group === "fixed" || group === "variable")
          ? Math.round((value / totalExpense) * 100)
          : 0,
    };
  });
}

export function getPlanningGroupAmount(input: {
  transactions: Transaction[];
  categories: Category[];
  group: CategoryPlanningGroup;
}) {
  if (input.group === "income") {
    return getTotalIncome(input.transactions);
  }

  const categoryById = new Map(
    input.categories.map((category) => [category.id, category]),
  );

  return input.transactions.reduce((sum, transaction) => {
    const transactionType = String(transaction.type);

    if (transactionType === "income" || transactionType === "transfer") {
      return sum;
    }

    if (input.group === "saving") {
      if (transactionType === "saving") return sum + transaction.amount;

      if (transactionType === "expense") {
        const category = categoryById.get(transaction.categoryId);
        return getCategoryPlanningGroup(category) === "saving"
          ? sum + transaction.amount
          : sum;
      }

      return sum;
    }

    if (input.group === "investment") {
      if (transactionType === "investment") return sum + transaction.amount;

      if (transactionType === "expense") {
        const category = categoryById.get(transaction.categoryId);
        return getCategoryPlanningGroup(category) === "investment"
          ? sum + transaction.amount
          : sum;
      }

      return sum;
    }

    if (transactionType !== "expense") return sum;

    const category = categoryById.get(transaction.categoryId);
    const group = getCategoryPlanningGroup(category);

    return group === input.group ? sum + transaction.amount : sum;
  }, 0);
}

export function getFixedCostAmount(input: {
  transactions: Transaction[];
  categories: Category[];
}) {
  return getPlanningGroupAmount({
    transactions: input.transactions,
    categories: input.categories,
    group: "fixed",
  });
}

export function getVariableCostAmount(input: {
  transactions: Transaction[];
  categories: Category[];
}) {
  return getPlanningGroupAmount({
    transactions: input.transactions,
    categories: input.categories,
    group: "variable",
  });
}

export function getPlanningSavingAmount(input: {
  transactions: Transaction[];
  categories: Category[];
}) {
  return getPlanningGroupAmount({
    transactions: input.transactions,
    categories: input.categories,
    group: "saving",
  });
}

export function getPlanningInvestmentAmount(input: {
  transactions: Transaction[];
  categories: Category[];
}) {
  return getPlanningGroupAmount({
    transactions: input.transactions,
    categories: input.categories,
    group: "investment",
  });
}

export function getFixedCostRatio(input: {
  transactions: Transaction[];
  categories: Category[];
  income?: number;
}) {
  const income = input.income ?? getTotalIncome(input.transactions);
  if (income <= 0) return 0;

  const fixedCost = getFixedCostAmount({
    transactions: input.transactions,
    categories: input.categories,
  });

  return Math.round((fixedCost / income) * 1000) / 10;
}

export function getVariableCostRatio(input: {
  transactions: Transaction[];
  categories: Category[];
  income?: number;
}) {
  const income = input.income ?? getTotalIncome(input.transactions);
  if (income <= 0) return 0;

  const variableCost = getVariableCostAmount({
    transactions: input.transactions,
    categories: input.categories,
  });

  return Math.round((variableCost / income) * 1000) / 10;
}

export function getPlanningSavingRate(input: {
  transactions: Transaction[];
  categories: Category[];
  income?: number;
}) {
  const income = input.income ?? getTotalIncome(input.transactions);
  if (income <= 0) return 0;

  const savingAmount = getPlanningSavingAmount({
    transactions: input.transactions,
    categories: input.categories,
  });

  return Math.round((savingAmount / income) * 1000) / 10;
}

export function getInvestmentRate(input: {
  transactions: Transaction[];
  categories: Category[];
  income?: number;
}) {
  const income = input.income ?? getTotalIncome(input.transactions);
  if (income <= 0) return 0;

  const investmentAmount = getPlanningInvestmentAmount({
    transactions: input.transactions,
    categories: input.categories,
  });

  return Math.round((investmentAmount / income) * 1000) / 10;
}

export interface FinancialStructureSummary {
  income: number;
  expense: number;
  cashFlow: number;
  fixedCost: number;
  variableCost: number;
  savingAmount: number;
  investmentAmount: number;
  fixedCostRatio: number;
  variableCostRatio: number;
  planningSavingRate: number;
  investmentRate: number;
}

export function calculateFinancialStructureSummary(input: {
  transactions: Transaction[];
  categories: Category[];
  forexCashTransactions?: ForexCashTransaction[];
  dateRange?: DateRangeInput;
}): FinancialStructureSummary {
  const financeFlow = calculateFinanceFlowSnapshot({
    transactions: input.transactions,
    categories: input.categories,
    forexCashTransactions: input.forexCashTransactions,
    dateRange: input.dateRange,
  });
  const income = financeFlow.income;
  const expense = financeFlow.realExpense;
  const fixedCost = getFixedCostAmount(input);
  const variableCost = getVariableCostAmount(input);
  const savingAmount = getPlanningSavingAmount(input);
  const investmentAmount = getPlanningInvestmentAmount(input);

  return {
    income,
    expense,
    cashFlow: income - expense,
    fixedCost,
    variableCost,
    savingAmount,
    investmentAmount,
    fixedCostRatio: getFixedCostRatio({ ...input, income }),
    variableCostRatio: getVariableCostRatio({ ...input, income }),
    planningSavingRate: getPlanningSavingRate({ ...input, income }),
    investmentRate: getInvestmentRate({ ...input, income }),
  };
}

export interface FinancialStabilityBreakdownItem {
  key: "fixedCost" | "saving" | "investment" | "cashFlow" | "emergency";
  label: string;
  score: number;
  weight: number;
  weightedScore: number;
  status: "good" | "warning" | "danger";
  detail: string;
}

export interface FinancialStabilitySummary {
  score: number;
  label: string;
  tone: "good" | "warning" | "danger";
  breakdown: FinancialStabilityBreakdownItem[];
  strengths: string[];
  improvements: string[];
}

function scoreFixedCostRatio(ratio: number) {
  if (ratio <= 35) return 100;
  if (ratio <= 45) return 85;
  if (ratio <= 60) return 60;
  if (ratio <= 75) return 35;
  return 15;
}

function scorePlanningSavingRate(rate: number) {
  if (rate >= 25) return 100;
  if (rate >= 20) return 90;
  if (rate >= 10) return 70;
  if (rate > 0) return 40;
  return 10;
}

function scoreInvestmentRate(rate: number) {
  if (rate >= 20) return 100;
  if (rate >= 15) return 90;
  if (rate >= 5) return 65;
  if (rate > 0) return 35;
  return 10;
}

function scoreCashFlowRatio(cashFlow: number, income: number) {
  if (income <= 0) return 0;
  const ratio = (cashFlow / income) * 100;
  if (ratio >= 25) return 100;
  if (ratio >= 15) return 85;
  if (ratio >= 0) return 65;
  if (ratio >= -10) return 35;
  return 10;
}

function getStabilityStatus(score: number): "good" | "warning" | "danger" {
  if (score >= 75) return "good";
  if (score >= 50) return "warning";
  return "danger";
}

export function calculateFinancialStabilitySummary(input: {
  financialStructure: FinancialStructureSummary;
  emergencyMonths: number;
}): FinancialStabilitySummary {
  const { financialStructure, emergencyMonths } = input;

  const rows: Omit<
    FinancialStabilityBreakdownItem,
    "weightedScore" | "status"
  >[] = [
    {
      key: "fixedCost",
      label: "Chi phí cố định",
      score: scoreFixedCostRatio(financialStructure.fixedCostRatio),
      weight: 25,
      detail: `${financialStructure.fixedCostRatio}% thu nhập`,
    },
    {
      key: "saving",
      label: "Tỷ lệ tiết kiệm",
      score: scorePlanningSavingRate(financialStructure.planningSavingRate),
      weight: 20,
      detail: `${financialStructure.planningSavingRate}% thu nhập`,
    },
    {
      key: "investment",
      label: "Tỷ lệ đầu tư",
      score: scoreInvestmentRate(financialStructure.investmentRate),
      weight: 15,
      detail: `${financialStructure.investmentRate}% thu nhập`,
    },
    {
      key: "cashFlow",
      label: "Dòng tiền ròng",
      score: scoreCashFlowRatio(
        financialStructure.cashFlow,
        financialStructure.income,
      ),
      weight: 20,
      detail: `${financialStructure.cashFlow >= 0 ? "+" : ""}${formatVND(financialStructure.cashFlow)}`,
    },
    {
      key: "emergency",
      label: "Quỹ khẩn cấp",
      score: getEmergencyScore(emergencyMonths),
      weight: 20,
      detail: `${Math.round(emergencyMonths * 10) / 10} tháng chi tiêu`,
    },
  ];

  const breakdown = rows.map((item) => ({
    ...item,
    weightedScore: Math.round((item.score * item.weight) / 100),
    status: getStabilityStatus(item.score),
  }));

  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(breakdown.reduce((sum, item) => sum + item.weightedScore, 0)),
    ),
  );

  const label =
    score >= 85
      ? "Rất ổn định"
      : score >= 70
        ? "Ổn định"
        : score >= 50
          ? "Cần theo dõi"
          : "Rủi ro";

  const tone = getStabilityStatus(score);

  const strengths: string[] = [];
  const improvements: string[] = [];

  if (financialStructure.fixedCostRatio <= 40) {
    strengths.push("Chi phí cố định đang ở vùng an toàn.");
  } else {
    improvements.push("Giảm tỷ trọng chi phí cố định xuống dưới 40% thu nhập.");
  }

  if (financialStructure.planningSavingRate >= 20) {
    strengths.push("Tỷ lệ tiết kiệm vượt mức khuyến nghị 20%.");
  } else {
    improvements.push("Tăng tỷ lệ tiết kiệm lên tối thiểu 20% thu nhập.");
  }

  if (financialStructure.investmentRate >= 15) {
    strengths.push("Tỷ lệ đầu tư đang tích cực xây tài sản dài hạn.");
  } else {
    improvements.push("Dành thêm một phần dòng tiền cho đầu tư dài hạn.");
  }

  if (financialStructure.cashFlow >= 0) {
    strengths.push("Dòng tiền ròng đang dương.");
  } else {
    improvements.push(
      "Dòng tiền ròng âm, cần giảm chi tiêu hoặc tăng thu nhập.",
    );
  }

  if (emergencyMonths >= 3) {
    strengths.push("Quỹ khẩn cấp đạt mức tối thiểu 3 tháng.");
  } else {
    improvements.push("Bổ sung quỹ khẩn cấp lên tối thiểu 3 tháng chi tiêu.");
  }

  return {
    score,
    label,
    tone,
    breakdown,
    strengths: strengths.slice(0, 3),
    improvements: improvements.slice(0, 3),
  };
}

// ─── V11.3 Financial Independence Tracker ───────────────────────────────────
export interface FinancialIndependenceSummary {
  savingAssets: number;
  investmentAssets: number;
  fiAssets: number;
  monthlyExpense: number;
  monthlyInvestment: number;
  annualExpense: number;
  targetAssets: number;
  progressPercent: number;
  remainingAmount: number;
  yearsToFI: number | null;
  label: string;
  tone: "good" | "warning" | "danger";
  insight: string;
}

export function calculateFinancialIndependenceSummary(input: {
  investments: Investment[];
  savings?: SavingAccount[];
  monthlyExpense: number;
  monthlyInvestment?: number;
}): FinancialIndependenceSummary {
  const savingAssets = getTotalSavings(input.savings ?? []);
  const investmentAssets = getTotalInvestmentValue(input.investments);
  const fiAssets = savingAssets + investmentAssets;
  const monthlyExpense = Math.max(0, input.monthlyExpense);
  const monthlyInvestment = Math.max(0, input.monthlyInvestment ?? 0);
  const annualExpense = monthlyExpense * 12;
  const targetAssets = annualExpense * 25;
  const remainingAmount = Math.max(targetAssets - fiAssets, 0);
  const progressPercent =
    targetAssets > 0
      ? Math.min(100, Math.round((fiAssets / targetAssets) * 1000) / 10)
      : 0;
  const yearsToFI =
    remainingAmount > 0 && monthlyInvestment > 0
      ? Math.round((remainingAmount / monthlyInvestment / 12) * 10) / 10
      : remainingAmount <= 0
        ? 0
        : null;

  const label =
    progressPercent >= 100
      ? "Đã đạt FI"
      : progressPercent >= 50
        ? "Gần mục tiêu"
        : progressPercent >= 20
          ? "Đang tăng tốc"
          : "Đang xây nền";

  const tone: "good" | "warning" | "danger" =
    progressPercent >= 50
      ? "good"
      : progressPercent >= 10
        ? "warning"
        : "danger";

  const insight =
    targetAssets <= 0
      ? "Cần dữ liệu chi tiêu tháng để ước tính mục tiêu tự do tài chính."
      : remainingAmount <= 0
        ? "Tài sản đầu tư đã đạt ngưỡng mục tiêu theo quy tắc 4%."
        : yearsToFI !== null
          ? `Nếu duy trì đầu tư ${formatVND(monthlyInvestment)}/tháng, bạn có thể đạt FI sau khoảng ${yearsToFI} năm.`
          : "Hãy thiết lập dòng tiền đầu tư hằng tháng để ước tính thời gian đạt FI.";

  return {
    savingAssets,
    investmentAssets,
    fiAssets,
    monthlyExpense,
    monthlyInvestment,
    annualExpense,
    targetAssets,
    progressPercent,
    remainingAmount,
    yearsToFI,
    label,
    tone,
    insight,
  };
}

export interface AiCfoPriorityAction {
  title: string;
  body: string;
  tone: "good" | "warning" | "danger";
  ctaLabel?: string;
  ctaRoute?: string;
}

export interface AiCfoInsightSummary {
  score: number;
  label: string;
  tone: "good" | "warning" | "danger";
  headline: string;
  summary: string;
  priorityActions: AiCfoPriorityAction[];
  accelerationInsight: string;
  warning: string | null;
}

function getCfoTone(score: number): "good" | "warning" | "danger" {
  if (score >= 75) return "good";
  if (score >= 50) return "warning";
  return "danger";
}

function getCfoLabel(score: number) {
  if (score >= 85) return "Rất tốt";
  if (score >= 70) return "Ổn định";
  if (score >= 50) return "Cần tối ưu";
  return "Cần hành động";
}

export function calculateAiCfoInsightSummary(input: {
  financialStructure: FinancialStructureSummary;
  financialStability: FinancialStabilitySummary;
  financialIndependence: FinancialIndependenceSummary;
  emergencyMonths: number;
}): AiCfoInsightSummary {
  const {
    financialStructure,
    financialStability,
    financialIndependence,
    emergencyMonths,
  } = input;

  const actions: AiCfoPriorityAction[] = [];

  if (financialStructure.fixedCostRatio > 45) {
    const targetFixedCost = financialStructure.income * 0.4;
    const reduceAmount = Math.max(
      financialStructure.fixedCost - targetFixedCost,
      0,
    );
    actions.push({
      title: "Giảm chi phí cố định",
      body: `Chi phí cố định đang chiếm ${financialStructure.fixedCostRatio}% thu nhập. Mục tiêu an toàn là dưới 40%, tương đương cần tối ưu khoảng ${formatVND(reduceAmount)}/tháng.`,
      tone: financialStructure.fixedCostRatio > 60 ? "danger" : "warning",
      ctaLabel: "Xem ngân sách",
      ctaRoute: "/budgets",
    });
  }

  if (financialStructure.planningSavingRate < 20) {
    const targetSaving = financialStructure.income * 0.2;
    const addAmount = Math.max(
      targetSaving - financialStructure.savingAmount,
      0,
    );
    actions.push({
      title: "Tăng tỷ lệ tiết kiệm",
      body: `Tỷ lệ tiết kiệm hiện là ${financialStructure.planningSavingRate}%. Nên hướng tới 20%, cần tăng thêm khoảng ${formatVND(addAmount)}/tháng.`,
      tone: financialStructure.planningSavingRate < 10 ? "danger" : "warning",
      ctaLabel: "Xem giao dịch",
      ctaRoute: "/transactions",
    });
  }

  if (financialStructure.investmentRate < 15) {
    const targetInvestment = financialStructure.income * 0.15;
    const addInvestment = Math.max(
      targetInvestment - financialStructure.investmentAmount,
      0,
    );
    actions.push({
      title: "Tăng tốc đầu tư",
      body: `Tỷ lệ đầu tư hiện là ${financialStructure.investmentRate}%. Nếu nâng lên 15%, bạn cần bổ sung khoảng ${formatVND(addInvestment)}/tháng cho nhóm đầu tư.`,
      tone: financialStructure.investmentRate < 5 ? "danger" : "warning",
      ctaLabel: "Xem đầu tư",
      ctaRoute: "/investments",
    });
  }

  if (emergencyMonths < 3) {
    actions.push({
      title: "Củng cố quỹ khẩn cấp",
      body: `Quỹ khẩn cấp mới đạt ${Math.round(emergencyMonths * 10) / 10} tháng chi tiêu. Mốc tối thiểu nên là 3 tháng trước khi tăng rủi ro đầu tư.`,
      tone: emergencyMonths < 1 ? "danger" : "warning",
      ctaLabel: "Tạo mục tiêu",
      ctaRoute: "/goals",
    });
  }

  if (financialIndependence.progressPercent < 20) {
    actions.push({
      title: "Xây nền tự do tài chính",
      body: `FI Progress hiện là ${financialIndependence.progressPercent}%. Hãy ưu tiên tăng tài sản đầu tư đều đặn để rút ngắn khoảng cách ${formatVND(financialIndependence.remainingAmount)}.`,
      tone: "warning",
      ctaLabel: "Xem mục tiêu",
      ctaRoute: "/goals",
    });
  }

  if (actions.length === 0) {
    actions.push({
      title: "Duy trì chiến lược hiện tại",
      body: "Cấu trúc tài chính đang cân bằng. Tiếp tục duy trì tiết kiệm, đầu tư định kỳ và kiểm soát chi phí biến đổi.",
      tone: "good",
      ctaLabel: "Xem báo cáo",
      ctaRoute: "/reports",
    });
  }

  const cfoScore = Math.round(
    financialStability.score * 0.45 +
      Math.min(financialIndependence.progressPercent * 2, 100) * 0.25 +
      Math.min(financialStructure.planningSavingRate * 4, 100) * 0.15 +
      Math.min(financialStructure.investmentRate * 5, 100) * 0.15,
  );

  const tone = getCfoTone(cfoScore);
  const label = getCfoLabel(cfoScore);

  const headline =
    tone === "good"
      ? "Tài chính đang đi đúng hướng"
      : tone === "warning"
        ? "Tài chính ổn nhưng cần tối ưu"
        : "Cần ưu tiên kiểm soát rủi ro";

  const summary =
    tone === "good"
      ? `Stability ${financialStability.score}/100, tiết kiệm ${financialStructure.planningSavingRate}% và đầu tư ${financialStructure.investmentRate}% cho thấy nền tài chính đang lành mạnh.`
      : tone === "warning"
        ? `Stability ${financialStability.score}/100. Điểm cần tối ưu chính là chi phí cố định, tỷ lệ tiết kiệm hoặc tốc độ đầu tư.`
        : `Stability ${financialStability.score}/100 đang thấp. Cần ưu tiên dòng tiền dương, quỹ khẩn cấp và giảm chi phí cố định.`;

  const boostedMonthlyInvestment =
    financialStructure.investmentAmount + financialStructure.income * 0.05;
  const remaining = financialIndependence.remainingAmount;
  const currentYears = financialIndependence.yearsToFI;
  const boostedYears =
    remaining > 0 && boostedMonthlyInvestment > 0
      ? Math.round((remaining / boostedMonthlyInvestment / 12) * 10) / 10
      : null;
  const accelerationInsight =
    currentYears !== null &&
    boostedYears !== null &&
    currentYears > boostedYears
      ? `Nếu tăng đầu tư thêm 5% thu nhập/tháng, thời gian đạt FI có thể rút ngắn khoảng ${Math.round((currentYears - boostedYears) * 10) / 10} năm.`
      : "Khi có dòng tiền đầu tư đều đặn hơn, hệ thống sẽ ước tính khả năng rút ngắn thời gian đạt FI.";

  const warning =
    financialStructure.fixedCostRatio > 60
      ? `Chi phí cố định ${financialStructure.fixedCostRatio}% vượt xa ngưỡng an toàn 40%.`
      : financialStructure.cashFlow < 0
        ? "Dòng tiền ròng đang âm, cần xử lý trước khi tăng đầu tư."
        : emergencyMonths < 1
          ? "Quỹ khẩn cấp dưới 1 tháng, rủi ro thanh khoản cao."
          : null;

  return {
    score: cfoScore,
    label,
    tone,
    headline,
    summary,
    priorityActions: actions.slice(0, 3),
    accelerationInsight,
    warning,
  };
}

// ─── Monthly analytics helpers ────────────────────────────────────────────────

/** Returns the last `months` calendar months as YYYY-MM strings, oldest first */
function getLastMonthKeys(months: number): string[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(
      d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
    );
  }
  return keys;
}

/** Returns all 12 months of a calendar year as YYYY-MM strings. */
function getYearMonthKeys(year: number): string[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = String(index + 1).padStart(2, "0");
    return `${year}-${month}`;
  });
}

/** Converts a date/string value to YYYY-MM. Empty string means invalid date. */
function getMonthKey(dateValue: string | Date): string {
  const date = typeof dateValue === "string" ? new Date(dateValue) : dateValue;

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return (
    date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0")
  );
}

/** Month key (YYYY-MM) → Vietnamese short label "T1" … "T12" */
function monthLabel(key: string): string {
  return "T" + parseInt(key.split("-")[1], 10);
}

export interface MonthlyCashFlow {
  month: string; // YYYY-MM
  label: string; // "T1" … "T12"
  /** Existing personal-finance semantics. */
  thu: number; // income in VND (transfers excluded)
  chi: number; // real expense in VND (saving/investment principal excluded)
  tietKiem: number; // income - real expense
  tichLuy: number; // saving + investment allocations
  /** DASHBOARD-CASHFLOW-SEMANTICS-2 primary operating-flow semantics. */
  operatingCashIn: number;
  operatingCashOut: number;
  operatingNetCashFlow: number;
  /** Savings/Forex principal movement, intentionally separate from operating flow. */
  capitalMovementIn: number;
  capitalMovementOut: number;
  netCapitalMovement: number;
  /** CASH-MOVEMENT-SSOT-1 liquidity semantics retained for reconciliation. */
  cashIn: number;
  cashOut: number;
  netCashMovement: number;
}

export type MonthlyCashFlowBuildOptions = {
  transactions: Transaction[];
  categories?: Category[];
  savingMovements?: SavingAllocationMovement[];
  forexCashTransactions?: ForexCashTransaction[];
  months?: number;
  selectedYear?: number;
};

/** P7: pre-partition each ledger once, then delegate each bucket to the
 * original canonical snapshot. The same month boundaries, row order,
 * fees and capital semantics apply; empty requested months remain present.
 */
export function buildMonthlyFinanceFlowSnapshots(input: {
  monthKeys: readonly string[];
  transactions: Transaction[];
  categories?: Category[];
  savingMovements?: SavingAllocationMovement[];
  forexCashTransactions?: ForexCashTransaction[];
}): FinanceFlowSnapshot[] {
  const { monthKeys, categories } = input;
  const tx = indexRowsByRequestedMonth(input.transactions, monthKeys, row => row.date);
  const saving = indexRowsByRequestedMonth(input.savingMovements ?? [], monthKeys, row => row.date);
  const forex = indexRowsByRequestedMonth(input.forexCashTransactions ?? [], monthKeys, row => row.transactionDate);
  return monthKeys.map(key => calculateFinanceFlowSnapshot({
    transactions: tx.get(key) ?? [],
    categories,
    savingMovements: saving.get(key) ?? [],
    forexCashTransactions: forex.get(key) ?? [],
    dateRange: { startDate: key + "-01", endDate: key + "-31" },
  }));
}

export function buildMonthlyCashFlowData(
  input: MonthlyCashFlowBuildOptions,
): MonthlyCashFlow[];
export function buildMonthlyCashFlowData(
  transactions: Transaction[],
  categoriesOrMonths?: Category[] | number,
  maybeMonths?: number,
  selectedYear?: number,
): MonthlyCashFlow[];
/**
 * Builds monthly personal-finance AND liquidity rows from the same canonical
 * finance-flow snapshot. The legacy positional signature stays supported so
 * non-Dashboard callers do not silently change behavior.
 */
export function buildMonthlyCashFlowData(
  transactionsOrOptions: Transaction[] | MonthlyCashFlowBuildOptions,
  categoriesOrMonths: Category[] | number = 6,
  maybeMonths = 6,
  selectedYear?: number,
): MonthlyCashFlow[] {
  const options: MonthlyCashFlowBuildOptions = Array.isArray(transactionsOrOptions)
    ? {
        transactions: transactionsOrOptions,
        categories: Array.isArray(categoriesOrMonths) ? categoriesOrMonths : [],
        months: Array.isArray(categoriesOrMonths)
          ? maybeMonths
          : categoriesOrMonths,
        selectedYear,
      }
    : transactionsOrOptions;

  const transactions = options.transactions;
  const categories = options.categories ?? [];
  const savingMovements = options.savingMovements ?? [];
  const forexCashTransactions = options.forexCashTransactions ?? [];
  const months = options.months ?? 6;
  const targetYear = options.selectedYear;
  const monthKeys = Number.isFinite(targetYear)
    ? getYearMonthKeys(Number(targetYear))
    : getLastMonthKeys(months);

  const monthlyFlows = buildMonthlyFinanceFlowSnapshots({
    monthKeys, transactions, categories, savingMovements, forexCashTransactions,
  });
  return monthKeys.map((key, index) => {
    const flow = monthlyFlows[index];

    return {
      month: key,
      label: monthLabel(key),
      thu: flow.income,
      chi: flow.realExpense,
      tietKiem: flow.netCashFlow,
      tichLuy: flow.futureAllocation,
      operatingCashIn: flow.operatingCashIn,
      operatingCashOut: flow.operatingCashOut,
      operatingNetCashFlow: flow.operatingNetCashFlow,
      capitalMovementIn: flow.capitalMovementIn,
      capitalMovementOut: flow.capitalMovementOut,
      netCapitalMovement: flow.netCapitalMovement,
      cashIn: flow.cashIn,
      cashOut: flow.cashOut,
      netCashMovement: flow.netCashMovement,
    };
  });
}

export interface MonthlyNetWorth {
  month: string; // YYYY-MM
  label: string; // "T1" … "T12"
  value: number | null; // null = no reliable historical net-worth snapshot
  hasData: boolean;
}

/**
 * Builds the net-worth trend without inventing historical balances.
 *
 * The current persisted wallet/savings/investment/debt snapshot is reliable, but older
 * months are not unless the app stores monthly snapshots. Do not walk backwards
 * from the current balance using this month's cash flow because it can create
 * fake negative balances for months with no data.
 */
export function buildMonthlyNetWorthData(
  input:
    | {
        wallets: Wallet[];
        savings?: SavingAccount[];
        investments: Investment[];
        debts: Debt[];
        transactions: Transaction[];
        categories?: Category[];
        months?: number;
        selectedYear?: number;
      }
    | Transaction[],
  legacyCurrentNetWorth?: number,
  legacyMonths = 6,
): MonthlyNetWorth[] {
  const isLegacyCall = Array.isArray(input);
  const currentNetWorth = isLegacyCall
    ? (legacyCurrentNetWorth ?? 0)
    : getNetWorth(
        input.wallets,
        input.debts,
        input.investments,
        input.savings ?? [],
      );
  const months = isLegacyCall ? legacyMonths : (input.months ?? 6);
  const keys =
    !isLegacyCall && Number.isFinite(input.selectedYear)
      ? getYearMonthKeys(Number(input.selectedYear))
      : getLastMonthKeys(months);
  const currentMonthKey = getMonthKey(new Date());

  return keys.map((key) => {
    const isCurrentMonth = key === currentMonthKey;

    return {
      month: key,
      label: monthLabel(key),
      value: isCurrentMonth ? currentNetWorth : null,
      hasData: isCurrentMonth,
    };
  });
}

export type DashboardActionTone = "danger" | "warning" | "good";
export type DashboardActionIcon =
  | "alert"
  | "savings"
  | "shield"
  | "debt"
  | "bank"
  | "emergency"
  | "investment"
  | "goal"
  | "budget";

export interface DashboardAction {
  icon: DashboardActionIcon;
  title: string;
  body: string;
  tone: DashboardActionTone;
  ctaLabel?: string;
  ctaRoute?: string;
}

export function generateDashboardActions(input: {
  transactions: Transaction[];
  wallets: Wallet[];
  budgets: Budget[];
  goals: Goal[];
  debts: Debt[];
  investments: Investment[];
  savings?: SavingAccount[];
  categories: Category[];
  summary?: DashboardSummary;
  /**
   * FINANCE-CORRECTNESS-1: "YYYY-MM" — the budget-evaluation period the
   * caller wants advised on. Required, not optional-with-a-wall-clock-
   * fallback: this function has exactly one production caller
   * (DashboardPage), which always already knows its own selected period
   * (`dashboardMonthKey`) — there is no legitimate case where this
   * function should guess. A `monthKey` that matches no budget's `month`
   * (malformed, or a real month with no configured budgets) safely
   * yields no budget action; it must never fall back to evaluating a
   * different month.
   */
  monthKey: string;
}): DashboardAction[] {
  const summary =
    input.summary ??
    calculateDashboardSummary({
      wallets: input.wallets,
      investments: input.investments,
      savings: input.savings ?? [],
      debts: input.debts,
      transactions: input.transactions,
      goals: input.goals,
    });
  const actions: DashboardAction[] = [];
  const hasFinancialData =
    input.transactions.length > 0 ||
    input.wallets.length > 0 ||
    input.debts.length > 0 ||
    input.investments.length > 0 ||
    input.goals.length > 0 ||
    input.budgets.length > 0;

  if (!hasFinancialData) {
    return [
      {
        icon: "alert",
        title: "Chua co du lieu tai chinh",
        body: "Dashboard se dua ra hanh dong uu tien sau khi co vi, giao dich, no, dau tu, muc tieu hoac ngan sach thuc te.",
        tone: "warning",
        ctaLabel: "Thêm giao dịch",
        ctaRoute: "/transactions",
      },
    ];
  }

  if (summary.income > 0) {
    if (summary.savingRate < 20) {
      actions.push({
        icon: "alert",
        title: "Ty le tiet kiem thap",
        body: `Ban dang tiet kiem ${summary.savingRate}% thu nhap. Chi tieu thuc te la ${formatVND(summary.expense)} tren thu nhap ${formatVND(summary.income)}.`,
        tone: "danger",
        ctaLabel: "Xem giao dịch",
        ctaRoute: "/transactions",
      });
    } else if (summary.savingRate < 40) {
      const targetGap = Math.max(0, summary.income * 0.4 - summary.saving);
      actions.push({
        icon: "savings",
        title: "Tang them tiet kiem",
        body: `Ty le tiet kiem ${summary.savingRate}%. Can them ${formatVND(targetGap)} de dat muc tieu 40% trong du lieu hien tai.`,
        tone: "warning",
        ctaLabel: "Xem giao dịch",
        ctaRoute: "/transactions",
      });
    } else {
      actions.push({
        icon: "shield",
        title: "Tiet kiem vuot muc tieu",
        body: `Ban dang tiet kiem ${summary.savingRate}% voi thang du ${formatVND(summary.saving)} tu giao dich thuc te.`,
        tone: "good",
        ctaLabel: "Phân bổ mục tiêu",
        ctaRoute: "/goals",
      });
    }
  } else if (summary.expense > 0) {
    actions.push({
      icon: "alert",
      title: "Chua co thu nhap",
      body: `Da ghi nhan ${formatVND(summary.expense)} chi tieu nhung chua co giao dich thu nhap.`,
      tone: "danger",
      ctaLabel: "Thêm thu nhập",
      ctaRoute: "/transactions",
    });
  }

  if (summary.debtRatio > 50) {
    actions.push({
      icon: "debt",
      title: "Ty le no cao",
      body: `No con lai ${formatVND(summary.totalDebt)} dang chiem ${summary.debtRatio}% tong tai san.`,
      tone: "danger",
      ctaLabel: "Xem khoản nợ",
      ctaRoute: "/debts",
    });
  } else if (summary.debtRatio > 30) {
    actions.push({
      icon: "bank",
      title: "Theo doi no dinh ky",
      body: `No con lai ${formatVND(summary.totalDebt)} chiem ${summary.debtRatio}% tong tai san.`,
      tone: "warning",
      ctaLabel: "Xem khoản nợ",
      ctaRoute: "/debts",
    });
  }

  if (summary.monthlyExpense > 0 && summary.emergencyMonths < 3) {
    actions.push({
      icon: "emergency",
      title: "Quy khan cap thieu",
      body: `So du thanh khoan ${formatVND(summary.liquidBalance)} du dung ${summary.emergencyMonths} thang. Muc tieu 3 thang la ${formatVND(summary.monthlyExpense * 3)}.`,
      tone: "danger",
      ctaLabel: "Tạo mục tiêu",
      ctaRoute: "/goals",
    });
  }

  // FINANCE-CORRECTNESS-1: evaluate the CALLER's selected period, never
  // wall-clock "now" — budget.month is compared against input.monthKey
  // directly (a plain string match), so a monthKey with no matching
  // budgets (malformed, or a real month nobody configured a budget for)
  // safely yields budgetsForMonth = [] and no action below, rather than
  // silently substituting another month's data.
  const budgetsForMonth = input.budgets.filter(
    (budget) => budget.month === input.monthKey,
  );
  const budgetSpendingForMonth = calculateBudgetSpendingCollection({
    budgets: budgetsForMonth,
    transactions: input.transactions,
    categories: input.categories,
  });
  const overBudget = budgetSpendingForMonth
    .map((budgetSpending) => {
      const budget = budgetsForMonth.find(
        (item) => item.id === budgetSpending.budgetId,
      )!;
      const category = input.categories.find(
        (item) => item.id === budget.categoryId,
      );
      const planningGroup = getCategoryPlanningGroup(category);

      return {
        budget,
        spent: budgetSpending.spent,
        overAmount: budgetSpending.overAmount,
        planningGroup,
        isControllable: planningGroup === "variable",
        categoryName: category?.name ?? "Khac",
      };
    })
    .filter((item) => item.overAmount > 0)
    .sort((a, b) => {
      if (a.isControllable !== b.isControllable) {
        return a.isControllable ? -1 : 1;
      }

      return b.overAmount - a.overAmount;
    })[0];

  if (overBudget) {
    actions.push({
      icon: "budget",
      title: `Vuot ngan sach: ${overBudget.categoryName}`,
      body: `Da chi ${formatVND(overBudget.spent)} tren han muc ${formatVND(overBudget.budget.limitAmount)} trong thang nay. Nhom: ${getPlanningGroupLabel(overBudget.planningGroup)}.`,
      tone: "danger",
      ctaLabel: "Xem ngân sách",
      ctaRoute: buildBudgetsHref({ budgetId: overBudget.budget.id }),
    });
  }

  if (summary.investmentReturn < 0 && input.investments.length > 0) {
    actions.push({
      icon: "investment",
      title: "Danh muc dau tu am",
      body: `Danh muc dang lo ${Math.abs(summary.investmentReturn)}%, tuong duong ${formatVND(Math.abs(summary.investmentPL))}.`,
      tone: "warning",
      ctaLabel: "Xem đầu tư",
      ctaRoute: "/investments",
    });
  }

  const slowGoal = input.goals
    .map((goal) => {
      const funding = calculateGoalFundingSnapshot({
        goal,
        transactions: input.transactions,
        savings: input.savings ?? [],
      });
      const percent = funding.progressPercent;
      const remaining = funding.remainingAmount;
      const monthsLeft =
        remaining > 0 && summary.saving > 0
          ? Math.max(0, Math.ceil(remaining / summary.saving))
          : null;
      return { goal, percent, monthsLeft };
    })
    .filter((item) => item.percent < 50)
    .sort((a, b) => a.percent - b.percent)[0];

  if (slowGoal) {
    actions.push({
      icon: "goal",
      title: `Day nhanh: ${slowGoal.goal.name}`,
      body:
        slowGoal.monthsLeft !== null
          ? `Moi dat ${slowGoal.percent}%. Con khoang ${slowGoal.monthsLeft} thang voi dong tien hien tai.`
          : `Moi dat ${slowGoal.percent}%. Can dong tien duong de uoc tinh thoi gian ve dich.`,
      tone: "warning",
      ctaLabel: "Xem mục tiêu",
      ctaRoute: buildGoalsHref({ goalId: slowGoal.goal.id }),
    });
  }

  return actions.slice(0, 3);
}
