import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(__dirname, "NetWorthTrendChart.tsx"),
  "utf8",
).replace(/\r\n/g, "\n");

const monthOverlay = readFileSync(path.resolve(__dirname, "DashboardMonthHitOverlay.tsx"), "utf8");

describe("NETWORTH-MONTH-LABEL-CONTINUITY-1", () => {
  it("keeps interior calendar months and actual data accessible in recorded range or full year", () => {
    expect(source).toContain("getNetWorthRecordedRange(trendWithDeltas)");
    expect(source).toContain("showFullYear ? trendWithDeltas : recordedTrend");
    expect(source).toContain("data={chartData}");
    expect(source).toContain("connectNulls={false}");
    expect(source).toContain('dataKey="label"');
  });

  it("avoids overlapping numeric point labels and exposes precise month values on click/tap", () => {
    expect(source).not.toContain("LabelList");
    expect(source).not.toContain("chartLabelNear");
    expect(source).not.toContain("chartLabelFar");
    expect(source).toContain("<DashboardMonthHitOverlay");
    expect(monthOverlay).toContain("data-dashboard-month-target={target.label}");
    expect(monthOverlay).toContain("selection.toggle(target.label)");
    expect(source).toContain("formatVND(point.value)");
    expect(source).toContain("accessibilityLayer");
    expect(source).toContain('interval="preserveStartEnd"');
  });
});
