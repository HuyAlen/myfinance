import { isValidISODate } from "@/src/lib/date/calendarDate";
import { habitCycle, shiftHabitDate } from "./annualHabit";
import {
  REVIEW_TEXT_FIELDS, type AnnualPlan, type KpiSnapshot, type PeriodReview, type PlannerHabit, type PlannerSheet,
  type PlannerTask, type Ratio, type ReviewStats, type ReviewTextField, type SnapshotState, type TaskCounts,
} from "./annualPlanner";
import { metricProgress } from "./annualPlannerDashboard";
import { periodRows, periodsOf, type Cadence, type Period } from "./annualSnapshot";

export type Timing = "past" | "current" | "future";
export function periodOf(year: number, cadence: Cadence, index: number): Period {
  return periodsOf(year, cadence)[index - 1];
}
export function periodTiming(period: Period, today: string): Timing {
  return period.start > today ? "future" : period.end < today ? "past" : "current";
}
/** Whole percent, or null when there is nothing to measure: never a fake 0%. */
export const percentOf = (achieved: number, total: number) => total ? Math.floor(achieved * 100 / total) : null;

const inside = (date: string, period: Period) => date !== "" && date >= period.start && date <= period.end;
/** Tasks have no completion date, so a period owns tasks by deadline. A task
 * carried out of the period stays visible there as carried, never as done. */
export function periodTasks(tasks: readonly PlannerTask[], period: Period) {
  const due = tasks.filter(t => inside(t.due, period));
  const carried = tasks.filter(t => !inside(t.due, period) && t.carriedFrom?.some(date => inside(date, period)));
  return { due, carried };
}
function countTasks(tasks: readonly PlannerTask[], period: Period, today: string): TaskCounts {
  const { due, carried } = periodTasks(tasks, period);
  const done = due.filter(t => t.status === "done").length;
  return { total: due.length + carried.length, done, open: due.length - done, carried: carried.length, overdue: due.filter(t => t.status !== "done" && t.due < today).length };
}

/** Cadence cycles that end inside the period and already have an outcome. An
 * unfinished cycle is not a miss and a future one is not evaluated. */
export function habitResult(habit: PlannerHabit, year: number, period: Period, today: string): Ratio {
  let achieved = 0, total = 0;
  const last = habit.endDate || `${year}-12-31`;
  // Start at the cycle containing the period start; earlier cycles cannot end inside it.
  for (let anchor = habit.startDate > period.start ? habit.startDate : period.start; anchor <= last && anchor <= period.end;) {
    const cycle = habitCycle(habit, year, anchor, today);
    if (cycle.end >= period.start && cycle.end <= period.end && (cycle.state === "achieved" || cycle.state === "missed")) {
      total++;
      if (cycle.state === "achieved") achieved++;
    }
    anchor = shiftHabitDate(cycle.end, 1);
  }
  return { achieved, total };
}

export type SheetReview = {
  sheet: PlannerSheet; tasks: TaskCounts; habit: Ratio;
  /** Null when the period has no verifiable KPI result. */
  kpi: SnapshotState | null;
  record: KpiSnapshot | null; previousRecord: KpiSnapshot | null;
};
export type PeriodStats = { period: Period; timing: Timing; tasks: TaskCounts; habit: Ratio; kpi: Ratio; sheets: SheetReview[] };

const add = <T extends Record<string, number>>(a: T, b: T) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + b[k]])) as T;

/** `records` must already be limited to the visible owner and workspace. */
export function periodStats(plan: AnnualPlan, records: readonly KpiSnapshot[], year: number, cadence: Cadence, index: number, today: string): PeriodStats {
  const period = periodOf(year, cadence, index);
  const timing = periodTiming(period, today);
  const sheets = plan.sheets.map(sheet => {
    const habit = (plan.habits ?? []).filter(h => h.sheetId === sheet.id).reduce((sum, h) => add(sum, habitResult(h, year, period, today)), { achieved: 0, total: 0 });
    const tasks = countTasks(plan.tasks.filter(t => t.sheetId === sheet.id), period, today);
    // One record per period: cumulative flow snapshots are never added up.
    const rows = periodRows(records.filter(r => r.sheetId === sheet.id), year, cadence);
    const record = timing === "future" ? null : rows[index - 1].record;
    let kpi: SnapshotState | null = record?.state ?? null;
    // Manual KPIs keep no history, so only the period containing today has one.
    if (!record && timing === "current" && !sheet.metricLink) {
      const manual = metricProgress(sheet).state;
      if (manual === "achieved" || manual === "not-achieved") kpi = manual;
    }
    return { sheet, tasks, habit: timing === "future" ? { achieved: 0, total: 0 } : habit, kpi, record, previousRecord: index > 1 ? rows[index - 2].record : null };
  });
  return {
    period, timing, sheets,
    tasks: sheets.reduce((sum, s) => add(sum, s.tasks), { total: 0, done: 0, open: 0, overdue: 0, carried: 0 }),
    habit: sheets.reduce((sum, s) => add(sum, s.habit), { achieved: 0, total: 0 }),
    kpi: { achieved: sheets.filter(s => s.kpi === "achieved").length, total: sheets.filter(s => s.kpi !== null).length },
  };
}

