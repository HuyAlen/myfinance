import { supabase } from "@/src/lib/supabase";
import { getCachedFinanceOwnerUserId, getFinanceScopeRevision } from "@/src/services/finance/householdService";
import { getBudgets, getCategories, getDebts, getForexAccounts, getForexCashTransactions, getGoalFundingTransactions, getGoals, getInvestments, getSavings, getSavingTransactionsInRange, getTransactionsInRange, getWallets, getNetWorthSnapshotsInRange, getForexCashTransactionsInRange } from "@/src/services/finance/financeStorage";
import { buildFinancialLandscape } from "./financialLandscapeModel";
import { getMonthDateRange } from "@/src/lib/date/calendarDate";
import { buildHistoricalLandscape, shiftLandscapeMonth, type HistoricalLandscape } from "./financialLandscapeHistory";

const LOCAL_UI_MODE = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";

async function verifyScope(userId: string, ownerId: string) {
  if (LOCAL_UI_MODE) return;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== userId || getCachedFinanceOwnerUserId(userId) !== ownerId) {
    throw new Error("Finance workspace changed");
  }
}

/** Reject mixed responses even if the workspace returns to the same owner. */
function verifyScopeRevision(revision: number) {
  if (!LOCAL_UI_MODE && getFinanceScopeRevision() !== revision) throw new Error("Finance workspace changed");
}

/** Only existing authenticated, owner-scoped, complete-row reads. No writes. */
export async function loadFinancialLandscape({ userId, ownerId, start, end, budgetMonth }: {
  userId: string; ownerId: string; start: string; end: string; budgetMonth: string | null;
}) {
  const revision = getFinanceScopeRevision();
  await verifyScope(userId, ownerId);
  verifyScopeRevision(revision);
  const [wallets, savings, investments, debts, goals, goalFundingTransactions, forexAccounts, forexCashTransactions, transactions, categories, savingRows, budgets] = await Promise.all([
    getWallets(), getSavings(), getInvestments(), getDebts(), getGoals(), getGoalFundingTransactions(),
    getForexAccounts(), getForexCashTransactions(), getTransactionsInRange(start, end), getCategories(),
    getSavingTransactionsInRange(start, end), budgetMonth === null ? Promise.resolve([]) : getBudgets(),
  ]);
  await verifyScope(userId, ownerId);
  verifyScopeRevision(revision);
  return buildFinancialLandscape({
    wallets, savings, investments, debts, goals, goalFundingTransactions, forexAccounts, forexCashTransactions, transactions, categories, budgets,
    savingMovements: savingRows.map((row) => ({ type: row.type, amount: Number(row.amount), date: row.transaction_date, walletId: row.wallet_id })),
    dateRange: { startDate: start, endDate: end }, budgetMonth,
  });
}

/** Historical balance read is exclusively the persisted snapshot source.
 * Never call the current wallet/savings/investment/debt/goal APIs in this path. */
export async function loadHistoricalFinancialLandscape({userId,ownerId,month,currentMonth}: {
  userId:string;ownerId:string;month:string;currentMonth:string;
}): Promise<HistoricalLandscape> {
  const range=getMonthDateRange(month);
  if(!range||month>=currentMonth)throw new Error("Invalid historical month");
  const revision = getFinanceScopeRevision();
  await verifyScope(userId,ownerId);
  verifyScopeRevision(revision);
  const previous=shiftLandscapeMonth(month,-1)??month;
  const [snapshots,transactions,categories,savingRows,forexCashTransactions,budgets]=await Promise.all([
    getNetWorthSnapshotsInRange(previous+"-01",month+"-01"),
    getTransactionsInRange(range.dateFrom,range.dateTo),
    getCategories(),
    getSavingTransactionsInRange(range.dateFrom,range.dateTo),
    getForexCashTransactionsInRange(range.dateFrom,range.dateTo),
    getBudgets(),
  ]);
  await verifyScope(userId,ownerId);
  verifyScopeRevision(revision);
  return buildHistoricalLandscape(month,snapshots,{
    transactions,categories,forexCashTransactions,budgets,
    savingMovements:savingRows.map(row=>({type:row.type,amount:Number(row.amount),date:row.transaction_date,walletId:row.wallet_id})),
  });
}
