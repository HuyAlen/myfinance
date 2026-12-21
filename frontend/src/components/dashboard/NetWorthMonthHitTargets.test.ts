import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getDashboardMonthTargets } from "./DashboardMonthHitOverlay";
import { EMPTY_DASHBOARD_CHART_SELECTION, reduceDashboardChartSelection } from "./DashboardChartTooltip";
import { getCashFlowSelectedPoint, type CashFlowChartPoint } from "./CashFlowChart";

function monthAt(targets: ReturnType<typeof getDashboardMonthTargets>, x: number) {
  return targets.find((target) => x >= target.left && x < target.left + target.width)?.label;
}
const source = (name: string) => readFileSync(path.resolve(__dirname, name), "utf8");

describe("shared dashboard exact month hit targets", () => {
  it("covers the screenshot's five net worth months on desktop with contiguous nearest-month regions", () => {
    const labels = ["T8", "T9", "T10", "T11", "T12"];
    const positions = [9, 368, 727, 1086, 1445];
    const targets = getDashboardMonthTargets(labels, (label) => positions[labels.indexOf(label)], 6, 1442);
    expect(targets.map(({ label }) => label)).toEqual(labels);
    labels.forEach((label, i) => {
      expect(monthAt(targets, positions[i])).toBe(label);
      if (i > 0) expect(targets[i - 1].left + targets[i - 1].width).toBe(targets[i].left);
    });
    expect(monthAt(targets, 6)).toBe("T8");
    expect(monthAt(targets, 1447)).toBe("T12");
    expect(monthAt(targets, 1450)).toBeUndefined();
  });

  it("covers all twelve point-scale months on a narrow chart, including missing months", () => {
    const labels = Array.from({ length: 12 }, (_, i) => "T" + (i + 1));
    const positions = labels.map((_, i) => 9 + i * 21);
    const targets = getDashboardMonthTargets(labels, (label) => positions[labels.indexOf(label)], 6, 237);
    expect(targets).toHaveLength(12);
    labels.forEach((label, i) => expect(monthAt(targets, positions[i])).toBe(label));
  });

  it("uses band centers, NOT left edges, to cover both columns and labels for each cash-flow month on desktop and mobile", () => {
    const labels = ["T8", "T9", "T10", "T11", "T12"];
    for (const { left, width } of [{ left: 96, width: 900 }, { left: 42, width: 225 }]) {
      const band = width / labels.length;
      const targets = getDashboardMonthTargets(labels, (label, options) => {
        expect(options.position).toBe("middle");
        return left + labels.indexOf(label) * band + band / 2;
      }, left, width);
      labels.forEach((label, i) => {
        const start = left + i * band;
        expect(targets[i].x).toBe(start + band / 2);
        expect(targets[i].left).toBe(start);
        expect(targets[i].width).toBe(band);
        expect(monthAt(targets, start + band * 0.2)).toBe(label);
        expect(monthAt(targets, start + band * 0.8)).toBe(label);
      });
      expect(monthAt(targets, left - 1)).toBeUndefined();
      expect(monthAt(targets, left + width - 1)).toBe("T12");
    }
  });

  it("accepts a single month and refuses wrong targets while chart geometry is unresolved", () => {
    expect(getDashboardMonthTargets(["T12"], () => 100, 5, 200)).toEqual([{ label: "T12", x: 100, left: 5, width: 200 }]);
    expect(getDashboardMonthTargets(["T1"], () => undefined, 5, 200)).toEqual([]);
    expect(getDashboardMonthTargets(["T1", "T2"], () => 10, 5, 200)).toEqual([]);
    expect(getDashboardMonthTargets(["T1"], () => 10, 5, 0)).toEqual([]);
  });

  it("clicks T12 instead of the previously hovered T11, restores the pinned month on leave, and dismisses on a repeat click", () => {
    let state = reduceDashboardChartSelection(EMPTY_DASHBOARD_CHART_SELECTION, { type: "preview", key: "T11" });
    state = reduceDashboardChartSelection(state, { type: "toggle", key: "T12" });
    expect(state).toEqual({ hover: null, pin: "T12" });
    state = reduceDashboardChartSelection(state, { type: "preview", key: "T8" });
    state = reduceDashboardChartSelection(state, { type: "leave", key: "T8" });
    expect(state).toEqual({ hover: null, pin: "T12" });
    expect(reduceDashboardChartSelection(state, { type: "toggle", key: "T12" })).toEqual(EMPTY_DASHBOARD_CHART_SELECTION);
  });

  it("keeps the exact selected cash flow month in the readout, even when no amount is recorded", () => {
    const months: CashFlowChartPoint[] = [
      { label: "T8", cashIn: 100, cashOut: 50, netCashMovement: 50 },
      { label: "T9", cashIn: null, cashOut: null, netCashMovement: null },
      { label: "T10", cashIn: 0, cashOut: 0, netCashMovement: 0 },
      { label: "T11", cashIn: 200, cashOut: 60, netCashMovement: 140 },
      { label: "T12", cashIn: 90, cashOut: 110, netCashMovement: -20 },
    ];
    let state = reduceDashboardChartSelection(EMPTY_DASHBOARD_CHART_SELECTION, { type: "preview", key: "T11" });
    state = reduceDashboardChartSelection(state, { type: "toggle", key: "T12" });
    expect(getCashFlowSelectedPoint(months, state.hover ?? state.pin)).toEqual(months[4]);
    state = reduceDashboardChartSelection(state, { type: "preview", key: "T9" });
    expect(getCashFlowSelectedPoint(months, state.hover ?? state.pin)).toEqual(months[1]);
    state = reduceDashboardChartSelection(state, { type: "leave", key: "T9" });
    expect(getCashFlowSelectedPoint(months, state.hover ?? state.pin)).toEqual(months[4]);
    state = reduceDashboardChartSelection(state, { type: "toggle", key: "T10" });
    expect(getCashFlowSelectedPoint(months, state.hover ?? state.pin)).toEqual({ label: "T10", cashIn: null, cashOut: null, netCashMovement: null });
  });

  it("uses a single shared HTML hit layer and real scales for both charts; tooltip and marker never intercept selection", () => {
    const overlay = source("DashboardMonthHitOverlay.tsx");
    expect(overlay).toContain("useXAxisScale(0)");
    expect(overlay).toContain('xScale(label, { position: "middle" })');
    expect(overlay).toContain("usePlotArea()");
    expect(overlay).toContain("height: Math.max(0, chartHeight - plot.y)");
    expect(overlay).toContain("selection.toggle(target.label)");
    expect(overlay).toContain("onSelect?.(target.label)");
    expect(overlay).toContain('data-dashboard-month-tooltip={active.label}');
    expect(overlay).toContain('className="pointer-events-none absolute z-20"');
    expect(overlay).toContain("createPortal(");
    expect(overlay).toContain("ArrowLeft");
    expect(overlay).toContain("Escape");
    for (const name of ["NetWorthTrendChart.tsx", "CashFlowChart.tsx"]) {
      const chart = source(name);
      expect(chart).toContain("<DashboardMonthHitOverlay");
      expect(chart).toContain("selection={selection}");
      expect(chart).not.toContain("useDashboardRechartsTooltip");
      expect(chart).not.toContain("state?.activeLabel");
      expect(chart).not.toContain("trigger={trigger}");
    }
    expect(source("NetWorthTrendChart.tsx")).toContain("Chưa có bản ghi tài sản ròng");
    expect(source("CashFlowChart.tsx")).toContain("Chưa ghi nhận dòng tiền hoạt động");
  });
});
