import { deriveBudgetSpendingStatus } from "@/src/services/finance/financeCalculations";
import type { BudgetPeriodRollup } from "./budgetPeriodRollup";

type AllocationUsageInput = Pick<
  BudgetPeriodRollup,
  "spent" | "limit" | "remaining" | "percent"
>;

// Reuse canonical selected-period rollup values; only derive display geometry.
export function getBudgetAllocationUsage(rollup: AllocationUsageInput) {
  const { spent, limit, remaining, percent } = rollup;
  const status = deriveBudgetSpendingStatus(spent, limit);

  return {
    status,
    remaining,
    usagePercent: limit > 0 ? percent : null,
    barPercent:
      limit > 0
        ? Math.min(100, Math.max(0, (spent / limit) * 100))
        : 0,
  };
}

export function summarizeBudgetAllocation(
  rollups: readonly Pick<BudgetPeriodRollup, "spent" | "limit">[],
) {
  const totalLimit = rollups.reduce((sum, row) => sum + row.limit, 0);
  const totalSpent = rollups.reduce((sum, row) => sum + row.spent, 0);
  return { totalLimit, totalSpent, remaining: totalLimit - totalSpent };
}
