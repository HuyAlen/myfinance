import { describe, expect, it } from "vitest";
import { compareBudgetAllocationOverageAmount, compareBudgetAllocationStatusPriority, sortBudgetCardsByStatusPriority } from "./budgetStatusPrioritySort";
import { deriveBudgetSpendingStatus } from "@/src/services/finance/financeCalculations";

type Case = { id: string; spent: number; limit: number };
const sort = (items: Case[]) => sortBudgetCardsByStatusPriority(items, (x) => x);

describe("BUDGET-STATUS-PRIORITY-SORT-1", () => {
  it("places overspent before exact limit before under limit regardless of absolute spend", () => {
    expect(sort([
      { id: "safe", spent: 900, limit: 1000 },
      { id: "over", spent: 11, limit: 10 },
      { id: "at", spent: 50, limit: 50 },
    ]).map((x) => x.id)).toEqual(["over", "at", "safe"]);
  });
  it("sorts overspent and under-limit by utilization descending", () => {
    expect(sort([
      { id: "under40", spent: 40, limit: 100 },
      { id: "over110", spent: 110, limit: 100 },
      { id: "under90", spent: 90, limit: 100 },
      { id: "over150", spent: 30, limit: 20 },
    ]).map((x) => x.id)).toEqual(["over150", "over110", "under90", "under40"]);
  });
  it("sorts at-limit by limit descending", () => {
    expect(sort([{id:"small",spent:10,limit:10},{id:"large",spent:100,limit:100}]).map(x=>x.id)).toEqual(["large", "small"]);
  });
  it("handles zero limit and preserves input order on exact ties without mutating input", () => {
    const items = [{id:"a",spent:5,limit:10},{id:"b",spent:5,limit:10},{id:"zero",spent:0,limit:0}];
    expect(sort(items).map(x=>x.id)).toEqual(["a","b","zero"]);
    expect(items.map(x=>x.id)).toEqual(["a","b","zero"]);
  });
});

describe("Budget allocation status priority", () => {
  const sortAllocations = (items: Case[]) =>
    [...items].sort((a, b) =>
      compareBudgetAllocationStatusPriority(
        deriveBudgetSpendingStatus(a.spent, a.limit),
        deriveBudgetSpendingStatus(b.spent, b.limit),
      ) ||
      compareBudgetAllocationOverageAmount(a, b) ||
      b.limit - a.limit ||
      a.id.localeCompare(b.id, "vi"),
    );

  it("prioritizes all over-budget rows, then near/at-limit rows, then safe rows", () => {
    const items = [
      { id: "safe", spent: 700, limit: 1000 },
      { id: "small-over", spent: 11, limit: 10 },
      { id: "at-limit", spent: 500, limit: 500 },
      { id: "large-over", spent: 101, limit: 100 },
      { id: "near", spent: 99, limit: 100 },
    ];
    expect(sortAllocations(items).map((x) => x.id)).toEqual([
      "large-over", "small-over", "at-limit", "near", "safe",
    ]);
    expect(items.map((x) => x.id)).toEqual([
      "safe", "small-over", "at-limit", "large-over", "near",
    ]);
  });

  it("respects canonical 85% and 100% boundaries without using rounded percentages", () => {
    const status = (spent: number, limit: number) => deriveBudgetSpendingStatus(spent, limit);
    expect(sortAllocations([
      { id: "below-85", spent: 849, limit: 1000 },
      { id: "at-85", spent: 850, limit: 1000 },
      { id: "exact", spent: 1000, limit: 1000 },
      { id: "over", spent: 1001, limit: 1000 },
    ]).map((x) => x.id)).toEqual(["over", "at-85", "exact", "below-85"]);
    expect(compareBudgetAllocationStatusPriority(status(1000, 1000), status(1001, 1000))).toBeGreaterThan(0);
    expect(compareBudgetAllocationStatusPriority(status(850, 1000), status(849, 1000))).toBeLessThan(0);
    expect(compareBudgetAllocationStatusPriority(status(1000, 1000), status(850, 1000))).toBe(0);
  });

  it("includes positive spending without a limit in the first group", () => {
    expect(sortAllocations([
      { id: "exact", spent: 1000, limit: 1000 },
      { id: "zero-spent", spent: 0, limit: 0 },
      { id: "zero-over", spent: 1, limit: 0 },
    ]).map((x) => x.id)).toEqual(["zero-over", "exact", "zero-spent"]);
  });

  it("ranks overspent rows by actual overage, not planned limit, total spend or utilization", () => {
    const items = [
      { id: "large-limit", spent: 10500, limit: 10000 },
      { id: "small-limit", spent: 2200, limit: 1000 },
      { id: "high-ratio", spent: 200, limit: 10 },
      { id: "zero-limit", spent: 800, limit: 0 },
      { id: "near", spent: 95000, limit: 100000 },
      { id: "safe", spent: 40000, limit: 60000 },
    ];
    expect(sortAllocations(items).map((x) => x.id)).toEqual([
      "small-limit", "zero-limit", "large-limit", "high-ratio", "near", "safe",
    ]);
    expect(compareBudgetAllocationOverageAmount(
      { spent: 100, limit: 100 }, { spent: 10, limit: 1000 },
    )).toBe(0);
  });

  it("keeps descending limit and Vietnamese name order when overage amounts tie", () => {
    expect(sortAllocations([
      { id: "Ỷ", spent: 101, limit: 100 },
      { id: "Ă", spent: 101, limit: 100 },
      { id: "larger-limit-tie", spent: 201, limit: 200 },
      { id: "A", spent: 20, limit: 100 },
      { id: "big", spent: 0, limit: 1000 },
    ]).map((x) => x.id)).toEqual(["larger-limit-tie", "Ă", "Ỷ", "big", "A"]);
    expect(compareBudgetAllocationStatusPriority("on-track", "no-spend")).toBe(0);
  });
});
