import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getNetWorthMonthTargets } from "./NetWorthTrendChart";
import { EMPTY_DASHBOARD_CHART_SELECTION, reduceDashboardChartSelection } from "./DashboardChartTooltip";

function monthAt(targets: ReturnType<typeof getNetWorthMonthTargets>, x: number) {
  return targets.find((target) => x >= target.left && x < target.left + target.width)?.label;
}

describe("net worth exact month hit targets", () => {
  it("covers the screenshot's five actual months on desktop with contiguous nearest-month regions", () => {
    const dates = ["T8", "T9", "T10", "T11", "T12"];
    const positions = [9, 368, 727, 1086, 1445];
    const targets = getNetWorthMonthTargets(dates.map((label, i) => ({ label, x: positions[i] })), 6, 1442);
    expect(targets.map(({ label }) => label)).toEqual(dates);
    for (let i = 0; i < dates.length; i++) {
      expect(monthAt(targets, positions[i])).toBe(dates[i]);
      if (i > 0) expect(targets[i - 1].left + targets[i - 1].width).toBe(targets[i].left);
    }
    expect(monthAt(targets, 6)).toBe("T8");
    expect(monthAt(targets, 1447)).toBe("T12");
    expect(monthAt(targets, 1450)).toBeUndefined();
  });

  it("selects every month on a narrow responsive chart, even gaps, and never snaps blank months to recorded neighbors", () => {
    const labels = Array.from({ length: 12 }, (_, i) => "T" + (i + 1));
    const positions = labels.map((label, i) => ({ label, x: 9 + i * 21 }));
    const targets = getNetWorthMonthTargets(positions, 6, 237);
    expect(targets).toHaveLength(12);
    positions.forEach(({ label, x }) => expect(monthAt(targets, x)).toBe(label));
    expect(monthAt(targets, 9 + 6 * 21)).toBe("T7");
    expect(monthAt(targets, 9 + 7 * 21)).toBe("T8");
  });

  it("accepts a single recorded month and avoids wrong targets before chart layout is resolved", () => {
    expect(getNetWorthMonthTargets([{ label: "T12", x: 100 }], 5, 200)).toEqual([{ label: "T12", x: 100, left: 5, width: 200 }]);
    expect(getNetWorthMonthTargets([{ label: "T1", x: undefined }], 5, 200)).toEqual([]);
    expect(getNetWorthMonthTargets([{ label: "T1", x: 10 }, { label: "T2", x: 10 }], 5, 200)).toEqual([]);
    expect(getNetWorthMonthTargets([{ label: "T1", x: 10 }], 5, 0)).toEqual([]);
  });

  it("clicks the target month, not the previous hover month, and restores the clicked month after a later preview", () => {
    let state = reduceDashboardChartSelection(EMPTY_DASHBOARD_CHART_SELECTION, { type: "preview", key: "T11" });
    state = reduceDashboardChartSelection(state, { type: "toggle", key: "T12" });
    expect(state).toEqual({ hover: null, pin: "T12" });
    state = reduceDashboardChartSelection(state, { type: "preview", key: "T8" });
    state = reduceDashboardChartSelection(state, { type: "leave", key: "T8" });
    expect(state.pin).toBe("T12");
    expect(state.hover).toBeNull();
  });

  it("binds click and tap to HTML hit regions including labels, uses real axis geometry, and keeps overlays pointer-transparent", () => {
    const chart = readFileSync(path.resolve(__dirname, "NetWorthTrendChart.tsx"), "utf8");
    expect(chart).toContain("useXAxisScale(0)");
    expect(chart).toContain("usePlotArea()");
    expect(chart).toContain("height: Math.max(0, chartHeight - plot.y)");
    expect(chart).toContain("onClick={() => selection.toggle(target.label)}");
    expect(chart).toContain('data-net-worth-month-tooltip={active.label}');
    expect(chart).toContain('className="pointer-events-none absolute z-20"');
    expect(chart).toContain("Chưa có bản ghi tài sản ròng");
    expect(chart).toContain("createPortal(");
    expect(chart).not.toContain("useDashboardRechartsTooltip");
    expect(chart).not.toContain("trigger={trigger}");
  });
});
