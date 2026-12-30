import {
  calculateFinanceFlowSnapshot, calculateGoalFundingSnapshot, getSpendableWalletBalance,
  getTotalDebt, getTotalInvestmentValue, getTotalSavings,
} from "@/src/services/finance/financeCalculations";
import type { Category, Debt, ForexCashTransaction, Goal, Investment, SavingAccount, Transaction, Wallet } from "@/src/types/finance";
import type { FinancialSource, MetricDirection, MetricLink } from "./annualPlanner";

export type FinanceData = {
  wallets?: Wallet[]; savings?: SavingAccount[]; goals?: Goal[]; goalTransactions?: Transaction[];
  investments?: Investment[]; debts?: Debt[]; categories?: Category[];
  /** Transactions and Forex cash rows of the plan year only. */
  transactions?: Transaction[]; forex?: ForexCashTransaction[];
};
export type FinanceDomain = keyof FinanceData;

export const SOURCE_META: Record<FinancialSource, {
  label: string; kind: "balance" | "flow"; refLabel: string; allLabel: string | null;
  direction: MetricDirection; domains: readonly FinanceDomain[];
}> = {
  wallet: { label: "Ví tiền", kind: "balance", refLabel: "Ví liên kết", allLabel: "Tất cả ví khả dụng", direction: "atLeast", domains: ["wallets"] },
  savings: { label: "Tiết kiệm", kind: "balance", refLabel: "Khoản tiết kiệm", allLabel: "Tất cả khoản tiết kiệm", direction: "atLeast", domains: ["savings"] },
  goal: { label: "Mục tiêu tài chính", kind: "balance", refLabel: "Mục tiêu", allLabel: null, direction: "atLeast", domains: ["goals", "savings", "goalTransactions"] },
  income: { label: "Thu nhập", kind: "flow", refLabel: "Danh mục thu", allLabel: "Tất cả thu nhập", direction: "atLeast", domains: ["transactions", "categories"] },
  expense: { label: "Chi tiêu", kind: "flow", refLabel: "Danh mục chi", allLabel: "Tất cả chi tiêu", direction: "atMost", domains: ["transactions", "categories", "forex"] },
  investment: { label: "Đầu tư", kind: "balance", refLabel: "Khoản đầu tư", allLabel: "Toàn bộ danh mục đầu tư", direction: "atLeast", domains: ["investments"] },
  debt: { label: "Nợ và khoản vay", kind: "balance", refLabel: "Khoản nợ", allLabel: "Tất cả khoản nợ", direction: "atMost", domains: ["debts"] },
};

type Option = { id: string; name: string };
export function sourceOptions(source: FinancialSource, data: FinanceData): Option[] | null {
  const rows: readonly Option[] | undefined =
    source === "wallet" ? data.wallets
      : source === "savings" ? data.savings
        : source === "goal" ? data.goals
          : source === "investment" ? data.investments
            : source === "debt" ? data.debts
              : data.categories?.filter(c => c.type === source);
  return rows ? rows.map(({ id, name }) => ({ id, name })) : null;
}

type Reading = { value: number; baseline?: number } | { missing: string };
const GONE = "Nguồn liên kết đã bị xóa hoặc bạn không còn quyền truy cập.";
const EMPTY = "Chưa có dữ liệu.";

function pick<T extends { id: string }>(rows: T[], refId: string): T[] | null {
  if (!refId) return rows;
  const match = rows.filter(row => row.id === refId);
  return match.length ? match : null;
}

/** Current value of a link from already loaded rows, using the same formulas as
 * the finance pages. Never writes anything and never converts currencies. */
