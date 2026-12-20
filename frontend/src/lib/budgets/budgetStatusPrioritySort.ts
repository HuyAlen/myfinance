import type { BudgetSpendingStatus } from "@/src/services/finance/financeCalculations";

type BudgetUsage = { spent: number; limit: number };

const ALLOCATION_STATUS_PRIORITY: Record<BudgetSpendingStatus, number> = {
  over: 0,
  "no-budget": 0,
  "at-limit": 1,
  near: 1,
  "on-track": 2,
  "no-spend": 2,
};

/** Over budget, near/at limit, then safe. */
export function compareBudgetAllocationStatusPriority(
  a: BudgetSpendingStatus,
  b: BudgetSpendingStatus,
): number {
  return ALLOCATION_STATUS_PRIORITY[a] - ALLOCATION_STATUS_PRIORITY[b];
}

/** Greatest exceeded amount first; non-overspent rows tie at zero. */
export function compareBudgetAllocationOverageAmount(
  a: BudgetUsage,
  b: BudgetUsage,
): number {
  return Math.max(0, b.spent - b.limit) - Math.max(0, a.spent - a.limit);
}

/** Highest attention first: over limit, exactly at limit, under limit. */
export function sortBudgetCardsByStatusPriority<T>(
  items: readonly T[],
  getUsage: (item: T) => BudgetUsage,
): T[] {
  const getSortKey = ({ spent, limit }: BudgetUsage) => {
    const safeSpent = Number.isFinite(spent) ? spent : 0;
    const safeLimit = Number.isFinite(limit) ? limit : 0;
    if (safeLimit <= 0) return { rank: 3, ratio: 0, limit: safeLimit };
    const ratio = safeSpent / safeLimit;
    return {
      rank: safeSpent > safeLimit ? 0 : safeSpent === safeLimit ? 1 : 2,
      ratio,
      limit: safeLimit,
    };
  };
  return items
    .map((item, index) => ({ item, index, key: getSortKey(getUsage(item)) }))
    .sort((a, b) =>
      a.key.rank - b.key.rank ||
      (a.key.rank === 1
        ? b.key.limit - a.key.limit
        : b.key.ratio - a.key.ratio) ||
      b.key.limit - a.key.limit ||
      a.index - b.index,
    )
    .map(({ item }) => item);
}
