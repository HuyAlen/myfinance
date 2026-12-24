import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * DASH-HERO-POLISH-2
 *
 * Presentation-only contract for the Net Worth executive surface:
 * - tighter HeroMini density while preserving the desktop hierarchy;
 * - clearer Net Worth history hierarchy;
 * - better sparse-history affordance;
 * - default to recorded bounds, retain an optional T1–T12 calendar view;
 * - expose the latest actual value and exact point details on tap;
 * - more polished AreaChart chrome without changing data semantics.
 */
describe("DASH-HERO-POLISH-2 — Net Worth hero and chart polish", () => {
  const dashboard = readFileSync(
    path.resolve(__dirname, "DashboardPage.tsx"),
    "utf8",
  );

  const chart = readFileSync(
    path.resolve(__dirname, "NetWorthTrendChart.tsx"),
    "utf8",
  );

  const monthOverlay = readFileSync(path.resolve(__dirname, "DashboardMonthHitOverlay.tsx"), "utf8");

  function heroMiniSource() {
    const start = dashboard.indexOf("function HeroMini({");
    const end = dashboard.indexOf("\nfunction KpiCard(", start);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    return dashboard.slice(start, end);
  }

  function historySource() {
    const start = dashboard.indexOf(
      'data-dashboard-surface="networth-history"',
    );
    const end = dashboard.indexOf("{/* Operating KPIs */}", start);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    return dashboard.slice(start, end);
  }

  it("adds subtle premium depth to compact HeroMini cards", () => {
    const source = heroMiniSource();

    expect(source).toContain("before:absolute");
    expect(source).toContain("before:via-[var(--hero-mini-accent)]");
    expect(source).toContain(
      "shadow-[inset_0_0_0_1px_var(--hero-mini-border)]",
    );

    // Compact mobile cards retain the icon and readable label/value hierarchy.
    expect(source).toContain("min-h-[64px]");
    expect(source).toContain(" p-2.5 ");
    expect(source).toContain("size-7 shrink-0");
  });

  it("gives Net Worth history an explicit accent, icon and delta surface", () => {
    const source = historySource();

    expect(source).toContain(
      'data-dashboard-surface="networth-history-accent"',
    );
    expect(source).toContain(
      'data-dashboard-surface="networth-history-icon"',
    );
    expect(source).toContain(
      'data-dashboard-surface="networth-history-delta"',
    );
  });

  it("keeps sparse-history guidance compact and below the chart", () => {
    const source = historySource();

    expect(source).toContain(
      "netWorthHistorySummary.snapshotCount < 3",
    );
    expect(source).toContain(
      'data-dashboard-ink="history-sparse-note"',
    );
    const chartIndex = source.indexOf(
      "<NetWorthTrendChart trend={netWorthTrend} />",
    );
    const noteIndex = source.indexOf(
      'data-dashboard-ink="history-sparse-note"',
    );

    expect(chartIndex).toBeGreaterThan(-1);
    expect(noteIndex).toBeGreaterThan(chartIndex);
    expect(source).toContain('className="mt-2 flex items-start gap-1.5');
  });

  it("defaults to the recorded range and offers the entire T1–T12 timeline without changing data", () => {
    expect(chart).toContain("getNetWorthRecordedRange(trendWithDeltas)");
    expect(chart).toContain("useState(false)");
    expect(chart).toContain("const chartData = showFullYear ? trendWithDeltas : recordedTrend");
    expect(chart).toContain("data={chartData}");
    expect(chart).toContain('showFullYear ? "full-year-timeline" : "recorded-range"');
    expect(chart).toContain("{snapshotPoints.length}/12 tháng có bản ghi");
    expect(chart).toContain('aria-pressed={showFullYear}');
    expect(chart).toContain("Cả năm");
  });

  it("uses a dynamic Y domain, responsive plot and explicit null gaps", () => {
    expect(chart).toContain("const yDomain");
    expect(chart).toContain("domain={yDomain}");
    expect(chart).toContain('dataKey="value"');
    expect(chart).toContain("connectNulls={false}");
    expect(chart).toContain('className={"h-40 min-w-0 rounded-lg sm:h-52');
    expect(chart).toContain('height="100%"');
    expect(chart).toContain('orientation="right"');
  });

  it("emphasizes the latest saved value without overlapping value labels", () => {
    expect(chart).not.toContain("LabelList");
    expect(chart).toContain("ReferenceDot");
    expect(historySource()).toContain('data-dashboard-chart="latest-value"');
    expect(historySource()).toContain("netWorthHistorySummary.latestPoint!.value!");
    expect(historySource()).toContain("netWorthHistoryChangeRate !== null");
    expect(chart).toContain("formatNetWorthAxisValue");
  });

  it("uses one compact historical comparison and keeps the latest recorded value distinct from the live hero", () => {
    const history = historySource();
    expect(history).toContain('className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5"');
    expect(history).toContain('data-dashboard-chart="latest-value"');
    expect(history).toContain('text-base font-extrabold leading-tight');
    expect(history).toContain("Bản ghi {netWorthHistorySummary.latestPoint!.label}/{selectedPeriodEndYear}");
    expect(history).toContain('inline-flex min-w-0 max-w-full flex-wrap items-baseline');
    expect(history).toContain("netWorthHistoryChangeRate !== null");
    expect(history).toContain("So với bản ghi trước");
    const heroStart = dashboard.indexOf('data-dashboard-surface="hero-shell"');
    const historyStart = dashboard.indexOf('data-dashboard-surface="networth-history"', heroStart);
    const live = dashboard.slice(heroStart, historyStart);
    expect(live).toContain("formatVND(summary.netWorth)");
    expect(live).toContain("không phụ thuộc kỳ đang xem");
    expect(live).not.toContain("netWorthHistorySummary.changeFromPrevious!");
    expect(live).not.toContain("Tài sản & nợ");
    expect(chart).toContain('data-dashboard-chart-motion="net-worth" className="mt-2 min-w-0"');
  });

  it("uses a subtle theme-aware gradient and colors negative snapshot change red", () => {
    expect(chart).toContain("stopOpacity={0.24}");
    expect(chart).toContain("stopColor={trendColor}");
    expect(chart).toContain("latestPoint.deltaFromPrevious < 0");
    expect(chart).toContain('"#F43F5E"');
    expect(chart).toContain('"var(--finance-primary)"');
    expect(chart).toContain('strokeLinecap="round"');
    expect(chart).toContain('strokeLinejoin="round"');
    expect(monthOverlay).toContain("data-dashboard-month-guide={active.label}");
  });

  it("suppresses native focus rectangles only inside the plot and keeps a themed keyboard indicator", () => {
    const plotStart = chart.indexOf('data-net-worth-chart-focus="true"');
    const plotEnd = chart.indexOf("</ResponsiveContainer>", plotStart);
    const timelineButton = chart.indexOf("aria-pressed={showFullYear}");
    expect(plotStart).toBeGreaterThan(-1);
    expect(plotEnd).toBeGreaterThan(plotStart);
    expect(timelineButton).toBeGreaterThan(plotEnd);
    const plot = chart.slice(plotStart, plotEnd);
    expect(plot).toContain("DASHBOARD_PLOT_FOCUS");
    expect(plot).toContain("ref={rootRef}");
    expect(chart).toContain("data-net-worth-month-hit-layer");
    const shared = readFileSync(path.resolve(__dirname, "DashboardChartTooltip.tsx"), "utf8");
    expect(shared).toContain("[&_:focus]:outline-none");
    expect(shared).toContain("[&:has(:focus-visible)]:outline-2");
    expect(shared).toContain("[&:has(:focus-visible)]:outline-[var(--finance-primary)]");
    expect(plot).toContain("accessibilityLayer");
    expect(plot).not.toContain("accessibilityLayer={false}");
    expect(plot).toContain("<DashboardMonthHitOverlay");
    expect(chart.slice(timelineButton)).toContain("focus-visible:outline-blue-500");
  });

  it("shows month, full value and snapshot delta in the tooltip", () => {
    expect(monthOverlay).toContain("selection.toggle(target.label)");
    expect(chart).toContain("accessibilityLayer");
    expect(monthOverlay).toContain("data-dashboard-month-guide={active.label}");
    expect(monthOverlay).toContain("border-l border-dashed");
    expect(chart).toContain("function NetWorthTrendTooltip");
    expect(chart).toContain("formatVND(point.value)");
    expect(chart).toContain("deltaFromPrevious");
  });
});