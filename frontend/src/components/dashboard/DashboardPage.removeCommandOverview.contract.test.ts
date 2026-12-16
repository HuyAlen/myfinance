import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(path.resolve(__dirname, "DashboardPage.tsx"), "utf8");
describe("Dashboard — remove standalone Financial Command Overview", () => {
  it("does not mount the removed overview or run its unused snapshot and score computations", () => {
    for (const token of ["FinancialCommandOverview", "computeHealthScoreV2", "commandActualTransactions", "buildCommandHistoryCoverage", "buildCommandSnapshot"]) {
      expect(source).not.toContain(token);
    }
  });
  it("keeps the existing Hero, KPI, action, decision and closeout surfaces", () => {
    for (const marker of ['data-dashboard-surface="hero-shell"', '{/* Operating KPIs */}', 'data-dashboard-action-center="true"', 'data-dashboard-decision="safe-to-spend"', 'data-dashboard-decision="cash-runway"', 'data-dashboard-decision="data-health"', 'data-dashboard-decision="month-end-closeout"']) {
      expect(source).toContain(marker);
    }
  });
  it("retains fresh-data and recurring-schedule gates without the removed overview", () => {
    expect(source).toContain('resolveCommandForecast({');
    expect(source).toContain("validation: commandValidation");
    expect(source).toContain("validScheduleCount: liquidRecurringSelection.validScheduleCount");
    expect(source).toContain("excludedScheduleCount: forecastExcludedRecurringCount");
    expect(source).toContain("!commandForecast.available ? (");
    expect(source).toContain('commandValidation !== "verified" || forecastExcludedRecurringCount > 0');
    expect(source).toContain('financeActionCenterReady && commandValidation==="verified"');
    expect(source).toContain('commandValidation === "unverified" ? (');
    expect(source).toContain("onClick={retryDashboardLoad}");
  });
});
