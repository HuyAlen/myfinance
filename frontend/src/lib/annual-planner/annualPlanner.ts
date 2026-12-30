import { isValidISODate } from "@/src/lib/date/calendarDate";

export const SHEET_COLORS = ["pink", "emerald", "blue", "violet", "amber", "cyan", "slate"] as const;
export type SheetColor = typeof SHEET_COLORS[number];
export type TaskStatus = "todo" | "doing" | "done";
export type Priority = "normal" | "high";
export type MetricDirection = "atLeast" | "atMost";
export const FINANCIAL_SOURCES = ["wallet", "savings", "goal", "income", "expense", "investment", "debt"] as const;
export type FinancialSource = typeof FINANCIAL_SOURCES[number];
/** P3: read-only binding of a sheet KPI to finance data. The time range is the
 * plan year. Manual metric fields stay untouched so unlinking restores them. */
export type MetricLink = {
  source: FinancialSource;
  /** Wallet, saving, goal, category, investment or debt id. Empty means all. */
  refId: string;
  target: number;
  direction: MetricDirection;
  currency: "VND";
  /** Finance workspace owner at link time; another workspace never substitutes. */
  scope: string;
};
export type SnapshotState = "achieved" | "not-achieved" | "exceeded";
/** P3.1: append-only record of one linked KPI. The link fields are copied so
 * later changes to the sheet never rewrite history. */
export type KpiSnapshot = MetricLink & {
  id: string; sheetId: string; label: string; refName: string; owner: string;
  /** "closing" is a finished period recomputed from dated ledger rows. */
  kind: "observed" | "closing";
  /** Local calendar date the value represents. */
  asOf: string;
  recordedAt: string;
  value: number; percent: number | null; state: SnapshotState;
};
export const MAX_SNAPSHOTS = 600;
/** One record per sheet, date and configuration. */
export function snapshotKey(s: KpiSnapshot) {
  return [s.sheetId, s.kind, s.asOf, s.source, s.refId, s.target, s.direction, s.scope].join("|");
}
export const REVIEW_TEXT_FIELDS = ["achievements", "wentWell", "wentBadly", "difficulties", "lessons", "priorities"] as const;
export type ReviewTextField = typeof REVIEW_TEXT_FIELDS[number];
export const REVIEW_TEXT_MAX = 2000;
export type Ratio = { achieved: number; total: number };
export type TaskCounts = { total: number; done: number; open: number; overdue: number; carried: number };
/** P4: figures as they were when the review was saved. */
export type ReviewStats = {
  at: string; scope: string; tasks: TaskCounts; habit: Ratio; kpi: Ratio;
  finance: { sheetId: string; sheet: string; label: string; source: FinancialSource; value: number; target: number; direction: MetricDirection; state: SnapshotState; kind: "observed" | "closing"; asOf: string }[];
};
export type PeriodReview = Record<ReviewTextField, string> & {
  /** "month-1".."month-12", "quarter-1".."quarter-4" or "year-1". */
  key: string; rating: number | null; sheetNotes: Record<string, string>;
  status: "draft" | "done"; updatedAt: string; completedAt: string | null; stats: ReviewStats;
};
/** Unit of a manual KPI, chosen by the user; absent on older plans. */
export const METRIC_UNITS = ["number", "times", "days", "hours", "percent", "vnd", "text"] as const;
export type MetricUnit = typeof METRIC_UNITS[number];
export type PlannerSheet = {
  id: string; name: string; color: SheetColor; goal: string;
  plannedTasks: number | null; metricLabel: string; metricCurrent: string; metricTarget: string;
  /** Optional for backward compatibility with P0 saved JSON. */
  metricDirection?: MetricDirection;
  metricUnit?: MetricUnit;
  /** Optional P3 field. */
  metricLink?: MetricLink;
};
export type PlannerTask = {
  id: string; sheetId: string; title: string; due: string; status: TaskStatus; priority: Priority; note: string;
  /** P4: deadlines this task was explicitly carried forward from. */
  carriedFrom?: string[];
};
export type HabitFrequency = "daily" | "weekly" | "monthly";
export type PlannerHabit = {
  id: string; sheetId: string; title: string; frequency: HabitFrequency; target: number;
  startDate: string; endDate: string; doneDates: string[];
};
/** Optional fields keep older version-1 documents and storage valid. */
export type CalendarNote = { date: string; text: string };
export const CALENDAR_NOTE_MAX = 500;
export type AnnualPlan = { version: 1; sheets: PlannerSheet[]; tasks: PlannerTask[]; habits?: PlannerHabit[]; snapshots?: KpiSnapshot[]; reviews?: PeriodReview[]; calendarNotes?: CalendarNote[] };
export const MAX_HABITS = 30;
export const HABIT_TARGET_MAX: Record<HabitFrequency, number> = { daily: 1, weekly: 7, monthly: 31 };
export const MAX_SHEETS = 30;
export const MAX_TASKS = 1000;
export const DEFAULT_SHEETS = [
  ["family", "Gia đình", "pink"], ["health", "Sức khỏe", "emerald"],
  ["reserve", "Quỹ dự phòng", "blue"], ["english", "Tiếng Anh", "violet"],
  ["trading", "Trading", "amber"], ["review", "Tổng kết", "cyan"],
] as const;

