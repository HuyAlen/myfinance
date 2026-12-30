"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlarmClock, ArrowLeft, ArrowRight, NotebookPen, CalendarDays, CalendarRange, ChevronRight, CircleCheck,
  ClipboardList, FileUp, HeartPulse, Languages, LayoutDashboard, Link2, ListChecks, ListTodo,
  Pencil, Plus, RefreshCw, Target, Trash2, TrendingUp, Users, Wallet,
} from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import TodayFocus from "./TodayFocus";
import { parseReminderFocus, type ReminderFocus } from "@/src/lib/annual-planner/annualReminders";
import { publishAnnualPlan } from "@/src/lib/annual-planner/reminderStore";
import { useAnnualReminders } from "@/src/lib/annual-planner/useAnnualReminders";
import AnnualPlannerCalendar from "./AnnualPlannerCalendar";
import TaskList, { formatDue, GroupedTaskList, STATUSES } from "./AnnualPlannerTaskList";
import { evaluateSheet, FinancialGoalsPanel, FinancialKpiCard, FinancialLinkFields, toLinkDraft, toMetricLink, type LinkDraft } from "./AnnualFinance";
import AnnualReview, { type ReviewDrafts, type ReviewSelection } from "./AnnualReview";
import FinancialHistory from "./AnnualFinanceHistory";
import { SOURCE_META, sourceOptions } from "@/src/lib/annual-planner/annualFinance";
import { addSnapshot, captureSnapshot, visibleSnapshots } from "@/src/lib/annual-planner/annualSnapshot";
import { readFinance, useAnnualFinance, type AnnualFinance } from "@/src/lib/annual-planner/useAnnualFinance";
import AnnualHabitTracker, { HABITS_TAB, HabitEditor, HabitOverviewPanel } from "./AnnualHabitTracker";
import { HABIT_FREQUENCIES, habitOverview, toggleHabitDate } from "@/src/lib/annual-planner/annualHabit";
import AppModal from "@/src/components/ui/AppModal";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { SaveError } from "@/src/components/ui/SaveError";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import {
  canImportOverview, deleteSheet, importOverviewCsv, makeSheet, MAX_HABITS, MAX_SHEETS, MAX_TASKS,
  METRIC_UNITS, moveSheet, reorderSheets, setCalendarNote, SHEET_COLORS, sortTasks,
  type AnnualPlan, type HabitFrequency, type PlannerHabit, type PlannerSheet, type PlannerTask, type KpiSnapshot, type Priority, type SheetColor, type TaskStatus, type MetricDirection, type MetricUnit,
} from "@/src/lib/annual-planner/annualPlanner";
import { useSheetTabDrag } from "@/src/lib/annual-planner/useSheetTabDrag";
import { loadAnnualPlan, saveAnnualPlan, type StoredAnnualPlan } from "@/src/lib/annual-planner/annualPlannerStorage";
import { DEADLINE_FILTERS, deadlineCounts, filteredDeadlineTasks, formatMetricValue, goalProgress, METRIC_UNIT_LABELS, metricProgress, monthlyDeadlines, suggestMetricUnit, taskProgress, type DeadlineFilter, type MetricState } from "@/src/lib/annual-planner/annualPlannerDashboard";

const PANEL = "min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5";
const PRIMARY = "inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-50 sm:px-4";
const SECONDARY = "inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50";
const ICON_BUTTON = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const FIELD = "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const TONES = {
  pink: { icon: "bg-pink-50 text-pink-700", edge: "border-t-pink-400!", fill: "bg-pink-500", symbol: Users, label: "Hồng" },
  emerald: { icon: "bg-emerald-50 text-emerald-700", edge: "border-t-emerald-400!", fill: "bg-emerald-500", symbol: HeartPulse, label: "Xanh lá" },
  blue: { icon: "bg-blue-50 text-blue-700", edge: "border-t-blue-400!", fill: "bg-blue-500", symbol: Wallet, label: "Xanh dương" },
  violet: { icon: "bg-violet-50 text-violet-700", edge: "border-t-violet-400!", fill: "bg-violet-500", symbol: Languages, label: "Tím" },
  amber: { icon: "bg-amber-50 text-amber-700", edge: "border-t-amber-400!", fill: "bg-amber-500", symbol: TrendingUp, label: "Cam" },
  cyan: { icon: "bg-cyan-50 text-cyan-700", edge: "border-t-cyan-400!", fill: "bg-cyan-500", symbol: ClipboardList, label: "Xanh ngọc" },
  slate: { icon: "bg-slate-100 text-slate-700", edge: "border-t-slate-400!", fill: "bg-slate-500", symbol: Target, label: "Xám" },
} as const;
const REVIEW_VIEW = "planner:review"; // invalid sheet ID, like the habit view
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Đã xảy ra lỗi. Vui lòng thử lại.";
const newId = () => crypto.randomUUID();

function Progress({ percent, color = "blue", label = "Tiến độ công việc ghi nhận" }: { percent: number; color?: SheetColor; label?: string }) {
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-slate-100">
    <div className={`h-full rounded-full ${TONES[color].fill}`} style={{ width: `${percent}%` }} />
  </div>;
}
function SheetIcon({ color }: { color: SheetColor }) {
  const tone = TONES[color];
  const Icon = tone.symbol;
  return <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}><Icon size={18} aria-hidden="true" /></span>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-slate-700">{label}{children}</label>;
}
function Footer({ saving, invalid = false, onClose, submitLabel = "Lưu thay đổi" }: { saving: boolean; invalid?: boolean; onClose: () => void; submitLabel?: string }) {
  return <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:flex sm:justify-end">
    <button type="button" className={SECONDARY} onClick={onClose} disabled={saving}>Hủy</button>
    <button type="submit" className={PRIMARY} disabled={saving || invalid}>{saving ? "Đang lưu…" : submitLabel}</button>
  </div>;
}

