import {
  calculateBalanceSheetSnapshot,
  calculateBudgetSpendingCollection,
  calculateFinanceFlowSnapshot,
  calculateForexPerformanceSnapshot,
  calculateGoalFundingSnapshot,
  type DateRangeInput,
  type SavingAllocationMovement,
} from "@/src/services/finance/financeCalculations";
import { isInternalTransferTransaction, isInvestmentManagedTransaction } from "@/src/lib/transactions/transactionClassification";
import type { Budget, Category, Debt, ForexAccount, ForexCashTransaction, Goal, Investment, SavingAccount, Transaction, Wallet } from "@/src/types/finance";

export type LandscapeInput = {
  wallets: Wallet[];
  savings: SavingAccount[];
  investments: Investment[];
  debts: Debt[];
  goals: Goal[];
  goalFundingTransactions: Transaction[];
  forexAccounts: ForexAccount[];
  forexCashTransactions: ForexCashTransaction[];
  transactions: Transaction[];
  categories: Category[];
  savingMovements: SavingAllocationMovement[];
  budgets: Budget[];
  dateRange: DateRangeInput;
  budgetMonth: string | null;
};

export function buildFinancialLandscape(input: LandscapeInput) {
  const forex = calculateForexPerformanceSnapshot(input.forexAccounts, input.forexCashTransactions);
  const balance = calculateBalanceSheetSnapshot({ ...input, forexAssetValue: forex.assetValue });
  const flow = calculateFinanceFlowSnapshot({
    transactions: input.transactions.filter((transaction) =>
      !isInternalTransferTransaction(transaction) || isInvestmentManagedTransaction(transaction)),
    categories: input.categories,
    savingMovements: input.savingMovements,
    forexCashTransactions: input.forexCashTransactions,
    dateRange: input.dateRange,
  });
  const trackedGoals = input.goals.filter((goal) => goal.targetAmount > 0);
  const funding = trackedGoals.map((goal) => ({
    goal,
    snapshot: calculateGoalFundingSnapshot({ goal, transactions: input.goalFundingTransactions, savings: input.savings }),
  }));
  const goalTarget = trackedGoals.reduce((sum, goal) => sum + goal.targetAmount, 0);
  const goalSaved = funding.reduce((sum, item) => sum + Math.max(0, Math.min(item.goal.targetAmount, item.snapshot.effectiveCurrentAmount)), 0);
  const budgetMonth = input.budgetMonth;
  // Budgets are monthly limits. A partial/custom range must not be compared
  // with a full month's limit using only a subset of transactions.
  const budgetRows = budgetMonth === null ? null : calculateBudgetSpendingCollection({
    budgets: input.budgets.filter((budget) => budget.month === budgetMonth),
    transactions: input.transactions,
    categories: input.categories,
  });
  return {
    balance,
    flow,
    emergencyFund: input.savings.filter((saving) => saving.type === "emergency_fund").reduce((sum, saving) => sum + saving.balance, 0),
    forexFallbackCount: forex.accountsUsingFallback,
    goals: {
      count: trackedGoals.length,
      target: goalTarget,
      saved: goalSaved,
      progress: goalTarget > 0 ? Math.round(goalSaved / goalTarget * 100) : null,
      completed: funding.filter((item) => item.snapshot.progressPercent >= 100).length,
    },
    budgets: budgetRows === null ? null : {
      count: budgetRows.length,
      over: budgetRows.filter((row) => row.status === "over" || row.status === "no-budget").length,
      atLimit: budgetRows.filter((row) => row.status === "at-limit").length,
      near: budgetRows.filter((row) => row.status === "near").length,
    },
  };
}

export type FinancialLandscape = ReturnType<typeof buildFinancialLandscape>;
