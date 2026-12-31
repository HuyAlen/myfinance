import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AnnualPlannerCalendar, { CalendarDayDialog, CalendarEventsContext } from "@/src/components/annual-planner/AnnualPlannerCalendar";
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
  it("highlights noted days without overriding holiday, compensatory, today or task states", () => {
    const plan = defaultAnnualPlan();
    const tasks: PlannerTask[] = [
      { id: "pending", sheetId: "family", title: "Task", due: "2027-02-06", status: "todo", priority: "normal", note: "" },
      { id: "complete", sheetId: "family", title: "Done", due: "2027-02-11", status: "done", priority: "normal", note: "" },
    ];
    const calendarNotes = ["06", "10", "11", "13"].map(day => ({ date: `2027-02-${day}`, text: "Note" }));
    const html = renderToStaticMarkup(createElement(AnnualPlannerCalendar, {
      plan: { ...plan, tasks, calendarNotes }, year: 2027, today: "2027-02-06", onViewDate: vi.fn(), saving: false, error: null, onSaveNote: vi.fn(async () => true),
    }));
    const cell = (day: string) => html.match(new RegExp(`<button[^>]*data-calendar-date="2027-02-${day}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";
    const open = (day: string) => cell(day).split(">")[0];
    for (const day of ["06", "10", "11", "13"]) {
      expect(open(day)).toContain("border-violet-500");
      expect(open(day)).toContain("Có ghi chú");
      expect(cell(day)).toContain('data-calendar-note-indicator="true"');
      expect(cell(day)).toContain('data-calendar-indicators="true"');
      expect(cell(day)).toContain('data-calendar-lunar=');
    }
    expect(open("06")).toContain("bg-rose-100");
    expect(open("06")).toContain("ring-blue-600");
    expect(open("06")).not.toContain("bg-violet-100");
    expect(open("10")).toContain("bg-amber-100");
    expect(open("10")).not.toContain("bg-violet-100");
    expect(open("11")).toContain("bg-violet-100");
    expect(open("13")).toContain("text-violet-800");
    expect(open("12")).toContain("border-transparent");
    expect(open("12")).not.toContain("bg-violet-100");
    expect(cell("12")).not.toContain("data-calendar-note-indicator");
    expect(cell("06")).toContain('data-calendar-task-indicator="true" class="size-1.5 rounded-full bg-blue-600"');
    expect(cell("11")).toContain('data-calendar-task-indicator="true" class="size-1.5 rounded-full bg-emerald-600"');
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
  it("keeps the mobile month compact, with an accessible expandable legend and readable note previews", () => {
    const plan = defaultAnnualPlan();
    const html = renderToStaticMarkup(createElement(AnnualPlannerCalendar, {
      plan: { ...plan, calendarNotes: [{ date: "2027-01-15", text: "Ghi chú dài cần hiển thị tối đa hai dòng để dễ đọc" }] }, year: 2027, today: "2026-12-30", onViewDate: vi.fn(), saving: false, error: null, onSaveNote: vi.fn(async () => true),
    }));
    const tag = (query: RegExp) => html.match(query)?.[0] ?? "";
    const toggle = tag(/<button[^>]*data-calendar-legend-toggle="true"[^>]*>/);
    const legend = tag(/<div[^>]*data-calendar-legend="true"[^>]*>/);
    expect(toggle).toContain('aria-expanded="false"');
    expect(toggle).toContain("Hiện chú thích lịch");
    expect(toggle).toContain("min-h-11");
    expect(toggle).toContain("sm:hidden");
    const legendId = toggle.match(/aria-controls="([^"]+)"/)?.[1];
    expect(legendId).toBeTruthy();
    expect(legend).toContain(`id="${legendId}"`);
    expect(legend).toContain("hidden");
    expect(legend).toContain("sm:flex");
    expect(html).toContain("Âm lịch · N: nhuận");
    expect(html).toContain('data-calendar-month-layout="focused"');
    expect(html).toContain("sm:rounded-xl sm:border");
    expect(html).toContain("line-clamp-2 break-words");
    expect(html).toContain("Ghi chú dài cần hiển thị");
    expect(tag(/<button[^>]*data-calendar-date="2027-01-15"[^>]*>/)).toContain("text-[13px]!");
    expect(tag(/<button[^>]*data-calendar-date="2027-01-15"[^>]*>/)).toContain("min-h-11");
    expect(tag(/<select[^>]*aria-label="Chọn tháng lịch"[^>]*>/)).toContain("text-base!");
    expect(html).not.toContain('title="Hôm nay"');
  });
});

describe("Annual Planner family appointments", () => {
  const plan = defaultAnnualPlan();
  const events = [{ id: "vaccineV1", date: "2027-02-10", label: "Matcha · Tiêm Vắc xin A", href: "/family-care?tab=vaccines", done: false }];
  const render = (node: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(CalendarEventsContext.Provider, { value: events }, node));
  it("marks the day and lists the appointment with a link, without adding a plan task", () => {
    const html = render(createElement(AnnualPlannerCalendar, { plan, year: 2027, today: "2027-02-06", onViewDate: vi.fn(), saving: false, error: null, onSaveNote: vi.fn(async () => true) }));
    expect(html.match(/data-calendar-family-indicator/g)).toHaveLength(1);
    expect(html).toContain("1 lịch của con");
    expect(html).not.toContain("data-calendar-task-count");
  });
  it("shows nothing extra when there are no family records", () => {
    const html = renderToStaticMarkup(createElement(AnnualPlannerCalendar, { plan, year: 2027, today: "2027-02-06", onViewDate: vi.fn(), saving: false, error: null, onSaveNote: vi.fn(async () => true) }));
    expect(html).not.toContain("Lịch của con");
  });
});
