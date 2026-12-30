import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  careProblem, daysEnding, daySummary, emptyCare, eventsOn, groupEvents, lastMilk, monthsBetween, planLog, sleepMinutesOn, upsertCare,
  validateCare, type CareEntry, type MealLog, type MilkLog, type SleepLog,
} from "./careLog";

const at = (date: string, time: string) => `${date}T${time}+07:00`;
const now = Date.parse(at("2027-01-06", "12:00"));
const milk = (id: string, time: string, consumedMl: number | null, childId = "matcha", date = "2027-01-04"): MilkLog =>
  ({ id, childId, at: at(date, time), note: "", kind: "milk", milkType: "", preparedMl: 200, consumedMl });
const sleep = (id: string, start: string, end: string, childId = "matcha", sleepType: "day" | "night" = "night"): SleepLog =>
  ({ id, childId, at: start, end, note: "", kind: "sleep", sleepType });
const meal = (id: string, childId = "matcha"): MealLog => ({
  id, childId, at: at("2027-01-04", "11:00"), note: "", kind: "meal", slot: "lunch", slotName: "", foodId: "f1", foodName: "Cháo gà",
  planId: "p1", amount: 100, unit: "g", level: "all", liking: "", reaction: "",
});

describe("daily summary", () => {
  it("adds only the milk actually drunk and never turns missing data into zero", () => {
    const entries = [milk("a", "07:00", 120), milk("b", "10:00", 90), milk("c", "13:00", null), milk("d", "07:10", 60, "mochi")];
    expect(daySummary(entries, "matcha", "2027-01-04", now)).toMatchObject({ milkMl: 210, feeds: 3 });
    expect(daySummary([milk("c", "13:00", null)], "matcha", "2027-01-04", now).milkMl).toBeNull();
    expect(daySummary([], "matcha", "2027-01-04", now)).toEqual({ meals: null, feeds: 0, milkMl: null, sleepMinutes: null, daySleep: null, nightSleep: null, diapers: null });
  });
  it("splits a sleep across midnight between both days", () => {
    const night = sleep("s", at("2027-01-31", "21:00"), at("2027-02-01", "06:30"));
    expect(sleepMinutesOn(night, "2027-01-31", now)).toBe(180);
    expect(sleepMinutesOn(night, "2027-02-01", now)).toBe(390);
    expect(sleepMinutesOn(night, "2027-02-02", now)).toBe(0);
    expect(daySummary([night], "matcha", "2027-02-01", now)).toMatchObject({ sleepMinutes: 390, nightSleep: 390, daySleep: null });
  });
  it("counts a running sleep from its saved start, whenever it is read", () => {
    const running = sleep("s", at("2027-01-06", "11:00"), "", "matcha", "day");
    expect(daySummary([running], "matcha", "2027-01-06", now).daySleep).toBe(60);
    expect(daySummary([running], "matcha", "2027-01-06", now + 30 * 60_000).daySleep).toBe(90);
  });
});

describe("sleep rules", () => {
  const running = sleep("r", at("2027-01-06", "11:00"), "");
  it("allows one running sleep per child", () => {
    expect(careProblem([running], [sleep("x", at("2027-01-06", "11:30"), "")], now)).toContain("chưa kết thúc");
    expect(careProblem([running], [sleep("x", at("2027-01-06", "11:30"), "", "mochi")], now)).toBeNull();
    expect(careProblem([running], [{ ...running, end: at("2027-01-06", "11:45") }], now)).toBeNull();
  });
  it("rejects reversed, overlapping, overlong, future and forgotten sleeps", () => {
    const done = sleep("d", at("2027-01-05", "20:00"), at("2027-01-06", "06:00"));
    expect(careProblem([], [sleep("x", at("2027-01-05", "10:00"), at("2027-01-05", "09:00"))], now)).toContain("sau giờ bắt đầu");
    expect(careProblem([done], [sleep("x", at("2027-01-06", "05:00"), at("2027-01-06", "07:00"))], now)).toContain("Trùng");
    expect(careProblem([done], [sleep("x", at("2027-01-06", "06:00"), at("2027-01-06", "07:00"))], now)).toBeNull();
    expect(careProblem([], [sleep("x", at("2027-01-04", "01:00"), at("2027-01-05", "02:00"))], now)).toContain("24 giờ");
    expect(careProblem([], [milk("x", "13:00", 1, "matcha", "2027-01-06")], now)).toContain("tương lai");
    expect(careProblem([], [sleep("x", at("2027-01-04", "09:00"), "")], now)).toContain("giờ thức dậy");
  });
});

