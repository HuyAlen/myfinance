import { describe, expect, it } from "vitest";
import { buildAnnualCalendar, vietnamHolidays } from "./annualCalendar";
import { CALENDAR_NOTE_MAX, canImportOverview, defaultAnnualPlan, deleteSheet, setCalendarNote, validateAnnualPlan, type PlannerTask } from "./annualPlanner";

describe("annual calendar notes", () => {
  it("adds, edits and deletes notes without touching other date or planner data", () => {
    const initial = defaultAnnualPlan();
    const task: PlannerTask = { id: "task", sheetId: "family", title: "Đi chơi", due: "2027-02-06", status: "todo", priority: "normal", note: "Task note" };
    const plan = { ...initial, tasks: [task], habits: [], snapshots: [], reviews: [] };
    const first = setCalendarNote(plan, 2027, "2027-12-31", " Cuối năm ");
    const second = setCalendarNote(first, 2027, "2027-02-06", "Tết");
    expect(second.calendarNotes).toEqual([{ date: "2027-02-06", text: "Tết" }, { date: "2027-12-31", text: "Cuối năm" }]);
    const edited = setCalendarNote(second, 2027, "2027-02-06", "Chúc Tết");
    expect(setCalendarNote(edited, 2027, "2027-02-06", "Chúc Tết")).toBe(edited);
    expect(edited.calendarNotes?.[0].text).toBe("Chúc Tết");
    expect(second.calendarNotes?.[0].text).toBe("Tết");
    expect(deleteSheet(edited, "family").calendarNotes).toEqual(edited.calendarNotes);
    for (const key of ["sheets", "tasks", "habits", "snapshots", "reviews"] as const) expect(edited[key]).toBe(plan[key]);
    const deleted = setCalendarNote(edited, 2027, "2027-02-06", null);
    expect(deleted.calendarNotes).toEqual([{ date: "2027-12-31", text: "Cuối năm" }]);
    expect(setCalendarNote(deleted, 2027, "2027-02-06", null)).toBe(deleted);
    expect(plan).not.toHaveProperty("calendarNotes");
    expect(validateAnnualPlan(JSON.parse(JSON.stringify(deleted)), 2027)).toEqual(deleted);
  });
  it("protects saved notes from destructive imports and accepts legacy documents", () => {
    const plan = defaultAnnualPlan();
    expect(validateAnnualPlan(plan, 2027)).toBe(plan);
    const noted = setCalendarNote(plan, 2027, "2027-01-01", "Nhắc việc");
    expect(canImportOverview(noted)).toBe(false);
    expect(canImportOverview(setCalendarNote(noted, 2027, "2027-01-01", null))).toBe(true);
  });
  it("validates real calendar dates, selected year, note length and explicit deletion", () => {
    const plan = defaultAnnualPlan();
    for (const date of ["2027-02-29", "2027-02-30", "2027-13-01", "2027-1-01", "2028-01-01"]) {
      expect(() => setCalendarNote(plan, 2027, date, "note")).toThrow();
    }
    for (const value of ["", "  ", "x".repeat(CALENDAR_NOTE_MAX + 1)]) expect(() => setCalendarNote(plan, 2027, "2027-01-01", value)).toThrow();
    const leap = setCalendarNote(plan, 2028, "2028-02-29", "x".repeat(CALENDAR_NOTE_MAX));
    expect(validateAnnualPlan(leap, 2028)).toBe(leap);
    expect(() => validateAnnualPlan(leap, 2027)).toThrow();
  });
  it("rejects duplicate dates and malformed stored notes", () => {
    const plan = defaultAnnualPlan();
    const note = { date: "2027-01-01", text: "note" };
    for (const calendarNotes of [null, {}, [note, note], [{ ...note, date: "2027-02-30" }], [{ ...note, text: "" }], [{ ...note, text: 1 }], [{ ...note, text: "x".repeat(501) }], Array.from({ length: 367 }, () => note)]) {
      expect(() => validateAnnualPlan({ ...plan, calendarNotes }, 2027)).toThrow();
    }
  });
  it("keeps notes alongside holidays, date-only tasks and lunar labels in the correct month", () => {
    const plan = defaultAnnualPlan();
    const task: PlannerTask = { id: "task", sheetId: "family", title: "Đi chơi", due: "2027-02-06", status: "todo", priority: "normal", note: "" };
    const months = buildAnnualCalendar(2027, "2027-02-06", [task], vietnamHolidays(2027).days, [{ date: "2027-02-06", text: "Tết" }, { date: "2027-01-01", text: "Năm mới" }, { date: "2028-01-01", text: "Khác năm" }]);
    expect(months.map(m => m.noteCount)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(months[1].cells.find(d => d?.date === task.due)).toMatchObject({ today: true, note: "Tết", tasks: [task], holiday: { kind: "holiday" }, lunar: { day: 1, month: 1 } });
  });
});
