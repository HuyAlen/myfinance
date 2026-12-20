import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildOperatingFlowModel, getOperatingFlowMonthOptions, getOperatingFlowPeriod } from "./DashboardOperatingFlowModel";
import type { CashFlowChartPoint } from "./CashFlowChart";

const point = (cashIn: number | null, cashOut: number | null, netCashMovement: number | null, label = "T1"): CashFlowChartPoint =>
  ({ label, cashIn, cashOut, netCashMovement });
const unavailable = point(null, null, null, "T3");

describe("MYFINANCE-UI-P2 operating flow view model", () => {
  it("keeps canonical observed totals, excluding future months", () => {
    const data = [point(30, 14, 16), point(10, 20, -10, "T2"), unavailable];
    expect(buildOperatingFlowModel(data)).toEqual({
      state: "ready", cashIn: 40, cashOut: 34, netCashMovement: 6,
      matchedShare: 0.85, gapShare: 0.15, direction: "surplus",
    });
  });

  it("represents a deficit without changing sign or fabricating income", () => {
    expect(buildOperatingFlowModel([point(4, 10, -6)])).toEqual({
      state: "ready", cashIn: 4, cashOut: 10, netCashMovement: -6,
      matchedShare: 0.4, gapShare: 0.6, direction: "shortfall",
    });
  });

  it("supports expense-only, income-only, equal and zero flows", () => {
    expect(buildOperatingFlowModel([point(0, 8, -8)])).toMatchObject({ state: "ready", matchedShare: 0, gapShare: 1, direction: "shortfall" });
    expect(buildOperatingFlowModel([point(8, 0, 8)])).toMatchObject({ state: "ready", matchedShare: 0, gapShare: 1, direction: "surplus" });
    expect(buildOperatingFlowModel([point(8, 8, 0)])).toMatchObject({ state: "ready", matchedShare: 1, gapShare: 0, direction: "balanced" });
    expect(buildOperatingFlowModel([point(0, 0, 0)])).toMatchObject({ state: "ready", matchedShare: 0, gapShare: 0, direction: "balanced" });
  });

  it("does not display zero for an unavailable period", () => {
    expect(buildOperatingFlowModel([])).toEqual({ state: "unavailable" });
    expect(buildOperatingFlowModel([unavailable])).toEqual({ state: "unavailable" });
  });

  it.each([
    point(10, null, 10), point(null, 0, 0), point(10, 5, null),
    point(10, 5, 6), point(-1, 1, -2), point(1, -1, 2),
    point(Number.NaN, 1, 0), point(Infinity, 1, Infinity),
  ])("fails closed when a row is incomplete or invalid: %j", (invalid) => {
    expect(buildOperatingFlowModel([point(10, 4, 6), invalid])).toEqual({ state: "inconsistent" });
  });

  it("rejects non-finite aggregate totals", () => {
    expect(buildOperatingFlowModel([point(Number.MAX_VALUE, 0, Number.MAX_VALUE), point(Number.MAX_VALUE, 0, Number.MAX_VALUE)])).toEqual({ state: "inconsistent" });
  });

  it("allows ordinary floating-point precision noise", () => {
    expect(buildOperatingFlowModel([point(0.3, 0.1, 0.2)])).toMatchObject({ state: "ready" });
  });

  it("selects observed month rows by index, never future or missing periods", () => {
    const data = [point(10, 5, 5), point(0, 0, 0, "T2"), unavailable];
    expect(getOperatingFlowMonthOptions(data)).toEqual([{ value: "0", label: "T1" }, { value: "1", label: "T2" }]);
    expect(getOperatingFlowPeriod(data, "1")).toEqual([data[1]]);
    expect(getOperatingFlowPeriod(data, "year")).toBe(data);
    expect(getOperatingFlowPeriod(data, "2")).toEqual([]);
    expect(getOperatingFlowPeriod(data, "invalid")).toEqual([]);
  });
});

describe("MYFINANCE-UI-P2 dashboard integration contract", () => {
  const read = (name: string) => readFileSync(path.resolve(__dirname, name), "utf8");
  const explorer = read("DashboardCashFlowExplorer.tsx");
  const overview = read("DashboardVisualOverview.tsx");

  it("keeps the original trend as the default and gates the explorer behind existing readiness", () => {
    expect(explorer).toContain('useState<"trend" | "flow">("trend")');
    expect(explorer).toContain('view === "trend" ? children');
    expect(overview).toContain("cashFlowReady && cashFlowChart");
    expect(overview).toContain('key={year} year={year} data={cashFlowData ?? []}');
    expect(overview).toContain("{cashFlowChart}");
  });

  it("uses native keyboard/touch controls and no automatic motion", () => {
    expect(explorer).toContain('aria-pressed={view === item.key}');
    expect(explorer).toContain('onClick={() => setView(item.key)}');
    expect(explorer).toContain('{ key: "trend", label: "Biểu đồ" }');
    expect(explorer).toContain('{ key: "flow", label: "Luồng tiền" }');
    expect(explorer).toContain('type="button"');
    expect(explorer).toContain('aria-label="Kỳ đối chiếu dòng tiền"');
    expect(explorer).toContain('aria-pressed={metric === item.key}');
    expect(explorer).toContain('aria-live="polite"');
    expect(explorer).toContain("không phải một nguồn tiền thực tế");
    expect(explorer).not.toMatch(/requestAnimationFrame|setInterval|<canvas|animate-/);
  });
});
