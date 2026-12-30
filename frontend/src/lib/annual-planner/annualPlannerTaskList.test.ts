import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import TaskList, { GroupedTaskList } from "@/src/components/annual-planner/AnnualPlannerTaskList";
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
    expect(overview).toContain('data-task-sheet="health"');
    expect(overview).toContain("bg-emerald-50 text-emerald-800");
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


describe("Annual Planner grouped deadline list", () => {
  it("groups already sorted tasks by the current sheet order, with color, counts and overdue status", () => {
    const family: PlannerTask = { ...task, id: "family-task", sheetId: "family", title: "Gia đình việc 1", due: "2027-02-14" };
    const healthLater: PlannerTask = { ...task, id: "health-later", due: "2027-03-01" };
    const healthEarlier: PlannerTask = { ...task, id: "health-earlier", due: "2027-02-10", priority: "high" };
    const trade: PlannerTask = { ...task, id: "trade-task", sheetId: "trading", title: "Trading việc 1" };
    const sheets = props.sheets;
    const reordered = [sheets[4], sheets[1], sheets[0], ...sheets.slice(2,4), sheets[5]];
    const html = renderToStaticMarkup(createElement(GroupedTaskList, { ...props, sheets: reordered,
      tasks: [healthEarlier, family, healthLater, trade] }));
    expect(html).toContain('data-task-list="grouped"');
    expect(html.match(/data-task-group="/g)).toHaveLength(3);
    expect(html.indexOf('data-task-group="trading"')).toBeLessThan(html.indexOf('data-task-group="health"'));
    expect(html.indexOf('data-task-group="health"')).toBeLessThan(html.indexOf('data-task-group="family"'));
    expect(html.indexOf('data-task-row="health-earlier"')).toBeLessThan(html.indexOf('data-task-row="health-later"'));
    expect(html).toContain('aria-label="Thu gọn nhóm Sức khỏe, 2 công việc"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('border-l-emerald-500!');
    expect(html).toContain('border-l-pink-500!');
    expect(html).toContain('border-l-amber-500!');
    expect(html).toContain("1 quá hạn");
    expect(html).toContain("Ưu tiên cao");
    expect(html).not.toContain('data-task-group="english"');
  });
  it("paginates inside each group, never hides subsequent group headings and keeps counts for all matches", () => {
    const tasks = [
      ...Array.from({length: 12}, (_, i): PlannerTask => ({ ...task, sheetId: "family", id: `f-${i}`, title: `Gia đình ${i}` })),
      { ...task, id: "health-last" },
      { ...task, sheetId: "trading", id: "trade-last" },
    ];
    const html = renderToStaticMarkup(createElement(GroupedTaskList, { ...props, tasks }));
    expect(html).toContain('aria-label="Thu gọn nhóm Gia đình, 12 công việc"');
    expect(html).toContain('aria-label="Xem thêm 4 công việc nhóm Gia đình"');
    expect(html.match(/data-task-row="/g)).toHaveLength(10);
    expect(html).toContain('data-task-row="health-last"');
    expect(html).toContain('data-task-row="trade-last"');
    expect(html).not.toContain('data-task-row="f-8"');
  });
  it("keeps unknown sheet tasks visible defensively and preserves the empty state", () => {
    const html = renderToStaticMarkup(createElement(GroupedTaskList, { ...props, tasks: [{ ...task, sheetId: "missing" }] }));
    expect(html).toContain('data-task-group="unknown"');
    expect(html).toContain("Chưa phân mục");
    expect(html).toContain('data-task-row="health1"');
    expect(renderToStaticMarkup(createElement(GroupedTaskList, { ...props, tasks: [] }))).toContain("Chưa có công việc trong danh sách.");
  });
});