function SheetEditor({ sheet, saving, error, onClose, onSave }: {
  sheet: PlannerSheet; saving: boolean; error: string | null; onClose: () => void; onSave: (sheet: PlannerSheet) => void;
}) {
  const [draft, setDraft] = useState(sheet);
  const update = <K extends keyof PlannerSheet>(key: K, value: PlannerSheet[K]) => setDraft(prev => ({ ...prev, [key]: value }));
  function submit(e: FormEvent) {
    e.preventDefault();
    onSave({ ...draft, name: draft.name.trim(), goal: draft.goal.trim() });
  }
  return <AppModal open title={sheet.name ? "Chỉnh sửa sheet" : "Thêm sheet"} onClose={onClose} icon={<Target size={20} />}>
    <form onSubmit={submit} className="grid gap-4 p-4 sm:p-6">
      <SaveError message={error} />
      <Field label="Tên sheet"><input className={FIELD} value={draft.name} maxLength={60} required onChange={e => update("name", e.target.value)} /></Field>
      <Field label="Màu nhận diện"><select className={FIELD} value={draft.color} onChange={e => update("color", e.target.value as SheetColor)}>{SHEET_COLORS.map(color => <option key={color} value={color}>{TONES[color].label}</option>)}</select></Field>
      <Field label="Mục tiêu cuối năm"><textarea className={FIELD} rows={3} value={draft.goal} maxLength={1000} onChange={e => update("goal", e.target.value)} placeholder="Điều muốn đạt được" /></Field>
      <Field label="Số việc dự kiến (không bắt buộc)"><input className={FIELD} type="number" min={0} max={MAX_TASKS} step={1} value={draft.plannedTasks ?? ""} onChange={e => update("plannedTasks", e.target.value === "" ? null : Number(e.target.value))} /></Field>
      {draft.metricLink ? <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">KPI của sheet đang tự động đồng bộ. Dùng &quot;Cấu hình liên kết&quot; trong sheet để thay đổi.</p> : <MetricFields sheet={draft} onChange={patch => setDraft(prev => ({ ...prev, ...patch }))} />}
      <Footer saving={saving} onClose={onClose} />
    </form>
  </AppModal>;
}
function TaskEditor({ task, sheets, year, saving, error, onClose, onSave }: {
  task: PlannerTask; sheets: PlannerSheet[]; year: number; saving: boolean; error: string | null;
  onClose: () => void; onSave: (task: PlannerTask) => void;
}) {
  const [draft, setDraft] = useState(task);
  const [dateValid, setDateValid] = useState(true);
  const update = <K extends keyof PlannerTask>(key: K, value: PlannerTask[K]) => setDraft(prev => ({ ...prev, [key]: value }));
  function submit(e: FormEvent) {
    e.preventDefault();
    if (dateValid) onSave({ ...draft, title: draft.title.trim(), note: draft.note.trim() });
  }
  return <AppModal open title={task.title ? "Chỉnh sửa công việc" : "Thêm công việc"} onClose={onClose} icon={<ListTodo size={20} />}>
    <form onSubmit={submit} className="grid gap-4 p-4 sm:p-6">
      <SaveError message={error} />
      <Field label="Công việc"><input className={FIELD} value={draft.title} maxLength={240} required onChange={e => update("title", e.target.value)} /></Field>
      <Field label="Sheet"><select className={FIELD} value={draft.sheetId} onChange={e => update("sheetId", e.target.value)}>{sheets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <div className="grid min-w-0 gap-1.5"><label htmlFor="annual-task-due" className="text-sm font-semibold text-slate-700">Hạn hoàn thành</label><FormattedDateInput id="annual-task-due" format={DEFAULT_DATE_DISPLAY_FORMAT} min={`${year}-01-01`} max={`${year}-12-31`} value={draft.due} onChange={value => update("due", value)} onValidityChange={setDateValid} disabled={saving} /></div>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Trạng thái"><select className={FIELD} value={draft.status} onChange={e => update("status", e.target.value as TaskStatus)}>{Object.entries(STATUSES).map(([value, s]) => <option key={value} value={value}>{s.label}</option>)}</select></Field>
        <Field label="Ưu tiên"><select className={FIELD} value={draft.priority} onChange={e => update("priority", e.target.value as Priority)}><option value="normal">Bình thường</option><option value="high">Cao</option></select></Field>
      </div>
      <Field label="Ghi chú"><textarea className={FIELD} value={draft.note} rows={3} maxLength={2000} onChange={e => update("note", e.target.value)} /></Field>
      <Footer saving={saving} invalid={!dateValid} onClose={onClose} />
    </form>
  </AppModal>;
}

/** Only changes the deadline; reuse the existing date bounds and revision-guarded save. */
function TaskDueEditor({ task, year, saving, error, onClose, onSave }: {
  task: PlannerTask; year: number; saving: boolean; error: string | null;
  onClose: () => void; onSave: (due: string) => void;
}) {
  const [due, setDue] = useState(task.due);
  const [dateValid, setDateValid] = useState(true);
  const [dateReset, setDateReset] = useState(0);
  return <AppModal open size="sm" title="Hạn hoàn thành" description={task.title} icon={<CalendarDays size={20} />} onClose={onClose}>
    <form className="grid gap-3 p-4 sm:p-5" onSubmit={e => { e.preventDefault(); if (dateValid && !saving) onSave(due); }}>
      <SaveError message={error} />
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="annual-quick-due" className="text-sm font-semibold text-slate-700">Chọn ngày</label>
        <FormattedDateInput key={dateReset} id="annual-quick-due" format={DEFAULT_DATE_DISPLAY_FORMAT} min={`${year}-01-01`} max={`${year}-12-31`} value={due} onChange={setDue} onValidityChange={setDateValid} disabled={saving} />
      </div>
      {(due || !dateValid) && <button type="button" className={SECONDARY + " justify-self-start"} disabled={saving} onClick={() => { setDue(""); setDateValid(true); setDateReset(n => n + 1); }}>Bỏ hạn</button>}
      <Footer saving={saving} invalid={!dateValid} onClose={onClose} submitLabel="Lưu hạn" />
    </form>
  </AppModal>;
}

type MetricPatch = Pick<PlannerSheet, "metricLabel" | "metricCurrent" | "metricTarget" | "metricDirection" | "metricUnit">;
const METRIC_PLACEHOLDERS: Record<MetricUnit, [string, string]> = {
  number: ["0", "40"], times: ["0", "12"], days: ["0", "150"], hours: ["0", "200"],
  percent: ["0%", "90%"], vnd: ["0", "90.000.000"], text: ["Đang học", "Hoàn thành"],
};
function MetricFields({ sheet, onChange }: { sheet: PlannerSheet; onChange: (patch: Partial<MetricPatch>) => void }) {
  const unit = sheet.metricUnit;
  const suggestion = unit ? null : suggestMetricUnit(sheet);
  const [current, target] = unit ? METRIC_PLACEHOLDERS[unit] : ["0 hoặc 0%", "40 hoặc 90%"];
  const { state } = metricProgress(sheet);
  return <>
    <Field label="Chỉ số theo dõi"><input className={FIELD} value={sheet.metricLabel} maxLength={140} onChange={e => onChange({ metricLabel: e.target.value })} placeholder="Ví dụ: số tuần hoàn thành" /></Field>
    <Field label="Đơn vị"><select className={FIELD} value={unit ?? ""} onChange={e => onChange({ metricUnit: (e.target.value || undefined) as MetricUnit | undefined })}>
      <option value="">Chưa chọn đơn vị</option>{METRIC_UNITS.map(value => <option key={value} value={value}>{METRIC_UNIT_LABELS[value]}</option>)}
    </select></Field>
    {suggestion && <button type="button" className={SECONDARY + " justify-self-start"} data-metric-suggestion={suggestion} onClick={() => onChange({ metricUnit: suggestion })}>Dùng đơn vị gợi ý: {METRIC_UNIT_LABELS[suggestion]}</button>}
    <div className="grid min-w-0 grid-cols-2 gap-3">
      <Field label="Hiện tại"><input className={FIELD} value={sheet.metricCurrent} maxLength={60} onChange={e => onChange({ metricCurrent: e.target.value })} placeholder={current} /></Field>
      <Field label="Đích"><input className={FIELD} value={sheet.metricTarget} maxLength={60} onChange={e => onChange({ metricTarget: e.target.value })} placeholder={target} /></Field>
    </div>
    {(state === "invalid" || state === "mismatch") && <p role="status" className="text-xs font-medium text-rose-700">{METRIC_HINTS[state]}</p>}
    {unit !== "text" && <Field label="Điều kiện đạt"><select className={FIELD} value={sheet.metricDirection ?? "atLeast"} onChange={e => onChange({ metricDirection: e.target.value as MetricDirection })}>
      <option value="atLeast">Đạt hoặc vượt đích (≥)</option><option value="atMost">Không vượt giới hạn (≤)</option>
    </select></Field>}
    <p className="text-xs text-slate-500">{unit === "text" ? "KPI văn bản chỉ hiển thị nội dung, không tính mức đạt." : unit === "vnd" ? "Có thể nhập 90000000 hoặc 90.000.000. Để trống nếu chưa có số liệu." : "Nhập số, ví dụ 0,5 hoặc 90. Để trống nếu chưa có số liệu."}</p>
  </>;
}
type MetricEditing = { sheet: PlannerSheet; auto: boolean; draft: LinkDraft };
function MetricEditor({ editing, finance, saving, error, onChange, onClose, onSave }: {
  editing: MetricEditing; finance: AnnualFinance; saving: boolean; error: string | null;
  onChange: (next: MetricEditing) => void; onClose: () => void; onSave: (sheet: PlannerSheet) => void;
}) {
  const { sheet: draft, auto } = editing;
  const link = auto ? toMetricLink(editing.draft, finance.scope) : null;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (auto) {
      if (link) onSave({ ...draft, metricLabel: draft.metricLabel.trim() || SOURCE_META[link.source].label, metricLink: link });
      return;
    }
    // Manual mode removes the link and restores the untouched manual values.
    const manual = { ...draft };
    delete manual.metricLink;
    onSave({ ...manual, metricLabel: manual.metricLabel.trim(), metricCurrent: manual.metricCurrent.trim(), metricTarget: manual.metricTarget.trim() });
  }
  return <AppModal open title={draft.metricLabel ? "Cập nhật KPI" : "Thiết lập KPI"} description={draft.name} onClose={onClose} icon={<Target size={20} />}>
    <form onSubmit={submit} className="grid gap-4 p-4 sm:p-6">
      <SaveError message={error} />
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Chế độ KPI">
        {([[false, "Nhập thủ công"], [true, "Tự động đồng bộ"]] as const).map(([value, label]) => <button key={label} type="button" aria-pressed={auto === value} className={`min-h-11 rounded-lg px-2 text-sm font-semibold ${auto === value ? "bg-blue-600 text-white" : "text-slate-600"}`} onClick={() => onChange({ ...editing, auto: value })}>{label}</button>)}
      </div>
      {auto ? <>
        <Field label="Tên KPI"><input className={FIELD} value={draft.metricLabel} maxLength={140} onChange={e => onChange({ ...editing, sheet: { ...draft, metricLabel: e.target.value } })} placeholder={SOURCE_META[editing.draft.source].label} /></Field>
        <FinancialLinkFields draft={editing.draft} finance={finance} fieldClass={FIELD} onChange={next => onChange({ ...editing, draft: next })} />
      </> : <MetricFields sheet={draft} onChange={patch => onChange({ ...editing, sheet: { ...draft, ...patch } })} />}
      <Footer saving={saving} invalid={auto && !link} onClose={onClose} />
    </form>
  </AppModal>;
}
const NEUTRAL = "bg-slate-100 text-slate-600";
const WARNING = "bg-amber-50 text-amber-700";
const METRIC_STATUS: Record<MetricState, { label: string; style: string }> = {
  unset: { label: "Chưa đặt KPI", style: NEUTRAL },
  text: { label: "Theo dõi văn bản", style: NEUTRAL },
  "no-current": { label: "Chưa cập nhật", style: NEUTRAL },
  "no-target": { label: "Chưa có mục tiêu", style: NEUTRAL },
  invalid: { label: "Sai định dạng", style: "bg-rose-50 text-rose-700" },
  mismatch: { label: "Khác đơn vị", style: "bg-rose-50 text-rose-700" },
  future: { label: "Năm chưa bắt đầu", style: "bg-blue-50 text-blue-700" },
  achieved: { label: "Đạt", style: "bg-emerald-50 text-emerald-700" },
  "not-achieved": { label: "Chưa đạt", style: WARNING },
};
const METRIC_HINTS = {
  invalid: "Giá trị chưa đúng định dạng nên chưa tính được mức đạt. Kiểm tra đơn vị KPI.",
  mismatch: "Hiện tại và đích đang khác đơn vị.",
};
function MetricCard({ sheet, year, today, saving, onEdit, detail }: {
  sheet: PlannerSheet; year: number; today: string; saving: boolean; onEdit: () => void;
  detail?: { onLink: () => void; onHistory?: () => void };
}) {
  const result = metricProgress(sheet, { year, today });
  const atMost = sheet.metricDirection === "atMost";
  const label = result.over ? (atMost ? "Vượt giới hạn" : "Vượt mục tiêu") : METRIC_STATUS[result.state].label;
  return <article className={`@container flex h-full min-w-0 flex-col gap-2 rounded-2xl border border-t-4 border-slate-200 bg-white p-2.5 sm:p-3 ${TONES[sheet.color].edge}`} data-planner-metric={result.state} data-sheet-kpi={detail ? "manual" : undefined}>
    <div className="flex min-w-0 items-center gap-1.5">
      <SheetIcon color={sheet.color} />
      <p className="min-w-0 flex-1 break-words text-xs font-semibold text-slate-500">{detail ? "KPI năm · Thủ công" : sheet.name}</p>
      <button type="button" className={ICON_BUTTON + " -mr-2"} onClick={onEdit} disabled={saving} aria-label={`Cập nhật KPI ${sheet.name}`} title="Cập nhật KPI"><Pencil size={15} /></button>
    </div>
    <p className="break-words text-sm font-bold leading-5 text-slate-900">{sheet.metricLabel || "Chưa đặt chỉ số"}</p>
    {/* Values sit at the bottom so they line up across a row whatever the name length. */}
    {result.state !== "unset" && <div className="mt-auto min-w-0">
      <p className={`break-words font-extrabold leading-tight tabular-nums text-slate-900 ${sheet.metricUnit === "text" ? "text-base" : "text-[clamp(1.05rem,13cqi,1.5rem)]"}`} data-metric-current><span className="sr-only">Hiện tại: </span>{formatMetricValue(sheet.metricCurrent, sheet.metricUnit)}</p>
      <p className="mt-0.5 break-words text-xs text-slate-500" data-metric-target>Đích{sheet.metricUnit === "text" ? ":" : atMost ? " ≤" : " ≥"} <span className="font-semibold tabular-nums text-slate-700">{formatMetricValue(sheet.metricTarget, sheet.metricUnit, true)}</span></p>
    </div>}
    <div className={`grid min-w-0 gap-1.5 ${result.state === "unset" ? "mt-auto" : ""}`}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1"><span className={`rounded-lg px-2 py-1 text-xs font-semibold ${result.over && atMost ? WARNING : METRIC_STATUS[result.state].style}`}>{label}</span>{result.percent !== null && <strong className="text-xs tabular-nums text-slate-700">{result.percent}%</strong>}</div>
      {result.percent !== null ? <Progress percent={result.percent} color={result.state === "achieved" ? "emerald" : sheet.color} label="Mức đạt KPI" /> : <div className="h-2" aria-hidden="true" />}
    </div>
    {detail && <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <button type="button" className="inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-left text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40" disabled={saving} onClick={detail.onLink}><Link2 size={15} className="shrink-0" />Liên kết dữ liệu tài chính</button>
      {detail.onHistory && <button type="button" className="min-h-11 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500" onClick={detail.onHistory}>Lịch sử KPI</button>}
    </div>}
  </article>;
}

function OverviewDashboard({ plan, records, year, today, finance, saving, noteError, onSaveNote, onSelectSheet, onAddSheet, onEditMetric, onAddTask, onOpenHabits, onOpenReview, todayFocus, taskListProps }: {
  plan: AnnualPlan; records: KpiSnapshot[]; year: number; today: string; finance: AnnualFinance; saving: boolean;
  noteError: string | null; onSaveNote: (date: string, text: string | null) => Promise<boolean>;
  onSelectSheet: (id: string) => void; onAddSheet: () => void; onEditMetric: (sheet: PlannerSheet) => void;
  onAddTask: (sheetId: string) => void; onOpenHabits: () => void; onOpenReview: () => void;
  todayFocus: React.ReactNode;
  taskListProps: Omit<React.ComponentProps<typeof TaskList>, "tasks">;
}) {
  const progress = taskProgress(plan);
  const deadline = deadlineCounts(plan.tasks, today);
  const metrics = plan.sheets.filter(sheet => !sheet.metricLink).map(sheet => ({ sheet, result: metricProgress(sheet, { year, today }) }));
  const configured = metrics.filter(m => m.result.state !== "unset");
  const linkedStates = plan.sheets.flatMap(sheet => evaluateSheet(sheet, finance, year, today)?.state ?? []);
  const states = [...configured.map(m => m.result.state), ...linkedStates];
  const achieved = states.filter(state => state === "achieved").length;
  const measured = states.filter(state => state === "achieved" || state === "not-achieved" || state === "exceeded").length;
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>("open");
  const [sheetFilter, setSheetFilter] = useState("");
  const [month, setMonth] = useState<number | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const [taskView, setTaskView] = useState<"group" | "deadline">("group");
  const trackerRef = useRef<HTMLElement>(null);
  const metricRef = useRef<HTMLElement>(null);

  const scopedTasks = filteredDeadlineTasks(plan, today, { filter: "all", sheetId: sheetFilter, month, date, query });
  const scopedCounts = deadlineCounts(scopedTasks, today);
  const matchingTasks = filteredDeadlineTasks(plan, today, { filter: deadlineFilter, sheetId: sheetFilter, month, date, query });
  const monthCounts = monthlyDeadlines(sheetFilter ? plan.tasks.filter(t => t.sheetId === sheetFilter) : plan.tasks);
  const maxMonth = Math.max(1, ...monthCounts.map(m => m.total));
  function focusDeadline(filter: DeadlineFilter) {
    setDeadlineFilter(filter); setSheetFilter(""); setMonth(null); setDate(null); setQuery(""); setLimit(8);
    trackerRef.current?.scrollIntoView({ block: "start" });
  }
  function focusDate(value: string) {
    setDeadlineFilter("all"); setSheetFilter(""); setMonth(Number(value.slice(5, 7))); setDate(value); setQuery(""); setLimit(8);
    trackerRef.current?.scrollIntoView({ block: "start" });
  }
  function chooseMonth(value: number | null) {
    setDate(null); setMonth(value);
    if (value !== null) setDeadlineFilter("all");
    setLimit(8);
  }
  const statClass = "grid min-w-0 content-start gap-1 rounded-2xl border border-slate-200 bg-white p-3 text-left sm:p-4";
  const empty = progress.planned === 0;
  return <>
    {todayFocus}
    <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4 sm:gap-3" data-planner-summary="true">
      <section className={statClass}>
        <div className="flex min-w-0 items-center gap-1.5"><Target size={17} className="shrink-0 text-blue-600" /><p className="break-words text-xs font-semibold text-slate-600 sm:text-sm">Tiến độ năm</p></div>
        <p className="text-2xl font-extrabold tabular-nums text-blue-700 sm:text-3xl" data-planner-progress>{progress.percent === null ? "—" : `${progress.percent}%`}</p>
        <Progress percent={progress.percent ?? 0} />
        <p className="break-words text-xs text-slate-500">{empty ? "Chưa có kế hoạch" : `${progress.done}/${progress.planned} việc ghi nhận`}</p>
      </section>
      <button type="button" onClick={() => focusDeadline("done")} className={statClass + " hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500"} aria-label="Xem công việc hoàn thành">
        <div className="flex min-w-0 items-center gap-1.5"><CircleCheck size={17} className="shrink-0 text-emerald-600" /><p className="break-words text-xs font-semibold text-slate-600 sm:text-sm">Hoàn thành</p></div>
        <p className="text-2xl font-extrabold tabular-nums text-emerald-700 sm:text-3xl" data-planner-done>{progress.done}/{progress.entered}</p>
        <p className="break-words text-xs text-slate-500">{progress.doing} đang làm · {progress.todo} chưa làm</p>
      </button>
      <button type="button" className={statClass + " hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500"} aria-label="Xem KPI" onClick={() => metricRef.current?.scrollIntoView({ block: "start" })}>
        <div className="flex min-w-0 items-center gap-1.5"><TrendingUp size={17} className="shrink-0 text-violet-600" /><p className="break-words text-xs font-semibold text-slate-600 sm:text-sm">KPI đạt</p></div>
        <p className="text-2xl font-extrabold tabular-nums text-violet-700 sm:text-3xl" data-planner-kpi-achieved>{measured ? `${achieved}/${measured}` : "—"}</p>
        <p className="break-words text-xs text-slate-500">{states.length} đã đặt · {states.length - measured} chưa đánh giá</p>
      </button>
      <button type="button" className={statClass + " hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500"} aria-label="Xem công việc quá hạn" onClick={() => focusDeadline("overdue")}>
        <div className="flex min-w-0 items-center gap-1.5"><AlarmClock size={17} className="shrink-0 text-rose-600" /><p className="break-words text-xs font-semibold text-slate-600 sm:text-sm">Quá hạn</p></div>
        <p className="text-2xl font-extrabold tabular-nums text-rose-700 sm:text-3xl" data-planner-overdue>{deadline.overdue}</p>
        <p className="break-words text-xs text-slate-500">{deadline.today} hôm nay · {deadline.upcoming} trong 7 ngày tới</p>
      </button>
    </div>
    {progress.missing > 0 && <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-800" role="status">
      Đã nhập {progress.entered}/{progress.planned} việc dự kiến. Tiến độ năm tính số việc đã hoàn thành ghi nhận trên tổng dự kiến; còn {progress.missing} việc chưa nhập chi tiết.
    </p>}
    <button type="button" className={SECONDARY + " justify-self-start"} onClick={onOpenReview}><NotebookPen size={16} />Tổng kết định kỳ</button>
    <FinancialGoalsPanel sheets={plan.sheets} records={records} finance={finance} year={year} today={today} onOpen={onSelectSheet} />
    <HabitOverviewPanel plan={plan} year={year} today={today} onOpen={onOpenHabits} />
    <AnnualPlannerCalendar plan={plan} year={year} today={today} onViewDate={focusDate} saving={saving} error={noteError} onSaveNote={onSaveNote} />
    <section className={PANEL}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-base font-bold text-slate-900">Tiến độ theo mục tiêu</h2><p className="mt-0.5 text-xs text-slate-500">{plan.sheets.length} nhóm mục tiêu</p></div>
        <button type="button" className={SECONDARY} onClick={onAddSheet} disabled={saving || plan.sheets.length >= MAX_SHEETS}><Plus size={16} />Thêm sheet</button>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-3">
        {progress.sheets.map(({ sheet: s, ...stats }) => <button key={s.id} type="button" onClick={() => onSelectSheet(s.id)} className={`grid min-w-0 content-start gap-2 rounded-xl border border-slate-200 border-t-4 bg-white p-2.5 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 sm:p-3 ${TONES[s.color].edge}`}>
          <div className="flex min-w-0 items-start gap-1.5 sm:gap-2"><SheetIcon color={s.color} /><span className="min-w-0 flex-1 break-words pt-1 text-xs font-bold text-slate-900 sm:text-sm">{s.name}</span><ChevronRight size={15} className="mt-1 shrink-0 text-slate-400" /></div>
          <div className="flex flex-wrap items-center justify-between gap-1"><span className="text-xs text-slate-500">{stats.done}/{stats.planned} việc</span><strong className="text-sm tabular-nums text-slate-900">{stats.percent === null ? "—" : `${stats.percent}%`}</strong></div>
          <Progress percent={stats.percent ?? 0} color={s.color} />
          {s.goal && <p className="line-clamp-3 break-words text-xs leading-5 text-slate-600">{s.goal}</p>}
          {stats.missing > 0 && <p className="text-xs text-slate-500">Đã nhập {stats.entered}/{stats.planned}</p>}
          {stats.doing > 0 && <p className="text-xs font-medium text-blue-700">{stats.doing} đang làm</p>}
        </button>)}
      </div>
      {!plan.sheets.length && <p className="py-6 text-center text-sm text-slate-500">Thêm sheet đầu tiên để lập kế hoạch.</p>}
    </section>
    <section ref={metricRef} className={PANEL + " scroll-mt-3"} data-planner-kpi="true">
      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><h2 className="text-base font-bold text-slate-900">Chỉ số chính (KPI)</h2><p className="mt-0.5 text-xs text-slate-500">Cập nhật thủ công · {configured.length} KPI</p></div>
        {metrics.some(m => m.result.state === "unset") && <select aria-label="Thiết lập KPI cho mục tiêu" className={FIELD.replace("w-full", "w-auto") + " max-w-full text-sm"} value="" disabled={saving} onChange={e => { const selected = plan.sheets.find(s => s.id === e.target.value); if (selected) onEditMetric(selected); }}>
          <option value="">+ Thiết lập KPI</option>{metrics.filter(m => m.result.state === "unset").map(m => <option key={m.sheet.id} value={m.sheet.id}>{m.sheet.name}</option>)}
        </select>}
      </div>
      {configured.length ? <div className="@container"><div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,var(--kpi-min)),1fr))] gap-2 [--kpi-min:9.5rem] @min-[40rem]:[--kpi-min:12rem]" data-planner-kpi-grid>{configured.map(m => <MetricCard key={m.sheet.id} sheet={m.sheet} year={year} today={today} saving={saving} onEdit={() => onEditMetric(m.sheet)} />)}</div></div> : <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center"><Target size={22} className="mx-auto mb-2 text-slate-400" /><p className="text-sm text-slate-500">Chưa có KPI nhập thủ công. Chọn một mục tiêu để thiết lập chỉ số.</p></div>}
    </section>
    <section ref={trackerRef} className={PANEL + " scroll-mt-3"} data-deadline-tracker="true">
      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><h2 className="text-base font-bold text-slate-900">Theo dõi deadline</h2><p className="mt-0.5 text-xs text-slate-500">Hôm nay {formatDue(today)} · {deadline.open} việc chưa hoàn thành</p></div>
        <button type="button" className={PRIMARY} onClick={() => onAddTask(plan.sheets.find(s => s.id === sheetFilter)?.id ?? plan.sheets[0]?.id ?? "")} disabled={saving || !plan.sheets.length || plan.tasks.length >= MAX_TASKS}><Plus size={16} />Thêm việc</button>
      </div>
      <div className="mb-3 rounded-xl border border-slate-200 p-2.5 sm:p-3">
        <div className="mb-2 flex min-w-0 items-center justify-between gap-2">
          <p className="min-w-0 text-xs font-semibold text-slate-600">Theo tháng hạn · xong/tổng</p>
          <button type="button" className={`rounded-lg px-2 py-1.5 text-xs font-semibold min-h-11 ${month === null ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`} aria-pressed={month === null} onClick={() => chooseMonth(null)}>Cả năm</button>
        </div>
        <div className="grid min-w-0 grid-cols-4 gap-1 min-[360px]:grid-cols-6 lg:grid-cols-12" aria-label="Tháng hạn công việc">
          {monthCounts.map(m => <button type="button" key={m.month} className={`grid min-w-0 min-h-16 content-end gap-1 rounded-lg border px-1 py-1.5 text-center focus-visible:ring-2 focus-visible:ring-blue-500 ${month === m.month ? "border-blue-500! bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`} aria-label={`Tháng ${m.month}: ${m.done}/${m.total} việc hoàn thành`} aria-pressed={month === m.month} onClick={() => chooseMonth(month === m.month ? null : m.month)}>
            <span className="mx-auto flex h-5 w-4 items-end rounded-sm bg-slate-100"><span className="relative w-full overflow-hidden rounded-sm bg-blue-300" style={{height: `${Math.round(m.total / maxMonth * 100)}%`}}><span className="absolute inset-x-0 bottom-0 bg-emerald-500" style={{ height: `${m.total ? Math.round(m.done / m.total * 100) : 0}%` }} /></span></span>
            <span className="text-xs font-semibold text-slate-600">T{m.month}</span><span className="text-[10px] font-semibold tabular-nums text-slate-600">{m.done}/{m.total}</span>
          </button>)}
        </div>
      </div>
      <div className="mb-3 grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
        <select aria-label="Lọc deadline" className={FIELD} value={deadlineFilter} onChange={e => { setDeadlineFilter(e.target.value as DeadlineFilter); setLimit(8); }}>
          {DEADLINE_FILTERS.map(filter => <option key={filter.key} value={filter.key}>{filter.label} ({scopedCounts[filter.key]})</option>)}
        </select>
        <select aria-label="Lọc sheet" className={FIELD} value={sheetFilter} onChange={e => { setSheetFilter(e.target.value); setLimit(8); }}>
          <option value="">Tất cả sheet</option>{plan.sheets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input type="search" aria-label="Tìm công việc" placeholder="Tìm công việc…" className={FIELD + " col-span-2 lg:col-span-1"} value={query} onChange={e => { setQuery(e.target.value); setLimit(8); }} />
      </div>
      <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-xs text-slate-500" data-deadline-result>{matchingTasks.length} công việc{date ? ` · ${formatDue(date)}` : month !== null ? ` · Tháng ${month}` : ""}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <div className="flex min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-0.5" aria-label="Cách hiển thị công việc">
            {([{ value: "group", label: "Theo mục tiêu" }, { value: "deadline", label: "Theo hạn" }] as const).map(view => <button type="button" key={view.value} aria-pressed={taskView === view.value}
              onClick={() => { setTaskView(view.value); setLimit(8); }}
              className={`min-h-11 rounded-lg px-2.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 sm:text-sm ${taskView === view.value ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-white"}`}>{view.label}</button>)}
          </div>
        {(deadlineFilter !== "open" || sheetFilter || month !== null || date || query) && <button type="button" className="min-h-11 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50" onClick={() => { setDeadlineFilter("open"); setSheetFilter(""); setMonth(null); setDate(null); setQuery(""); setLimit(8); }}>Xóa bộ lọc</button>}
        </div>
      </div>
      {taskView === "group" ? <GroupedTaskList key={JSON.stringify([deadlineFilter, sheetFilter, month, date, query])} tasks={matchingTasks} {...taskListProps} /> : <>
        <TaskList tasks={matchingTasks.slice(0, limit)} {...taskListProps} />
        {matchingTasks.length > limit && <button type="button" className={SECONDARY + " mt-3 w-full"} onClick={() => setLimit(n => n + 8)}>Xem thêm ({matchingTasks.length - limit})</button>}
      </>}
    </section>
  </>;
}

