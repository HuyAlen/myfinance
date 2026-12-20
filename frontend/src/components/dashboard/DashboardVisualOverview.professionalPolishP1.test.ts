import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BudgetSpending } from "@/src/services/finance/financeCalculations";
import type { Wallet } from "@/src/types/finance";
import DashboardVisualOverview, {
  getDashboardWalletVisualRows,
  getDashboardBudgetVisualRows,
  groupDashboardExpenseSlices,
} from "./DashboardVisualOverview";

describe("MYFINANCE DASHBOARD PROFESSIONAL POLISH P1 visual semantics", () => {
  it("uses each positive wallet's share of all positive balances, never relative to the largest wallet", () => {
    const wallets: Wallet[] = [
      { id: "cash", name: "Tiền mặt", type: "cash", balance: 3_000_000 },
      { id: "bank", name: "Ngân hàng", type: "bank", balance: 1_000_000 },
      { id: "debt", name: "Số dư âm", type: "ewallet", balance: -200_000 },
    ];
    const rows = getDashboardWalletVisualRows(wallets);
    expect(rows.map((row) => ({ id: row.id, balance: row.balance, sharePercent: row.sharePercent })))
      .toEqual([
        { id: "cash", balance: 3_000_000, sharePercent: 75 },
        { id: "bank", balance: 1_000_000, sharePercent: 25 },
      ]);
  });

  it("returns no bogus percentage for zero, empty or invalid wallet amounts", () => {
    const rows = getDashboardWalletVisualRows([
      { id: "zero", name: "Zero", type: "cash", balance: 0 },
      { id: "invalid", name: "Invalid", type: "ewallet", balance: Number.NaN },
      { id: "negative", name: "Negative", type: "bank", balance: -1 },
    ]);
    expect(rows).toEqual([]);
  });

  it("preserves actual budget usage without capping the chart", () => {
    const rows = getDashboardBudgetVisualRows([
      {
        budgetId: "food", categoryId: "food", month: "2026-10", limit: 1_000_000,
        spent: 4_460_000, remaining: -3_460_000, usagePercent: 446,
        isOverBudget: true, overAmount: 3_460_000, status: "over",
      },
      {
        budgetId: "home", categoryId: "home", month: "2026-10", limit: 5_000_000,
        spent: 4_250_000, remaining: 750_000, usagePercent: 85,
        isOverBudget: false, overAmount: 0, status: "near",
      },
    ], [
      { id: "food", name: "Ăn uống", type: "expense" },
      { id: "home", name: "Nhà ở", type: "expense" },
    ]);
    expect(rows.map((row) => ({ percent: row.percent, actualPercent: row.actualPercent })))
      .toEqual([{ percent: 446, actualPercent: 446 }, { percent: 85, actualPercent: 85 }]);
  });

  it("preserves every observed expense cent when grouping a long-tail donut", () => {
    const items = [
      { name: "1", value: 400 },
      { name: "2", value: 300 },
      { name: "3", value: 200 },
      { name: "4", value: 100 },
      { name: "5", value: 90 },
      { name: "6", value: 10 },
    ];
    const grouped = groupDashboardExpenseSlices(items);
    expect(grouped).toEqual([
      ...items.slice(0, 4),
      { name: "Danh mục khác", value: 100, aggregateCount: 2 },
    ]);
  });
  it("renders one shared-axis chart with distinct overage lengths, links and no progress cards", () => {
    const categories = ["Y tế", "Giải trí", "Ăn uống", "Nhà ở", "Ví dụ khác", "Chưa đặt"].map((name, i) => ({
      id: "category-" + i, name, type: "expense" as const,
    }));
    const amounts = [2_004_832, 690_000, 475_000, 300_000, 0, 20_000];
    const budgets: BudgetSpending[] = categories.map((category, i) => {
      const limit = i === 5 ? 0 : 500_000;
      const spent = amounts[i];
      return {
        budgetId: category.id, categoryId: category.id, month: "2026-12",
        spent, limit, remaining: limit - spent, usagePercent: limit ? spent / limit * 100 : 0,
        isOverBudget: limit > 0 && spent > limit,
        overAmount: limit > 0 ? Math.max(0, spent - limit) : 0,
        status: !limit || !spent ? "no-spend" : spent > limit ? "over" : spent >= limit * .85 ? "near" : "on-track",
      };
    });
    const html = renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
      cashFlowChart: null, cashFlowReady: true, spendingReady: true, budgetReady: true,
      walletsReady: true, monthMode: true, year: 2026, month: 12,
      categories, transactions: [], budgetSpending: budgets, wallets: [],
    }));
    expect(html).toContain('data-dashboard-budget-chart="horizontal"');
    expect(html).toContain('data-dashboard-budget-axis="true"');
    expect(html).toContain('data-dashboard-budget-scale="450"');
    expect(html).toContain("Hạn mức 100%");
    expect(html).toContain("401% đã dùng");
    expect(html).toContain("138% đã dùng");
    expect(html).toContain("2.004.832 đ");
    expect(html).toContain("Chưa đặt hạn mức");
    expect((html.match(/data-dashboard-budget-row="true"/g) ?? [])).toHaveLength(5);
    expect((html.match(/data-dashboard-budget-reference="true"/g) ?? [])).toHaveLength(5);
    expect((html.match(/data-dashboard-budget-drilldown="transactions"/g) ?? [])).toHaveLength(6);
    expect(html).not.toContain('role="progressbar"');
    const excess = [...html.matchAll(/data-dashboard-budget-bar="excess"[^>]*style="width:([\d.]+)%"/g)]
      .map((match) => Number(match[1]));
    expect(excess).toHaveLength(2);
    expect(excess[0]).toBeCloseTo((2_004_832 / 500_000 * 100 - 100) / 450 * 100);
    expect(excess[1]).toBeCloseTo(38 / 450 * 100);
    expect(excess[0]).toBeGreaterThan(excess[1]);
    expect(html).toContain('href="/transactions?categoryId=category-0&amp;month=2026-12&amp;type=expense"');
  });

});
