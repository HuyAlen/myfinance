import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TaskList from "@/src/components/annual-planner/AnnualPlannerTaskList";
import { defaultAnnualPlan, type PlannerTask } from "./annualPlanner";

const task: PlannerTask = { id: "health1", sheetId: "health", title: "Vận động", due: "", priority: "normal", note: "", status: "todo" };
const props = {
  tasks: [task], sheets: defaultAnnualPlan().sheets, today: "2027-02-15", saving: false,
  onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(),
};
describe("Annual Planner compact task list", () => {
  it("hides redundant sheet names only in sheet context and offers a quick due editor", () => {
    const compact = renderToStaticMarkup(createElement(TaskList, { ...props, compact: true, onEditDue: vi.fn() }));
    expect(compact).toContain('data-task-list="compact"');
    expect(compact).toContain('aria-label="Đặt hạn: Vận động"');
    expect(compact).toContain("Chưa đặt hạn");
    expect(compact).toContain('aria-label="Hoàn thành: Vận động"');
    expect(compact).toContain('aria-label="Sửa Vận động"');
    expect(compact).toContain('aria-label="Xóa Vận động"');
    expect(compact).not.toContain("Sức khỏe");
    const overview = renderToStaticMarkup(createElement(TaskList, props));
    expect(overview).toContain('data-task-list="overview"');
    expect(overview).toContain("Sức khỏe");
    expect(overview).not.toContain('aria-label="Đặt hạn:');
  });
  it("preserves overdue status, priority, notes and disables quick due while saving", () => {
    const overdue: PlannerTask = { ...task, due: "2027-02-12", priority: "high", status: "doing", note: "Ghi chú cần giữ" };
    const html = renderToStaticMarkup(createElement(TaskList, { ...props, tasks: [overdue], compact: true, onEditDue: vi.fn(), saving: true }));
    expect(html).toContain("12/02/2027");
    expect(html).toContain("Quá hạn 3 ngày");
    expect(html).toContain("Ưu tiên cao");
    expect(html).toContain("Đang làm");
    expect(html).toContain("Ghi chú cần giữ");
    expect(html).toMatch(/aria-label="Đặt hạn: Vận động"[^>]*disabled=""/);
  });
  it("does not mark completed tasks overdue and renders the empty state", () => {
    const html = renderToStaticMarkup(createElement(TaskList, { ...props, tasks: [{ ...task, due: "2027-02-12", status: "done" }], compact: true, onEditDue: vi.fn() }));
    expect(html).not.toContain("Quá hạn");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Hoàn thành");
    expect(renderToStaticMarkup(createElement(TaskList, { ...props, tasks: [], compact: true }))).toContain("Chưa có công việc trong danh sách.");
  });
});
