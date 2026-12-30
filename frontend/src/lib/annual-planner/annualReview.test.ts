import { describe, expect, it } from "vitest";
import { canImportOverview, defaultAnnualPlan, validateAnnualPlan, type AnnualPlan, type KpiSnapshot, type PlannerHabit, type PlannerTask } from "./annualPlanner";
import {
  captureReviewStats, carryCandidates, carryForward, draftOf, financialChange, findReview, habitResult, improvementReasons,
  periodOf, periodRates, periodStats, periodTiming, reopenReview, saveReview, suggestedDue, trend,
} from "./annualReview";

const TODAY = "2028-03-15";
const task = (id: string, due: string, status: PlannerTask["status"] = "todo", sheetId = "family"): PlannerTask => ({ id, sheetId, title: id, due, status, priority: "normal", note: "" });
const habit = (patch: Partial<PlannerHabit> = {}): PlannerHabit => ({ id: "h", sheetId: "family", title: "Đọc", frequency: "daily", target: 1, startDate: "2028-01-01", endDate: "", doneDates: [], ...patch });
const snap = (patch: Partial<KpiSnapshot>): KpiSnapshot => ({
  id: "s", sheetId: "family", label: "Thu", refName: "", owner: "alice", scope: "home", source: "income", refId: "", target: 100, direction: "atLeast",
  currency: "VND", kind: "closing", asOf: "2028-01-31", recordedAt: "2028-02-01T00:00:00.000Z", value: 40, percent: 40, state: "not-achieved", ...patch,
});
const plan: AnnualPlan = { ...defaultAnnualPlan(), tasks: [
  task("jan-done", "2028-01-10", "done"), task("jan-open", "2028-01-20"), task("feb-done", "2028-02-29", "done", "health"),
  task("mar-open", "2028-03-20"), task("apr", "2028-04-01"), task("undated", ""),
] };
const stats = (cadence: "month" | "quarter" | "year", index: number, source = plan, records: KpiSnapshot[] = []) => periodStats(source, records, 2028, cadence, index, TODAY);

describe("annual review periods and tasks", () => {
  it("scopes month, quarter and year by deadline and counts overdue against today", () => {
    expect(stats("month", 1).tasks).toEqual({ total: 2, done: 1, open: 1, overdue: 1, carried: 0 });
    expect(stats("month", 2).tasks).toMatchObject({ total: 1, done: 1 });
    expect(stats("quarter", 1).tasks).toEqual({ total: 4, done: 2, open: 2, overdue: 1, carried: 0 });
    expect(stats("year", 1).tasks.total).toBe(5);
    expect(periodOf(2028, "month", 2).end).toBe("2028-02-29");
  });
  it("reports no rate for future or empty periods instead of 0%", () => {
    expect(periodTiming(periodOf(2028, "month", 4), TODAY)).toBe("future");
    expect(periodRates(stats("month", 4))).toEqual({ tasks: null, habit: null, kpi: null });
    expect(periodRates(stats("month", 2)).kpi).toBeNull();
    expect(periodRates(stats("quarter", 3)).tasks).toBeNull();
    expect(improvementReasons(stats("month", 4).sheets[0], "future")).toEqual([]);
  });
});

describe("annual review habits", () => {
  it("counts daily cycles with an outcome and ignores the unfinished day and the future", () => {
    const daily = habit({ doneDates: ["2028-03-01", "2028-03-02"] });
    expect(habitResult(daily, 2028, periodOf(2028, "month", 3), TODAY)).toEqual({ achieved: 2, total: 14 });
    expect(habitResult(daily, 2028, periodOf(2028, "month", 4), TODAY)).toEqual({ achieved: 0, total: 0 });
  });
  it("assigns a week to the period where it ends and uses the monthly target", () => {
    // Monday 31/01/2028 – Sunday 06/02/2028 belongs to February.
    const weekly = habit({ frequency: "weekly", target: 2, startDate: "2028-01-31", endDate: "2028-02-06", doneDates: ["2028-01-31", "2028-02-01"] });
    expect(habitResult(weekly, 2028, periodOf(2028, "month", 1), TODAY)).toEqual({ achieved: 0, total: 0 });
    expect(habitResult(weekly, 2028, periodOf(2028, "month", 2), TODAY)).toEqual({ achieved: 1, total: 1 });
    const monthly = habit({ frequency: "monthly", target: 2, doneDates: ["2028-01-05", "2028-01-06"] });
    expect(habitResult(monthly, 2028, periodOf(2028, "quarter", 1), TODAY)).toEqual({ achieved: 1, total: 2 });
  });
});

describe("annual review finance", () => {
  const records = [snap({ id: "a" }), snap({ id: "b", asOf: "2028-02-29", value: 90 }), snap({ id: "c", asOf: "2028-03-10", kind: "observed", value: 120, state: "achieved" })];
  it("uses one record per period and never adds cumulative snapshots", () => {
    const quarter = stats("quarter", 1, plan, records);
    expect(quarter.sheets[0].record?.value).toBe(120);
    expect(quarter.kpi).toEqual({ achieved: 1, total: 1 });
    expect(stats("month", 2, plan, records).sheets[0]).toMatchObject({ kpi: "not-achieved", record: { id: "b" }, previousRecord: { id: "a" } });
  });
  it("compares only the same definition", () => {
    expect(financialChange(records[1], records[0])).toEqual({ value: 50, targetChanged: false });
    expect(financialChange(records[1], snap({ source: "expense" }))).toBeNull();
    expect(financialChange(records[1], snap({ refId: "other" }))).toBeNull();
    expect(financialChange(records[1], snap({ direction: "atMost" }))).toBeNull();
    expect(financialChange(records[1], null)).toBeNull();
    expect([trend(5, 3)?.direction, trend(3, 5)?.direction, trend(4, 4)?.direction, trend(null, 4)]).toEqual(["up", "down", "flat", null]);
  });
  it("shows a manual KPI only for the current period", () => {
    const manual = { ...plan, sheets: plan.sheets.map((s, i) => i ? s : { ...s, metricLabel: "Tuần", metricCurrent: "5", metricTarget: "4" }) };
    expect(stats("month", 3, manual).sheets[0].kpi).toBe("achieved");
    expect(stats("month", 2, manual).sheets[0].kpi).toBeNull();
  });
});

