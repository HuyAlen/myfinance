import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AnnualPlannerCalendar, { CalendarDayDialog } from "@/src/components/annual-planner/AnnualPlannerCalendar";
import { buildAnnualCalendar, vietnamHolidays } from "./annualCalendar";
import { defaultAnnualPlan, type PlannerTask } from "./annualPlanner";

describe("Annual Planner lunar date rendering", () => {
  it("shows a second lunar line alongside holiday and task indicators in the mobile month view", () => {
    const plan = defaultAnnualPlan();
    const task: PlannerTask = { id: "t1", sheetId: plan.sheets[0].id, title: "Example task", due: "2027-02-06", status: "todo", priority: "normal", note: "" };
    const html = renderToStaticMarkup(createElement(AnnualPlannerCalendar, {
      plan: { ...plan, tasks: [task], calendarNotes: [{ date: task.due, text: "Lì xì" }] }, year: 2027, today: "2027-02-06", onViewDate: vi.fn(), saving: false, error: null, onSaveNote: vi.fn(async () => true),
    }));
    expect(html).toContain('data-calendar-view="month"');
    expect(html.match(/data-calendar-lunar="/g)).toHaveLength(28);
    expect(html).toContain('data-calendar-date="2027-02-06" data-calendar-holiday="holiday" data-calendar-task-count="1"');
    expect(html).toContain('data-calendar-lunar="1/1/2027 âm lịch"');
    expect(html).toContain('>1/1</span>');
    expect(html).toContain('Âm lịch · N: nhuận');
    expect(html).toContain('aria-current="date"');
    expect(html).toContain("bg-blue-600");
    expect(html).toContain('data-calendar-note="true"');
    expect(html).toContain('data-calendar-note-indicator="true"');
    expect(html).toContain('data-calendar-task-indicator="true"');
    expect(html).toMatch(/<button[^>]*data-calendar-date="2027-02-11"/);
    expect(html).toContain("Ghi chú tháng 2");
    expect(html).toContain("Lì xì");
  });
  it("renders the existing note editor, date details and task actions together", () => {
    const plan = defaultAnnualPlan();
    const task: PlannerTask = { id: "t1", sheetId: "family", title: "Đi chơi", due: "2027-02-06", status: "todo", priority: "normal", note: "" };
    const selectedDay = buildAnnualCalendar(2027, task.due, [task], vietnamHolidays(2027).days, [{ date: task.due, text: "Gặp gia đình" }])[1].cells.find(d => d?.date === task.due)!;
    const html = renderToStaticMarkup(createElement(CalendarDayDialog, { selectedDay, sheets: plan.sheets, saving: false, error: null, onSaveNote: vi.fn(async () => true), onClose: vi.fn(), onViewTasks: vi.fn() }));
    expect(html).toContain("Ghi chú ngày");
    expect(html).toContain("Gặp gia đình</textarea>");
    expect(html).toContain('maxLength="500"');
    expect(html).toContain("Lưu ghi chú");
    expect(html).toContain("Xóa ghi chú");
    expect(html).toContain("Tết Nguyên đán");
    expect(html).toContain("Đi chơi");
    expect(html).toContain("Xem tất cả công việc (1)");
  });
});
