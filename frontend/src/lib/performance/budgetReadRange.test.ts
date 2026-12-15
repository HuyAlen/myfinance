import { describe, expect, it } from "vitest";
import type { Budget, Category, Transaction } from "@/src/types/finance";
import { computeSmartBudget } from "@/src/services/finance/analytics/smartBudget";
import { buildBudgetPeriodRollupsFromTransactions } from "@/src/components/budgets/budgetPeriodRollup";
import { resolveBudgetReadRange } from "./budgetReadRange";

describe("P2 bounded Budget reads", () => {
  it.each([
    [{ startDate: "2026-12-01", endDate: "2026-12-31" }, "2026-12", { startDate: "2026-10-01", endDate: "2026-12-31" }],
    [{ startDate: "2028-02-01", endDate: "2028-02-29" }, "2028-02", { startDate: "2027-12-01", endDate: "2028-02-29" }],
    [{ startDate: "2026-01-01", endDate: "2026-12-31" }, "2026-01", { startDate: "2025-11-01", endDate: "2026-12-31" }],
    [{ startDate: "2026-08-15", endDate: "2026-09-10" }, "2026-08", { startDate: "2026-06-01", endDate: "2026-09-10" }],
    [{ startDate: "2026-11-15", endDate: "2026-11-20" }, "2026-11", { startDate: "2026-09-01", endDate: "2026-11-30" }],
  ] as const)("covers exact range and all lookback days: %j, %s", (selected, anchor, expected) => {
    expect(resolveBudgetReadRange(selected, anchor)).toEqual(expected);
  });
  it("rejects inverted and invalid ranges", () => {
    expect(() => resolveBudgetReadRange({startDate:"2026-12-15",endDate:"2026-12-01"},"2026-12")).toThrow();
    expect(() => resolveBudgetReadRange({startDate:"2026-02-30",endDate:"2026-03-01"},"2026-02")).toThrow();
    expect(() => resolveBudgetReadRange({startDate:"2026-02-01",endDate:"2026-03-01"},"2026-13")).toThrow();
  });
  it("keeps Smart Budget trends, recommendations and P1 rollups identical while fetching fewer rows", () => {
    const categories: Category[] = [
      { id: "food", name: "Food", type: "expense", planningGroup: "variable" },
      { id: "saving", name: "Saving", type: "expense", planningGroup: "saving" },
    ];
    const budgets: Budget[] = [
      { id: "dec", categoryId: "food", month: "2026-12", limitAmount: 10000 },
      { id: "oct", categoryId: "food", month: "2026-10", limitAmount: 5000 },
      { id: "save", categoryId: "saving", month: "2026-12", limitAmount: 100000 },
    ];
    const transactions: Transaction[] = Array.from({ length: 60 }, (_, i) => {
      const year = 2022 + Math.floor(i / 12);
      const month = String(i % 12 + 1).padStart(2, "0");
      return { id: "t-" + i, categoryId: "food", type: "expense", walletId: "wallet", amount: 1000 * (i + 1), date: year + "-" + month + "-10", note: "" };
    });
    transactions.push({ id: "saving", categoryId: "saving", type: "saving", walletId: "wallet", amount: 50000, date: "2026-12-11", note: "" });
    const dateRange = { startDate: "2026-12-01", endDate: "2026-12-31" };
    const boundedRange = resolveBudgetReadRange(dateRange, "2026-12");
    const bounded = transactions.filter(tx => tx.date >= boundedRange.startDate && tx.date <= boundedRange.endDate);
    expect(transactions).toHaveLength(61);
    expect(bounded).toHaveLength(4);
    expect(computeSmartBudget(bounded, categories, budgets, 3, "2026-12")).toEqual(computeSmartBudget(transactions, categories, budgets, 3, "2026-12"));
    expect(buildBudgetPeriodRollupsFromTransactions({ budgets, transactions: bounded, categories, dateRange })).toEqual(buildBudgetPeriodRollupsFromTransactions({ budgets, transactions, categories, dateRange }));
  });
});