export function makeSheet(id: string, name: string, color: SheetColor = "slate"): PlannerSheet {
  return { id, name, color, goal: "", plannedTasks: null, metricLabel: "", metricCurrent: "", metricTarget: "" };
}
export function defaultAnnualPlan(): AnnualPlan {
  return { version: 1, sheets: DEFAULT_SHEETS.map(([id, name, color]) => makeSheet(id, name, color)), tasks: [] };
}
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown, max: number, required = false): value is string =>
  typeof value === "string" && value.length <= max && (!required || Boolean(value.trim()));
const id = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);

function validMetricLink(link: unknown) {
  if (!object(link) || !FINANCIAL_SOURCES.includes(link.source as FinancialSource) ||
      !(link.refId === "" || str(link.refId, 80, true)) || !str(link.scope, 80, true) || link.currency !== "VND" ||
      (link.direction !== "atLeast" && link.direction !== "atMost") ||
      typeof link.target !== "number" || !Number.isFinite(link.target) || link.target > Number.MAX_SAFE_INTEGER ||
      (link.direction === "atLeast" ? link.target <= 0 : link.target < 0)) return false;
  return link.source !== "goal" || link.refId !== "";
}

const count = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0;
const ratio = (value: unknown) => object(value) && count(value.achieved) && count(value.total);
const stamp = (value: unknown) => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
function validReview(review: unknown) {
  if (!object(review) || typeof review.key !== "string" || !/^(month-([1-9]|1[0-2])|quarter-[1-4]|year-1)$/.test(review.key) ||
      !REVIEW_TEXT_FIELDS.every(field => str(review[field], REVIEW_TEXT_MAX)) ||
      !(review.rating === null || (count(review.rating) && (review.rating as number) >= 1 && (review.rating as number) <= 5)) ||
      !object(review.sheetNotes) || !Object.entries(review.sheetNotes).every(([key, note]) => id(key) && str(note, REVIEW_TEXT_MAX)) ||
      (review.status !== "draft" && review.status !== "done") || !stamp(review.updatedAt) ||
      !(review.completedAt === null || stamp(review.completedAt))) return false;
  const stats = review.stats;
  return object(stats) && stamp(stats.at) && str(stats.scope, 80) && ratio(stats.habit) && ratio(stats.kpi) && object(stats.tasks) &&
    ["total", "done", "open", "overdue", "carried"].every(k => count((stats.tasks as Record<string, unknown>)[k])) &&
    Array.isArray(stats.finance) && stats.finance.length <= MAX_SHEETS && stats.finance.every(line =>
      object(line) && id(line.sheetId) && str(line.sheet, 60) && str(line.label, 140) && FINANCIAL_SOURCES.includes(line.source as FinancialSource) &&
      Number.isFinite(line.value) && Number.isFinite(line.target) && str(line.asOf, 10) &&
      ["atLeast", "atMost"].includes(line.direction as string) && ["achieved", "not-achieved", "exceeded"].includes(line.state as string) &&
      ["observed", "closing"].includes(line.kind as string));
}

