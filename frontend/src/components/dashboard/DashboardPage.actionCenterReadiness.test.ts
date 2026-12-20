import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(__dirname, "DashboardPage.tsx"),
  "utf8",
).replace(/\r\n/g, "\n");

const normalized = source.replace(/\s+/g, " ");

describe("FINANCE-ACTION-CENTER-1 Dashboard canonical wiring", () => {
  it("builds work-to-do from the canonical notification/action layers instead of reviving the old Dashboard heuristic generators", () => {
    expect(source).toContain('from "@/src/lib/notifications/financeNotifications"');
    expect(source).toContain('from "@/src/lib/notifications/actionableFinanceAlerts"');
    expect(source).toContain('from "@/src/lib/dashboard/financeActionCenter"');
    expect(source).toContain("buildFinanceNotifications({");
    expect(source).toContain("buildActionableFinanceAlerts({");
    expect(source).toContain("buildFinanceActionCenter(actionCenterAlerts, 3)");

    expect(source).not.toContain("generateDashboardActions");
    expect(source).not.toContain("selectDashboardPriorityActions");
    expect(source).not.toContain("DashboardActionCandidate");
    expect(source).not.toContain("priorityActions");
  });

  it("is a real-today command center even when the Dashboard picker is showing another period", () => {
    expect(source).toContain("const actionCenterMonthKey = getCurrentLocalMonthKey();");
    expect(normalized).toContain(
      "transactions.filter((transaction) => transaction.date.startsWith(actionCenterMonthKey), )",
    );
    expect(source).toContain("currentMonth: actionCenterMonthKey");
  });

  it("reuses the canonical review acknowledgement semantics and recurring-due detector", () => {
    expect(source).toContain("rawActionCenterReviewInbox");
    expect(source).toContain("applyTransactionReviewAcknowledgements(");
    expect(source).toContain("buildRecurringDueActions({");
    expect(source).toContain("summarizeRecurringDueActions(");
    expect(source).toContain("recurringDueSummary:");
  });

  it("gates validated-looking Action Center content until snapshot, cash-flow and budgets are all ready", () => {
    expect(normalized).toContain(
      "const financeActionCenterReady = isDashboardReady && cashFlowReady && budgetsLoaded;",
    );
    const start = source.indexOf('data-dashboard-action-center="true"');
    const end = source.indexOf('data-dashboard-view-switch="true"', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const section = source.slice(start, end);
    // Both the count and the empty/priority-card branches need a fresh
    // command validation, in addition to the legacy readiness conditions.
    expect(section).toContain('financeActionCenterReady && commandValidation==="verified" ? (');
    expect(section).toContain('!financeActionCenterReady || commandValidation !== "verified" ? (');
    expect(section.indexOf('!financeActionCenterReady || commandValidation !== "verified" ? ('))
      .toBeLessThan(section.indexOf("financeActionCenter.items.length === 0 ? ("));
    expect(section.indexOf('!financeActionCenterReady || commandValidation !== "verified" ? ('))
      .toBeLessThan(section.indexOf("financeActionCenter.items.map((item) => {"));
    expect(normalized).toContain('commandFullValidation.status === "verified" && commandFullValidation.asOf === recurringReferenceDate');
    expect(normalized).toContain('commandPeriodValidation.status === "verified" && commandPeriodValidation.key === commandPeriodKey');
    expect(normalized).toContain('financeActionCenterReady && savingInvestmentReady && goalsReady && forexReady && emergencyFundReady');
    expect(normalized).toContain('commandAllocationValidated && commandGoalsValidated && commandBudgetValidated && legacyResult.ok');
  });

  it("adds zero finance queries — it reuses the Dashboard snapshot already loaded in memory", () => {
    for (const fn of [
      "getWallets(",
      "getDebts(",
      "getInvestments(",
      "getGoals(",
      "getBudgets(",
      "getCategories(",
    ]) {
      expect(source.split(fn).length - 1).toBe(1);
    }
    expect(source).not.toContain("getActionCenter");
    expect(source).not.toContain("getFinanceActions");
  });

  it("renders a pinned three-item next-action surface after KPIs and before customizable supporting sections", () => {
    const kpiIndex = source.indexOf("{/* Operating KPIs */}");
    const actionIndex = source.indexOf('data-dashboard-action-center="true"');
    const toolbarIndex = source.indexOf('data-dashboard-customization-toolbar="true"');

    expect(kpiIndex).toBeGreaterThan(-1);
    expect(actionIndex).toBeGreaterThan(kpiIndex);
    expect(toolbarIndex).toBeGreaterThan(actionIndex);
    expect(source).toContain("Việc cần làm");
    expect(source).toContain("Hôm nay · Tối đa 3 việc ưu tiên");
    expect(source).toContain("financeActionCenter.items.map((item) => {");
  });

  it("each card has one semantic next action and exposes priority/kind for QA", () => {
    expect(source).toContain("onClick={() => router.push(item.href)}");
    expect(source).toContain("data-dashboard-action-kind={item.kind}");
    expect(source).toContain("data-dashboard-action-priority={item.priority}");
    expect(source).toContain("{item.actionLabel}");
    expect(source).toContain("getActionableAlertPriorityLabel(item.priority)");
  });

  it("does not fabricate goal pace advice until the Goal model has a deadline/pace contract", () => {
    const start = source.indexOf("buildFinanceNotifications({", source.indexOf("actionCenterBaseNotifications"));
    const end = source.indexOf("}),", start);
    const region = source.slice(start, end);
    expect(region).toContain("goals: []");
  });

  it("uses compact alert rows without fixed-height cards and retains every action label", () => {
    const start = source.indexOf('data-dashboard-action-center="true"');
    const end = source.indexOf('data-dashboard-view-switch="true"', start);
    const section = source.slice(start, end);

    expect(section).toContain("grid-cols-[32px_minmax(0,1fr)]");
    expect(section).toContain("min-h-11");
    expect(section).toContain("mt-3 grid gap-2 xl:grid-cols-3");
    expect(section).toContain("text-base font-extrabold leading-5");
    expect(section).toContain("flex flex-wrap items-center justify-between gap-x-2 gap-y-1");
    expect(section).not.toContain("min-h-32");
    expect(section).not.toContain("h-32");
    expect(section).not.toContain("line-clamp-2");
    expect(section).toContain("{item.title}");
    expect(section).toContain("{item.body}");
    expect(section).toContain("{item.actionLabel}");
    expect(section).toContain("getActionableAlertPriorityLabel(item.priority)");
    expect(section).toContain("router.push(item.href)");
    expect(section).toContain("+{financeActionCenter.hiddenCount} việc khác trong thông báo.");
  });
});