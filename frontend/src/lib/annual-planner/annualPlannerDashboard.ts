import { isValidISODate } from "@/src/lib/date/calendarDate";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { sortTasks, type AnnualPlan, type MetricUnit, type PlannerSheet, type PlannerTask } from "./annualPlanner";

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
type Reading = { kind: "value"; value: number; unit: MetricUnit } | { kind: "empty" | "invalid" | "mismatch" };
export const METRIC_UNIT_LABELS: Record<MetricUnit, string> = {
  number: "Số", times: "Lần", days: "Ngày", hours: "Giờ", percent: "Phần trăm (%)", vnd: "VND", text: "Văn bản",
};
const SUFFIXES: readonly [RegExp, MetricUnit][] = [
  [/\s*%$/, "percent"], [/\s*(₫|đ|vnd)$/i, "vnd"], [/\s*lần$/i, "times"], [/\s*ngày$/i, "days"], [/\s*giờ$/i, "hours"],
];
const safe = (value: number) => Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER;

/** Without a confirmed unit only plain numbers and percent are read, so an
 * ambiguous "1.000" is never guessed. Thousands separators are accepted only
 * for a confirmed VND KPI. An empty cell is never zero. */
function readMetric(raw: string, unit?: MetricUnit): Reading {
  let body = raw.normalize("NFC").trim();
  if (!body) return { kind: "empty" };
  if (unit === "text") return { kind: "invalid" };
  const suffix = SUFFIXES.find(([pattern]) => pattern.test(body));
  if (suffix) {
    body = body.replace(suffix[0], "");
    if (unit ? suffix[1] !== unit : suffix[1] !== "percent") {
      return { kind: unit && /^-?[\d.,]+$/.test(body) ? "mismatch" : "invalid" };
    }
  }
  let digits: string;
  if (unit === "vnd") {
    if (!/^-?(\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(body)) return { kind: "invalid" };
    digits = body.replace(/[.,]/g, "");
  } else {
    if (!/^-?\d+(?:[.,]\d{1,2})?$/.test(body)) return { kind: "invalid" };
    digits = body.replace(",", ".");
  }
  const value = Number(digits);
  return safe(value) ? { kind: "value", value, unit: unit ?? (suffix ? "percent" : "number") } : { kind: "invalid" };
}

export function parseMetricValue(raw: string): NumericMetric | null {
  const read = readMetric(raw);
  return read.kind === "value" ? { value: read.value, unit: read.unit as NumericMetric["unit"] } : null;
}

/** Display only; the stored text is never rewritten. Unreadable input is shown as typed. */
export function formatMetricValue(raw: string, unit?: MetricUnit, withUnit = false): string {
  const text = raw.trim();
  if (!text) return "—";
  if (!unit) return text;
  const read = readMetric(text, unit);
  if (read.kind !== "value") return text;
  if (unit === "vnd") return formatVND(read.value);
  const number = read.value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  if (unit === "percent") return number + "%";
  return withUnit && unit !== "number" ? `${number} ${METRIC_UNIT_LABELS[unit].toLocaleLowerCase("vi")}` : number;
}

/** A hint for the editor only. It is applied when the user confirms it. */
export function suggestMetricUnit(sheet: PlannerSheet): MetricUnit | null {
  const label = sheet.metricLabel.normalize("NFC").toLocaleLowerCase("vi");
  const values = `${sheet.metricCurrent} ${sheet.metricTarget}`;
  const word = (words: string) => new RegExp(`(^|[^\\p{L}])(${words})($|[^\\p{L}])`, "u").test(label);
  if (values.includes("%") || label.includes("%") || word("tỷ lệ|tỉ lệ|phần trăm|win ?rate")) return "percent";
  if (word("giờ")) return "hours";
  if (word("ngày")) return "days";
  if (word("lần|buổi|chuyến")) return "times";
  if (word("vnd|tiền|quỹ|thu nhập|tiết kiệm|số dư")) return "vnd";
  return null;
}

export type MetricState = "unset" | "text" | "no-current" | "no-target" | "invalid" | "mismatch" | "future" | "achieved" | "not-achieved";
export type MetricResult = { state: MetricState; percent: number | null; over?: boolean };
/** `period` marks a plan year that has not started, which can neither pass nor fail. */
export function metricProgress(sheet: PlannerSheet, period?: { year: number; today: string }): MetricResult {
  const none = (state: MetricState): MetricResult => ({ state, percent: null });
  if (!sheet.metricLabel.trim()) return none("unset");
  if (sheet.metricUnit === "text") return none(sheet.metricCurrent.trim() ? "text" : "no-current");
  const current = readMetric(sheet.metricCurrent, sheet.metricUnit);
  const target = readMetric(sheet.metricTarget, sheet.metricUnit);
  if (current.kind === "invalid" || target.kind === "invalid") return none("invalid");
  if (current.kind === "mismatch" || target.kind === "mismatch") return none("mismatch");
  if (target.kind !== "value") return none("no-target");
  if (current.kind !== "value") return none("no-current");
  if (current.unit !== target.unit) return none("mismatch");
  if (period && period.today < `${period.year}-01-01`) return none("future");
  const atMost = sheet.metricDirection === "atMost";
  const achieved = atMost ? current.value <= target.value : current.value >= target.value;
  // A cap, zero or negative target has no meaningful completion ratio.
  // The threshold can still be evaluated directly; don't invent a percent.
  const percent = !atMost && target.value > 0
    ? Math.min(100, Math.max(0, Math.floor(current.value / target.value * 100)))
    : null;
  return { state: achieved ? "achieved" : "not-achieved", percent, over: atMost ? !achieved : current.value > target.value };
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
