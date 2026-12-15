import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Budget, Category, Transaction } from "@/src/types/finance";
import {
  buildBudgetPeriodRollupsFromTransactions,
  getExpenseBudgetRollups,
  summarizeBudgetRollups,
} from "@/src/components/budgets/budgetPeriodRollup";
import { getBudgetPeriodEvidence } from "@/src/lib/transactions/budgetSpendingEvidence";
import { buildTransactionsHref, parseTransactionsContext } from "@/src/lib/navigation/financeNavigation";
import { calculateFinanceFlowSnapshot } from "./financeCalculations";

const categories: Category[] = [
  { id: "food", name: "Ăn uống", type: "expense", planningGroup: "variable" },
  { id: "other", name: "Khác", type: "expense", planningGroup: "fixed" },
  { id: "save", name: "Tiết kiệm", type: "expense", planningGroup: "saving" },
  { id: "invest", name: "Đầu tư", type: "expense", planningGroup: "investment" },
  { id: "salary", name: "Lương", type: "income", planningGroup: "income" },
];

const budgets: Budget[] = [
  { id: "food-oct", categoryId: "food", month: "2026-10", limitAmount: 3100 },
  { id: "food-dec", categoryId: "food", month: "2026-12", limitAmount: 3100 },
  { id: "save-dec", categoryId: "save", month: "2026-12", limitAmount: 6200 },
];

const tx = (id: string, date: string, amount: number, categoryId = "food", type: Transaction["type"] = "expense"): Transaction =>
  ({ id, date, amount, categoryId, type, walletId: "wallet-1", note: id });

const transactions: Transaction[] = [
  tx("before", "2026-10-15", 8000),
  tx("first", "2026-10-16", 700),
  tx("unbudgeted-month", "2026-11-10", 3000),
  tx("last", "2026-12-15", 1200),
  tx("after", "2026-12-16", 8000),
  tx("other-category", "2026-12-04", 500, "other"),
  tx("saving-plan", "2026-12-02", 900, "save", "saving"),
  tx("legacy-saving", "2026-12-03", 400, "save"),
  tx("portfolio", "2026-12-05", 200, "invest", "investment"),
  tx("income", "2026-12-06", 10000, "salary", "income"),
  tx("wrong-type", "2026-12-07", 4000, "food", "transfer"),
];
const dateRange = { startDate: "2026-10-16", endDate: "2026-12-15" };