function readValue(link: MetricLink, year: number, data: Required<FinanceData>): Reading {
  const sum = <T extends { id: string }>(rows: T[], total: (items: T[]) => number): Reading => {
    const selected = pick(rows, link.refId);
    if (!selected) return { missing: GONE };
    return selected.length ? { value: total(selected) } : { missing: EMPTY };
  };
  switch (link.source) {
    case "wallet": {
      // "All" is the canonical spendable balance; an explicit wallet counts as chosen.
      return sum(data.wallets, rows => link.refId ? rows[0].balance : getSpendableWalletBalance(rows));
    }
    case "savings": return sum(data.savings, getTotalSavings);
    case "investment": return sum(data.investments, getTotalInvestmentValue);
    case "debt": {
      const reading = sum(data.debts, getTotalDebt);
      if ("missing" in reading) return reading;
      return { ...reading, baseline: (pick(data.debts, link.refId) ?? []).reduce((total, d) => total + d.totalAmount, 0) };
    }
    case "goal": {
      const goal = data.goals.find(g => g.id === link.refId);
      if (!goal) return { missing: GONE };
      return { value: calculateGoalFundingSnapshot({ goal, transactions: data.goalTransactions, savings: data.savings }).effectiveCurrentAmount };
    }
    default: {
      if (link.refId && !data.categories.some(c => c.id === link.refId && c.type === link.source)) return { missing: GONE };
      const dateRange = { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
      const transactions = data.transactions.filter(t => !link.refId || t.categoryId === link.refId);
      // Forex fees are expenses without a category, so only the total includes them.
      const forex = link.source === "expense" && !link.refId ? data.forex : [];
      const flow = calculateFinanceFlowSnapshot({ transactions, categories: data.categories, forexCashTransactions: forex, dateRange });
      const value = link.source === "income" ? flow.income : flow.realExpense;
      const recorded = value !== 0 || transactions.some(t => t.type === link.source && t.date.slice(0, 4) === String(year));
      return recorded ? { value } : { missing: `Chưa có giao dịch ${link.source === "income" ? "thu" : "chi"} trong năm ${year}.` };
    }
  }
}

export type FinancialState = "achieved" | "not-achieved" | "exceeded" | "no-data" | "loading" | "error";
export type FinancialResult = {
  state: FinancialState;
  current: number | null;
  percent: number | null;
  /** Shortfall or surplus against the target, ready to label. */
  gap: { label: string; amount: number } | null;
  message: string | null;
  /** Today's balance of a plan year that has not started; never evaluated. */
  reference?: number;
};

const clampPercent = (ratio: number) => Math.min(100, Math.max(0, Math.floor(ratio * 100)));
const blank = (state: FinancialState, message: string | null): FinancialResult => ({ state, current: null, percent: null, gap: null, message });

export function evaluateFinancialKpi(link: MetricLink, context: {
  year: number; today: string; scope: string | null; data: FinanceData; errors?: Partial<Record<FinanceDomain, string>>;
}): FinancialResult {
  const { year, today, scope, data, errors = {} } = context;
  if (!scope) return blank("loading", null);
  if (link.scope !== scope) return blank("no-data", "Liên kết thuộc không gian tài chính khác. Chuyển lại không gian đó hoặc cấu hình lại.");
  const meta = SOURCE_META[link.source];
  const failed = meta.domains.find(domain => errors[domain]);
  if (failed) return blank("error", "Không đồng bộ được dữ liệu. Vui lòng làm mới.");
  if (meta.domains.some(domain => data[domain] === undefined)) return blank("loading", null);
  const thisYear = Number(today.slice(0, 4));
  if (meta.kind === "balance" && year < thisYear) return blank("no-data", `Không có số dư chốt cuối năm ${year}; hệ thống chỉ có số dư hiện tại.`);
  if (meta.kind === "flow" && year > thisYear) return blank("no-data", "Năm kế hoạch chưa bắt đầu.");
  const reading = readValue(link, year, data as Required<FinanceData>);
  if ("missing" in reading) return blank("no-data", reading.missing);
  const { value, baseline } = reading;
  if (year > thisYear) return { ...blank("no-data", "Năm kế hoạch chưa bắt đầu."), reference: value };

  const { target, direction } = link;
  const difference = value - target;
  if (direction === "atLeast") {
    return {
      state: difference >= 0 ? "achieved" : "not-achieved", current: value, percent: clampPercent(value / target),
      gap: difference >= 0 ? { label: "Vượt đích", amount: difference } : { label: "Còn thiếu", amount: -difference }, message: null,
    };
  }
  const debt = link.source === "debt";
  const achieved = difference <= 0;
  // Debt progress is repayment from the original principal; a spending cap shows usage.
  const percent = debt && baseline !== undefined && baseline > target
    ? clampPercent((baseline - value) / (baseline - target))
    : target > 0 ? clampPercent(value / target) : achieved ? 100 : 0;
  return {
    state: achieved ? "achieved" : debt ? "not-achieved" : "exceeded", current: value, percent,
    gap: achieved ? { label: debt ? "Thấp hơn đích" : "Còn được dùng", amount: -difference }
      : { label: debt ? "Cần giảm thêm" : "Vượt giới hạn", amount: difference },
    message: null,
  };
}
