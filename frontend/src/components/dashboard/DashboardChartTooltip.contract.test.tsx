import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WalletBrandLogo } from "@/src/components/wallets/WalletBrandLogo";
import { DashboardChartDatum, DashboardChartTooltip, DASHBOARD_PLOT_FOCUS, EMPTY_DASHBOARD_CHART_SELECTION, reduceDashboardChartSelection } from "./DashboardChartTooltip";

const source = (name: string) => readFileSync(path.resolve(__dirname, name), "utf8");

describe("dashboard shared chart tooltip and pointer focus", () => {
  it("previews the active item, restores a pinned item after hover, and dismisses on repeat activation", () => {
    let state = reduceDashboardChartSelection(EMPTY_DASHBOARD_CHART_SELECTION, { type: "preview", key: "a" });
    expect(state).toEqual({ hover: "a", pin: null });
    state = reduceDashboardChartSelection(state, { type: "toggle", key: "a" });
    expect(state).toEqual({ hover: null, pin: "a" });
    state = reduceDashboardChartSelection(state, { type: "preview", key: "b" });
    expect(state).toEqual({ hover: "b", pin: "a" });
    expect(reduceDashboardChartSelection(state, { type: "leave", key: "a" })).toBe(state);
    state = reduceDashboardChartSelection(state, { type: "leave", key: "b" });
    expect(state).toEqual({ hover: null, pin: "a" });
    expect(reduceDashboardChartSelection(state, { type: "toggle", key: "a" })).toEqual(EMPTY_DASHBOARD_CHART_SELECTION);
    expect(reduceDashboardChartSelection(state, { type: "dismiss" })).toEqual(EMPTY_DASHBOARD_CHART_SELECTION);
  });

  it("renders readable themed exact values without intercepting hit targets", () => {
    const html = renderToStaticMarkup(React.createElement(DashboardChartTooltip, {
      title: "Nhà ở", rows: [{ label: "Đã chi", value: "6.500.000 đ", color: "#327DE3" }, { label: "Tỷ trọng", value: "28%" }],
    }));
    expect(html).toContain('role="tooltip"');
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("var(--finance-surface)");
    expect(html).toContain("6.500.000 đ");
    expect(html).toContain("28%");
  });

  it("renders a compact wallet logo alongside the tooltip title without intercepting plot input", () => {
    const html = renderToStaticMarkup(
      <DashboardChartTooltip
        title="VN Pay Giải Trí + Thuốc"
        titleIcon={<WalletBrandLogo wallet={{ name: "VN Pay Giải Trí + Thuốc", type: "ewallet" }} size="xs" />}
        rows={[{ label: "Số dư", value: "319.289 đ", color: "#E3A044" }]}
      />,
    );
    expect(html).toContain('data-wallet-brand="vnpay"');
    expect(html).toContain("/wallet-brands/vnpay.svg");
    expect(html).toContain("319.289 đ");
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("size-6");
    const chart = source("DashboardVisualOverview.tsx");
    expect(chart).toContain('titleIcon={<WalletChartLogo wallet={activeWallet} />}');
    expect(chart).toContain('<WalletChartLogo wallet={wallet} />');
  });

  it("exposes static bar data to keyboard and screen readers without a tooltip initially", () => {
    const html = renderToStaticMarkup(<DashboardChartDatum title="Nhà ở" rows={[{ label: "Đã chi", value: "6.500.000 đ" }]}>Bar</DashboardChartDatum>);
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("Nhà ở · Đã chi: 6.500.000 đ");
    expect(html).toContain("focus-visible:ring-2");
    expect(html).not.toContain('role="tooltip"');
  });

  it("keeps shared hover/tap behavior and a scoped keyboard-only focus indication across Recharts plots", () => {
    expect(DASHBOARD_PLOT_FOCUS).toContain("[&_:focus]:outline-none");
    expect(DASHBOARD_PLOT_FOCUS).toContain("[&:has(:focus-visible)]:outline-[var(--finance-primary)]");
    const shared = source("DashboardChartTooltip.tsx");
    expect(shared).not.toContain("useDashboardRechartsTooltip");
    expect(shared).toContain('pointerType === "mouse" || pointerType === "pen"');
    const overlay = source("DashboardMonthHitOverlay.tsx");
    expect(overlay).toContain("selection.toggle(target.label)");
    expect(overlay).toContain("xScale(label, { position: \"middle\" })");
    expect(overlay).toContain("pointer-events-none absolute z-20");
    for (const file of ["CashFlowChart.tsx", "NetWorthTrendChart.tsx"]) {
      const chart = source(file);
      expect(chart).toContain("DASHBOARD_PLOT_FOCUS");
      expect(chart).toContain("useDashboardChartSelection");
      expect(chart).toContain("<DashboardMonthHitOverlay");
      expect(chart).toContain("DashboardChartTooltip");
      expect(chart).toContain("accessibilityLayer");
      expect(chart).not.toContain("trigger={trigger}");
      expect(chart).not.toContain("state?.activeLabel");
    }
  });

  it("applies shared tooltip behavior to the wallet, budget, expense, flow and detail charts while keeping linked rows navigable", () => {
    const charts = source("DashboardVisualOverview.tsx");
    expect(charts).toContain("<DashboardChartTooltip");
    expect(charts).toContain("<DashboardChartLinkHint");
    expect(charts).toContain("<DashboardChartDatum");
    expect(charts).toContain("buildWalletsHref");
    expect(charts).toContain('data-dashboard-budget-drilldown="transactions"');
    const flow = source("DashboardCashFlowExplorer.tsx");
    expect(flow).toContain("useDashboardChartSelection");
    expect(flow).toContain('partProps("matched")');
    expect(flow).toContain('partProps("gap")');
    expect(flow).toContain('partProps("income")');
    expect(flow).toContain('partProps("expense")');
    expect(flow).toContain("focus-visible:stroke-[#3987E8]");
    const details = source("DashboardPage.tsx");
    expect(details).toContain("DashboardChartDatum key={item.categoryId}");
    expect(details).toContain("DashboardChartDatum key={bucket.key}");
    expect(details).toContain('DashboardChartDatum title="Tiến độ tháng"');
    expect(details).toContain("DashboardChartLinkHint title={goal.name}");
  });
});
