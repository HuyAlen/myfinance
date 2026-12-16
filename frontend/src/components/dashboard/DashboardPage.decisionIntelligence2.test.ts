import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(path.resolve(__dirname, "DashboardPage.tsx"), "utf8");

describe("DASHBOARD-DECISION-INTELLIGENCE-2 Dashboard wiring", () => {
  it("reuses canonical budget spending for Có thể chi an toàn", () => {
    expect(source).toContain("calculateBudgetSpendingCollection({");
    expect(source).toContain("const budgetSpendingSnapshot = useMemo(");
    expect(source).toContain("const budgetRemaining = useMemo(");
    expect(source).toContain("buildSafeToSpend({");
  });

  it("uses one normalized recurring occurrence stream for upcoming, forecast and Có thể chi an toàn", () => {
    expect(source).toContain("const recurringSchedules = useMemo(() => {");
    expect(source).toContain("expandRecurringScheduleOccurrences(");
    expect(source).toContain("const recurringOccurrences = useMemo(");
    expect(source).toContain("buildCashFlowForecast({");
    expect(source).toContain("events: liquidRecurringOccurrences");
    expect(source).toContain("checkpointDays: [7, 30, 90]");
  });

  it("passes the current calendar date into the canonical recurring read model so realized occurrences roll forward before forecast", () => {
    const start = source.indexOf("const recurringMoneySchedules = useMemo(");
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf("const liquidRecurringSelection", start);
    expect(end).toBeGreaterThan(start);
    const block = source.slice(start, end);

    expect(block).toContain("referenceDate: recurringReferenceDate");
    expect(block).toContain(
      "[categories, recurringReferenceDate, commandRecurringLedger, wallets]",
    );
  });

  it("renders the four requested decision surfaces", () => {
    expect(source).toContain('data-dashboard-decision="safe-to-spend"');
    expect(source).toContain('data-dashboard-decision="cash-runway"');
    expect(source).toContain('data-dashboard-decision="data-health"');
    expect(source).toContain('data-dashboard-decision="month-end-closeout"');
  });

  it("keeps Có thể chi an toàn current-month only and does not count expected income as wallet cash", () => {
    expect(source).toContain("selectedMonthKey: dashboardMonthKey");
    expect(source).toContain("spendableCash: summary.liquidBalance");
    expect(source).toContain("budgetedCategoryIds");
  });

  it("still adds no Supabase query; later month-end history is explicit browser UX persistence", () => {
    expect(source.split("getTransactionsInRange(").length - 1).toBe(2);
    expect(source.split("getBudgets(").length - 1).toBe(1);
    expect(source).not.toContain("getRecurringForecast");
    expect(source).not.toContain("getCashFlowForecast");
    expect(source).not.toContain("saveMonthEndCloseout");
    expect(source).toContain("readMonthEndReviewHistory()");
    expect(source).toContain("persistMonthEndReviewHistory(nextHistory)");
    expect(source).not.toContain("getMonthEndReviewHistory(");
  });
});