describe("annual review journal", () => {
  const now = new Date("2028-03-15T03:00:00.000Z");
  const figures = () => captureReviewStats(stats("month", 1), "home", now);
  const save = (source: AnnualPlan, patch: Partial<Parameters<typeof saveReview>[1]> = {}) => saveReview(source, {
    key: "month-1", draft: { ...draftOf(), lessons: "Bắt đầu sớm", rating: 4 }, status: "draft", baseUpdatedAt: null, current: figures(), refreshStats: false, now, ...patch,
  });
  const later = new Date("2028-03-16T03:00:00.000Z");
  it("round-trips a draft and keeps each period separate", () => {
    const first = save(plan);
    const second = save(first, { key: "quarter-1" });
    const reloaded = validateAnnualPlan(JSON.parse(JSON.stringify(second)), 2028);
    expect(reloaded.reviews?.map(r => r.key)).toEqual(["month-1", "quarter-1"]);
    expect(findReview(reloaded, "month-1")).toMatchObject({ lessons: "Bắt đầu sớm", rating: 4, status: "draft", completedAt: null });
    expect(canImportOverview({ ...defaultAnnualPlan(), reviews: reloaded.reviews })).toBe(false);
  });
  it("keeps saved figures until refresh or completion, and refuses a stale write", () => {
    const first = save(plan);
    const changed = { ...first, tasks: [] };
    const current = captureReviewStats(stats("month", 1, changed), "home", later);
    const base = findReview(first, "month-1")!.updatedAt;
    expect(findReview(save(changed, { baseUpdatedAt: base, current, now: later }), "month-1")!.stats.tasks.total).toBe(2);
    expect(findReview(save(changed, { baseUpdatedAt: base, current, refreshStats: true, now: later }), "month-1")!.stats.tasks.total).toBe(0);
    const done = save(changed, { baseUpdatedAt: base, current, status: "done", now: later });
    expect(findReview(done, "month-1")).toMatchObject({ status: "done", completedAt: later.toISOString(), stats: { tasks: { total: 0 } } });
    expect(() => save(first)).toThrow("ở nơi khác");
    const reopened = reopenReview(done, "month-1", now);
    expect(findReview(reopened, "month-1")).toMatchObject({ status: "draft", completedAt: null, lessons: "Bắt đầu sớm" });
  });
  it("rejects malformed reviews", () => {
    const valid = findReview(save(plan), "month-1")!;
    for (const bad of [{ key: "month-13" }, { key: "week-1" }, { rating: 6 }, { lessons: "x".repeat(2001) }, { status: "final" }, { updatedAt: "?" }, { stats: null }]) {
      expect(() => validateAnnualPlan({ ...plan, reviews: [{ ...valid, ...bad }] }, 2028)).toThrow();
    }
    expect(() => validateAnnualPlan({ ...plan, reviews: [valid, valid] }, 2028)).toThrow();
  });
});

describe("annual review carry forward", () => {
  it("suggests open tasks of a started period only", () => {
    expect(carryCandidates(plan, periodOf(2028, "month", 1), TODAY).map(t => t.id)).toEqual(["jan-open"]);
    expect(carryCandidates(plan, periodOf(2028, "month", 4), TODAY)).toEqual([]);
    expect(suggestedDue(2028, "month", 3, TODAY)).toBe("2028-04-30");
    expect(suggestedDue(2028, "month", 1, TODAY)).toBe(TODAY);
    expect(suggestedDue(2028, "month", 12, "2029-01-02")).toBeNull();
  });
  it("moves chosen deadlines without copies and keeps the old period honest", () => {
    const next = carryForward(plan, [{ id: "jan-open", due: "2028-03-31" }], 2028, TODAY);
    expect(next.tasks).toHaveLength(plan.tasks.length);
    expect(next.tasks[1]).toMatchObject({ due: "2028-03-31", carriedFrom: ["2028-01-20"], status: "todo" });
    expect(stats("month", 1, next).tasks).toEqual({ total: 2, done: 1, open: 0, overdue: 0, carried: 1 });
    expect(stats("month", 3, next).tasks.total).toBe(2);
    // A quarter or year containing both dates counts the task once.
    expect(stats("quarter", 1, next).tasks.total).toBe(4);
    expect(() => validateAnnualPlan(next, 2028)).not.toThrow();
  });
  it("refuses done, missing, repeated, past or other-year moves", () => {
    for (const moves of [
      [], [{ id: "jan-done", due: "2028-04-01" }], [{ id: "gone", due: "2028-04-01" }], [{ id: "jan-open", due: "2028-02-01" }],
      [{ id: "mar-open", due: "2028-03-19" }], [{ id: "jan-open", due: "2029-01-01" }],
      [{ id: "jan-open", due: "2028-04-01" }, { id: "jan-open", due: "2028-05-01" }],
    ]) expect(() => carryForward(plan, moves, 2028, TODAY)).toThrow();
  });
});
