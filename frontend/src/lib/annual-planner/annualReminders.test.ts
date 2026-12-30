import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PLANNER_REMINDERS, parsePlannerReminderSettings, type PlannerReminderSettings } from "@/src/lib/notifications/plannerReminderSettings";
import { defaultAnnualPlan, type AnnualPlan, type KpiSnapshot, type PlannerHabit, type PlannerTask } from "./annualPlanner";
import { buildReminders, parseReminderFocus, reminderHref, reminderYears, type YearPlan } from "./annualReminders";
import { loadReminderPlans, publishAnnualPlan, reminderEntry, REMINDER_STALE_MS } from "./reminderStore";

vi.mock("@/src/components/auth/AuthProvider", () => ({ useAuth: () => ({ user: null }) }));

const task = (id: string, due: string, status: PlannerTask["status"] = "todo"): PlannerTask => ({ id, sheetId: "family", title: id, due, status, priority: "normal", note: "" });
const habit = (patch: Partial<PlannerHabit> = {}): PlannerHabit => ({ id: "h", sheetId: "family", title: "Đọc", frequency: "daily", target: 1, startDate: "2026-01-01", endDate: "", doneDates: [], ...patch });
const plan = (patch: Partial<AnnualPlan> = {}): AnnualPlan => ({ ...defaultAnnualPlan(), ...patch });
const run = (plans: YearPlan[], today: string, settings: Partial<PlannerReminderSettings> = {}, scope: string | null = "home", owner = "alice") =>
  buildReminders(plans, { today, owner, scope, settings: { ...DEFAULT_PLANNER_REMINDERS, ...settings } });
const keys = (items: ReturnType<typeof run>, group: string) => items.filter(r => r.group === group).map(r => r.id);

describe("task reminders", () => {
  const plans = [{ year: 2026, plan: plan({ tasks: [
    task("old", "2026-06-01"), task("done", "2026-06-01", "done"), task("now", "2026-06-15"), task("in3", "2026-06-18"),
    task("in7", "2026-06-22"), task("in8", "2026-06-23"), task("undated", ""),
  ] }) }];
  it("splits overdue, today and upcoming within the chosen lead time", () => {
    const week = run(plans, "2026-06-15", { review: false });
    expect([keys(week, "overdue"), keys(week, "today"), keys(week, "upcoming")]).toEqual([["old"], ["now"], ["in3", "in7"]]);
    expect(keys(run(plans, "2026-06-15", { leadDays: 3 }), "upcoming")).toEqual(["in3"]);
  });
  it("respects switches and gives one stable key per task occurrence", () => {
    expect(run(plans, "2026-06-15", { overdue: false, today: false, upcoming: false, review: false })).toEqual([]);
    const first = run(plans, "2026-06-15"), again = run(plans, "2026-06-15");
    expect(first.map(r => r.key)).toEqual(again.map(r => r.key));
    expect(new Set(first.map(r => r.key)).size).toBe(first.length);
    expect(first.find(r => r.id === "now")!.key).not.toBe(run(plans, "2026-06-16").find(r => r.id === "now")!.key);
  });
  it("announces next year's deadlines across 31 December and keeps last year's overdue work", () => {
    const next = plan({ tasks: [task("soon", "2027-01-02"), task("done-early", "2027-01-01", "done"), task("far", "2027-01-20")], habits: [habit({ startDate: "2027-01-01" })] });
    const both = [{ year: 2026, plan: plan({ tasks: [task("late", "2026-12-20")] }) }, { year: 2027, plan: next }];
    const december = run(both, "2026-12-30", { review: false });
    expect(december.map(r => [r.id, r.year, r.group])).toEqual([["late", 2026, "overdue"], ["soon", 2027, "upcoming"]]);
    // Same key once the year starts, so read state carries over.
    expect(december[1].key).toBe(run(both, "2027-01-01", { review: false }).find(r => r.id === "soon")!.key);
    expect(run(both, "2026-12-29", { review: false, leadDays: 3 }).map(r => r.id)).toEqual(["late"]);
    expect(run(both, "2026-12-30", { review: false, leadDays: 3 }).map(r => r.id)).toEqual(["late", "soon"]);
    expect(run(both, "2026-12-30", { review: false, upcoming: false }).map(r => r.id)).toEqual(["late"]);
    const january = run(both, "2027-01-01", { review: false });
    expect([keys(january, "overdue"), keys(january, "upcoming")]).toEqual([["late"], ["soon"]]);
  });
});