export function validYear(year: number) { return Number.isInteger(year) && year >= 2000 && year <= 2100; }
export function validateAnnualPlan(raw: unknown, year: number): AnnualPlan {
  if (!validYear(year) || !object(raw) || raw.version !== 1 || !Array.isArray(raw.sheets) || !Array.isArray(raw.tasks) ||
      raw.sheets.length > MAX_SHEETS || raw.tasks.length > MAX_TASKS) throw new Error("Kế hoạch không hợp lệ.");
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const s of raw.sheets) {
    if (!object(s) || !id(s.id) || ids.has(s.id) || !str(s.name, 60, true) || names.has(s.name.trim().toLocaleLowerCase("vi")) ||
        s.name.trim().toLocaleLowerCase("vi") === "tổng quan" || !SHEET_COLORS.includes(s.color as SheetColor) ||
        !str(s.goal, 1000) || !str(s.metricLabel, 140) || !str(s.metricCurrent, 60) || !str(s.metricTarget, 60) ||
        (s.metricDirection !== undefined && s.metricDirection !== "atLeast" && s.metricDirection !== "atMost") ||
        (s.metricUnit !== undefined && !METRIC_UNITS.includes(s.metricUnit as MetricUnit)) ||
        !(s.plannedTasks === null || (typeof s.plannedTasks === "number" && Number.isInteger(s.plannedTasks) && s.plannedTasks >= 0 && s.plannedTasks <= MAX_TASKS))) {
      throw new Error("Sheet không hợp lệ hoặc trùng tên.");
    }
    if (s.metricLink !== undefined && !validMetricLink(s.metricLink)) throw new Error("Liên kết dữ liệu tài chính không hợp lệ.");
    ids.add(s.id); names.add(s.name.trim().toLocaleLowerCase("vi"));
  }
  const taskIds = new Set<string>();
  for (const t of raw.tasks) {
    if (!object(t) || !id(t.id) || taskIds.has(t.id) || typeof t.sheetId !== "string" || !ids.has(t.sheetId) ||
        !str(t.title, 240, true) || !str(t.note, 2000) || !str(t.due, 10) ||
        (t.due !== "" && (!isValidISODate(t.due) || !t.due.startsWith(String(year) + "-"))) ||
        !["todo", "doing", "done"].includes(t.status as string) || !["normal", "high"].includes(t.priority as string)) {
      throw new Error("Công việc không hợp lệ. Hạn phải thuộc năm đang chọn.");
    }
    if (t.carriedFrom !== undefined && !(Array.isArray(t.carriedFrom) && t.carriedFrom.length <= 24 &&
        t.carriedFrom.every(date => typeof date === "string" && isValidISODate(date) && date.startsWith(year + "-")))) {
      throw new Error("Lịch sử chuyển tiếp công việc không hợp lệ.");
    }
    taskIds.add(t.id);
  }
  if (raw.habits !== undefined) {
    if (!Array.isArray(raw.habits) || raw.habits.length > MAX_HABITS) throw new Error("Danh sách thói quen không hợp lệ.");
    const habitIds = new Set<string>();
    const inYear = (date: unknown): date is string => typeof date === "string" && isValidISODate(date) && date.startsWith(year + "-");
    for (const h of raw.habits) {
      if (!object(h) || !id(h.id) || habitIds.has(h.id) || typeof h.sheetId !== "string" || !ids.has(h.sheetId) ||
        !str(h.title, 140, true) || !["daily", "weekly", "monthly"].includes(h.frequency as string) ||
        typeof h.target !== "number" || !Number.isInteger(h.target) || h.target < 1 || h.target > HABIT_TARGET_MAX[h.frequency as HabitFrequency] ||
        !inYear(h.startDate) || !(h.endDate === "" || (inYear(h.endDate) && h.endDate >= h.startDate)) ||
        !Array.isArray(h.doneDates) || h.doneDates.length > 366) throw new Error("Thói quen không hợp lệ.");
      const checked = new Set<string>();
      for (const date of h.doneDates) {
        if (!inYear(date) || date < h.startDate || (h.endDate && date > h.endDate) || checked.has(date)) throw new Error("Ngày check-in thói quen không hợp lệ.");
        checked.add(date);
      }
      habitIds.add(h.id);
    }
  }
  if (raw.snapshots !== undefined) {
    if (!Array.isArray(raw.snapshots) || raw.snapshots.length > MAX_SNAPSHOTS) throw new Error("Lịch sử KPI không hợp lệ.");
    const snapshotIds = new Set<string>();
    const keys = new Set<string>();
    for (const r of raw.snapshots) {
      // An older open client can delete a sheet and leave its history behind; that
      // must not make the whole plan unreadable, so only the id format is checked.
      if (!object(r) || !id(r.id) || snapshotIds.has(r.id) || !id(r.sheetId) || !validMetricLink(r) ||
        !str(r.label, 140) || !str(r.refName, 240) || !str(r.owner, 80, true) || (r.kind !== "observed" && r.kind !== "closing") ||
        typeof r.asOf !== "string" || !isValidISODate(r.asOf) || !r.asOf.startsWith(year + "-") ||
        typeof r.recordedAt !== "string" || !Number.isFinite(Date.parse(r.recordedAt)) ||
        typeof r.value !== "number" || !Number.isFinite(r.value) ||
        !(r.percent === null || (typeof r.percent === "number" && r.percent >= 0 && r.percent <= 100)) ||
        !["achieved", "not-achieved", "exceeded"].includes(r.state as string) || keys.has(snapshotKey(r as KpiSnapshot))) {
        throw new Error("Bản ghi KPI không hợp lệ hoặc bị trùng.");
      }
      snapshotIds.add(r.id); keys.add(snapshotKey(r as KpiSnapshot));
    }
  }
  if (raw.reviews !== undefined) {
    if (!Array.isArray(raw.reviews) || raw.reviews.length > 17 || !raw.reviews.every(validReview) ||
        new Set(raw.reviews.map(r => (r as PeriodReview).key)).size !== raw.reviews.length) throw new Error("Bản tổng kết không hợp lệ.");
  }
  if (raw.calendarNotes !== undefined) {
    if (!Array.isArray(raw.calendarNotes) || raw.calendarNotes.length > 366) throw new Error("Danh sách ghi chú lịch không hợp lệ.");
    const dates = new Set<string>();
    for (const note of raw.calendarNotes) {
      if (!object(note) || typeof note.date !== "string" || !isValidISODate(note.date) ||
          !note.date.startsWith(year + "-") || dates.has(note.date) || !str(note.text, CALENDAR_NOTE_MAX, true)) {
        throw new Error("Ghi chú lịch không hợp lệ hoặc bị trùng ngày.");
      }
      dates.add(note.date);
    }
  }
  const encoded = JSON.stringify(raw);
  if (new TextEncoder().encode(encoded).length > 500_000) throw new Error("Kế hoạch vượt giới hạn lưu trữ.");
  return raw as AnnualPlan;
}