describe("records and timeline", () => {
  it("replaces the same id, so saving twice adds nothing", () => {
    const once = upsertCare([], [milk("a", "07:00", 100)]);
    expect(upsertCare(once, [milk("a", "07:00", 110)])).toEqual([milk("a", "07:00", 110)]);
  });
  it("keeps one record per child for a shared planned meal", () => {
    const entries = [meal("a"), { ...meal("b", "mochi"), amount: 40 }];
    expect(planLog(entries, "p1", "mochi")?.amount).toBe(40);
    expect(planLog(entries, "p1", "other")).toBeUndefined();
    const [group] = groupEvents(eventsOn(entries, "2027-01-04"));
    expect(group.events.map(e => e.entry.childId)).toEqual(["matcha", "mochi"]);
  });
  it("never records a planned dish twice for one child", () => {
    expect(careProblem([meal("a")], [meal("b")], now)).toContain("đã được ghi nhận");
    expect(careProblem([meal("a")], [meal("a"), meal("b", "mochi")], now)).toBeNull();
  });
  it("orders by time, shows the wake-up on its own day and filters", () => {
    const entries: CareEntry[] = [meal("m"), milk("a", "07:00", 100), sleep("s", at("2027-01-03", "21:00"), at("2027-01-04", "06:00"))];
    expect(eventsOn(entries, "2027-01-04").map(e => [e.time, e.entry.id, e.event])).toEqual([["06:00", "s", "end"], ["07:00", "a", ""], ["11:00", "m", ""]]);
    expect(eventsOn(entries, "2027-01-04", "mochi")).toHaveLength(0);
    expect(eventsOn(entries, "2027-01-04", "", "milk")).toHaveLength(1);
    expect(lastMilk([...entries, milk("z", "15:00", 80)], "matcha")?.id).toBe("z");
  });
  it("lists the months a range touches", () => {
    expect(monthsBetween("2027-01-15", "2027-03-02")).toEqual(["2027-01", "2027-02", "2027-03"]);
    expect(monthsBetween("2027-01-31", "2027-03-01")).toEqual(["2027-01", "2027-02", "2027-03"]);
    expect(daysEnding("2027-01-02", 3)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("validates a month document", () => {
    expect(validateCare(emptyCare(), "2027-01")).toBeTruthy();
    expect(validateCare({ version: 1, entries: [meal("a"), milk("b", "07:00", null)] }, "2027-01").entries).toHaveLength(2);
    expect(() => validateCare({ version: 1, entries: [meal("a")] }, "2027-02")).toThrow();
    expect(() => validateCare({ version: 1, entries: [meal("a"), meal("a")] }, "2027-01")).toThrow();
    expect(() => validateCare({ version: 1, entries: [milk("a", "07:00", -1)] }, "2027-01")).toThrow();
    expect(() => validateCare({ version: 1, entries: [{ ...meal("a"), at: "2027-01-04T11:00" }] }, "2027-01")).toThrow();
  });
});

describe("P2 schema contract", () => {
  const sql = readFileSync("supabase/family-care-p2.sql", "utf8");
  it("only widens the document name check", () => {
    expect(sql).toContain("care-[0-9]{4}-(0[1-9]|1[0-2])");
    expect(sql).not.toMatch(/DROP TABLE|DELETE|TRUNCATE|UPDATE|POLICY|GRANT|REVOKE|DROP COLUMN|ROW LEVEL/);
  });
});