describe("plans to read", () => {
  it("adds next year only when the lead time crosses 31 December", () => {
    expect(reminderYears("2026-12-24", 7)).toEqual([2025, 2026]);
    expect(reminderYears("2026-12-25", 7)).toEqual([2025, 2026, 2027]);
    expect(reminderYears("2026-12-28", 3)).toEqual([2025, 2026]);
    expect(reminderYears("2026-12-29", 3)).toEqual([2025, 2026, 2027]);
    expect(reminderYears("2027-01-01", 7)).toEqual([2026, 2027]);
  });
});

describe("habit reminders", () => {
  const habits = (items: PlannerHabit[]) => [{ year: 2026, plan: plan({ habits: items }) }];
  it("asks only while the current cycle is short of its target", () => {
    expect(keys(run(habits([habit()]), "2026-06-17"), "habit")).toEqual(["h"]);
    expect(keys(run(habits([habit({ doneDates: ["2026-06-17"] })]), "2026-06-17"), "habit")).toEqual([]);
    expect(keys(run(habits([habit({ startDate: "2026-07-01" })]), "2026-06-17"), "habit")).toEqual([]);
    expect(keys(run(habits([habit({ endDate: "2026-06-01" })]), "2026-06-17"), "habit")).toEqual([]);
  });
  it("keeps one key through a week and a new one the next week", () => {
    const weekly = habits([habit({ frequency: "weekly", target: 2 })]);
    const key = (today: string) => run(weekly, today).find(r => r.group === "habit")?.key;
    expect(key("2026-06-15")).toBe(key("2026-06-21"));
    expect(key("2026-06-22")).not.toBe(key("2026-06-21"));
  });
});

describe("KPI reminders", () => {
  const link = { source: "income" as const, refId: "", target: 100, direction: "atLeast" as const, currency: "VND" as const, scope: "home" };
  const record = (patch: Partial<KpiSnapshot> = {}): KpiSnapshot => ({ ...link, id: "s", sheetId: "family", label: "Thu", refName: "", owner: "alice",
    kind: "observed", asOf: "2026-05-20", recordedAt: "2026-05-20T00:00:00.000Z", value: 1, percent: 1, state: "not-achieved", ...patch });
  const linked = (snapshots: KpiSnapshot[] = [], source: "income" | "wallet" = "income") => [{ year: 2026, plan: plan({
    sheets: defaultAnnualPlan().sheets.map(s => s.id === "family" ? { ...s, metricLabel: "Thu", metricLink: { ...link, source } } : s),
    snapshots: snapshots.map(r => ({ ...r, source })),
  }) }];
  const details = (items: ReturnType<typeof run>) => items.filter(r => r.group === "kpi").map(r => r.detail);
  it("asks to record near month end only when the month has no record", () => {
    expect(details(run(linked(), "2026-06-10"))).toEqual([]);
    expect(details(run(linked(), "2026-06-25"))).toEqual(["Chưa ghi nhận tháng 6/2026"]);
    expect(details(run(linked([record({ asOf: "2026-06-02" })]), "2026-06-25"))).toEqual([]);
  });
  it("asks to close last month only for a tracked flow KPI without a closing record", () => {
    expect(details(run(linked([record()]), "2026-06-10"))).toEqual(["Chưa chốt tháng 5/2026"]);
    expect(details(run(linked([record({ kind: "closing", asOf: "2026-05-31" })]), "2026-06-10"))).toEqual([]);
    expect(details(run(linked([record()], "wallet"), "2026-06-10"))).toEqual([]);
  });
  it("stays silent for another workspace or without one, and ignores another account's records", () => {
    expect(details(run(linked(), "2026-06-25", {}, "other"))).toEqual([]);
    expect(details(run(linked(), "2026-06-25", {}, null))).toEqual([]);
    expect(details(run(linked([record({ asOf: "2026-06-02" })]), "2026-06-25", {}, "home", "bob"))).toEqual(["Chưa ghi nhận tháng 6/2026"]);
  });
});

