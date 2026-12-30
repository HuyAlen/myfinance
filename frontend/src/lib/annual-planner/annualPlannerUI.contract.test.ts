import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Annual Planner route and mobile contract", () => {
  const workspace = readFileSync("src/components/annual-planner/AnnualPlannerWorkspace.tsx", "utf8");
  const header = readFileSync("src/components/layout/Header.tsx", "utf8");
  it("uses the existing app shell, responsive sheet scrolling and accessible tap targets", () => {
    expect(readFileSync("app/annual-planner/page.tsx", "utf8")).toContain("<AppShell>");
    expect(workspace).toContain("overflow-x-auto overscroll-x-contain");
    expect(workspace).toContain("min-h-11");
    expect(workspace).toContain("useSuppressGlobalFabsWhileOpen(true)");
    const tasks = readFileSync("src/components/annual-planner/AnnualPlannerTaskList.tsx", "utf8");
    expect(tasks).toContain("lg:grid-cols-[44px_minmax(0,1fr)_115px_115px_98px]");
    expect(tasks).toContain("lg:grid-cols-[44px_minmax(0,1fr)_132px_108px_88px]");
  });
  it("fills the AppShell content viewport without a desktop width cap", () => {
    expect(workspace).toContain('className="grid w-full min-w-0 gap-3 sm:gap-5" data-annual-planner-workspace="true"');
    expect(workspace).not.toContain("max-w-7xl");
    expect(workspace).not.toContain("w-screen");
  });
  it("provides P1 KPI and deadline tracking without changing the P0 year storage boundary", () => {
    expect(workspace).toContain('data-annual-planner-phase="p4"');
    expect(workspace).toContain('data-deadline-tracker="true"');
    expect(workspace).toContain('aria-label="Lọc deadline"');
    expect(workspace).toContain('aria-label="Lọc sheet"');
    expect(workspace).toContain('aria-label="Tìm công việc"');
    expect(workspace).toContain("metricRef");
    expect(workspace).toContain("saveAnnualPlan(userId, year");
    expect(workspace).toContain("matchingTasks.slice(0, limit)");
  });
  it("renders the year calendar in the overview and connects a selected day to the deadline filter", () => {
    const calendar = readFileSync("src/components/annual-planner/AnnualPlannerCalendar.tsx", "utf8");
    expect(workspace).toContain("<AnnualPlannerCalendar plan={plan} year={year} today={today} onViewDate={focusDate}");
    expect(workspace).toContain("setDate(value)");
    expect(workspace).toContain("month, date, query");
    expect(calendar).toContain('data-annual-calendar="true"');
    expect(calendar).toContain('data-calendar-date');
    expect(calendar).toContain('data-calendar-holiday');
    expect(calendar).toContain('data-calendar-lunar={lunarDateLabel(day.lunar)}');
    expect(calendar).toContain('lunarDayLabel(day.lunar)');
    expect(calendar).toContain('lunarDateLabel(selectedDay.lunar)');
    expect(calendar).toContain('flex-col items-center justify-center');
    expect(calendar).toContain('absolute bottom-0.5 size-1');
    expect(calendar).toContain('wide ? "year" : "month"');
    expect(calendar).toContain('onViewDate(selectedDay.date)');
  });
  it("offers P2 habits alongside the existing sheets, with scoped navigation and guarded check-ins", () => {
    const tracker = readFileSync("src/components/annual-planner/AnnualHabitTracker.tsx", "utf8");
    expect(workspace).toContain("active === HABITS_TAB");
    expect(workspace).toContain("<HabitOverviewPanel");
    expect(workspace).toContain("openHabits(sheet.id)");
    expect(workspace).toContain("toggleHabitDate(habit, year, date, today)");
    expect(tracker).toContain('data-annual-habit-tracker="true"');
    expect(tracker).toContain('data-habit-date={date}');
    expect(tracker).toContain("disabled={saving||!allowed}");
    expect(tracker).toContain("aria-pressed={hit}");
    expect(tracker).toContain("lg:grid-cols-2 2xl:grid-cols-3");
    expect(tracker).toContain('data-habit-toolbar');
    expect(tracker).toContain('data-habit-group={sheet.id}');
    expect(tracker).toContain('aria-expanded={!groupCollapsed}');
    expect(tracker).toContain('data-habit-row="day"');
    expect(tracker).toContain('data-habit-row="calendar"');
    expect(tracker).not.toContain("filtered.slice(0,limit)");
    expect(workspace).toContain("target: HABIT_FREQUENCIES[frequency].defaultTarget");
  });
  it("keeps the compact sheet summary and action list ahead of financial history", () => {
    const summary = workspace.indexOf("data-annual-sheet-summary");
    const actions = workspace.indexOf("data-annual-sheet-tasks");
    const history = workspace.indexOf("<FinancialHistory");
    expect(summary).toBeGreaterThan(0);
    expect(actions).toBeGreaterThan(summary);
    expect(history).toBeGreaterThan(actions);
    expect(workspace).toContain('min-[375px]:grid-cols-2 lg:grid-cols-3');
    expect(workspace).toContain('data-sheet-work-summary');
    expect(workspace).toContain('data-sheet-habit-summary');
    expect(workspace).toContain("habitOverview({ ...plan, habits: sheetHabits }, year, today)");
    expect(workspace).toContain("onLink: () => openMetric(sheet, true)");
    expect(workspace).toContain("onHistory={showHistory}");
    expect(workspace).toContain("onEditDue={task => { setError(null); setDueEditor(task); }}");
    expect(workspace).toContain('id="annual-quick-due"');
    expect(workspace).toContain('min={`${year}-01-01`} max={`${year}-12-31`}');
    expect(workspace).toContain("t.id === dueEditor.id ? { ...t, due } : t");
    expect(workspace).toContain("reorderSheets(record.document, sheetId, slot)");
    expect(workspace).toContain("<AnnualReview plan={plan}");
  });
  it("uses the annual selector, not the unrelated monthly financial control", () => {
    expect(header.match(/pathname !== "\/annual-planner" && <div/g)).toHaveLength(2);
    expect(workspace).toContain('aria-label="Chọn năm kế hoạch"');
    expect(workspace).toContain("FormattedDateInput");
    expect(workspace).toContain("invalid={!dateValid}");
  });
});
