/** Pure reminder rules. Nothing here writes data or reads financial ledgers. */
import type { PlannerReminderGroup, PlannerReminderSettings } from "@/src/lib/notifications/plannerReminderSettings";
import { SOURCE_META } from "./annualFinance";
import { habitCycle, isHabitScheduled, shiftHabitDate } from "./annualHabit";
import type { AnnualPlan, PlannerSheet, SheetColor } from "./annualPlanner";
import { findReview, periodTasks } from "./annualReview";
import { periodsOf, visibleSnapshots, type Cadence } from "./annualSnapshot";

export type ReminderFocus = { year: number; kind: "task" | "habit" | "kpi" | "review"; id: string };
export type Reminder = ReminderFocus & {
  /** Stable per occurrence, so read state survives reloads and recurrences are new. */
  key: string; group: PlannerReminderGroup; sheetId: string | null; sheetName: string; color: SheetColor;
  title: string; detail: string; date: string;
};
export const SHEET_DOTS: Record<SheetColor, string> = {
  pink: "bg-pink-500", emerald: "bg-emerald-500", blue: "bg-blue-500", violet: "bg-violet-500",
  amber: "bg-amber-500", cyan: "bg-cyan-500", slate: "bg-slate-500",
};
/** Years whose plans can raise a reminder today: last year, this year, and next
 * year only once the lead time reaches past 31 December. */
export function reminderYears(today: string, leadDays: number): number[] {
  const year = Number(today.slice(0, 4));
  return Number(shiftHabitDate(today, leadDays).slice(0, 4)) > year ? [year - 1, year, year + 1] : [year - 1, year];
}
const GROUP_ORDER: PlannerReminderGroup[] = ["overdue", "today", "habit", "upcoming", "kpi", "review"];
const shortDate = (date: string) => date.split("-").reverse().join("/");

export function reminderHref({ year, kind, id }: ReminderFocus) {
  return `/annual-planner?year=${year}&focus=${kind}&id=${encodeURIComponent(id)}`;
}
export function parseReminderFocus(params: { get(name: string): string | null }): ReminderFocus | null {
  const year = Number(params.get("year")), kind = params.get("focus"), id = params.get("id");
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !id || id.length > 80 ||
      (kind !== "task" && kind !== "habit" && kind !== "kpi" && kind !== "review")) return null;
  return { year, kind, id };
}

export type YearPlan = { year: number; plan: AnnualPlan };
type Context = { today: string; owner: string; scope: string | null; settings: PlannerReminderSettings };

/** The calendar period that ended most recently. Older ones are not repeated. */
function lastEndedPeriod(cadence: Cadence, today: string) {
  const year = Number(today.slice(0, 4));
  const ended = [...periodsOf(year - 1, cadence).map(p => ({ year: year - 1, period: p })), ...periodsOf(year, cadence).map(p => ({ year, period: p }))]
    .filter(item => item.period.end < today);
  return ended.at(-1)!;
}

export function buildReminders(plans: readonly YearPlan[], { today, owner, scope, settings }: Context): Reminder[] {
  const reminders: Reminder[] = [];
  const horizon = shiftHabitDate(today, settings.leadDays);
  const currentYear = Number(today.slice(0, 4));
  for (const { year, plan } of plans) {
    // A plan that has not started only announces deadlines inside the lead time.
    if (year > Number(horizon.slice(0, 4))) continue;
    const sheets = new Map(plan.sheets.map(s => [s.id, s]));
    const add = (group: PlannerReminderGroup, sheet: PlannerSheet | null, item: Omit<Reminder, "year" | "group" | "sheetId" | "sheetName" | "color" | "key">, stamp: string) => {
      if (settings[group]) reminders.push({
        ...item, year, group, sheetId: sheet?.id ?? null, sheetName: sheet?.name ?? "Tổng kết", color: sheet?.color ?? "slate",
        key: `plan:${year}:${group}:${item.id}:${stamp}`,
      });
    };

    for (const task of plan.tasks) {
      const sheet = sheets.get(task.sheetId);
      if (!sheet || task.status === "done" || !task.due || task.due > horizon) continue;
      const group = task.due < today ? "overdue" : task.due === today ? "today" : "upcoming";
      const detail = group === "today" ? "Đến hạn hôm nay" : group === "overdue" ? `Quá hạn từ ${shortDate(task.due)}` : `Đến hạn ${shortDate(task.due)}`;
      add(group, sheet, { kind: "task", id: task.id, title: task.title, detail, date: task.due }, task.due);
    }

    if (year === currentYear) for (const habit of plan.habits ?? []) {
      const sheet = sheets.get(habit.sheetId);
      if (!sheet || !isHabitScheduled(habit, today)) continue;
      const cycle = habitCycle(habit, year, today, today);
      if (cycle.state !== "open") continue;
      const unit = habit.frequency === "daily" ? "hôm nay" : habit.frequency === "weekly" ? "tuần này" : "tháng này";
      add("habit", sheet, { kind: "habit", id: habit.id, title: habit.title, detail: `Thói quen ${unit}: ${cycle.done}/${cycle.target}`, date: today }, cycle.start);
    }

    if (year > currentYear) continue;
    const records = visibleSnapshots(plan, owner, scope);
    for (const sheet of plan.sheets) {
      const link = sheet.metricLink;
      if (!link || !scope || link.scope !== scope) continue;
      const own = records.filter(r => r.sheetId === sheet.id && r.source === link.source && r.refId === link.refId);
      const months = periodsOf(year, "month");
      const ended = months.filter(m => m.end < today).at(-1);
      const title = sheet.metricLabel || sheet.name;
      // Only past flow figures can be reconstructed, and only for a KPI already being tracked then.
      if (ended && SOURCE_META[link.source].kind === "flow" && own.some(r => r.asOf <= ended.end) && !own.some(r => r.kind === "closing" && r.asOf === ended.end)) {
        add("kpi", sheet, { kind: "kpi", id: sheet.id, title, detail: `Chưa chốt ${ended.label.toLowerCase()}/${year}`, date: ended.end }, "close-" + ended.end);
      }
      const month = months.find(m => m.start <= today && today <= m.end);
      if (month && month.end <= horizon && !own.some(r => r.asOf >= month.start && r.asOf <= month.end)) {
        add("kpi", sheet, { kind: "kpi", id: sheet.id, title, detail: `Chưa ghi nhận ${month.label.toLowerCase()}/${year}`, date: month.end }, "record-" + month.end);
      }
    }
  }

  for (const cadence of ["month", "quarter", "year"] as const) {
    const { year, period } = lastEndedPeriod(cadence, today);
    const plan = plans.find(p => p.year === year)?.plan;
    if (!plan || !settings.review || findReview(plan, period.key)?.status === "done") continue;
    const { due, carried } = periodTasks(plan.tasks, period);
    // Nothing was planned or recorded: there is nothing to review.
    const active = due.length + carried.length > 0 || (plan.habits ?? []).some(h => h.startDate <= period.end && (!h.endDate || h.endDate >= period.start)) ||
      visibleSnapshots(plan, owner, scope).some(r => r.asOf >= period.start && r.asOf <= period.end);
    if (!active) continue;
    const label = cadence === "year" ? period.label.toLowerCase() : `${period.label.toLowerCase()}/${year}`;
    reminders.push({
      year, group: "review", kind: "review", id: period.key, sheetId: null, sheetName: "Tổng kết", color: "slate",
      key: `plan:${year}:review:${period.key}`, title: `Tổng kết ${label}`, detail: "Kỳ đã kết thúc, chưa tổng kết", date: period.end,
    });
  }
  return reminders.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}
