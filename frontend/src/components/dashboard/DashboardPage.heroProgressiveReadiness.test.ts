import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * PERF-4B — Dashboard Critical Path Reduction.
 *
 * Source-inspection, not component mounting — no React Testing Library in
 * this project (see AGENTS.md), matching the existing pattern in
 * DashboardPage.actionCenterReadiness.test.ts.
 *
 * The PERF-4 audit found the Net Worth Hero treated its headline, 4 asset-
 * category buckets, period comparison, and trend chart as one all-or-
 * nothing unit gated by `heroReady` (isDashboardReady && cashFlowReady) —
 * even though the headline/buckets are computed purely from the Net Worth
 * asset/liability bundle (`calculateNetWorth` takes no transactions/
 * categories argument) and never needed cashFlowReady at all. These tests
 * lock in the fixed, per-field gating so a future change cannot silently
 * re-couple the headline/buckets to an unrelated dataset, or let the
 * comparison/chart render before canonical Net Worth history has loaded.
 * NETWORTH-HISTORY-1 intentionally decouples that chart from transaction and
 * saving-transaction readiness because those ledgers no longer reconstruct it.
 */
describe("Hero headline + asset buckets use isDashboardReady alone (PERF-4B)", () => {
  const source = readFileSync(
    path.resolve(__dirname, "DashboardPage.tsx"),
    "utf8",
  );

  it("no longer imports a composite Net Worth trend gate from dashboardReadiness", () => {
    const importStart = source.indexOf("beginPeriodGeneration,");
    expect(importStart).toBeGreaterThan(-1);
    const importEnd = source.indexOf(
      '} from "@/src/lib/dashboard/dashboardReadiness";',
      importStart,
    );
    expect(importEnd).toBeGreaterThan(importStart);
    const importSource = source.slice(importStart, importEnd);

    expect(importSource).not.toContain("isNetWorthTrendReady");
    expect(importSource).not.toContain("isHeroReady");
  });

  it("the headline value is gated on isDashboardReady, not a shared heroReady flag", () => {
    const start = source.indexOf(
      "DASH-MOBILE-POLISH-2.1: True Soft Blue hierarchy.",
    );
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf(
      "Mobile uses a flatter financial breakdown",
      start,
    );
    expect(end).toBeGreaterThan(start);
    const headlineRegion = source.slice(start, end);

    expect(headlineRegion).toContain("{isDashboardReady ? (");
    expect(headlineRegion).not.toContain("heroReady");

    const readyIdx = headlineRegion.indexOf("{isDashboardReady ? (");
    const headlineTextIdx = headlineRegion.indexOf(
      "{formatVND(summary.netWorth)}",
    );
    expect(headlineTextIdx).toBeGreaterThan(readyIdx);
  });

  it("keeps the current hero independent and displays the historical change only in its own panel", () => {
    const start = source.indexOf("DASH-MOBILE-POLISH-2.1: True Soft Blue hierarchy.");
    const end = source.indexOf("Mobile uses a flatter financial breakdown", start);
    const headlineRegion = source.slice(start, end);
    const historyStart = source.indexOf('data-dashboard-surface="networth-history"', end);
    const historyEnd = source.indexOf("{/* Operating KPIs */}", historyStart);
    expect(historyStart).toBeGreaterThan(end);
    expect(historyEnd).toBeGreaterThan(historyStart);
    const historyRegion = source.slice(historyStart, historyEnd);
    expect(headlineRegion).toContain("formatVND(summary.netWorth)");
    expect(headlineRegion).not.toContain("netWorthHistorySummary.changeFromPrevious!");
    expect(headlineRegion).not.toContain("netCashMovement");
    expect(historyRegion).toContain("netWorthTrendReady && hasNetWorthHistoryComparison");
    expect(historyRegion).toContain("netWorthHistorySummary.changeFromPrevious!");
    expect(historyRegion).toContain("So với bản ghi trước");
    expect(historyRegion).not.toContain("netCashMovement");
  });

  it("all 4 HeroMinis (asset-category buckets) use isLoading={!isDashboardReady} — zero remaining isLoading={!heroReady}", () => {
    const occurrencesNew =
      source.split("isLoading={!isDashboardReady}").length - 1;
    const occurrencesOld = source.split("isLoading={!heroReady}").length - 1;
    expect(occurrencesNew).toBe(4);
    expect(occurrencesOld).toBe(0);
  });
});

