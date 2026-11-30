import { supabase } from "@/src/lib/supabase";
import { getCachedFinanceOwnerUserId } from "@/src/services/finance/householdService";
import { getBudgets, getCategories, getDebts, getForexAccounts, getForexCashTransactions, getGoalFundingTransactions, getGoals, getInvestments, getSavings, getSavingTransactionsInRange, getTransactionsInRange, getWallets } from "@/src/services/finance/financeStorage";
import { buildFinancialLandscape } from "./financialLandscapeModel";

const LOCAL_UI_MODE = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";

async function verifyScope(userId: string, ownerId: string) {
  if (LOCAL_UI_MODE) return;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== userId || getCachedFinanceOwnerUserId(userId) !== ownerId) {
    throw new Error("Finance workspace changed");
  }
}

/** Only existing authenticated, owner-scoped, complete-row reads. No writes. */
export async function loadFinancialLandscape({ userId, ownerId, start, end, budgetMonth }: {
  userId: string; ownerId: string; start: string; end: string; budgetMonth: string | null;
}) {
  await verifyScope(userId, ownerId);
  const [wallets, savings, investments, debts, goals, goalFundingTransactions, forexAccounts, forexCashTransactions, transactions, categories, savingRows, budgets] = await Promise.all([
    getWallets(), getSavings(), getInvestments(), getDebts(), getGoals(), getGoalFundingTransactions(),
    getForexAccounts(), getForexCashTransactions(), getTransactionsInRange(start, end), getCategories(),
    getSavingTransactionsInRange(start, end), budgetMonth === null ? Promise.resolve([]) : getBudgets(),
  ]);
  await verifyScope(userId, ownerId);
  return buildFinancialLandscape({
    wallets, savings, investments, debts, goals, goalFundingTransactions, forexAccounts, forexCashTransactions, transactions, categories, budgets,
    savingMovements: savingRows.map((row) => ({ type: row.type, amount: Number(row.amount), date: row.transaction_date, walletId: row.wallet_id })),
    dateRange: { startDate: start, endDate: end }, budgetMonth,
  });
}
