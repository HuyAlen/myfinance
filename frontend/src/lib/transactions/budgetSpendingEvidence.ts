import type { Category, Transaction } from "@/src/types/finance";
import { filterTransactionsByDateRange, getBudgetSpendingTransactions, type DateRangeInput } from "@/src/services/finance/financeCalculations";

/** Reconcile the budget amount with the exact canonical matching ledger rows.
 * Keep managed rows read-only; do not expand this into the editable feed. */
export function getBudgetPeriodEvidence(input: {
  transactions: Transaction[];
  categories: Category[];
  categoryId: string;
  budgetMonths: string[];
  dateRange: DateRangeInput;
}) {
  const transactions = filterTransactionsByDateRange(input.transactions, input.dateRange);
  const rows = [...new Set(input.budgetMonths)].flatMap(month => getBudgetSpendingTransactions({
    budget: { categoryId: input.categoryId, month }, transactions, categories: input.categories,
  })).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}
