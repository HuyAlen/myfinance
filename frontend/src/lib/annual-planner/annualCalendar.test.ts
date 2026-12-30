import { describe, expect, it } from "vitest";
import { buildAnnualCalendar, defaultCalendarMonth, vietnamHolidays } from "./annualCalendar";
import type { PlannerTask } from "./annualPlanner";

const task = (due: string, status: PlannerTask["status"] = "todo"): PlannerTask => ({ id: due + status, sheetId: "s", title: "Test", due, status, priority: "normal", note: "" });
const holiday = (year: number, date: string) => vietnamHolidays(year).days.find(d => d.date === date);

describe("annual calendar", () => {
  it("renders all 12 months, Monday first, without duplicated or invented days", () => {
    const months = buildAnnualCalendar(2027, "2027-06-15", [], []);
    expect(months.map(m => m.month)).toEqual(Array.from({length: 12}, (_, i) => i + 1));
    expect(months[0].cells.slice(0, 4)).toEqual(Array(4).fill(null));
    expect(months[0].cells[4]?.date).toBe("2027-01-01");
    expect(months[0].cells[5]?.weekend).toBe(true);
    const dates = months.flatMap(m => m.cells.flatMap(d => d ? [d.date] : []));
    expect(dates).toHaveLength(365);
    expect(new Set(dates).size).toBe(365);
    expect(dates.at(-1)).toBe("2027-12-31");
    expect(months.flatMap(m => m.cells).filter(d => d?.today).map(d => d?.date)).toEqual(["2027-06-15"]);
  });
  it("handles leap years and only groups valid dates in the selected year", () => {
    const months = buildAnnualCalendar(2028, "2027-02-28", [task("2028-02-29"), task("2028-02-29", "done"), task("2027-02-28"), task("2028-02-30"), task("")], []);
    expect(months[1].cells.filter(Boolean)).toHaveLength(29);
    expect(months[1].dueCount).toBe(2);
    expect(months[1].cells.find(d => d?.day === 29)?.tasks).toHaveLength(2);
    expect(months.flatMap(m => m.cells).some(d => d?.today)).toBe(false);
    expect(months.flatMap(m => m.cells).filter(Boolean)).toHaveLength(366);
  });
  it("selects the actual current month in the current plan year; otherwise opens January", () => {
    expect(defaultCalendarMonth(2027, "2027-06-15")).toBe(6);
    expect(defaultCalendarMonth(2027, "2026-12-30")).toBe(1);
    expect(defaultCalendarMonth(2026, "2027-01-01")).toBe(1);
    expect(defaultCalendarMonth(2027, "invalid")).toBe(1);
  });
  it("uses the reviewed reference schedule for 2027 with correct distinctions", () => {
    const result = vietnamHolidays(2027);
    expect(result.reviewed).toBe(true);
    expect(result.days.filter(d => d.kind === "holiday")).toHaveLength(13);
    expect(result.days.filter(d => d.kind === "compensatory").map(d => d.date)).toEqual(["2027-02-09", "2027-02-10", "2027-05-03"]);
    expect(holiday(2027, "2027-02-04")?.kind).toBe("holiday");
    expect(holiday(2027, "2027-02-08")?.kind).toBe("holiday");
    expect(holiday(2027, "2027-04-16")?.name).toBe("Giỗ Tổ Hùng Vương");
    expect(holiday(2027, "2027-07-27")?.kind).toBe("holiday");
    expect(holiday(2027, "2027-09-03")?.kind).toBe("holiday");
    expect(holiday(2027, "2027-11-24")?.kind).toBe("holiday");
    expect(holiday(2027, "2027-09-04")).toBeUndefined();
  });
  it("respects the 2026 schedule, workday swaps and effective dates", () => {
    const result = vietnamHolidays(2026);
    expect(result.days.filter(d => d.kind === "holiday")).toHaveLength(12);
    expect(holiday(2026, "2026-01-02")?.kind).toBe("swap");
    expect(holiday(2026, "2026-01-10")?.kind).toBe("workday");
    expect(holiday(2026, "2026-04-27")?.kind).toBe("compensatory");
    expect(holiday(2026, "2026-08-31")?.kind).toBe("swap");
    expect(holiday(2026, "2026-08-22")?.kind).toBe("workday");
    expect(holiday(2026, "2026-07-27")).toBeUndefined();
    expect(holiday(2026, "2026-11-24")?.kind).toBe("holiday");
  });
  it("does not fabricate movable days or leave schedules for unreviewed years", () => {
    expect(vietnamHolidays(2028).reviewed).toBe(false);
    expect(holiday(2028, "2028-01-26")?.kind).toBe("reference");
    expect(holiday(2028, "2028-09-03")).toBeUndefined();
    expect(holiday(2025, "2025-11-24")).toBeUndefined();
    expect(vietnamHolidays(2100).days.every(d => d.kind === "holiday")).toBe(true);
  });
  it("keeps both holiday and deadlines when they share the same date", () => {
    const m = buildAnnualCalendar(2027, "2027-04-16", [task("2027-04-16")], vietnamHolidays(2027).days)[3];
    const day = m.cells.find(d => d?.day === 16);
    expect(day?.today).toBe(true);
    expect(day?.holiday?.name).toBe("Giỗ Tổ Hùng Vương");
    expect(day?.tasks).toHaveLength(1);
    expect(day?.lunar).toEqual({ day: 10, month: 3, year: 2027, leap: false });
  });
  it("attaches lunar dates to every Gregorian date, including lunar year transitions", () => {
    const months = buildAnnualCalendar(2027, "2027-02-06", [], vietnamHolidays(2027).days);
    const days = months.flatMap(m => m.cells).filter(d => d !== null);
    expect(days).toHaveLength(365);
    expect(days.every(d => d.lunar !== null)).toBe(true);
    expect(days.find(d => d.date === "2027-02-06")?.lunar).toEqual({ day: 1, month: 1, year: 2027, leap: false });
    expect(days[0].lunar?.year).toBe(2026);
  });
});