/** Rates for one period; a period that has not started has none. */
export function periodRates(stats: PeriodStats) {
  const started = stats.timing !== "future";
  return {
    tasks: started ? percentOf(stats.tasks.done, stats.tasks.total) : null,
    habit: started ? percentOf(stats.habit.achieved, stats.habit.total) : null,
    kpi: started ? percentOf(stats.kpi.achieved, stats.kpi.total) : null,
  };
}
export type Trend = "up" | "down" | "flat";
export function trend(current: number | null, previous: number | null): { direction: Trend; delta: number } | null {
  if (current === null || previous === null) return null;
  const delta = current - previous;
  return { delta, direction: delta > 0 ? "up" : delta < 0 ? "down" : "flat" };
}
/** Values are comparable only when both records measure the same thing. */
export function financialChange(record: KpiSnapshot | null, previous: KpiSnapshot | null) {
  if (!record || !previous || record.source !== previous.source || record.refId !== previous.refId ||
      record.direction !== previous.direction || record.currency !== previous.currency) return null;
  return { value: record.value - previous.value, targetChanged: record.target !== previous.target };
}

/** Plain reasons, not a score: there is no agreed weighting. */
export function improvementReasons(review: SheetReview, timing: Timing): string[] {
  if (timing === "future") return [];
  const reasons: string[] = [];
  if (review.tasks.overdue) reasons.push(`${review.tasks.overdue} việc quá hạn`);
  if (review.tasks.carried) reasons.push(`${review.tasks.carried} việc đã chuyển tiếp`);
  if (review.kpi === "exceeded") reasons.push("KPI vượt giới hạn");
  if (review.kpi === "not-achieved") reasons.push("KPI chưa đạt");
  if (review.habit.total > review.habit.achieved) reasons.push(`${review.habit.total - review.habit.achieved} kỳ thói quen chưa đạt`);
  return reasons;
}

export function captureReviewStats(stats: PeriodStats, scope: string, now: Date): ReviewStats {
  return {
    at: now.toISOString(), scope, tasks: stats.tasks, habit: stats.habit, kpi: stats.kpi,
    finance: stats.sheets.flatMap(({ sheet, record }) => record ? [{
      sheetId: sheet.id, sheet: sheet.name, label: record.label, source: record.source, value: record.value,
      target: record.target, direction: record.direction, state: record.state, kind: record.kind, asOf: record.asOf,
    }] : []),
  };
}

export type ReviewDraft = Record<ReviewTextField, string> & { rating: number | null; sheetNotes: Record<string, string> };
export function draftOf(review?: PeriodReview): ReviewDraft {
  return {
    ...(Object.fromEntries(REVIEW_TEXT_FIELDS.map(field => [field, review?.[field] ?? ""])) as Record<ReviewTextField, string>),
    rating: review?.rating ?? null, sheetNotes: { ...review?.sheetNotes },
  };
}
export const findReview = (plan: AnnualPlan, key: string) => plan.reviews?.find(r => r.key === key);

/** Saved figures stay as they were unless the user asks for new ones, either by
 * ticking refresh or by marking the period reviewed. */
export function saveReview(plan: AnnualPlan, input: {
  key: string; draft: ReviewDraft; status: "draft" | "done"; baseUpdatedAt: string | null; current: ReviewStats; refreshStats: boolean; now: Date;
}): AnnualPlan {
  const existing = findReview(plan, input.key);
  if ((existing?.updatedAt ?? null) !== input.baseUpdatedAt) throw new Error("Bản tổng kết đã được sửa ở nơi khác. Hãy xem bản đã lưu trước khi ghi.");
  const completing = input.status === "done" && existing?.status !== "done";
  const review: PeriodReview = {
    ...input.draft, key: input.key, status: input.status, updatedAt: input.now.toISOString(),
    completedAt: input.status === "done" ? (completing ? input.now.toISOString() : existing?.completedAt ?? null) : null,
    stats: existing && !input.refreshStats && !completing ? existing.stats : input.current,
  };
  return { ...plan, reviews: [...(plan.reviews ?? []).filter(r => r.key !== input.key), review] };
}
/** Reopening keeps the text and the saved figures. */
export function reopenReview(plan: AnnualPlan, key: string, now: Date): AnnualPlan {
  return { ...plan, reviews: (plan.reviews ?? []).map(r => r.key === key ? { ...r, status: "draft" as const, completedAt: null, updatedAt: now.toISOString() } : r) };
}

/** Open tasks whose deadline falls in a period that has started. */
export function carryCandidates(plan: AnnualPlan, period: Period, today: string) {
  return periodTiming(period, today) === "future" ? [] : periodTasks(plan.tasks, period).due.filter(t => t.status !== "done");
}
/** Suggested new deadline: the end of the next period, never in the past. Null
 * when the plan year has no later date; another year is a separate plan. */
export function suggestedDue(year: number, cadence: Cadence, index: number, today: string): string | null {
  const periods = periodsOf(year, cadence);
  const end = (periods[index] ?? periods[index - 1]).end;
  const date = end > today ? end : today;
  return date > periods[index - 1].start && date <= `${year}-12-31` ? date : null;
}
/** Only moves deadlines of the chosen tasks; nothing is copied or deleted. */
export function carryForward(plan: AnnualPlan, moves: readonly { id: string; due: string }[], year: number, today: string): AnnualPlan {
  const wanted = new Map(moves.map(m => [m.id, m.due]));
  if (!wanted.size || wanted.size !== moves.length) throw new Error("Chọn mỗi công việc một lần.");
  let moved = 0;
  const tasks = plan.tasks.map(task => {
    const due = wanted.get(task.id);
    if (due === undefined) return task;
    if (task.status === "done") throw new Error(`"${task.title}" đã hoàn thành.`);
    if (!isValidISODate(due) || !due.startsWith(year + "-") || due <= task.due || due < today) {
      throw new Error(`Hạn mới của "${task.title}" phải sau hạn cũ, từ hôm nay và trong năm ${year}.`);
    }
    moved++;
    return { ...task, due, carriedFrom: task.due ? [...new Set([...(task.carriedFrom ?? []), task.due])].slice(-24) : task.carriedFrom };
  });
  if (moved !== wanted.size) throw new Error("Công việc không còn tồn tại.");
  return { ...plan, tasks };
}
