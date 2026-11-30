import { isValidYearMonth, getMonthDateRange } from "@/src/lib/date/calendarDate";
import { getNetWorthSnapshotMonthKey } from "@/src/lib/dashboard/netWorthHistory";
import { calculateBudgetSpendingCollection, calculateFinanceFlowSnapshot, type FinanceFlowSnapshot } from "@/src/services/finance/financeCalculations";
import { isInternalTransferTransaction, isInvestmentManagedTransaction } from "@/src/lib/transactions/transactionClassification";
import type { NetWorthSnapshot } from "@/src/types/finance";
import type { LandscapeInput } from "./financialLandscapeModel";
import { getLandscapeVisual, type LandscapeVisual } from "./financialLandscapeVisual";

export type LandscapeMonthMode = "live" | "history" | "future";

export function resolveLandscapeMonthMode(filterMode: string, month: string, currentMonth: string): LandscapeMonthMode {
  if (filterMode !== "month") return "live";
  if (!isValidYearMonth(month) || !isValidYearMonth(currentMonth)) return "future";
  return month < currentMonth ? "history" : month > currentMonth ? "future" : "live";
}

/** Calendar arithmetic, not Date parsing/UTC shifts. */
export function shiftLandscapeMonth(month: string, delta: number): string | null {
  if (!isValidYearMonth(month) || !Number.isInteger(delta)) return null;
  const [year, m] = month.split("-").map(Number);
  const index = year * 12 + m - 1 + delta;
  if (index < 12 || index >= 10000 * 12) return null;
  return String(Math.floor(index / 12)).padStart(4,"0") + "-" + String(index % 12 + 1).padStart(2,"0");
}

export function recentLandscapeMonths(currentMonth: string): string[] {
  return Array.from({length:12},(_,i)=>shiftLandscapeMonth(currentMonth,i-11)).filter((month): month is string => month !== null);
}

type HistoryBudgets = { count: number; over: number; atLimit: number; near: number };

export type HistoricalLandscape = {
  month: string;
  snapshot: NetWorthSnapshot | null;
  previousSnapshot: NetWorthSnapshot | null;
  netWorthChange: number | null;
  flow: FinanceFlowSnapshot | null;
  budgets: HistoryBudgets | null;
};

export function emptyHistoricalLandscape(month: string): HistoricalLandscape {
  return { month, snapshot:null,previousSnapshot:null,netWorthChange:null,flow:null,budgets:null };
}

/** Only an exact persisted month bucket; never carry a later/earlier row forward.
 * A valid timestamp identifies the actual observation, not a guaranteed month-end. */
export function selectLandscapeSnapshot(rows: readonly NetWorthSnapshot[], month: string): NetWorthSnapshot | null {
  if (!isValidYearMonth(month)) return null;
  const matches = rows.filter(row => getNetWorthSnapshotMonthKey(row.snapshotMonth) === month && row.snapshotMonth === month + "-01");
  if (matches.length !== 1) return null;
  const row = matches[0];
  const amounts = [row.cashAndWallets,row.savings,row.investments,row.forex,row.totalAssets,row.totalDebt,row.netWorth];
  if (!amounts.every(Number.isFinite) || !Number.isFinite(Date.parse(row.capturedAt))) return null;
  const tolerance = Math.max(.01, Math.abs(row.totalAssets)*1e-10, Math.abs(row.netWorth)*1e-10);
  if (Math.abs(row.cashAndWallets+row.savings+row.investments+row.forex-row.totalAssets)>tolerance ||
      Math.abs(row.totalAssets-row.totalDebt-row.netWorth)>tolerance) return null;
  return row;
}

type HistoricalLedgerInput = Pick<LandscapeInput,"transactions"|"categories"|"savingMovements"|"forexCashTransactions"|"budgets">;

export function buildHistoricalLandscape(month: string, snapshots: readonly NetWorthSnapshot[], ledger: HistoricalLedgerInput): HistoricalLandscape {
  const range = getMonthDateRange(month);
  if (!range) return emptyHistoricalLandscape(month);
  const snapshot = selectLandscapeSnapshot(snapshots,month);
  const previousMonth = shiftLandscapeMonth(month,-1);
  const previousSnapshot = previousMonth ? selectLandscapeSnapshot(snapshots,previousMonth) : null;
  const difference = snapshot && previousSnapshot ? snapshot.netWorth-previousSnapshot.netWorth : null;
  const dateRange = {startDate:range.dateFrom,endDate:range.dateTo};
  const flow = calculateFinanceFlowSnapshot({
    transactions:ledger.transactions.filter(transaction=>!isInternalTransferTransaction(transaction)||isInvestmentManagedTransaction(transaction)),
    categories:ledger.categories,savingMovements:ledger.savingMovements,forexCashTransactions:ledger.forexCashTransactions,dateRange,
  });
  // Budgets reflect the recorded monthly limits and the ledger as it exists
  // today, not an immutable reconstruction of a prior budget configuration.
  const rows = calculateBudgetSpendingCollection({
    budgets:ledger.budgets.filter(budget=>budget.month===month),
    transactions:ledger.transactions,categories:ledger.categories,
  });
  return {
    month,snapshot,previousSnapshot,netWorthChange:difference!==null&&Number.isFinite(difference)?difference:null,
    flow:[flow.operatingNetCashFlow,flow.income,flow.realExpense].every(Number.isFinite)?flow:null,
    budgets:{count:rows.length,over:rows.filter(row=>row.status==="over"||row.status==="no-budget").length,atLimit:rows.filter(row=>row.status==="at-limit").length,near:rows.filter(row=>row.status==="near").length},
  };
}

/** Historical snapshots do not distinguish liquid from nonliquid wallets
 * and do not preserve goal or emergency-fund balances. Keep those neutral. */
export function getHistoricalLandscapeVisual(history: HistoricalLandscape | null, hidden: boolean): LandscapeVisual {
  const neutral=getLandscapeVisual(null,false);
  if (!history || hidden) return neutral;
  const snapshot=history.snapshot;
  const total=snapshot?.totalAssets;
  const invested=snapshot?snapshot.investments+snapshot.forex:null;
  const valid=snapshot!==null&&total!==undefined&&total>0&&invested!==null&&
    [snapshot.cashAndWallets,snapshot.savings,invested].every(value=>Number.isFinite(value)&&value>=0&&value<=total);
  const net=history.flow?.operatingNetCashFlow;
  return {
    ...neutral,
    savingShare:valid&&snapshot&&total!==undefined?snapshot.savings/total:null,
    investmentShare:valid&&invested!==null&&total!==undefined?invested/total:null,
    flow:net!==undefined&&Number.isFinite(net)?net>0?"positive":net<0?"negative":"neutral":"neutral",
    budgetWarning:Boolean(history.budgets&&history.budgets.over>0),
  };
}