describe("MYFINANCE P1 — shared financial scope", () => {
  it("prorates limits, excludes unbudgeted months and separates consumption from future allocation", () => {
    const rollups = buildBudgetPeriodRollupsFromTransactions({ budgets, transactions, categories, dateRange });
    const food = rollups.find(row => row.categoryId === "food");
    expect(food).toMatchObject({ months: ["2026-10", "2026-12"], limit: 3100, spent: 1900, remaining: 1200, percent: 61 });
    expect(rollups.find(row => row.categoryId === "save")).toMatchObject({ limit: 3000, spent: 1300 });
    expect(summarizeBudgetRollups(getExpenseBudgetRollups(rollups, categories))).toMatchObject({
      totalLimit: 3100, totalSpent: 1900, remaining: 1200, percent: 61, categoryCount: 1, adherenceScore: 100,
    });
    expect(summarizeBudgetRollups(rollups)).toMatchObject({ totalLimit: 6100, totalSpent: 3200 });
  });

  it("round-trips the exact budgeted months and reconciles every included ledger row", () => {
    const href = buildTransactionsHref({ categoryId: "food", budgetMonths: ["2026-12", "2026-10", "2026-10"], dateFrom: dateRange.startDate, dateTo: dateRange.endDate });
    const parsed = parseTransactionsContext(new URL(href, "https://myfinance.test").searchParams);
    expect(parsed.budgetMonths).toEqual(["2026-10", "2026-12"]);
    const evidence = getBudgetPeriodEvidence({ transactions, categories, categoryId: parsed.categoryId!, budgetMonths: parsed.budgetMonths!, dateRange });
    expect(evidence.rows.map(row => row.id)).toEqual(["last", "first"]);
    expect(evidence.total).toBe(1900);
    const saving = getBudgetPeriodEvidence({ transactions, categories, categoryId: "save", budgetMonths: ["2026-12"], dateRange });
    expect(saving.total).toBe(1300);
  });

  it("rejects malformed and out-of-range evidence months instead of expanding the ledger scope", () => {
    const parse = (months: string) => parseTransactionsContext(new URLSearchParams({
      categoryId: "food", dateFrom: "2026-10-16", dateTo: "2026-12-15", budgetMonths: months,
    }));
    expect(parse("2026-10,2026-13").budgetMonths).toBeUndefined();
    expect(parse("2026-01").budgetMonths).toBeUndefined();
    expect(parse("2026-09,2026-10,2026-12,2027-01").budgetMonths).toEqual(["2026-10", "2026-12"]);
    expect(parseTransactionsContext(new URLSearchParams({ categoryId: "food", budgetMonths: "2026-10" })).budgetMonths).toBeUndefined();
  });

  it("shows no configured budget as unknown adherence, and retains exact raw over-limit status", () => {
    expect(summarizeBudgetRollups([])).toMatchObject({ totalLimit: 0, totalSpent: 0, categoryCount: 0, adherenceScore: null });
    const rows = buildBudgetPeriodRollupsFromTransactions({
      budgets: [{ id: "one", categoryId: "food", month: "2026-12", limitAmount: 1199 }],
      categories, transactions, dateRange: { startDate: "2026-12-01", endDate: "2026-12-31" },
    });
    const result = summarizeBudgetRollups(rows);
    expect(result.status).toBe("over");
    expect(result.violations).toHaveLength(1);
    expect(result.adherenceScore).toBe(0);
  });

  it("preserves the distinction between budget usage, real expense, Forex fees and capital", () => {
    const flow = calculateFinanceFlowSnapshot({
      transactions, categories, dateRange,
      forexCashTransactions: [{ id: "fee", forexAccountId: "fx", walletId: "wallet-1", type: "deposit", currency: "VND", amount: 2000, fee: 100, transactionDate: "2026-12-09", transactionTime: "10:00" }],
    });
    expect(flow.realExpense).toBe(5500);
    expect(flow.forexFees).toBe(100);
    expect(flow.income).toBe(10000);
    expect(flow.netCashFlow).toBe(4500);
    expect(flow.investmentLedgerNet).toBe(2000);
    expect(summarizeBudgetRollups(getExpenseBudgetRollups(buildBudgetPeriodRollupsFromTransactions({ budgets, transactions, categories, dateRange }), categories)).totalSpent).toBe(1900);
  });

  it("connects Dashboard, Budget and Reports to the shared period model and ledger evidence", () => {
    const read = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");
    const dashboard = read("components/dashboard/DashboardPage.tsx");
    const budget = read("components/budgets/BudgetsPage.tsx");
    const reports = read("components/reports/ReportsPage.tsx");
    const ledger = read("components/transactions/TransactionsPage.tsx");
    for (const page of [dashboard, budget, reports]) {
      expect(page).toContain("buildBudgetPeriodRollupsFromTransactions");
      expect(page).toContain("summarizeBudgetRollups");
    }
    expect(dashboard).toContain("spent: monthlyPulse.budgetSpent");
    expect(budget).toContain("budgetMonths: item.budgetMonths");
    expect(reports).toContain("getRealSpendingByCategory(filtered, categories, summary.forexFees)");
    expect(reports).toContain("delta(curMonthFlow.realExpense, prevMonthFlow.realExpense)");
    expect(reports).toContain("delta(curQuarterFlow.realExpense, prevQuarterFlow.realExpense)");
    expect(reports).toContain("delta(currentPeriodFlow.realExpense, previousEquivalentFlow.realExpense)");
    expect(ledger).toContain("getBudgetPeriodEvidence");
    expect(ledger).toContain("<BudgetSpendingEvidence");
  });
});