/** Update a single date without modifying other planner data. Null explicitly deletes it. */
export function setCalendarNote(plan: AnnualPlan, year: number, date: string, text: string | null): AnnualPlan {
  if (!validYear(year) || !isValidISODate(date) || !date.startsWith(year + "-")) throw new Error("Ngày ghi chú phải thuộc năm đang chọn.");
  const value = text?.trim() ?? null;
  if (value !== null && !str(value, CALENDAR_NOTE_MAX, true)) throw new Error("Ghi chú phải có từ 1 đến 500 ký tự.");
  const existing = plan.calendarNotes?.find(note => note.date === date);
  if (value === null ? !existing : existing?.text === value) return plan;
  const notes = (plan.calendarNotes ?? []).filter(note => note.date !== date);
  if (value !== null) notes.push({ date, text: value });
  return { ...plan, calendarNotes: notes.sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Import can replace an empty workbook, never existing planner data. */
export function canImportOverview(plan: AnnualPlan) {
  return plan.tasks.length === 0 && !(plan.habits?.length) && !(plan.snapshots?.length) && !(plan.reviews?.length) && !(plan.calendarNotes?.length) && plan.sheets.every(s => !s.goal && s.plannedTasks === null && !s.metricLabel && !s.metricCurrent && !s.metricTarget && !s.metricLink);
}
export function summarizeTasks(tasks: PlannerTask[]) {
  const done = tasks.filter(t => t.status === "done").length;
  return { total: tasks.length, done, percent: tasks.length ? Math.round(done / tasks.length * 100) : 0 };
}
export function plannedCount(plan: AnnualPlan) {
  return plan.sheets.reduce((sum, s) => sum + Math.max(s.plannedTasks ?? 0, plan.tasks.filter(t => t.sheetId === s.id).length), 0);
}
export function sortTasks(tasks: PlannerTask[]) {
  return [...tasks].sort((a, b) => Number(a.status === "done") - Number(b.status === "done") ||
    (a.due || "9999").localeCompare(b.due || "9999") || Number(b.priority === "high") - Number(a.priority === "high"));
}
export function deleteSheet(plan: AnnualPlan, sheetId: string): AnnualPlan {
  return { ...plan, sheets: plan.sheets.filter(s => s.id !== sheetId), tasks: plan.tasks.filter(t => t.sheetId !== sheetId), ...(plan.habits ? { habits: plan.habits.filter(h => h.sheetId !== sheetId) } : {}), ...(plan.snapshots ? { snapshots: plan.snapshots.filter(r => r.sheetId !== sheetId) } : {}) };
}
export function moveSheet(plan: AnnualPlan, sheetId: string, delta: -1 | 1): AnnualPlan {
  const index = plan.sheets.findIndex(s => s.id === sheetId);
  if (index < 0 || index + delta < 0 || index + delta >= plan.sheets.length) return plan;
  const sheets = [...plan.sheets];
  [sheets[index], sheets[index + delta]] = [sheets[index + delta], sheets[index]];
  return { ...plan, sheets };
}

/** Move a sheet to an insertion slot (0..sheets.length) of the current order.
 * Only the order changes; ids and everything linked to them stay as they are. */
export function reorderSheets(plan: AnnualPlan, sheetId: string, slot: number): AnnualPlan {
  const from = plan.sheets.findIndex(s => s.id === sheetId);
  if (from < 0 || !Number.isInteger(slot) || slot < 0 || slot > plan.sheets.length) return plan;
  const to = slot > from ? slot - 1 : slot;
  if (to === from) return plan;
  const sheets = [...plan.sheets];
  sheets.splice(to, 0, ...sheets.splice(from, 1));
  return { ...plan, sheets };
}

/** Parse the exported overview worksheet locally. No missing tasks are fabricated. */
export function parseCsvRows(input: string): string[][] {
  if (input.length > 500_000) throw new Error("Tệp CSV quá lớn.");
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let quoted = false;
  const text = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || !cell) quoted = !quoted;
      else throw new Error("CSV sai định dạng.");
    } else if (!quoted && c === ",") { row.push(cell.trim()); cell = ""; }
    else if (!quoted && (c === "\n" || c === "\r")) {
      row.push(cell.trim()); rows.push(row); row = []; cell = "";
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else cell += c;
  }
  if (quoted) throw new Error("CSV sai định dạng.");
  row.push(cell.trim()); rows.push(row);
  return rows.map(r => { while (r[0] === "") r.shift(); return r; }).filter(r => r.some(Boolean));
}
export function importOverviewCsv(input: string, year: number, newId: () => string): AnnualPlan {
  const rows = parseCsvRows(input);
  const heading = rows.find(r => /^Kế hoạch \d{4}$/i.test(r[0]));
  if (!heading || Number(heading[0].slice(-4)) !== year) throw new Error("Năm trong CSV không khớp năm đang chọn.");
  const goalsAt = rows.findIndex(r => r[0] === "Mục tiêu" && r[1] === `Đích cuối ${year}` && r[2] === "Việc xong" && r[3] === "Tổng việc");
  if (goalsAt < 0) throw new Error("Không tìm thấy bảng tiến độ theo mục tiêu.");
  const plan: AnnualPlan = { version: 1, sheets: [], tasks: [] };
  for (const r of rows.slice(goalsAt + 1)) {
    if (!/^\d+$/.test(r[2] ?? "") || !/^\d+$/.test(r[3] ?? "")) break;
    if (Number(r[2]) !== 0) throw new Error("CSV có việc đã xong nhưng không có chi tiết; cần nhập thủ công để tránh sai tiến độ.");
    const preset = DEFAULT_SHEETS.find(s => s[1] === r[0]);
    plan.sheets.push({ ...makeSheet(newId(), r[0], preset?.[2]), goal: r[1], plannedTasks: Number(r[3]) });
  }
  if (!plan.sheets.length) throw new Error("CSV không có mục tiêu.");
  const metricsAt = rows.findIndex(r => r[0] === "Mục tiêu" && r[1] === "Chỉ số" && r[2] === "Hiện tại" && r[3] === "Đích");
  if (metricsAt >= 0) {
    for (const r of rows.slice(metricsAt + 1)) {
      const s = plan.sheets.find(sheet => sheet.name === r[0]);
      if (!s || !r[1] || !r[2] || !r[3]) break;
      s.metricLabel = r[1]; s.metricCurrent = r[2]; s.metricTarget = r[3];
    }
  }
  const tasksAt = rows.findIndex(r => r[0] === "Mục tiêu" && r[1] === "Việc" && r[2] === "Hạn");
  if (tasksAt >= 0) {
    for (const r of rows.slice(tasksAt + 1)) {
      const s = plan.sheets.find(sheet => sheet.name === r[0]);
      if (!s || !r[1]) throw new Error("CSV chứa công việc không thuộc mục tiêu.");
      const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r[2] ?? "");
      if (!parts) throw new Error("Hạn trong CSV phải có dạng DD/MM/YYYY.");
      plan.tasks.push({ id: newId(), sheetId: s.id, title: r[1], due: `${parts[3]}-${parts[2]}-${parts[1]}`, status: "todo", priority: "normal", note: "" });
    }
  }
  return validateAnnualPlan(plan, year);
}
