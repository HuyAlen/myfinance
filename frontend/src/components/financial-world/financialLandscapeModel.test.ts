import { describe, expect, it } from "vitest";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";

const empty: LandscapeInput = {
  wallets: [], savings: [], investments: [], debts: [], goals: [], goalFundingTransactions: [],
  forexAccounts: [], forexCashTransactions: [], transactions: [], categories: [], savingMovements: [], budgets: [],
  dateRange: { startDate: "2026-11-01", endDate: "2026-11-30" }, budgetMonth: "2026-11",
};

describe("financial landscape canonical data", () => {
  it("uses current assets, including Forex, and subtracts debt once", () => {
    const model = buildFinancialLandscape({
      ...empty,
      wallets: [{ id: "w", name: "Bank", type: "bank", balance: 1000 }],
      savings: [{ id: "s", name: "Emergency", type: "emergency_fund", balance: 200 }],
      investments: [{ id: "i", name: "Gold", type: "gold", investedAmount: 100, currentValue: 300 }],
      forexAccounts: [{ id: "f", name: "Forex", broker: "Broker", currency: "VND", status: "active", currentEquity: 400 }],
      debts: [{ id: "d", name: "Debt", totalAmount: 1000, remainingAmount: 500 }],
    });
    expect(model.balance.netWorth).toBe(1400);
    expect(model.balance.liquidAssets).toBe(1000);
    expect(model.emergencyFund).toBe(200);
    expect(model.balance.investments + model.balance.forex).toBe(700);
  });
  it("scopes operating flow and excludes transfers and savings principal", () => {
    const model = buildFinancialLandscape({
      ...empty,
      transactions: [
        { id: "1", type: "income", amount: 1000, categoryId: "income", walletId: "w", note: "", date: "2026-11-01" },
        { id: "2", type: "expense", amount: 300, categoryId: "expense", walletId: "w", note: "", date: "2026-11-02" },
        { id: "3", type: "transfer", amount: 900, categoryId: "", walletId: "w", note: "", date: "2026-11-03" },
        { id: "4", type: "income", amount: 9000, categoryId: "income", walletId: "w", note: "", date: "2026-10-31" },
      ],
      savingMovements: [{ type: "deposit", amount: 200, date: "2026-11-04", walletId: "w" }],
    });
    expect(model.flow.income).toBe(1000);
    expect(model.flow.realExpense).toBe(300);
    expect(model.flow.operatingNetCashFlow).toBe(700);
  });
  it("does not mistake an absent goal or non-month budget context for zero progress", () => {
    expect(buildFinancialLandscape(empty).goals.progress).toBeNull();
    expect(buildFinancialLandscape({ ...empty, budgetMonth: null }).budgets).toBeNull();
    expect(buildFinancialLandscape(empty).budgets?.count).toBe(0);
  });
  it("uses cumulative weighted goal progress, not the selected period", () => {
    const goals = [{ id: "1", name: "A", currentAmount: 100, targetAmount: 100 }, { id: "2", name: "B", currentAmount: 0, targetAmount: 900 }];
    expect(buildFinancialLandscape({ ...empty, goals }).goals).toEqual({ count: 2, target: 1000, saved: 100, progress: 10, completed: 1 });
  });
  it("distinguishes negative flow and negative net worth", () => {
    const result = buildFinancialLandscape({
      ...empty,
      debts: [{ id: "d", name: "Debt", totalAmount: 500, remainingAmount: 500 }],
      transactions: [{ id: "e", type: "expense", amount: 100, categoryId: "expense", walletId: "w", note: "", date: "2026-11-05" }],
    });
    expect(result.balance.netWorth).toBe(-500);
    expect(result.flow.operatingNetCashFlow).toBe(-100);
  });
});