describe("Net Worth comparison + chart use canonical history readiness (NETWORTH-HISTORY-1)", () => {
  const source = readFileSync(
    path.resolve(__dirname, "DashboardPage.tsx"),
    "utf8",
  );

  it("netWorthTrendReady depends only on netWorthHistoryReady", () => {
    expect(source).toContain(
      "const netWorthTrendReady = netWorthHistoryReady;",
    );
    const declarationStart = source.indexOf(
      "const netWorthTrendReady = netWorthHistoryReady;",
    );
    const declarationWindow = source.slice(declarationStart, declarationStart + 220);
    expect(declarationWindow).not.toContain("cashFlowReady");
    expect(declarationWindow).not.toContain("savingInvestmentReady");
  });

  it("keeps sparse-history comparison and chart behind canonical history readiness", () => {
    const headingIndex = source.indexOf("Biến động tài sản ròng");
    expect(headingIndex).toBeGreaterThan(-1);
    const panelStart = source.lastIndexOf('<div className="', headingIndex);
    expect(panelStart).toBeGreaterThan(-1);
    const panelEnd = source.indexOf("</section>", headingIndex);
    expect(panelEnd).toBeGreaterThan(headingIndex);
    const panelSource = source.slice(panelStart, panelEnd);

    expect(panelSource).toContain("!netWorthTrendReady ? (");
    expect(panelSource).toContain(
      "netWorthTrendReady && hasNetWorthHistoryComparison",
    );
    expect(panelSource).toContain(
      "netWorthHistorySummary.snapshotCount === 1",
    );
    expect(panelSource).toContain("<NetWorthTrendChart trend={netWorthTrend} />");
  });

  it("chart rendering is not reachable via the removed heroReady flag anywhere in the file", () => {
    expect(source).not.toContain("{heroReady ? (");
  });
});

describe("Chart JS chunk preload overlaps finance-data loading while canonical history stays concurrent (PERF-4B / NETWORTH-HISTORY-1)", () => {
  const source = readFileSync(
    path.resolve(__dirname, "DashboardPage.tsx"),
    "utf8",
  );

  it("both charts are preloaded via a fire-and-forget, empty-deps effect ahead of the mount data-fetch effect", () => {
    const preloadStart = source.indexOf(
      'void import("./NetWorthTrendChart");',
    );
    expect(preloadStart).toBeGreaterThan(-1);
    const preloadEffectStart = source.lastIndexOf("useEffect(", preloadStart);
    const preloadEffectEnd = source.indexOf("}, []);", preloadStart);
    const preloadEffectSource = source.slice(
      preloadEffectStart,
      preloadEffectEnd,
    );
    expect(preloadEffectSource).toContain('void import("./CashFlowChart");');

    // Runs ahead of the mount effect that fires reloadData("initial") — the
    // preload must not sit downstream of/after data-fetch has started.
    const mountReloadIdx = source.indexOf('runReloadRef.current("initial")');
    expect(mountReloadIdx).toBeGreaterThan(preloadStart);
  });

  it("the preload uses the exact same import specifiers as the existing dynamic() calls — same chunk, not a second instance", () => {
    const netWorthChartImportOccurrences =
      source.split('import("./NetWorthTrendChart")').length - 1;
    const cashFlowChartImportOccurrences =
      source.split('import("./CashFlowChart")').length - 1;
    // One inside dynamic(), one inside the new preload effect.
    expect(netWorthChartImportOccurrences).toBe(2);
    expect(cashFlowChartImportOccurrences).toBe(2);
  });

  it("adds only the required year-scoped Net Worth history reader; existing data-call counts remain stable", () => {
    const baselineCounts: Record<string, number> = {
      "getWallets(": 1,
      "getTransactionsInRange(": 2,
      "getInvestments(": 1,
      "getDebts(": 1,
      "getForexAccounts(": 1,
      "getForexCashTransactions(": 1,
      "getCategories(": 1,
      "getGoals(": 1,
      "getBudgets(": 1,
    };
    for (const [fn, expectedCount] of Object.entries(baselineCounts)) {
      const occurrences = source.split(fn).length - 1;
      expect(occurrences).toBe(expectedCount);
    }

    // One full-reload call + one period-reload call; the import itself is not
    // counted because this source-contract intentionally matches call syntax.
    expect(source.split("getNetWorthSnapshotsInRange(").length - 1).toBe(2);
  });

  it("the preload effect sets no state and awaits nothing — a pure fire-and-forget side effect", () => {
    const preloadStart = source.indexOf(
      'void import("./NetWorthTrendChart");',
    );
    const preloadEffectStart = source.lastIndexOf("useEffect(", preloadStart);
    const preloadEffectEnd = source.indexOf("}, []);", preloadStart);
    const preloadEffectSource = source.slice(
      preloadEffectStart,
      preloadEffectEnd,
    );
    expect(preloadEffectSource).not.toContain("setState");
    expect(preloadEffectSource).not.toContain("await ");
    expect(preloadEffectSource).not.toContain("set");
  });
});

describe("Action Center removal / Financial Structure regression guard", () => {
  const source = readFileSync(
    path.resolve(__dirname, "DashboardPage.tsx"),
    "utf8",
  );

  it("Action Center remains intentionally removed from Dashboard", () => {
    expect(source).not.toContain(
      "const actionCenterReady = isActionCenterReady(",
    );
    expect(source).not.toContain("{/* Action center */}");
    expect(source).not.toContain("Ưu tiên tài chính");
    expect(source).not.toContain("<ActionCard");
  });

  it("financialStructureReady stays independent of Action Center and also waits for the current asset snapshot", () => {
    expect(source).toContain(
      "const financialStructureReady =",
    );
    expect(source).toContain(
      "cashFlowReady && savingInvestmentReady && isDashboardReady;",
    );
    expect(source).not.toContain(
      "const actionCenterReady = isActionCenterReady(",
    );
  });
});