function clearReminderParams() {
  const url = new URL(window.location.href);
  for (const name of ["year", "focus", "id"]) url.searchParams.delete(name);
  window.history.replaceState(null, "", url);
}

function PlannerYear({ userId, year, focus, onFocusOpened }: { userId: string; year: number; focus: ReminderFocus | null; onFocusOpened: (year: number) => void }) {
  const [record, setRecord] = useState<StoredAnnualPlan | null>(null);
  const householdScope = useHousehold().financeOwnerUserId || null;
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState("overview");
  const [filter, setFilter] = useState<"all" | TaskStatus>("all");
  const [sheetEditor, setSheetEditor] = useState<PlannerSheet | null>(null);
  const [metricEditor, setMetricEditor] = useState<MetricEditing | null>(null);
  const [habitEditor, setHabitEditor] = useState<PlannerHabit | null>(null);
  const [habitSheetFilter, setHabitSheetFilter] = useState("");
  const [today, setToday] = useState(() => formatLocalISODate());
  const [taskEditor, setTaskEditor] = useState<PlannerTask | null>(null);
  const [dueEditor, setDueEditor] = useState<PlannerTask | null>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(false);
  const importInput = useRef<HTMLInputElement>(null);
  const [reviewSelection, setReviewSelection] = useState<ReviewSelection>(() => {
    const now = formatLocalISODate();
    return { cadence: "month", index: now.startsWith(year + "-") ? Number(now.slice(5, 7)) : 1 };
  });
  const [reviewDrafts, setReviewDrafts] = useState<ReviewDrafts>({});
  const tabsRef = useRef<HTMLDivElement | null>(null);
  // Order shown while a drop is being saved; a failed save falls back to the stored one.
  const [pendingSheets, setPendingSheets] = useState<PlannerSheet[] | null>(null);
  const tabSheets = pendingSheets ?? record?.document.sheets ?? [];
  const { setContainer, drag, onPointerDown, onClickCapture } = useSheetTabDrag({
    disabled: saving, order: tabSheets.map(s => s.id).join(","),
    onDrop: (sheetId, slot) => {
      if (!record || busy.current) return;
      const next = reorderSheets(record.document, sheetId, slot);
      if (next === record.document) return;
      keepScroll.current = true;
      setPendingSheets(next.sheets);
      void persist(next).finally(() => { if (mounted.current) setPendingSheets(null); });
    },
  });
  const keepScroll = useRef(false);
  const attachTabs = useCallback((element: HTMLDivElement | null) => { tabsRef.current = element; setContainer(element); }, [setContainer]);

  // Deep link from a reminder: open its view once the plan is there. Deferred so
  // it is applied after any earlier tab or year change, never underneath it.
  const [scrollTarget, setScrollTarget] = useState<{ selector: string; block: ScrollLogicalPosition } | null>(null);
  const focusKind = focus?.kind, focusId = focus?.id;
  const loaded = record?.document;
  useEffect(() => {
    if (!focusKind || !focusId || !loaded) return;
    const timer = window.setTimeout(() => {
      const task = focusKind === "task" ? loaded.tasks.find(t => t.id === focusId) : undefined;
      const habit = focusKind === "habit" ? loaded.habits?.find(h => h.id === focusId) : undefined;
      let target: typeof scrollTarget = null;
      if (task) {
        setActive(task.sheetId); setFilter("all");
        target = { selector: `[data-task-row="${CSS.escape(task.id)}"]`, block: "center" };
      } else if (habit) {
        setHabitSheetFilter(habit.sheetId); setActive(HABITS_TAB);
        target = { selector: `[data-habit-card="${CSS.escape(habit.id)}"]`, block: "center" };
      } else if (focusKind === "kpi" && loaded.sheets.some(s => s.id === focusId)) {
        setActive(focusId);
        target = { selector: "[data-sheet-kpi]", block: "center" };
      } else if (focusKind === "review" && /^(month-([1-9]|1[0-2])|quarter-[1-4]|year-1)$/.test(focusId)) {
        const [cadence, index] = focusId.split("-");
        setReviewSelection({ cadence: cadence as ReviewSelection["cadence"], index: Number(index) }); setActive(REVIEW_VIEW);
        target = { selector: "[data-period-review]", block: "start" };
      } else setActive("overview");
      setScrollTarget(target);
      onFocusOpened(year);
      clearReminderParams(); // so the same reminder can be opened again
    }, 0);
    return () => window.clearTimeout(timer);
  }, [focusKind, focusId, loaded, year, onFocusOpened]);
  useEffect(() => {
    if (!scrollTarget) return;
    const element = document.querySelector<HTMLElement>(scrollTarget.selector);
    element?.scrollIntoView({ block: scrollTarget.block });
    element?.classList.add("ring-2", "ring-blue-500");
    const timer = window.setTimeout(() => element?.classList.remove("ring-2", "ring-blue-500"), 2500);
    return () => { window.clearTimeout(timer); element?.classList.remove("ring-2", "ring-blue-500"); };
  }, [scrollTarget]);

  // One shared load for every linked KPI plus the source open in the editor.
  const finance = useAnnualFinance([
    ...(record?.document.sheets ?? []).flatMap(s => s.metricLink ? [...SOURCE_META[s.metricLink.source].domains] : []),
    ...(metricEditor?.auto ? SOURCE_META[metricEditor.draft.source].domains : []),
  ], year);

  useEffect(() => {
    const refresh = () => setToday(formatLocalISODate());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    void loadAnnualPlan(userId, year).then(value => {
      if (current) { setRecord(value); setLoadError(null); publishAnnualPlan(userId, year, value); }
    }).catch(e => { if (current) setLoadError(errorMessage(e)); });
    return () => { current = false; };
  }, [userId, year, retry]);
  useEffect(() => {
    // A drop must not jump the bar away from where the user just worked.
    if (keepScroll.current) { keepScroll.current = false; return; }
    const element = tabsRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!element || !tabsRef.current) return;
    const container = tabsRef.current;
    const a = element.getBoundingClientRect();
    const b = container.getBoundingClientRect();
    if (a.left < b.left || a.right > b.right) container.scrollLeft += a.left < b.left ? a.left - b.left : a.right - b.right;
  }, [active, record]);

  function reload() { setRecord(null); setError(null); setLoadError(null); setActive("overview"); setRetry(n => n + 1); }
  async function persist(next: AnnualPlan, after?: () => void) {
    if (!record || busy.current) return false;
    busy.current = true; setSaving(true); setError(null);
    try {
      const saved = await saveAnnualPlan(userId, year, next, record.revision);
      publishAnnualPlan(userId, year, saved);
      if (mounted.current) { setRecord(saved); after?.(); }
      return true;
    } catch (e) {
      if (mounted.current) setError(errorMessage(e));
      return false;
    } finally {
      busy.current = false; if (mounted.current) setSaving(false);
    }
  }
  function openSheet(sheet?: PlannerSheet) { setError(null); setSheetEditor(sheet ?? makeSheet(newId(), "", "slate")); }
  function openMetric(sheet: PlannerSheet, auto = Boolean(sheet.metricLink)) { setError(null); setMetricEditor({ sheet, auto, draft: toLinkDraft(sheet.metricLink) }); }
  function openTask(sheetId: string, task?: PlannerTask) {
    setError(null); setTaskEditor(task ?? { id: newId(), sheetId, title: "", due: "", status: "todo", priority: "normal", note: "" });
  }
  function selectSheet(id: string) { setActive(id); setFilter("all"); }
  function openHabits(sheetId = "") {
    setHabitSheetFilter(sheetId);
    selectSheet(HABITS_TAB);
    if (active !== HABITS_TAB) tabsRef.current?.closest("main")?.scrollTo({ top: 0 });
  }
  function openHabit(sheetId: string, anchor: string, habit?: PlannerHabit, frequency: HabitFrequency = "daily") {
    setError(null);
    setHabitEditor(habit ?? { id: newId(), sheetId, title: "", frequency, target: HABIT_FREQUENCIES[frequency].defaultTarget, startDate: anchor, endDate: "", doneDates: [] });
  }
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file || !record || !canImportOverview(record.document) || busy.current) return;
    busy.current = true; setSaving(true); setError(null);
    let imported: AnnualPlan | null = null;
    try {
      if (file.size > 500_000) throw new Error("Tệp CSV quá lớn.");
      imported = importOverviewCsv(await file.text(), year, newId);
    } catch (e) { if (mounted.current) setError(errorMessage(e)); }
    finally { busy.current = false; if (mounted.current) setSaving(false); }
    if (imported && mounted.current) {
      const next = imported;
      setConfirm({ title: "Nhập kế hoạch từ CSV?", description: `Tệp có ${next.sheets.length} sheet và ${next.tasks.length} công việc chi tiết. Thay thế các sheet trống hiện tại. Chỉ nhập dữ liệu có trong tệp; phần còn thiếu sẽ không được tạo giả.`, variant: "info", confirmText: "Nhập", onConfirm: async () => { await persist(next, () => selectSheet("overview")); } });
    }
  }
  const { reminders, ready: remindersReady } = useAnnualReminders(userId, householdScope);
  if (loadError) return <section className={PANEL}><SaveError message={loadError} /><button type="button" className={SECONDARY + " mt-3"} onClick={reload}><RefreshCw size={16} />Thử lại</button></section>;
  if (!record) return <section className={PANEL} role="status"><p className="text-sm text-slate-500">Đang tải kế hoạch…</p></section>;
  const plan = record.document;
  const sheet = plan.sheets.find(s => s.id === active);
  const sheetTasks = sheet ? plan.tasks.filter(t => t.sheetId === sheet.id) : [];
  const sheetStats = sheet ? goalProgress(sheet, sheetTasks) : null;
  const filtered = sortTasks(sheetTasks.filter(t => filter === "all" || t.status === filter));
  const records = visibleSnapshots(plan, userId, finance.scope);
  // Re-read before recording so the stored value is what the ledger says now.
  async function recordKpi(target: PlannerSheet, closingDate?: string) {
    const link = target.metricLink;
    if (!link || !finance.scope || busy.current) return;
    busy.current = true; setSaving(true); setError(null);
    let next: AnnualPlan | null = null;
    try {
      const data = await readFinance(SOURCE_META[link.source].domains, year);
      const refName = link.refId ? sourceOptions(link.source, data)?.find(o => o.id === link.refId)?.name ?? "" : SOURCE_META[link.source].allLabel ?? "";
      next = addSnapshot(plan, captureSnapshot({ id: newId(), sheet: target, link, refName, owner: userId, scope: finance.scope, year, data, now: new Date(), closingDate }));
    } catch (e) { if (mounted.current) setError(errorMessage(e)); }
    finally { busy.current = false; if (mounted.current) setSaving(false); }
    if (next && mounted.current) { await persist(next); finance.refresh(); }
  }
  async function saveCalendarNote(date: string, text: string | null) {
    if (busy.current) return false;
    try {
      const next = setCalendarNote(plan, year, date, text);
      return next === plan || await persist(next);
    } catch (e) {
      if (mounted.current) setError(errorMessage(e));
      return false;
    }
  }
  const saveTask = (task: PlannerTask) => persist({ ...plan, tasks: plan.tasks.some(t => t.id === task.id) ? plan.tasks.map(t => t.id === task.id ? task : t) : [...plan.tasks, task] }, () => { setTaskEditor(null); if (active !== "overview") selectSheet(task.sheetId); });
  const toggleTask = (task: PlannerTask) => { void persist({ ...plan, tasks: plan.tasks.map(t => t.id === task.id ? { ...t, status: t.status === "done" ? "todo" : "done" } : t) }); };
  const removeTask = (task: PlannerTask) => setConfirm({ title: "Xóa công việc?", description: task.title, confirmText: "Xóa", variant: "danger", onConfirm: async () => { await persist({ ...plan, tasks: plan.tasks.filter(t => t.id !== task.id) }); } });
  const habits = plan.habits ?? [];
  const sheetHabits = habits.filter(h => h.sheetId === sheet?.id);
  const sheetHabitStats = habitOverview({ ...plan, habits: sheetHabits }, year, today);
  const historyCount = (plan.snapshots ?? []).filter(r => r.sheetId === sheet?.id).length;
  const hasHistory = Boolean(sheet?.metricLink || historyCount);
  const showHistory = () => historyRef.current?.scrollIntoView({ block: "start" });
  const saveHabit = (habit: PlannerHabit) => {
    if (!habits.some(h => h.id === habit.id) && habits.length >= MAX_HABITS) return;
    void persist({ ...plan, habits: habits.some(h => h.id === habit.id) ? habits.map(h => h.id === habit.id ? habit : h) : [...habits, habit] }, () => setHabitEditor(null));
  };
  const toggleHabit = (habit: PlannerHabit, date: string) => {
    const next = toggleHabitDate(habit, year, date, today);
    if (next !== habit) void persist({ ...plan, habits: habits.map(h => h.id === habit.id ? next : h) });
  };
  const removeHabit = (habit: PlannerHabit) => setConfirm({ title: "Xóa thói quen?", description: `"${habit.title}" và ${habit.doneDates.length} ngày đã check-in sẽ bị xóa. Không thể hoàn tác.`, confirmText: "Xóa", variant: "danger", onConfirm: async () => { await persist({ ...plan, habits: habits.filter(h => h.id !== habit.id) }); } });
  const taskListProps = { sheets: plan.sheets, today, saving, onToggle: toggleTask, onEdit: (task: PlannerTask) => openTask(task.sheetId, task), onDelete: removeTask };

  return <div className="grid min-w-0 gap-3 sm:gap-4" data-annual-planner="p0" data-annual-planner-phase="p4">
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2 sm:p-3">
      <div className="flex min-w-0 items-center gap-1">
        <div ref={attachTabs} onClickCapture={onClickCapture} className="relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain pr-1" aria-label="Các sheet kế hoạch">
          <button type="button" aria-current={active === "overview" || active === REVIEW_VIEW ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${active === "overview" || active === REVIEW_VIEW ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => selectSheet("overview")}><LayoutDashboard size={16} />Tổng quan</button>
          <button type="button" aria-current={active === HABITS_TAB ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${active === HABITS_TAB ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => openHabits()}><ListChecks size={16}/>Thói quen</button>
          {tabSheets.map(s => <button key={s.id} type="button" data-sheet-tab={s.id} draggable={false} aria-current={active === s.id ? "page" : undefined} title="Kéo để sắp xếp"
            className={`flex min-h-11 shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold [-webkit-touch-callout:none] ${drag?.id === s.id ? "relative z-10 cursor-grabbing shadow-lg ring-2 ring-blue-500" : "cursor-grab"} ${active === s.id ? "bg-blue-600 text-white" : drag?.id === s.id ? "bg-white text-slate-600" : "text-slate-600 hover:bg-slate-100"}`}
            style={drag?.id === s.id ? { transform: `translateX(${drag.offset}px)` } : undefined}
            onPointerDown={e => onPointerDown(s.id, e)} onClick={() => selectSheet(s.id)}>
            <span className={`size-2 rounded-full ${active === s.id ? "bg-white" : TONES[s.color].fill}`} />{s.name}
          </button>)}
          {drag && <span aria-hidden="true" data-drop-indicator className="pointer-events-none absolute inset-y-1 z-20 w-0.5 rounded-full bg-blue-500" style={{ left: drag.indicator }} />}
        </div>
        {record.revision !== null && <button type="button" className={ICON_BUTTON} aria-label="Tải lại kế hoạch" title="Tải lại kế hoạch" disabled={saving} onClick={reload}><RefreshCw size={17} /></button>}
        <button type="button" className={ICON_BUTTON + " border border-slate-200"} aria-label="Thêm sheet" title="Thêm sheet" disabled={saving || plan.sheets.length >= MAX_SHEETS} onClick={() => openSheet()}><Plus size={20} /></button>
      </div>
    </div>
    {!sheetEditor && !taskEditor && !dueEditor && !metricEditor && !habitEditor && <SaveError message={error} onDismiss={() => setError(null)} />}
    {error && record.revision === null && <button className={SECONDARY + " justify-self-start"} disabled={saving} type="button" onClick={reload}><RefreshCw size={15} />Tải lại kế hoạch</button>}
    {active === "overview" && canImportOverview(plan) && <div className={PANEL + " flex flex-wrap items-center justify-between gap-2"}>
      <div className="min-w-0"><p className="text-sm font-semibold text-slate-800">Bắt đầu từ mẫu kế hoạch hoặc nhập CSV</p><p className="text-xs text-slate-500">Nhập tệp Tổng quan đúng năm; chỉ lưu vào tài khoản của bạn.</p></div>
      <input className="hidden" type="file" accept=".csv,text/csv" ref={importInput} onChange={e => { void importFile(e); }} aria-label="Tệp CSV tổng quan" />
      <button type="button" className={SECONDARY} disabled={saving} onClick={() => importInput.current?.click()}><FileUp size={16} />Nhập CSV</button>
      {record.revision === null && <button type="button" className={PRIMARY} disabled={saving} onClick={() => { void persist(plan); }}>Tạo kế hoạch</button>}
    </div>}
    {saving && <p role="status" className="text-xs font-medium text-blue-700">Đang lưu…</p>}

    {active === REVIEW_VIEW ? <AnnualReview plan={plan} owner={userId} year={year} today={today} scope={finance.scope} saving={saving}
      selection={reviewSelection} drafts={reviewDrafts} onSelection={setReviewSelection} onDrafts={setReviewDrafts} onSave={next => persist(next)}
      onBack={() => selectSheet("overview")} onOpenSheet={selectSheet} /> : active === HABITS_TAB ? <AnnualHabitTracker key={habitSheetFilter} plan={plan} year={year} today={today} saving={saving} initialSheet={habitSheetFilter}
      onCreate={(sheetId, anchor, frequency) => openHabit(sheetId, anchor, undefined, frequency)} onToggle={toggleHabit}
      onEdit={habit => openHabit(habit.sheetId, habit.startDate, habit)} onDelete={removeHabit} /> : !sheet ? <OverviewDashboard plan={plan} records={records} year={year} today={today} finance={finance} saving={saving} noteError={error} onSaveNote={saveCalendarNote}
      todayFocus={remindersReady && <TodayFocus reminders={reminders} today={today} />}
      onSelectSheet={selectSheet} onAddSheet={() => openSheet()} onEditMetric={openMetric}
      onAddTask={sheetId => openTask(sheetId)} onOpenHabits={() => openHabits()} onOpenReview={() => { selectSheet(REVIEW_VIEW); tabsRef.current?.closest("main")?.scrollTo({ top: 0 }); }} taskListProps={taskListProps} /> : <>

      <section className="grid min-w-0 gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-annual-sheet-header>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2"><SheetIcon color={sheet.color} /><h2 className="min-w-0 break-words text-lg font-bold text-slate-900 sm:text-xl">{sheet.name}</h2></div>
          <div className="flex shrink-0 items-center">
            <button type="button" className={ICON_BUTTON} aria-label="Chuyển sheet sang trái" title="Chuyển sang trái" disabled={saving || plan.sheets[0]?.id === sheet.id} onClick={() => { void persist(moveSheet(plan, sheet.id, -1)); }}><ArrowLeft size={17} /></button>
            <button type="button" className={ICON_BUTTON} aria-label="Chuyển sheet sang phải" title="Chuyển sang phải" disabled={saving || plan.sheets.at(-1)?.id === sheet.id} onClick={() => { void persist(moveSheet(plan, sheet.id, 1)); }}><ArrowRight size={17} /></button>
            <button type="button" className={ICON_BUTTON} aria-label="Sửa sheet" title="Sửa sheet" disabled={saving} onClick={() => openSheet(sheet)}><Pencil size={17} /></button>
            <button type="button" className={ICON_BUTTON + " hover:text-rose-700"} aria-label="Xóa sheet" title="Xóa sheet" disabled={saving} onClick={() => setConfirm({ title: "Xóa sheet?", description: `Xóa "${sheet.name}" cùng ${sheetTasks.length} công việc, ${sheetHabits.length} thói quen, lịch sử check-in và ${historyCount} bản ghi KPI. Không thể hoàn tác.`, confirmText: "Xóa sheet", variant: "danger", onConfirm: async () => { await persist(deleteSheet(plan, sheet.id), () => selectSheet("overview")); } })}><Trash2 size={17} /></button>
          </div>
        </div>
        <div className="min-w-0 rounded-xl bg-slate-50 px-3 py-2"><p className="text-xs font-semibold text-slate-500">Mục tiêu cuối năm</p><p className="mt-0.5 whitespace-pre-wrap break-words text-sm font-medium text-slate-800">{sheet.goal || "Chưa đặt mục tiêu"}</p></div>
      </section>
      <section className="grid min-w-0 gap-2.5 min-[375px]:grid-cols-2 lg:grid-cols-3" data-annual-sheet-summary aria-label="Tóm tắt mục tiêu">
        <article className="grid min-w-0 content-start gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-sheet-work-summary>
          <div className="flex items-center gap-2"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><ListTodo size={18}/></span><h3 className="text-sm font-bold text-slate-900">Công việc</h3></div>
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-1">
            <p className="text-2xl font-bold tabular-nums text-slate-900">{sheetStats?.done ?? 0}<span className="text-base font-semibold text-slate-500">/{sheetStats?.planned ?? 0}</span></p><span className="text-sm font-bold tabular-nums text-slate-900">{sheetStats?.percent === null || sheetStats?.percent === undefined ? "—" : `${sheetStats.percent}%`}</span>
          </div>
          <Progress percent={sheetStats?.percent ?? 0} color={sheet.color} />
          <p className="break-words text-xs text-slate-500">{sheetStats?.doing ?? 0} đang làm · {sheetStats?.todo ?? 0} chưa làm</p>
          {!!sheetStats?.missing && <p className="break-words text-xs text-amber-700">Đã nhập {sheetStats.entered}/{sheetStats.planned} việc dự kiến</p>}
        </article>
        <div className="grid min-w-0 min-[375px]:order-first min-[375px]:col-span-2 lg:order-none lg:col-span-1">
        {sheet.metricLink ? <FinancialKpiCard sheet={{ ...sheet, metricLink: sheet.metricLink }} records={records} finance={finance} year={year} today={today} saving={saving} onEdit={() => openMetric(sheet)} onHistory={showHistory} /> :
          <MetricCard sheet={sheet} year={year} today={today} saving={saving} onEdit={() => openMetric(sheet)} detail={{ onLink: () => openMetric(sheet, true), onHistory: hasHistory ? showHistory : undefined }} />}
        </div>
        <article className="grid min-w-0 content-start gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-sheet-habit-summary>
          <div className="flex items-center gap-2"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><ListChecks size={18}/></span><h3 className="text-sm font-bold text-slate-900">Thói quen</h3></div>
          <p className="text-2xl font-bold tabular-nums text-slate-900">{sheetHabitStats.total}<span className="ml-1 text-sm font-medium text-slate-500">thói quen</span></p>
          {sheetHabitStats.current ? <p className="break-words text-xs text-slate-500">{sheetHabitStats.checkIns} check-in hôm nay{sheetHabitStats.active > 0 ? ` · ${sheetHabitStats.achieved}/${sheetHabitStats.active} đạt chu kỳ` : " · Không có thói quen đang theo dõi"}</p>
            : <p className="text-xs text-slate-500">{today < `${year}-01-01` ? "Năm chưa bắt đầu" : `${sheetHabits.reduce((n, h) => n + h.doneDates.filter(d => d <= today).length, 0)} check-in trong năm`}</p>}
          {sheetHabitStats.active > 0 && <Progress percent={Math.floor(sheetHabitStats.achieved * 100 / sheetHabitStats.active)} color="emerald" label="Tỷ lệ thói quen đạt chu kỳ hiện tại" />}
          <button className="inline-flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg px-2 text-left text-sm font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-blue-500" type="button" onClick={() => openHabits(sheet.id)}>Theo dõi thói quen<ChevronRight size={16} className="shrink-0"/></button>
        </article>
      </section>
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-annual-sheet-tasks>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 flex-wrap items-center gap-2"><h2 className="text-base font-bold text-slate-900">Kế hoạch hành động</h2><span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold tabular-nums text-slate-600">{sheetTasks.length} việc</span></div><button type="button" className={PRIMARY} disabled={saving || plan.tasks.length >= MAX_TASKS} onClick={() => openTask(sheet.id)}><Plus size={16} />Thêm việc</button></div>
        <div className="mb-2 flex min-w-0 flex-wrap gap-1.5" aria-label="Lọc công việc">
          {(["all", "todo", "doing", "done"] as const).map(status => {
            const count = status === "all" ? sheetTasks.length : sheetStats?.[status] ?? 0;
            return <button type="button" key={status} aria-pressed={filter === status} className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${filter === status ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`} onClick={() => setFilter(status)}>{status === "all" ? "Tất cả" : STATUSES[status].label}<span className="tabular-nums opacity-90">{count}</span></button>;
          })}
        </div>
        <TaskList tasks={filtered} {...taskListProps} compact onEditDue={task => { setError(null); setDueEditor(task); }} />
      </section>
      {hasHistory && <div ref={historyRef} className="min-w-0 scroll-mt-2">
        <FinancialHistory key={sheet.id} sheet={sheet} records={records.filter(r => r.sheetId === sheet.id)}
          hidden={historyCount - records.filter(r => r.sheetId === sheet.id).length}
          finance={finance} year={year} today={today} saving={saving} onRecord={closingDate => { void recordKpi(sheet, closingDate); }} />
      </div>}
    </>}
    {sheetEditor && <SheetEditor key={sheetEditor.id} sheet={sheetEditor} saving={saving} error={error} onClose={() => { if (!busy.current) { setSheetEditor(null); setError(null); } }} onSave={next => { void persist({ ...plan, sheets: plan.sheets.some(s => s.id === next.id) ? plan.sheets.map(s => s.id === next.id ? next : s) : [...plan.sheets, next] }, () => { setSheetEditor(null); selectSheet(next.id); }); }} />}
    {metricEditor && <MetricEditor key={metricEditor.sheet.id} editing={metricEditor} finance={finance} saving={saving} error={error} onChange={setMetricEditor}
      onClose={() => { if (!busy.current) { setMetricEditor(null); setError(null); } }}
      onSave={next => { void persist({ ...plan, sheets: plan.sheets.map(s => s.id === next.id ? next : s) }, () => setMetricEditor(null)); }} />}
    {taskEditor && <TaskEditor key={taskEditor.id} task={taskEditor} sheets={plan.sheets} year={year} saving={saving} error={error} onClose={() => { if (!busy.current) { setTaskEditor(null); setError(null); } }} onSave={next => { void saveTask(next); }} />}
    {dueEditor && <TaskDueEditor key={dueEditor.id} task={dueEditor} year={year} saving={saving} error={error}
      onClose={() => { if (!busy.current) { setDueEditor(null); setError(null); } }}
      onSave={due => { void persist({ ...plan, tasks: plan.tasks.map(t => t.id === dueEditor.id ? { ...t, due } : t) }, () => setDueEditor(null)); }} />}
    {habitEditor && <HabitEditor key={habitEditor.id} habit={habitEditor} year={year} sheets={plan.sheets} saving={saving} error={error}
      onClose={() => { if (!busy.current) { setHabitEditor(null); setError(null); } }} onSave={saveHabit} />}
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </div>;
}

export default function AnnualPlannerWorkspace() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const focus = parseReminderFocus(searchParams);
  // This workspace has its own task creation controls; keep the finance FAB
  // from obscuring them on phone-size screens. The lease is released on exit.
  useSuppressGlobalFabsWhileOpen(true);
  const [pickedYear, setPickedYear] = useState(() => {
    const now = new Date();
    return Math.min(2100, now.getFullYear() + Number(now.getMonth() === 11));
  });
  // A reminder link decides the year until its view has opened.
  const year = focus?.year ?? pickedYear;
  function chooseYear(value: number) {
    setPickedYear(value);
    if (focus) clearReminderParams();
  }
  return <div className="grid w-full min-w-0 gap-3 sm:gap-5" data-annual-planner-workspace="true">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 sm:size-12"><CalendarRange size={23} aria-hidden="true" /></span>
        <div className="min-w-0"><h1 className="break-words text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">Kế hoạch {year}</h1><p className="text-xs text-slate-500">01/01 – 31/12/{year}</p></div>
      </div>
      <select aria-label="Chọn năm kế hoạch" className={FIELD.replace("w-full", "w-auto") + " font-bold"} value={year} onChange={e => chooseYear(Number(e.target.value))}>
        {Array.from({ length: 101 }, (_, i) => 2000 + i).map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
    {user && <PlannerYear key={`${user.id}:${year}`} userId={user.id} year={year} focus={focus} onFocusOpened={setPickedYear} />}
  </div>;
}
