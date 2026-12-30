import { describe, expect, it } from "vitest";
import { defaultAnnualPlan, makeSheet, validateAnnualPlan, type MetricUnit, type PlannerTask } from "./annualPlanner";
import { daysUntil, deadlineBucket, deadlineCounts, deadlineText, filteredDeadlineTasks, formatMetricValue, goalProgress, matchesDeadline, metricProgress, monthlyDeadlines, parseMetricValue, suggestMetricUnit, taskProgress } from "./annualPlannerDashboard";

const task = (id: string, due: string, status: PlannerTask["status"] = "todo", sheetId = "family"): PlannerTask => ({
  id, sheetId, title: "Công việc " + id, due, status, priority: "normal", note: "",
});
describe("P1 dashboard progress", () => {
  it("separates detailed rows, plan and missing work; never treats unimported rows as completed", () => {
    const plan = defaultAnnualPlan();
    plan.sheets[0].plannedTasks = 9;
    plan.sheets[1].plannedTasks = 3;
    plan.tasks = [task("a", "", "done"), task("b", "", "doing"), task("c", "", "done", "health")];
    expect(taskProgress(plan)).toMatchObject({ entered: 3, planned: 12, done: 2, doing: 1, todo: 0, missing: 9, percent: 16 });
    expect(goalProgress(plan.sheets[0], plan.tasks.slice(0, 2))).toMatchObject({ percent: 11, missing: 7 });
  });
  it("uses the real task count when larger than the planned count; no denominator for an empty plan", () => {
    const s = makeSheet("a", "A");
    expect(goalProgress(s, []).percent).toBeNull();
    expect(goalProgress({ ...s, plannedTasks: 0 }, [task("a", "", "done")])).toMatchObject({ planned: 1, percent: 100 });
    expect(goalProgress({ ...s, plannedTasks: 3 }, [])).toMatchObject({ percent: 0, missing: 3 });
  });
});
describe("P1 manual KPI", () => {
  const s = { ...makeSheet("a", "A"), metricLabel: "KPI" };
  it("parses only explicit compatible numbers and percent; comma decimals are supported", () => {
    expect(parseMetricValue("0,0")).toEqual({ value: 0, unit: "number" });
    expect(parseMetricValue("90%")).toEqual({ value: 90, unit: "percent" });
    expect(parseMetricValue("-0.5")).toEqual({ value: -0.5, unit: "number" });
    for (const invalid of ["", "1,000", "1.000", "1.000.000", "40 tuần", "6 tháng", "1e2", "NaN", "Infinity"]) expect(parseMetricValue(invalid)).toBeNull();
    expect(metricProgress({ ...s, metricCurrent: "0%", metricTarget: "90" }).state).toBe("mismatch");
    expect(metricProgress({ ...s, metricCurrent: "", metricTarget: "40" }).state).toBe("no-current");
  });
  it("evaluates numeric targets and does not round a miss into a hit", () => {
    expect(metricProgress({ ...s, metricCurrent: "89,99%", metricTarget: "90%" })).toMatchObject({ state: "not-achieved", percent: 99 });
    expect(metricProgress({ ...s, metricCurrent: "90%", metricTarget: "90%" })).toMatchObject({ state: "achieved", percent: 100 });
    expect(metricProgress({ ...s, metricCurrent: "120", metricTarget: "100" })).toMatchObject({ state: "achieved", percent: 100 });
    expect(metricProgress({ ...s, metricCurrent: "-2", metricTarget: "5" })).toMatchObject({ state: "not-achieved", percent: 0 });
    expect(metricProgress({ ...s, metricCurrent: "0", metricTarget: "0" })).toMatchObject({ state: "achieved", percent: null });
  });
  it("supports upper bounds without inventing a percent and keeps P0 JSON compatible", () => {
    expect(metricProgress({ ...s, metricCurrent: "3", metricTarget: "5", metricDirection: "atMost" })).toMatchObject({ state: "achieved", percent: null });
    expect(metricProgress({ ...s, metricCurrent: "6", metricTarget: "5", metricDirection: "atMost" })).toMatchObject({ state: "not-achieved", percent: null });
    const plan = defaultAnnualPlan();
    expect(validateAnnualPlan(plan, 2027)).toBe(plan);
    expect(() => validateAnnualPlan({ ...plan, sheets: [{ ...s, metricDirection: "bad" }] }, 2027)).toThrow();
  });
});
describe("P5.2A KPI units and statuses", () => {
  const kpi = (current: string, target: string, metricUnit?: MetricUnit, metricDirection?: "atLeast" | "atMost") =>
    ({ ...makeSheet("a", "A"), metricLabel: "KPI", metricCurrent: current, metricTarget: target, metricUnit, metricDirection });
  const state = (...args: Parameters<typeof kpi>) => metricProgress(kpi(...args)).state;

  it("keeps zero and an empty cell apart", () => {
    expect(metricProgress(kpi("0", "12", "times"))).toEqual({ state: "not-achieved", percent: 0, over: false });
    expect(metricProgress(kpi("  ", "12", "times"))).toEqual({ state: "no-current", percent: null });
    expect(state("3", "", "times")).toBe("no-target");
    expect(state("", "90.000.000", "vnd")).toBe("no-current");
    expect(formatMetricValue("", "vnd")).toBe("—");
  });
  it("reads grouped amounts only for a confirmed VND KPI", () => {
    for (const text of ["90.000.000", "90,000,000", "90000000", "90.000.000 ₫"]) {
      expect(metricProgress(kpi(text, "90000000", "vnd"))).toMatchObject({ state: "achieved", percent: 100 });
    }
    expect(metricProgress(kpi("45.000.000", "90.000.000", "vnd")).percent).toBe(50);
    for (const bad of ["90.00.000", "90.000,000", "1.5", "chín mươi"]) expect(state(bad, "90.000.000", "vnd")).toBe("invalid");
    expect(state("90.000.000", "90.000.000")).toBe("invalid"); // no unit, so never guessed
    expect(formatMetricValue("90.000.000", "vnd")).toMatch(/^90\.000\.000\s?[₫đ]$/);
    expect(formatMetricValue("90.000.000")).toBe("90.000.000");
  });
  it("handles percent and counts", () => {
    expect(metricProgress(kpi("0%", "90%"))).toMatchObject({ state: "not-achieved", percent: 0 });
    expect(metricProgress(kpi("45%", "90%", "percent")).percent).toBe(50);
    expect(metricProgress(kpi("45", "90", "percent")).percent).toBe(50);
    expect(formatMetricValue("90", "percent")).toBe("90%");
    expect(formatMetricValue("12", "times", true)).toBe("12 lần");
    expect(formatMetricValue("150 ngày", "days", true)).toBe("150 ngày");
    expect(formatMetricValue("200", "hours", true)).toBe("200 giờ");
  });
  it("separates wrong units, unreadable values and text", () => {
    expect(state("5 ngày", "12", "times")).toBe("mismatch");
    expect(state("5%", "12", "number")).toBe("mismatch");
    expect(state("đang học", "12", "hours")).toBe("invalid");
    expect(metricProgress(kpi("B1", "B2", "text"))).toEqual({ state: "text", percent: null });
    expect(state("", "B2", "text")).toBe("no-current");
    expect(state("B1", "B2")).toBe("invalid");
  });
  it("keeps >= and <= without inventing a ratio", () => {
    expect(metricProgress(kpi("13", "12", "times"))).toEqual({ state: "achieved", percent: 100, over: true });
    expect(metricProgress(kpi("12", "12", "times")).over).toBe(false);
    expect(metricProgress(kpi("0", "0", "number"))).toMatchObject({ state: "achieved", percent: null });
    expect(metricProgress(kpi("4", "5", "number", "atMost"))).toEqual({ state: "achieved", percent: null, over: false });
    expect(metricProgress(kpi("6", "5", "number", "atMost"))).toEqual({ state: "not-achieved", percent: null, over: true });
  });
  it("neither passes nor fails a year that has not started", () => {
    const before = { year: 2027, today: "2026-12-31" };
    expect(metricProgress(kpi("0", "12", "times"), before)).toEqual({ state: "future", percent: null });
    expect(metricProgress(kpi("20", "12", "times"), before).state).toBe("future");
    expect(metricProgress(kpi("", "12", "times"), before).state).toBe("no-current");
    expect(metricProgress(kpi("0", "12", "times"), { year: 2027, today: "2027-01-01" }).state).toBe("not-achieved");
  });
  it("only suggests a unit, and stores it without touching older plans", () => {
    const sheet = makeSheet("a", "A");
    expect(suggestMetricUnit({ ...sheet, metricLabel: "Số dư quỹ" })).toBe("vnd");
    expect(suggestMetricUnit({ ...sheet, metricLabel: "Số giờ học" })).toBe("hours");
    expect(suggestMetricUnit({ ...sheet, metricLabel: "Tỷ lệ thắng" })).toBe("percent");
    expect(suggestMetricUnit({ ...sheet, metricLabel: "Chuyến đi gia đình" })).toBe("times");
    expect(suggestMetricUnit({ ...sheet, metricLabel: "Điểm IELTS" })).toBeNull();
    const plan = defaultAnnualPlan();
    plan.sheets[0] = { ...plan.sheets[0], metricLabel: "Quỹ", metricUnit: "vnd" };
    expect(validateAnnualPlan(plan, 2027).sheets[0].metricUnit).toBe("vnd");
    expect("metricUnit" in plan.sheets[1]).toBe(false);
    expect(() => validateAnnualPlan({ ...plan, sheets: [{ ...plan.sheets[0], metricUnit: "usd" }] }, 2027)).toThrow();
  });
});
describe("P1 deadline tracker", () => {
  const today = "2026-12-30";
  const tasks = [
    task("old","2026-12-28"), task("now",today,"doing"),
    task("next","2027-01-06"), task("later","2027-01-07"),
    task("undated",""), task("done","2026-12-01","done"),
  ];
  it("uses calendar days across years, leap days and DST boundaries", () => {
    expect(daysUntil("2027-01-06",today)).toBe(7);
    expect(daysUntil("2028-03-01","2028-02-28")).toBe(2);
    expect(daysUntil("2027-03-15","2027-03-13")).toBe(2);
    expect(daysUntil("2027-02-29",today)).toBeNull();
    expect(tasks.map(t => deadlineBucket(t,today))).toEqual(["overdue","today","upcoming","later","undated","done"]);
    expect(deadlineCounts(tasks,today)).toEqual({ all:6,open:5,overdue:1,today:1,upcoming:1,later:1,undated:1,done:1,todo:4,doing:1 });
    expect(deadlineText(tasks[0],today)).toBe("Quá hạn 2 ngày");
    expect(deadlineText(tasks[5],today)).toBeNull();
    expect(matchesDeadline(tasks[5],today,"overdue")).toBe(false);
  });
  it("combines month, sheet, deadline filter and accent-insensitive query", () => {
    const plan = defaultAnnualPlan();
    plan.tasks=[...tasks, task("khác","2027-01-06","todo","health")];
    expect(filteredDeadlineTasks(plan,today,{filter:"upcoming",month:1,sheetId:"family",query:"cong viec NEXT"}).map(t=>t.id)).toEqual(["next"]);
    expect(filteredDeadlineTasks(plan,today,{filter:"open",month:12}).map(t=>t.id)).toEqual(["old","now"]);
    expect(filteredDeadlineTasks(plan,today,{filter:"done"}).map(t=>t.id)).toEqual(["done"]);
    expect(filteredDeadlineTasks(plan,today,{filter:"undated",month:1})).toEqual([]);
    expect(filteredDeadlineTasks(plan,today,{filter:"all",month:1,date:"2027-01-06"}).map(t=>t.id).sort()).toEqual(["khác","next"].sort());
    expect(filteredDeadlineTasks(plan,today,{filter:"all",month:1,date:"2027-01-06",sheetId:"family"}).map(t=>t.id)).toEqual(["next"]);
    expect(filteredDeadlineTasks(plan,today,{filter:"all",month:1,date:"2027-01-05"})).toEqual([]);
  });
  it("groups by due month, not by completion date; no deadline excluded", () => {
    const months=monthlyDeadlines(tasks);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({month:1,total:2,done:0});
    expect(months[11]).toEqual({month:12,total:3,done:1});
    expect(months.reduce((n,m)=>n+m.total,0)).toBe(5);
  });
});
