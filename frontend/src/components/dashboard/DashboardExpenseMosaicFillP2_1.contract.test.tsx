import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Category, Transaction } from "@/src/types/finance";
import DashboardVisualOverview from "./DashboardVisualOverview";
import { getDashboardExpenseMosaicColumns } from "./DashboardVisualMetrics";

const amounts = [7_224_900, 6_876_750, 6_500_000, 5_092_425, 6_713_423];
const names = [
  "Gia Đình Phát Sinh", "Ăn Uống + Sinh Hoạt", "Nhà ở",
  "Con Cái (Sữa + Tã + Phát Sinh)", "Danh mục khác",
];
const categories: Category[] = names.map((name, index) => ({
  id: "category-" + index, name, type: "expense",
}));
const transactions: Transaction[] = categories.map((category, index) => ({
  id: "tx-" + index,
  type: "expense",
  categoryId: category.id,
  amount: amounts[index],
  walletId: "wallet",
  date: "2026-10-15",
  note: "",
}));

function render(count: number) {
  return renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
    cashFlowChart: React.createElement("span", null, "real cash flow chart"),
    cashFlowReady: true,
    spendingReady: true,
    budgetReady: true,
    walletsReady: true,
    monthMode: true,
    year: 2026,
    month: 10,
    categories,
    transactions: transactions.slice(0, count),
    budgetSpending: [],
    wallets: [],
  }));
}

function getChartOpeningTag(html: string) {
  const marker = 'data-dashboard-expense-chart="horizontal"';
  const index = html.indexOf(marker);
  expect(index).toBeGreaterThan(0);
  return html.slice(html.lastIndexOf("<", index), html.indexOf(">", index) + 1);
}

describe("MYFINANCE DASHBOARD EXPENSE MOSAIC FILL P2.1", () => {
  it("keeps one responsive monetary chart next to the cash-flow card", () => {
    const html = render(5);
    const opening = getChartOpeningTag(html);
    expect(opening).toContain("min-w-0");
    expect(opening).toContain("data-dashboard-expense-scale");
    expect(html).toContain("grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]");
    expect(html).toContain('data-dashboard-expense-chart="horizontal"');
    expect(html).toContain('data-dashboard-visual-chart="cash-flow"');
  });

  it("preserves equal height for two and five categories without shrinking a smaller group", () => {
    for (const count of [2, 5]) {
      const html = render(count);
      const rows = [...html.matchAll(/<div[^>]*data-dashboard-expense-bar-row="true"[^>]*>/g)];
      expect(rows).toHaveLength(count);
      for (const row of rows) {
        expect(row[0]).toContain("min-h-12");
        expect(row[0]).toContain("grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]");
        expect(row[0]).not.toContain("flex:");
      }
    }
  });

  it("keeps the full amount and label for the previously clipped Con Cái tile", () => {
    const html = render(5);
    expect(html).toContain("Con Cái (Sữa + Tã + Phát Sinh)");
    expect(html).toContain("5.092.425 đ");
    expect((html.match(/data-dashboard-expense-bar-row="true"/g) ?? [])).toHaveLength(5);
    expect((html.match(/data-dashboard-expense-amount="true"/g) ?? [])).toHaveLength(5);
  });

  it("keeps exact data-driven proportions in the metric helper and new row meters", () => {
    const columns = getDashboardExpenseMosaicColumns(names.map((name, index) => ({
      name, value: amounts[index],
    })));
    const total = amounts.reduce((sum, amount) => sum + amount, 0);
    expect(columns.flatMap((column) => column.tiles).reduce((sum, item) => sum + item.value, 0)).toBe(total);
    expect(columns.flatMap((column) => column.tiles).every((item) => item.sharePercent > 0)).toBe(true);
    const html = render(5);
    expect(html).toContain("32.407.498 đ");
    expect((html.match(/data-dashboard-expense-bar="true"/g) ?? [])).toHaveLength(5);
    expect(html).toContain('data-dashboard-expense-plot="true"');
  });

  it("preserves accessible rows in a single plot", () => {
    const html = render(5);
    expect(html).toContain('role="list"');
    expect(getChartOpeningTag(html)).toContain("Chi tiêu theo danh mục");
    expect(html).toContain('role="listitem"');
    expect(html).toContain('aria-label="Chi tiêu theo danh mục"');
    expect(html).not.toContain('role="progressbar"');
  });
});
