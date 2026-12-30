import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AnnualPlannerCalendar from "@/src/components/annual-planner/AnnualPlannerCalendar";
import { defaultAnnualPlan, type PlannerTask } from "./annualPlanner";

describe("Annual Planner lunar date rendering", () => {
  it("shows a second lunar line alongside holiday and task indicators in the mobile month view", () => {
    const plan = defaultAnnualPlan();
    const task: PlannerTask = { id: "t1", sheetId: plan.sheets[0].id, title: "Example task", due: "2027-02-06", status: "todo", priority: "normal", note: "" };
    const html = renderToStaticMarkup(createElement(AnnualPlannerCalendar, {
      plan: { ...plan, tasks: [task] }, year: 2027, today: "2027-02-06", onViewDate: vi.fn(),
    }));
    expect(html).toContain('data-calendar-view="month"');
    expect(html.match(/data-calendar-lunar="/g)).toHaveLength(28);
    expect(html).toContain('data-calendar-date="2027-02-06" data-calendar-holiday="holiday" data-calendar-task-count="1"');
    expect(html).toContain('data-calendar-lunar="1/1/2027 âm lịch"');
    expect(html).toContain('>1/1</span>');
    expect(html).toContain('Âm lịch · N: nhuận');
    expect(html).toContain('aria-current="date"');
    expect(html).toContain("bg-blue-600");
  });
});
