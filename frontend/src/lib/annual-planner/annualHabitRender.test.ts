import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AnnualHabitTracker, { HabitOverviewPanel } from "@/src/components/annual-planner/AnnualHabitTracker";
import { defaultAnnualPlan, type AnnualPlan, type PlannerHabit } from "./annualPlanner";

const habit: PlannerHabit = {
  id: "read", sheetId: "family", title: "Đọc sách", frequency: "daily", target: 1,
  startDate: "2027-01-01", endDate: "", doneDates: ["2027-06-15"],
};
const plan: AnnualPlan = { ...defaultAnnualPlan(), habits: [habit] };
const props = {
  plan, year: 2027, today: "2027-06-15", saving: false, initialSheet: "",
  onCreate: vi.fn(), onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(),
};
describe("habit tracker rendered markup", () => {
  it("renders day/week/month controls, current date, saved progress and undo control", () => {
    const html = renderToStaticMarkup(createElement(AnnualHabitTracker, props));
    expect(html).toContain('data-habit-view="day"');
    expect(html).toContain('data-habit-card="read"');
    expect(html).toContain('aria-pressed="true" aria-label="Bỏ check-in Đọc sách ngày');
    expect(html).toContain('data-habit-cycle-progress="true">1/1');
    expect(html).toContain(">Tuần</button>");
    expect(html).toContain(">Tháng</button>");
    expect(html).toContain("Đã check-in");
  });
  it("renders future year as non-checkable even when a habit is scheduled", () => {
    const html = renderToStaticMarkup(createElement(AnnualHabitTracker, { ...props, today: "2026-12-30" }));
    expect(html).toContain("Ngày đang xem ở tương lai");
    expect(html).toMatch(/data-habit-date="2027-01-01"[^>]*disabled=""/);
    expect(html).toContain("Chưa đến ngày");
  });
  it("renders the scoped goal empty state, while overview independently reports habits", () => {
    const html = renderToStaticMarkup(createElement(AnnualHabitTracker, { ...props, initialSheet: "health" }));
    expect(html).toContain("Mục tiêu này chưa có thói quen");
    expect(html).not.toContain('data-habit-card="read"');
    const overview = renderToStaticMarkup(createElement(HabitOverviewPanel, { plan, year: 2027, today: props.today, onOpen: vi.fn() }));
    expect(overview).toContain("1 check-in hôm nay");
    expect(overview).toContain("1/1 đạt chu kỳ");
  });
});
