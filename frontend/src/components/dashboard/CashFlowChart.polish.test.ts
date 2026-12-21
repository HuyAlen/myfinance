import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getCashFlowSelectedPoint, type CashFlowChartPoint } from "./CashFlowChart";

const source = readFileSync(
  path.resolve(__dirname, "CashFlowChart.tsx"),
  "utf8",
);

describe("CashFlowChart dashboard polish contract", () => {
  it("keeps the full T1-T12 timeline visible without auto-skipping month labels", () => {
    expect(source).toContain('dataKey="label"');
    expect(source).toContain("interval={0}");
  });

  it("does not draw meaningless zero-only historical months as a flat blue line", () => {
    expect(source).toContain("normalizeCashFlowPointForChart");
    expect(source).toContain("hasCashFlowActivity");
    expect(source).toContain("netCashMovement: null");
  });

  it("keeps one chart with a shared, honest scale and visible zero baseline", () => {
    expect(source).toContain("getCashFlowDomain");
    expect(source).toContain("getCashFlowTicks");
    expect(source).toContain("getNiceCashFlowStep");
    expect(source).toContain("(paddedMax - paddedMin) / 5");
    expect(source).toContain("domain={cashFlowDomain}");
    expect(source).toContain("ticks={cashFlowTicks}");
    expect(source).toContain("<ReferenceLine");
    expect(source).toContain("y={0}");
    expect(source.match(/<ComposedChart/g)).toHaveLength(1);
    expect(source).not.toContain("data-dashboard-cash-flow-gross");
    expect(source).not.toContain("data-dashboard-cash-flow-net");
  });

  it("focuses sparse years on actual months without fabricating zero values", () => {
    expect(source).toContain("getVisibleCashFlowPoints");
    expect(source).toContain("data.findIndex(hasCashFlowActivity)");
    expect(source).toContain("firstActive - 1");
    expect(source).toContain("lastActive + 1");
    expect(source).toContain("if (firstActive === -1) return data");
    expect(source).toContain('className="mt-1 flex min-w-0 flex-1 flex-col"');
    expect(source).toContain('data-dashboard-cash-flow-plot="true"');
    expect(source).toContain("h-[224px] min-w-0 shrink-0 sm:h-[280px] xl:h-[300px]");
    expect(source).toContain('height="100%"');
  });

  it("labels liquidity semantics explicitly", () => {
    expect(source).toContain("tháng có dòng tiền");
    expect(source).toContain("Thu vào");
    expect(source).toContain("Chi ra");
    expect(source).toContain("Dòng tiền ròng");
    expect(source).toContain('dataKey="cashIn"');
    expect(source).toContain('dataKey="cashOut"');
    expect(source).toContain('dataKey="netCashMovement"');
  });

  it("uses dashboard-balanced semantic cash-flow colors without changing chart density", () => {
    expect(source).toContain('fill="#34D399"');
    expect(source).toContain('stroke="#10B981"');
    expect(source).toContain('fill="#FB7185"');
    expect(source).toContain('stroke="#F43F5E"');
    expect(source).toContain('stroke="#3B82F6"');
    expect(source).toContain("maxBarSize={compactAxis ? 30 : 24}");
  });

  it("gives the net-cash line clear visual weight", () => {
    expect(source).toContain("strokeWidth={2.75}");
    expect(source).toContain("r: 3,");
    expect(source).toContain("activeDot={false}");
    expect(source).toContain("markerValue: hasCashFlowActivity(point) ? point.netCashMovement : null");
  });
  it("keeps the fixed accessible readout and shows a compact shared hover/tap tooltip", () => {
    expect(source).toContain('data-dashboard-cash-flow-readout="true"');
    expect(source).toContain('data-dashboard-cash-flow-readout-amount="in"');
    expect(source).toContain('data-dashboard-cash-flow-readout-amount="out"');
    expect(source).toContain('data-dashboard-cash-flow-readout-amount="net"');
    expect(source).toContain('tooltip: <CashFlowMonthTooltip point={point} />');
    expect(source).toContain('<DashboardMonthHitOverlay');
    expect(source).toContain('DASHBOARD_PLOT_FOCUS');
    expect(source).toContain('data-cash-flow-month-hit-layer="true"');
    expect(source).not.toContain('contentStyle=');
    expect(source).toContain('aria-label="Tháng xem chi tiết dòng tiền"');
    expect(source).toContain('onSelect={selectChartPoint}');
    expect(source).toContain('getCashFlowSelectedPoint(chartData, selection.activeKey ?? selectedLabel)');
    expect(source).not.toContain('state?.activeLabel');
    expect(source).toContain('onChange={(event) => { selection.dismiss(); selectChartPoint(event.target.value); }}');
    expect(source).toContain('chartData.map((month) => <option');
    expect(source).toContain('formatCashFlowReadoutValue(selectedPoint.netCashMovement)');
    const plot = source.indexOf('data-dashboard-cash-flow-plot="true"');
    const readout = source.indexOf('data-dashboard-cash-flow-readout="true"');
    expect(readout).toBeGreaterThan(plot);
  });

  it("shows the latest observed month by default and keeps explicitly selected empty months instead of displaying another month", () => {
    const months: CashFlowChartPoint[] = [
      { label: "T1", cashIn: null, cashOut: null, netCashMovement: null },
      { label: "T2", cashIn: 7_000_000, cashOut: 8_000_000, netCashMovement: -1_000_000 },
      { label: "T3", cashIn: 0, cashOut: 0, netCashMovement: 0 },
      { label: "T4", cashIn: 9_000_000, cashOut: 4_000_000, netCashMovement: 5_000_000 },
      { label: "T5", cashIn: null, cashOut: null, netCashMovement: null },
    ];
    expect(getCashFlowSelectedPoint(months, null)).toEqual(months[3]);
    expect(getCashFlowSelectedPoint(months, "T2")).toEqual(months[1]);
    expect(getCashFlowSelectedPoint(months, "T3")).toEqual({ label: "T3", cashIn: null, cashOut: null, netCashMovement: null });
    expect(getCashFlowSelectedPoint(months, "T5")).toEqual(months[4]);
    expect(getCashFlowSelectedPoint(months, "T1")).toEqual(months[0]);
    expect(getCashFlowSelectedPoint(months, "invalid")).toEqual(months[3]);
    expect(getCashFlowSelectedPoint([months[0]], "T1")).toEqual(months[0]);
    expect(getCashFlowSelectedPoint([], "T2")).toBeNull();
    expect(getCashFlowSelectedPoint([months[0], months[2]], null)).toBeNull();
  });
});
