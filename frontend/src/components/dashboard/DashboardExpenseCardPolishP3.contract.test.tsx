import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Category, Transaction } from "@/src/types/finance";
import DashboardVisualOverview from "./DashboardVisualOverview";

const amounts = [6_500_000, 1_208_000, 1_169_404, 997_650, 1_088_000];
const names = [
  "Nhà ở",
  "Con Cái (Sữa + Tã + Phát Sinh)",
  "Phí Quản Lý / Nước / Gửi Xe",
  "Phí Điện",
  "Danh mục khác",
];
const categories: Category[] = names.map((name, index) => ({
  id: "c" + index,
  name,
  type: "expense",
}));
const transactions: Transaction[] = amounts.map((amount, index) => ({
  id: "tx" + index,
  type: "expense",
  categoryId: categories[index].id,
  amount,
  walletId: "bank",
  note: "",
  date: "2026-11-05",
}));
function render(count = transactions.length) {
  return renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
    cashFlowChart: React.createElement("span", null, "observed cash flow"),
    cashFlowReady: true, spendingReady: true, budgetReady: true, walletsReady: true,
    monthMode: true, year: 2026, month: 11,
    categories, transactions: transactions.slice(0, count),
    budgetSpending: [], wallets: [],
  }));
}

describe("DASHBOARD-EXPENSE-CATEGORY-UI-POLISH-P3", () => {
  it("makes actual spend and largest observed category easier to scan", () => {
    const html = render();
    expect(html).toContain('data-dashboard-expense-summary="true"');
    expect(html).toContain('data-dashboard-expense-total="true"');
    expect(html).toContain("10.963.054 đ");
    expect(html).toContain('data-dashboard-expense-primary="true"');
    expect(html).toContain("Chi nhiều nhất:");
    expect(html).toContain("Nhà ở");
    expect(html).toContain("59% tổng chi");
    expect(html).toContain("4 nhóm chính + Khác");
    expect(html).toContain("Tỷ trọng trong tổng chi");
  });

  it("renders one data-derived monetary plot with five groups", () => {
    const html = render();
    expect(html).toContain('data-dashboard-expense-axis="true"');
    expect(html).toContain('data-dashboard-expense-scale="8000000"');
    const segments = [...html.matchAll(/<span[^>]*data-dashboard-expense-bar="true"[^>]*>/g)];
    expect(segments).toHaveLength(5);
    const widths = segments.map((m) => Number(/width:([0-9.]+)%/.exec(m[0])?.[1]));
    expect(widths.every(Number.isFinite)).toBe(true);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(10_963_054 / 8_000_000 * 100, 5);
    expect(html).toContain('data-dashboard-expense-chart="horizontal"');
    expect(html).not.toContain('role="progressbar"');
  });

  it("preserves exact proportional bars, amounts, readable labels and mobile rows", () => {
    const html = render();
    expect(html).toContain('data-dashboard-expense-chart="horizontal"');
    expect((html.match(/data-dashboard-expense-bar-row="true"/g) ?? [])).toHaveLength(5);
    expect((html.match(/data-dashboard-expense-amount="true"/g) ?? [])).toHaveLength(5);
    expect(html).toContain("Con Cái (Sữa + Tã + Phát Sinh)");
    expect(html).toContain("6.500.000 đ");
    expect(html).toContain("1.169.404 đ");
    expect(html).toContain("997.650 đ");
    expect(html).toContain("1.088.000 đ");
    expect(html).toContain('data-dashboard-expense-primary="true"');
    expect(html).toContain('data-dashboard-expense-chart="horizontal"');
    expect((html.match(/data-dashboard-expense-bar="true"/g) ?? [])).toHaveLength(5);
    expect(html).toContain('data-dashboard-expense-plot="true"');
    expect(html).not.toContain('data-dashboard-expense-mobile-meter="true"');
  });

  it("preserves the no-actual-expense empty state without a fabricated dominant group", () => {
    const html = render(0);
    expect(html).toContain("Chưa có khoản chi thực tế trong kỳ");
    expect(html).not.toContain('data-dashboard-expense-total="true"');
    expect(html).not.toContain('data-dashboard-expense-chart="horizontal"');
    expect(html).not.toContain('data-dashboard-expense-bar="true"');
  });

  it("adds dark-mode contrast without touching cash-flow colours or budget data", () => {
    const css = readFileSync(
      path.resolve(__dirname, "../../../app/dashboard-professional-polish.css"),
      "utf8",
    );
    expect(css).toContain('[data-dashboard-expense-summary="true"]');
    expect(css).not.toContain('[data-dashboard-expense-desktop-guide="true"]');
    const code = readFileSync(path.resolve(__dirname, "DashboardVisualOverview.tsx"), "utf8");
    expect(code).toContain('data-dashboard-expense-chart="horizontal"');
    expect(code).toContain("buildCategorySpendingData(transactions, categories)");
    expect(code).toContain("data-dashboard-expense-amount");
    expect(code).not.toContain("Math.random()");
  });

  it("keeps the period header and total/planning summary compact without hiding values", () => {
    const html = render();
    const expense = html.slice(html.indexOf('data-dashboard-insight-card="expenses"'));
    expect(expense).toContain("min-h-6 w-auto");
    expect(expense).not.toContain("So sánh số tiền đã chi theo từng nhóm");
    expect(expense).toContain('data-dashboard-expense-total-line="true"');
    expect(expense).toContain('data-dashboard-expense-income-share="true"');
    expect(expense).toContain('data-dashboard-expense-fixed="true"');
    expect(expense).toContain('data-dashboard-expense-variable="true"');
    const summary = expense.slice(expense.indexOf('data-dashboard-expense-summary="true"'), expense.indexOf('data-dashboard-expense-chart="horizontal"'));
    expect(summary).toContain('data-dashboard-expense-planning-summary="true"');
    expect(summary).toContain("grid-cols-2");
    expect(summary).not.toContain("whitespace-nowrap");
    expect(expense).not.toContain("min-h-[260px]");
  });

  it("uses one full-width currency axis, one full-width band per bar and readable row labels", () => {
    const html = render();
    const axis = html.match(/<div[^>]*data-dashboard-expense-axis="true"[^>]*>/);
    expect(axis?.[0]).toContain("w-full");
    expect(axis?.[0]).toContain("grid-cols-3");
    const bands = [...html.matchAll(/<div[^>]*data-dashboard-expense-bar-band="true"[^>]*>/g)];
    expect(bands).toHaveLength(5);
    for (const band of bands) {
      expect(band[0]).toContain("w-full");
      expect(band[0]).toContain("border-x");
    }
    expect((html.match(/data-dashboard-expense-row-label="true"/g) ?? [])).toHaveLength(5);
    expect(html).toContain("grid-cols-[minmax(0,1fr)_minmax(0,46%)]");
    expect(html).not.toContain("grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]");
    expect(html).toContain("Con Cái (Sữa + Tã + Phát Sinh)");
  });
});