describe("review reminders", () => {
  const plans = [{ year: 2026, plan: plan({ tasks: [task("a", "2026-12-05", "done")] }) }, { year: 2027, plan: plan() }];
  it("covers December, Q4 and the year after New Year, then stops once reviewed", () => {
    expect(keys(run(plans, "2027-01-03"), "review").sort()).toEqual(["month-12", "quarter-4", "year-1"]);
    const review = { key: "month-12", status: "done" } as NonNullable<AnnualPlan["reviews"]>[number];
    expect(keys(run([{ year: 2026, plan: { ...plans[0].plan, reviews: [review] } }], "2027-01-03"), "review").sort()).toEqual(["quarter-4", "year-1"]);
    expect(keys(run([{ year: 2026, plan: { ...plans[0].plan, reviews: [{ ...review, status: "draft" }] } }], "2027-01-03"), "review")).toContain("month-12");
  });
  it("does not ask before a period ends or when nothing was planned", () => {
    expect(keys(run(plans, "2026-12-31"), "review")).toEqual([]);
    expect(keys(run([{ year: 2026, plan: plan() }], "2027-01-03"), "review")).toEqual([]);
    expect(keys(run(plans, "2027-01-03", { review: false }), "review")).toEqual([]);
  });
});

describe("deep links, settings and shared store", () => {
  it("round-trips a focus link and rejects malformed ones", () => {
    const focus = { year: 2026, kind: "task" as const, id: "a b" };
    expect(parseReminderFocus(new URL(reminderHref(focus), "https://x.test").searchParams)).toEqual(focus);
    for (const query of ["", "year=1999&focus=task&id=a", "year=2026&focus=bad&id=a", "year=2026&focus=task"]) {
      expect(parseReminderFocus(new URLSearchParams(query))).toBeNull();
    }
  });
  it("falls back field by field for stored settings", () => {
    expect(parsePlannerReminderSettings({ habit: false, leadDays: 30, kpi: "no" })).toEqual({ ...DEFAULT_PLANNER_REMINDERS, habit: false });
    expect(parsePlannerReminderSettings(null)).toEqual(DEFAULT_PLANNER_REMINDERS);
  });
  it("isolates accounts, keeps the newest revision and does not reload while fresh", async () => {
    const row = (revision: number) => ({ document: plan(), revision });
    const load = vi.fn(async () => row(1));
    await loadReminderPlans("alice", [2025, 2026], load, 1_000_000);
    await loadReminderPlans("alice", [2025, 2026], load, 1_000_000 + REMINDER_STALE_MS - 1);
    expect(load).toHaveBeenCalledTimes(2);
    publishAnnualPlan("alice", 2026, row(5));
    await loadReminderPlans("alice", [2025, 2026], load, 1_000_000 + REMINDER_STALE_MS);
    expect(reminderEntry("alice").plans.get(2026)?.revision).toBe(5);
    expect(reminderEntry("bob").plans.size).toBe(0);
  });
});

describe("deep link wiring", () => {
  // A queued no-op year change was replayed over a render-phase update and undid the link.
  it("derives the year from the link instead of copying it during render", () => {
    const workspace = readFileSync("src/components/annual-planner/AnnualPlannerWorkspace.tsx", "utf8");
    expect(workspace).toContain("const year = focus?.year ?? pickedYear;");
    expect(workspace).toContain("onFocusOpened(year);");
  });
});
