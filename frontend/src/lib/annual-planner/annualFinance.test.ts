import { describe, expect, it } from "vitest";
import type { Transaction } from "@/src/types/finance";
import { evaluateFinancialKpi, SOURCE_META, sourceOptions, type FinanceData } from "./annualFinance";
import { canImportOverview, defaultAnnualPlan, FINANCIAL_SOURCES, validateAnnualPlan, type MetricLink } from "./annualPlanner";

const link = (patch: Partial<MetricLink> = {}): MetricLink => ({ source: "wallet", refId: "", target: 100, direction: "atLeast", currency: "VND", scope: "home", ...patch });
const tx = (id: string, type: Transaction["type"], amount: number, date = "2026-03-01", categoryId = "food"): Transaction =>
  ({ id, type, amount, date, categoryId, walletId: "w1", note: "" });
const data: FinanceData = {
  wallets: [{ id: "w1", name: "Tiền mặt", type: "cash", balance: 60 }, { id: "w2", name: "VCB", type: "bank", balance: 50 }, { id: "w3", name: "Cũ", type: "investment", balance: 999 }],
  savings: [{ id: "s1", name: "Sổ", type: "savings_account", balance: 40 }],
  goals: [{ id: "g1", name: "Quỹ", targetAmount: 100, currentAmount: 5, linkedSavingIds: ["s1"] }],
  goalTransactions: [],
  investments: [{ id: "i1", name: "ETF", type: "fund", investedAmount: 10, currentValue: 120 }],
  debts: [{ id: "d1", name: "Vay", totalAmount: 1000, remainingAmount: 400 }],
  categories: [{ id: "food", name: "Ăn uống", type: "expense" }, { id: "pay", name: "Lương", type: "income" }],
  transactions: [
    tx("1", "income", 200, "2026-01-01", "pay"), tx("2", "expense", 70), tx("3", "transfer", 500),
    tx("4", "expense", 900, "2025-12-31"), tx("5", "income", 900, "2027-01-01", "pay"),
  ],
  forex: [{ id: "f1", forexAccountId: "a", walletId: "w1", type: "deposit", amount: 1000, fee: 3, currency: "VND", transactionDate: "2026-02-01", transactionTime: "10:00" }],
};
const run = (patch: Partial<MetricLink> = {}, extra: Partial<Parameters<typeof evaluateFinancialKpi>[1]> = {}) =>
  evaluateFinancialKpi(link(patch), { year: 2026, today: "2026-06-15", scope: "home", data, ...extra });

describe("annual planner financial KPI evaluation", () => {
  it("reads balances with the canonical formulas, excluding legacy investment wallets from the total", () => {
    expect(run()).toMatchObject({ current: 110, state: "achieved", percent: 100, gap: { label: "Vượt đích", amount: 10 } });
    expect(run({ refId: "w1" })).toMatchObject({ current: 60, state: "not-achieved", percent: 60, gap: { label: "Còn thiếu", amount: 40 } });
    expect(run({ source: "savings" }).current).toBe(40);
    expect(run({ source: "investment" }).current).toBe(120);
    expect(run({ source: "goal", refId: "g1" }).current).toBe(45);
  });
  it("follows changed finance data", () => {
    const changed = { ...data, wallets: [{ id: "w1", name: "Tiền mặt", type: "cash" as const, balance: 100 }] };
    expect(run({ refId: "w1" }, { data: changed })).toMatchObject({ current: 100, state: "achieved" });
  });
  it("totals only the plan year and never counts internal transfers", () => {
    expect(run({ source: "income" }).current).toBe(200);
    expect(run({ source: "expense", direction: "atMost" })).toMatchObject({ current: 73, state: "achieved", percent: 73, gap: { label: "Còn được dùng", amount: 27 } });
    expect(run({ source: "expense", refId: "food", direction: "atMost", target: 50 })).toMatchObject({ current: 70, state: "exceeded", gap: { label: "Vượt giới hạn", amount: 20 } });
  });
  it("measures debt repayment against the original principal", () => {
    expect(run({ source: "debt", direction: "atMost", target: 200 })).toMatchObject({ current: 400, state: "not-achieved", percent: 75, gap: { label: "Cần giảm thêm", amount: 200 } });
    expect(run({ source: "debt", refId: "d1", direction: "atMost", target: 400 }).state).toBe("achieved");
  });
  it("reports deleted, empty, failed, unloaded and foreign-workspace sources instead of zero", () => {
    for (const source of FINANCIAL_SOURCES) {
      expect(run({ source, refId: "deleted" })).toMatchObject({ state: "no-data", current: null });
    }
    expect(run({ source: "savings" }, { data: { ...data, savings: [] } }).state).toBe("no-data");
    expect(run({ source: "expense" }, { data: { ...data, transactions: [], forex: [] } }).state).toBe("no-data");
    expect(run({}, { errors: { wallets: "denied" } }).state).toBe("error");
    expect(run({}, { data: {} }).state).toBe("loading");
    expect(run({}, { scope: null }).state).toBe("loading");
    expect(run({}, { scope: "other-home" })).toMatchObject({ state: "no-data", current: null });
  });
  it("does not invent closed-year balances or evaluate a year that has not started", () => {
    expect(run({}, { year: 2025 })).toMatchObject({ state: "no-data", current: null });
    expect(run({ source: "expense" }, { year: 2025 }).current).toBe(900);
    expect(run({}, { year: 2027 })).toMatchObject({ state: "no-data", current: null, reference: 110 });
    expect(run({ source: "income" }, { year: 2027 })).toMatchObject({ state: "no-data", current: null });
  });
  it("offers only categories of the matching type and declares domains for every source", () => {
    expect(sourceOptions("income", data)).toEqual([{ id: "pay", name: "Lương" }]);
    expect(sourceOptions("wallet", {})).toBeNull();
    for (const source of FINANCIAL_SOURCES) expect(SOURCE_META[source].domains.length).toBeGreaterThan(0);
  });
});

describe("annual planner metric link storage contract", () => {
  const plan = (metricLink?: unknown) => {
    const base = defaultAnnualPlan();
    base.sheets[0] = { ...base.sheets[0], metricLabel: "Số dư", metricCurrent: "1", metricTarget: "2", ...(metricLink ? { metricLink: metricLink as MetricLink } : {}) };
    return base;
  };
  it("round-trips a link, keeps manual values and accepts older plans", () => {
    const stored = validateAnnualPlan(JSON.parse(JSON.stringify(plan(link()))), 2026);
    expect(stored.sheets[0]).toMatchObject({ metricCurrent: "1", metricTarget: "2", metricLink: link() });
    expect(() => validateAnnualPlan(plan(), 2026)).not.toThrow();
  });
  it("rejects malformed links", () => {
    for (const bad of [
      { source: "forex" }, { currency: "USD" }, { target: 0 }, { target: -1, direction: "atMost" },
      { target: "100" }, { scope: "" }, { source: "goal", refId: "" }, { direction: "equal" },
    ]) expect(() => validateAnnualPlan(plan({ ...link(), ...bad }), 2026)).toThrow();
  });
  it("never lets a CSV import replace a linked plan", () => {
    const linked = defaultAnnualPlan();
    linked.sheets[0].metricLink = link();
    expect(canImportOverview(linked)).toBe(false);
  });
});
