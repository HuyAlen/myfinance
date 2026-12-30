import { isValidISODate } from "@/src/lib/date/calendarDate";
import { sortTasks, type AnnualPlan, type PlannerSheet, type PlannerTask } from "./annualPlanner";

/** A missing detail row cannot be counted as done. The planned total is never
 * smaller than the number of known rows, even when the import was incomplete. */
export function goalProgress(sheet: PlannerSheet, tasks: readonly PlannerTask[]) {
  const entered = tasks.length;
  const planned = Math.max(sheet.plannedTasks ?? 0, entered);
  const done = tasks.filter(t => t.status === "done").length;
  const doing = tasks.filter(t => t.status === "doing").length;
  return {
    entered, planned, done, doing, todo: entered - done - doing,
    missing: planned - entered,
    percent: planned ? Math.floor(done * 100 / planned) : null,
  };
}

export function taskProgress(plan: AnnualPlan) {
  const sheets = plan.sheets.map(sheet => ({
    sheet, ...goalProgress(sheet, plan.tasks.filter(t => t.sheetId === sheet.id)),
  }));
  const totals = sheets.reduce((total, sheet) => ({
    entered: total.entered + sheet.entered,
    planned: total.planned + sheet.planned,
    done: total.done + sheet.done,
    doing: total.doing + sheet.doing,
    todo: total.todo + sheet.todo,
    missing: total.missing + sheet.missing,
  }), { entered: 0, planned: 0, done: 0, doing: 0, todo: 0, missing: 0 });
  return { ...totals, percent: totals.planned ? Math.floor(totals.done * 100 / totals.planned) : null, sheets };
}

type NumericMetric = { value: number; unit: "number" | "percent" };
/** Accept plain numeric and percent values, with comma or dot decimal separator.
 * Ambiguous grouping (e.g. 1.000), scientific notation and text stay manual.
 * Never guess a unit, convert percentages, or coerce an empty cell into zero. */
export function parseMetricValue(raw: string): NumericMetric | null {
  const m = /^(-?\d+(?:[.,]\d{1,2})?)\s*(%)?$/.exec(raw.trim());
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER
    ? { value, unit: m[2] ? "percent" : "number" } : null;
}

export type MetricResult = { state: "unset" | "manual" | "achieved" | "not-achieved"; percent: number | null };
export function metricProgress(sheet: PlannerSheet): MetricResult {
  if (!sheet.metricLabel.trim()) return { state: "unset", percent: null };
  const current = parseMetricValue(sheet.metricCurrent);
  const target = parseMetricValue(sheet.metricTarget);
  if (!current || !target || current.unit !== target.unit) return { state: "manual", percent: null };
  const atMost = sheet.metricDirection === "atMost";
  const achieved = atMost ? current.value <= target.value : current.value >= target.value;
  // A cap, zero or negative target has no meaningful completion ratio.
  // The threshold can still be evaluated directly; don't invent a percent.
  const percent = !atMost && target.value > 0
    ? Math.min(100, Math.max(0, Math.floor(current.value / target.value * 100)))
    : null;
  return { state: achieved ? "achieved" : "not-achieved", percent };
}

export type DeadlineBucket = "overdue" | "today" | "upcoming" | "later" | "undated" | "done";
export type DeadlineFilter = "open" | "all" | DeadlineBucket | "todo" | "doing";
export const DEADLINE_FILTERS: readonly { key: DeadlineFilter; label: string }[] = [
  { key: "open", label: "Còn việc" }, { key: "all", label: "Tất cả" },
  { key: "overdue", label: "Quá hạn" }, { key: "today", label: "Hôm nay" },
  { key: "upcoming", label: "7 ngày tới" }, { key: "later", label: "Sau 7 ngày" },
  { key: "undated", label: "Chưa có hạn" }, { key: "doing", label: "Đang làm" },
  { key: "todo", label: "Chưa làm" }, { key: "done", label: "Hoàn thành" },
];

/** Calendar-day arithmetic on already validated date-only values, not elapsed
 * local-midnight hours, so leap days and DST don't change deadline buckets. */
export function daysUntil(due: string, today: string): number | null {
  if (!isValidISODate(due) || !isValidISODate(today)) return null;
  return (Date.parse(due) - Date.parse(today)) / 86_400_000;
}
export function deadlineBucket(task: PlannerTask, today: string): DeadlineBucket {
  if (task.status === "done") return "done";
  const days = daysUntil(task.due, today);
  if (days === null) return "undated";
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "upcoming";
  return "later";
}
export function deadlineText(task: PlannerTask, today: string): string | null {
  const bucket = deadlineBucket(task, today);
  const days = daysUntil(task.due, today);
  if (bucket === "overdue" && days !== null) return `Quá hạn ${-days} ngày`;
  if (bucket === "today") return "Đến hạn hôm nay";
  if ((bucket === "upcoming" || bucket === "later") && days !== null) return `Còn ${days} ngày`;
  return null;
}
export function matchesDeadline(task: PlannerTask, today: string, filter: DeadlineFilter) {
  if (filter === "all") return true;
  if (filter === "open") return task.status !== "done";
  if (filter === "doing" || filter === "todo") return task.status === filter;
  return deadlineBucket(task, today) === filter;
}
export function deadlineCounts(tasks: readonly PlannerTask[], today: string) {
  const counts: Record<DeadlineFilter, number> = { all: tasks.length, open: 0, overdue: 0, today: 0, upcoming: 0, later: 0, undated: 0, done: 0, todo: 0, doing: 0 };
  for (const task of tasks) {
    counts[deadlineBucket(task, today)]++;
    if (task.status !== "done") { counts.open++; counts[task.status]++; }
  }
  return counts;
}
const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("vi").replaceAll("đ", "d");
export function filteredDeadlineTasks(plan: AnnualPlan, today: string, filters: { filter: DeadlineFilter; sheetId?: string; month?: number | null; date?: string | null; query?: string }) {
  const query = fold(filters.query?.trim() ?? "");
  const sheetNames = new Map(plan.sheets.map(sheet => [sheet.id, sheet.name]));
  return sortTasks(plan.tasks.filter(task => {
    if (filters.sheetId && task.sheetId !== filters.sheetId) return false;
    if (filters.date && task.due !== filters.date) return false;
    if (filters.month && (!task.due || Number(task.due.slice(5, 7)) !== filters.month)) return false;
    if (!matchesDeadline(task, today, filters.filter)) return false;
    return !query || fold(`${task.title} ${task.note} ${sheetNames.get(task.sheetId) ?? ""}`).includes(query);
  }));
}
export function monthlyDeadlines(tasks: readonly PlannerTask[]) {
  const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, total: 0, done: 0 }));
  for (const task of tasks) {
    if (!isValidISODate(task.due)) continue;
    const month = months[Number(task.due.slice(5, 7)) - 1];
    month.total++;
    if (task.status === "done") month.done++;
  }
  return months;
}
