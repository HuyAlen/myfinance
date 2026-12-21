import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
    expect(shared).toContain('useState<"hover" | "click">("hover")');
    expect(shared).toContain('onPointerDownCapture: () => setTrigger("click")');
    expect(shared).toContain('event.pointerType === "mouse" || event.pointerType === "pen"');
    const cash = source("CashFlowChart.tsx");
    expect(cash).toContain("DASHBOARD_PLOT_FOCUS");
    expect(cash).toContain("...pointerHandlers");
    expect(cash).toContain("trigger={trigger}");
    expect(cash).toContain("DashboardChartTooltip");
    expect(cash).toContain("accessibilityLayer");
    const net = source("NetWorthTrendChart.tsx");
    expect(net).toContain("DASHBOARD_PLOT_FOCUS");
    expect(net).toContain("useDashboardChartSelection");
    expect(net).toContain("onClick={() => selection.toggle(target.label)}");
    expect(net).toContain("DashboardChartTooltip");
    expect(net).toContain("accessibilityLayer");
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
