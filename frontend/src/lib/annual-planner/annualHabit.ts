import { getMonthDateRange, isValidISODate } from "@/src/lib/date/calendarDate";
import { type AnnualPlan, type HabitFrequency, type PlannerHabit } from "./annualPlanner";

export type HabitView = "day" | "week" | "month";
export const HABIT_FREQUENCIES: Record<HabitFrequency, { label: string; unit: string; view: HabitView; defaultTarget: number }> = {
  daily: { label: "Hằng ngày", unit: "ngày", view: "day", defaultTarget: 1 },
  weekly: { label: "Hằng tuần", unit: "tuần", view: "week", defaultTarget: 3 },
  monthly: { label: "Hằng tháng", unit: "tháng", view: "month", defaultTarget: 12 },
};
const DAY = 86_400_000;
const yearStart = (year: number) => `${year}-01-01`;
const yearEnd = (year: number) => `${year}-12-31`;
const earlier = (a: string, b: string) => a < b ? a : b;
const later = (a: string, b: string) => a > b ? a : b;

/** Date-only arithmetic, including week/month boundaries; no UTC conversion of local today. */
export function shiftHabitDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}
export function clampHabitDate(year: number, date: string): string {
  return earlier(yearEnd(year), later(yearStart(year), date));
}
export function habitWeekday(date: string): number {
  return (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7;
}
export function habitViewRange(year: number, anchor: string, view: HabitView): { start: string; end: string; dates: string[] } {
  const date = clampHabitDate(year, anchor);
  let start = date, end = date;
  if (view === "week") {
    start = shiftHabitDate(date, -habitWeekday(date));
    end = shiftHabitDate(start, 6);
  } else if (view === "month") {
    const range = getMonthDateRange(date.slice(0, 7))!;
    start = range.dateFrom; end = range.dateTo;
  }
  start = later(start, yearStart(year)); end = earlier(end, yearEnd(year));
  const dates = Array.from({ length: Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1 }, (_, i) => shiftHabitDate(start, i));
  return { start, end, dates };
}
export function navigateHabitDate(year: number, anchor: string, view: HabitView, delta: -1 | 1) {
  if (view !== "month") return clampHabitDate(year, shiftHabitDate(anchor, delta * (view === "week" ? 7 : 1)));
  const month = Number(anchor.slice(5, 7)) + delta;
  if (month < 1) return yearStart(year);
  if (month > 12) return yearEnd(year);
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const range = getMonthDateRange(key)!;
  return earlier(`${key}-${anchor.slice(8, 10)}`, range.dateTo);
}
export function isHabitScheduled(habit: PlannerHabit, date: string) {
  return date >= habit.startDate && (!habit.endDate || date <= habit.endDate);
}
export function canCheckHabit(habit: PlannerHabit, year: number, date: string, today: string) {
  return isValidISODate(date) && date.startsWith(year + "-") && date <= today && isHabitScheduled(habit, date);
}
export function toggleHabitDate(habit: PlannerHabit, year: number, date: string, today: string): PlannerHabit {
  if (!canCheckHabit(habit, year, date, today)) return habit;
  return { ...habit, doneDates: habit.doneDates.includes(date) ? habit.doneDates.filter(d => d !== date) : [...habit.doneDates, date].sort() };
}

export type HabitCycle = { start: string; end: string; target: number; done: number; percent: number | null; state: "inactive" | "upcoming" | "open" | "achieved" | "missed" };
/** Weekly goals use distinct active days, Monday-Sunday; monthly goals use calendar months.
 * Cap targets only when the actual eligible cycle has fewer days (short month or start/end/year boundary).
 * Future days contribute neither check-ins nor premature missed status. */
export function habitCycle(habit: PlannerHabit, year: number, anchor: string, today: string): HabitCycle {
  const range = habitViewRange(year, anchor, HABIT_FREQUENCIES[habit.frequency].view);
  const start = later(range.start, habit.startDate), end = earlier(range.end, habit.endDate || yearEnd(year));
  if (start > end) return { start, end, target: 0, done: 0, percent: null, state: "inactive" };
  const available = Math.round((Date.parse(end) - Date.parse(start)) / DAY) + 1;
  const target = Math.min(habit.target, available);
  const done = habit.doneDates.filter(d => d >= start && d <= end && d <= today).length;
  const state = start > today ? "upcoming" : done >= target ? "achieved" : end < today ? "missed" : "open";
  return { start, end, target, done, percent: Math.min(100, Math.floor(done * 100 / target)), state };
}

/** Current streak counts successful consecutive cadence periods in this plan
 * year. An unfinished current period is not yet a failure; a closed miss breaks it. */
export function habitStreak(habit: PlannerHabit, year: number, today: string): number {
  let anchor = earlier(earlier(today, yearEnd(year)), habit.endDate || yearEnd(year));
  if (anchor < habit.startDate || anchor < yearStart(year)) return 0;
  let count = 0, first = true;
  while (anchor >= habit.startDate && anchor >= yearStart(year)) {
    const cycle = habitCycle(habit, year, anchor, today);
    if (cycle.state === "achieved") count++;
    else if (!(first && cycle.state === "open")) break;
    first = false;
    anchor = shiftHabitDate(cycle.start, -1);
  }
  return count;
}
export function habitOverview(plan: AnnualPlan, year: number, today: string) {
  const habits = plan.habits ?? [];
  const current = today.startsWith(year + "-");
  const active = current ? habits.filter(h => isHabitScheduled(h, today)) : [];
  return {
    total: habits.length, active: active.length, checkIns: active.filter(h => h.doneDates.includes(today)).length,
    achieved: active.filter(h => habitCycle(h, year, today, today).state === "achieved").length,
    current,
  };
}
