import { describe, expect, it } from "vitest";
import { canImportOverview, defaultAnnualPlan, deleteSheet, importOverviewCsv, moveSheet, parseCsvRows, plannedCount, sortTasks, summarizeTasks, validateAnnualPlan, type PlannerTask } from "./annualPlanner";

const task = (id: string, due: string, status: PlannerTask["status"] = "todo"): PlannerTask => ({
  id, title: "Test task", sheetId: "family", due, status, priority: "normal", note: "",
});
describe("annual planner P0", () => {
  it("starts with six empty generic sheets; no personal data", () => {
    const plan = defaultAnnualPlan();
    expect(validateAnnualPlan(plan, 2027)).toEqual(plan);
    expect(plan.sheets).toHaveLength(6);
    expect(plan.tasks).toEqual([]);
    expect(plannedCount(plan)).toBe(0);
  });
  it("allows import into an empty workbook, not into existing data", () => {
    const plan = defaultAnnualPlan();
    expect(canImportOverview(plan)).toBe(true);
    plan.sheets[0].goal = "A goal";
    expect(canImportOverview(plan)).toBe(false);
    plan.sheets[0].goal = "";
    plan.tasks = [task("one", "")];
    expect(canImportOverview(plan)).toBe(false);
  });
  it("computes progress from actual tasks, keeping planned totals separate", () => {
    const plan = defaultAnnualPlan();
    plan.sheets[0].plannedTasks = 9;
    plan.tasks = [task("one", "2027-01-02", "done"), task("two", "2027-01-01")];
    expect(summarizeTasks(plan.tasks)).toEqual({ total: 2, done: 1, percent: 50 });
    expect(plannedCount(plan)).toBe(9);
    expect(sortTasks(plan.tasks).map(t => t.id)).toEqual(["two", "one"]);
  });
  it("rejects orphan tasks, wrong-year and invalid dates, duplicate names or IDs", () => {
    const plan = defaultAnnualPlan();
    expect(() => validateAnnualPlan({ ...plan, tasks: [{ ...task("a", ""), sheetId: "missing" }] }, 2027)).toThrow();
    for (const date of ["2026-12-31", "2027-02-29", "2027-02-30"]) {
      expect(() => validateAnnualPlan({ ...plan, tasks: [task("a", date)] }, 2027)).toThrow();
    }
    expect(() => validateAnnualPlan({ ...plan, sheets: [...plan.sheets, { ...plan.sheets[0], id: "new" }] }, 2027)).toThrow();
    expect(() => validateAnnualPlan({ ...plan, tasks: [task("a", ""), task("a", "")] }, 2027)).toThrow();
    expect(() => validateAnnualPlan(plan, 2027.5)).toThrow();
  });
  it("reorders and deletes sheet with its own tasks only", () => {
    const plan = defaultAnnualPlan();
    plan.tasks = [task("one", ""), { ...task("two", ""), sheetId: "health" }];
    const moved = moveSheet(plan, "family", 1);
    expect(moved.sheets[0].id).toBe("health");
    expect(plan.sheets[0].id).toBe("family");
    const removed = deleteSheet(moved, "family");
    expect(removed.tasks.map(t => t.id)).toEqual(["two"]);
    expect(validateAnnualPlan(removed, 2027)).toEqual(removed);
  });
  it("parses quoted CSV, BOM, CRLF, escaped quotes and decimal commas", () => {
    expect(parseCsvRows('\uFEFF,"a,b","c""d"\r\n,"1,0",x')).toEqual([["a,b", 'c"d'], ["1,0", "x"]]);
    expect(() => parseCsvRows('"bad')).toThrow();
  });
  const csv = [
    ",Kế hoạch 2027,,,",
    ",Tiến độ theo mục tiêu,,,",
    ",Mục tiêu,Đích cuối 2027,Việc xong,Tổng việc,Tiến độ",
    ",Mẫu,Làm việc A,0,10,0%",
    ",Chỉ số chính,,,",
    ",Mục tiêu,Chỉ số,Hiện tại,Đích,",
    ',Mẫu,Chỉ số A,"0,0","6,0",',
    ",5 việc gần hạn nhất chưa xong,,,",
    ",Mục tiêu,Việc,Hạn,,",
    ',Mẫu,"Việc 1, ví dụ",03/01/2027,,',
  ].join("\n");
  it("imports only detailed rows and preserves planned totals/metrics", () => {
    let n = 0;
    const plan = importOverviewCsv(csv, 2027, () => String(++n));
    expect(plan.sheets[0]).toMatchObject({ name: "Mẫu", goal: "Làm việc A", plannedTasks: 10, metricCurrent: "0,0", metricTarget: "6,0" });
    expect(plan.tasks).toHaveLength(1);
    expect(plan.tasks[0]).toMatchObject({ title: "Việc 1, ví dụ", due: "2027-01-03", status: "todo" });
    expect(plannedCount(plan)).toBe(10);
  });
  it("rejects wrong year and unknown completed tasks rather than inventing them", () => {
    expect(() => importOverviewCsv(csv, 2028, () => "id")).toThrow();
    expect(() => importOverviewCsv(csv.replace(",0,10,0%", ",1,10,10%"), 2027, () => "id")).toThrow();
  });
});
