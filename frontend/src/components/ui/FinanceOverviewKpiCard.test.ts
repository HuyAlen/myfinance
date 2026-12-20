import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import FinanceOverviewKpiCard from "./FinanceOverviewKpiCard";

describe("Shared budget, savings and investments overview KPI", () => {
  it("uses one shared visual component on both pages and keeps the four savings KPIs", () => {
    const budgets = readFileSync(path.resolve(__dirname, "../budgets/BudgetsPage.tsx"), "utf8");
    const savings = readFileSync(path.resolve(__dirname, "../savings/SavingsPage.tsx"), "utf8");
    const investments = readFileSync(path.resolve(__dirname, "../investments/InvestmentsPage.tsx"), "utf8");
    expect(investments).toContain('import FinanceOverviewKpiCard from "@/src/components/ui/FinanceOverviewKpiCard"');
    expect((investments.match(/<FinanceOverviewKpiCard\s/g) ?? [])).toHaveLength(4);
    expect(budgets).toContain('import KpiCard from "@/src/components/ui/FinanceOverviewKpiCard"');
    expect(savings).toContain('import FinanceOverviewKpiCard from "@/src/components/ui/FinanceOverviewKpiCard"');
    expect((savings.match(/<FinanceOverviewKpiCard\s/g) ?? [])).toHaveLength(4);
    expect(savings).not.toContain("function HeroMetric(");
    expect(budgets).not.toContain("function KpiCard(");
    for (const value of [
      "formatCurrency(metrics.totalSavings)",
      "formatCurrency(metrics.emergencyFund)",
      "formatCurrency(metrics.expectedInterest)",
      "formatCurrency(savingsAnalytics.netMovement)",
    ]) expect(savings).toContain(value);
  });

  it("preserves exact long money labels, applies amount scaling, and allows safe wrapping", () => {
    const value = "123.456.789.012.345 đ";
    const html = renderToStaticMarkup(React.createElement(FinanceOverviewKpiCard, {
      label: "Dòng tiền tiết kiệm", value, sub: "Nạp 95.773.908 đ", tone: "violet", icon: null,
    }));
    expect(html).toContain('data-finance-overview-kpi="violet"');
    expect(html).toContain("border-violet-200 bg-linear-to-br from-violet-50 to-white");
    expect(html).toContain('data-finance-overview-value="true"');
    expect(html).toContain(value);
    expect(html).toContain("Nạp 95.773.908 đ");
    expect(html).toContain("wrap-anywhere");
    expect(html).toContain("text-[10px] tracking-[-0.055em]");
    expect(html).not.toContain("truncate");
    expect(html).not.toContain("whitespace-nowrap");
  });
  it("keeps negative forex profit and missing history statuses intact", () => {
    for (const [value, tone] of [
      ["-13.756.446 đ", "rose"],
      ["Chưa đủ dữ liệu", "amber"],
    ] as const) {
      const html = renderToStaticMarkup(React.createElement(FinanceOverviewKpiCard, {
        label: "Lợi nhuận ngoại hối", value, sub: "Tại cuối kỳ", tone, icon: null,
      }));
      expect(html).toContain(`data-finance-overview-kpi="${tone}"`);
      expect(html).toContain(value);
      expect(html).toContain("wrap-anywhere");
      expect(html).not.toContain("truncate");
    }
  });
});
