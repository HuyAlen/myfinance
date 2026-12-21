import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CategoryIcon, CategoryLabel, CategorySelectPreview } from "./CategoryIcon";

const house = { name: "Nhà Ở", type: "expense" as const };
const salary = { name: "Lương", type: "income" as const };

describe("shared category presentation", () => {
  it("uses the same semantic glyph on cards, labels and selected categories", () => {
    const html = renderToStaticMarkup(<><CategoryIcon category={house} /><CategoryLabel category={house} wrap /><CategorySelectPreview category={house}><select defaultValue="h"><option value="h">Nhà Ở</option><option value="s">Lương</option></select></CategorySelectPreview></>);
    expect(html.match(/data-category-icon="housing"/g)).toHaveLength(3);
    expect(html).toContain('data-category-select-preview="true"');
    expect(html).toContain('<option value="h" selected="">');
    expect(html).toContain('<option value="s">');
    expect(html).not.toContain('data-category-icon="salary"');
    expect(html).toContain("Nhà Ở");
  });

  it("keeps compact wrapping and avoids misrepresenting missing category references", () => {
    expect(renderToStaticMarkup(<CategoryLabel category={salary} />)).toContain('data-category-icon="salary"');
    const html = renderToStaticMarkup(<><CategoryLabel label="Chưa phân loại" /><CategorySelectPreview><select><option>Chọn danh mục</option></select></CategorySelectPreview></>);
    expect(html).not.toContain("data-category-icon");
    expect(html).toContain("Chưa phân loại");
    expect(html).toContain("<select");
  });

  it("shows an aggregate 'other' glyph instead of inventing a specific category", () => {
    expect(renderToStaticMarkup(<CategoryLabel category={{ name: "Danh mục khác", type: "expense" }} />)).toContain('data-category-icon="other"');
  });

  it.each([
    ["categories/CategoriesPage.tsx", "<CategoryIcon category={category}"],
    ["budgets/BudgetsPage.tsx", "<CategorySelectPreview category={categoryById.get(form.categoryId)}"],
    ["dashboard/DashboardVisualOverview.tsx", "titleIcon={<CategoryIcon"],
    ["dashboard/DashboardPage.tsx", "<CategoryIcon category={transaction.category}"],
    ["transactions/TransactionsPage.tsx", "<CategoryIcon category={cat}"],
    ["transactions/TransactionRulesManager.tsx", "<CategorySelectPreview"],
    ["transactions/BudgetSpendingEvidence.tsx", "<CategoryLabel"],
    ["recurring/RecurringMoneyPage.tsx", "<CategoryIcon category={{ name: schedule.categoryName"],
    ["recurring/FinancialCalendarWorkspace.tsx", "<CategoryIcon category={event.category}"],
    ["reports/ReportsPage.tsx", "<CategoryLabel category={{ name: item.name"],
    ["ai-insights/AIInsightsPage.tsx", "<CategoryLabel category={{ name: c.categoryName"],
    ["ai-insights/FinanceDecisionPanel.tsx", "<CategoryLabel"],
    ["layout/Header.tsx", "<CategoryIcon category={r.category}"],
    ["activity/ActivityPage.tsx", "<CategoryIcon category={auditCategory}"],
    ["ai-agent/AIPendingActionCard.tsx", "<CategoryLabel"],
    ["ai-agent/action-form/AIActionFormCard.tsx", "<CategorySelectPreview"],
  ])("wires the shared identity into %s", (file, snippet) => {
    const source = readFileSync(path.resolve(__dirname, "..", file), "utf8");
    expect(source).toContain(snippet);
  });
});
