"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import {
  ArrowLeft, ArrowRight, CalendarDays, CalendarRange, Check, ChevronRight, CircleCheck,
  ClipboardList, FileUp, HeartPulse, Languages, LayoutDashboard, ListTodo,
  Pencil, Plus, RefreshCw, Target, Trash2, TrendingUp, Users, Wallet,
} from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import AppModal from "@/src/components/ui/AppModal";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { SaveError } from "@/src/components/ui/SaveError";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { formatISODateForDisplay, DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import {
  canImportOverview, deleteSheet, importOverviewCsv, makeSheet, MAX_SHEETS, MAX_TASKS,
  moveSheet, plannedCount, SHEET_COLORS, sortTasks, summarizeTasks,
  type AnnualPlan, type PlannerSheet, type PlannerTask, type Priority, type SheetColor, type TaskStatus,
} from "@/src/lib/annual-planner/annualPlanner";
import { loadAnnualPlan, saveAnnualPlan, type StoredAnnualPlan } from "@/src/lib/annual-planner/annualPlannerStorage";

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
const STATUSES: Record<TaskStatus, { label: string; tone: string }> = {
  todo: { label: "Chưa làm", tone: "bg-slate-100 text-slate-700" },
  doing: { label: "Đang làm", tone: "bg-blue-50 text-blue-700" },
  done: { label: "Hoàn thành", tone: "bg-emerald-50 text-emerald-700" },
};
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Đã xảy ra lỗi. Vui lòng thử lại.";
const formatDue = (date: string) => date ? formatISODateForDisplay(date, DEFAULT_DATE_DISPLAY_FORMAT) : "Chưa đặt hạn";
const newId = () => crypto.randomUUID();

function Progress({ percent, color = "blue" }: { percent: number; color?: SheetColor }) {
  return <div role="progressbar" aria-label="Tiến độ công việc đã nhập" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-slate-100">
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
      <Field label="Chỉ số theo dõi"><input className={FIELD} value={draft.metricLabel} maxLength={140} onChange={e => update("metricLabel", e.target.value)} placeholder="Ví dụ: số tuần hoàn thành" /></Field>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Field label="Hiện tại"><input className={FIELD} value={draft.metricCurrent} maxLength={60} onChange={e => update("metricCurrent", e.target.value)} /></Field>
        <Field label="Đích"><input className={FIELD} value={draft.metricTarget} maxLength={60} onChange={e => update("metricTarget", e.target.value)} /></Field>
      </div>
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

function TaskList({ tasks, sheets, saving, onToggle, onEdit, onDelete }: {
  tasks: PlannerTask[]; sheets: PlannerSheet[]; saving: boolean;
  onToggle: (task: PlannerTask) => void; onEdit: (task: PlannerTask) => void; onDelete: (task: PlannerTask) => void;
}) {
  if (!tasks.length) return <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-slate-500">
    <ListTodo size={26} aria-hidden="true" /><p className="text-sm">Chưa có công việc trong danh sách.</p>
  </div>;
  const today = formatLocalISODate();
  return <div className="grid gap-2 lg:gap-0" aria-label="Danh sách công việc">
    <div className="hidden grid-cols-[44px_minmax(0,1fr)_115px_115px_98px] items-center gap-2 border-b border-slate-200 px-2 py-2 text-xs font-semibold text-slate-500 lg:grid" aria-hidden="true">
      <span /><span>Công việc</span><span>Hạn</span><span>Trạng thái</span><span>Thao tác</span>
    </div>
    {tasks.map(task => {
      const sheet = sheets.find(s => s.id === task.sheetId);
      const overdue = task.status !== "done" && task.due && task.due < today;
      return <article key={task.id} className="grid min-w-0 grid-cols-[44px_minmax(0,1fr)_88px] items-start gap-x-2 gap-y-1 rounded-xl border border-slate-200 px-2 py-2 lg:grid-cols-[44px_minmax(0,1fr)_115px_115px_98px] lg:items-center lg:rounded-none lg:border-0 lg:border-b lg:border-slate-100">
        <button type="button" aria-pressed={task.status === "done"} aria-label={`${task.status === "done" ? "Bỏ đánh dấu" : "Hoàn thành"}: ${task.title}`} className={ICON_BUTTON} disabled={saving} onClick={() => onToggle(task)}>
          <span className={`flex size-6 items-center justify-center rounded-md border-2 ${task.status === "done" ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300"}`}>{task.status === "done" && <Check size={16} />}</span>
        </button>
        <div className="min-w-0 self-center">
          <p className={`break-words text-sm font-semibold ${task.status === "done" ? "text-slate-500 line-through" : "text-slate-900"}`}>{task.title}</p>
          <p className="mt-1 break-words text-xs text-slate-500">{sheet?.name}{task.priority === "high" && <span className="ml-1 font-semibold text-amber-700">· Ưu tiên cao</span>}</p>
          {task.note && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-600">{task.note}</p>}
        </div>
        <span className={`col-start-2 row-start-2 self-center text-xs tabular-nums lg:col-start-3 lg:row-start-1 lg:text-sm ${overdue ? "font-semibold text-rose-700" : "text-slate-500"}`}><CalendarDays size={13} className="mr-1 inline lg:hidden" />{formatDue(task.due)}{overdue && <span className="block text-xs">Quá hạn</span>}</span>
        <span className={`col-start-2 row-start-3 w-fit rounded-lg px-2 py-1 text-xs font-semibold lg:col-start-4 lg:row-start-1 ${STATUSES[task.status].tone}`}>{STATUSES[task.status].label}</span>
        <div className="col-start-3 row-start-1 flex shrink-0 lg:col-start-5">
          <button className={ICON_BUTTON} type="button" aria-label={`Sửa ${task.title}`} disabled={saving} onClick={() => onEdit(task)}><Pencil size={16} /></button>
          <button className={ICON_BUTTON + " hover:text-rose-700"} type="button" aria-label={`Xóa ${task.title}`} disabled={saving} onClick={() => onDelete(task)}><Trash2 size={16} /></button>
        </div>
      </article>;
    })}
  </div>;
}

function PlannerYear({ userId, year }: { userId: string; year: number }) {
  const [record, setRecord] = useState<StoredAnnualPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState("overview");
  const [filter, setFilter] = useState<"all" | TaskStatus>("all");
  const [sheetEditor, setSheetEditor] = useState<PlannerSheet | null>(null);
  const [taskEditor, setTaskEditor] = useState<PlannerTask | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(false);
  const importInput = useRef<HTMLInputElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    void loadAnnualPlan(userId, year).then(value => {
      if (current) { setRecord(value); setLoadError(null); }
    }).catch(e => { if (current) setLoadError(errorMessage(e)); });
    return () => { current = false; };
  }, [userId, year, retry]);
  useEffect(() => {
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
  function openTask(sheetId: string, task?: PlannerTask) {
    setError(null); setTaskEditor(task ?? { id: newId(), sheetId, title: "", due: "", status: "todo", priority: "normal", note: "" });
  }
  function selectSheet(id: string) { setActive(id); setFilter("all"); }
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
  if (loadError) return <section className={PANEL}><SaveError message={loadError} /><button type="button" className={SECONDARY + " mt-3"} onClick={reload}><RefreshCw size={16} />Thử lại</button></section>;
  if (!record) return <section className={PANEL} role="status"><p className="text-sm text-slate-500">Đang tải kế hoạch…</p></section>;
  const plan = record.document;
  const sheet = plan.sheets.find(s => s.id === active);
  const total = summarizeTasks(plan.tasks);
  const expected = plannedCount(plan);
  const sheetTasks = sheet ? plan.tasks.filter(t => t.sheetId === sheet.id) : [];
  const sheetStats = summarizeTasks(sheetTasks);
  const filtered = sortTasks(sheetTasks.filter(t => filter === "all" || t.status === filter));
  const upcoming = sortTasks(plan.tasks.filter(t => t.status !== "done" && t.due)).slice(0, 5);
  const saveTask = (task: PlannerTask) => persist({ ...plan, tasks: plan.tasks.some(t => t.id === task.id) ? plan.tasks.map(t => t.id === task.id ? task : t) : [...plan.tasks, task] }, () => { setTaskEditor(null); selectSheet(task.sheetId); });
  const toggleTask = (task: PlannerTask) => { void persist({ ...plan, tasks: plan.tasks.map(t => t.id === task.id ? { ...t, status: t.status === "done" ? "todo" : "done" } : t) }); };
  const removeTask = (task: PlannerTask) => setConfirm({ title: "Xóa công việc?", description: task.title, confirmText: "Xóa", variant: "danger", onConfirm: async () => { await persist({ ...plan, tasks: plan.tasks.filter(t => t.id !== task.id) }); } });
  const taskListProps = { sheets: plan.sheets, saving, onToggle: toggleTask, onEdit: (task: PlannerTask) => openTask(task.sheetId, task), onDelete: removeTask };

  return <div className="grid min-w-0 gap-3 sm:gap-4" data-annual-planner="p0">
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2 sm:p-3">
      <div className="flex min-w-0 items-center gap-1">
        <div ref={tabsRef} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain pr-1" aria-label="Các sheet kế hoạch">
          <button type="button" aria-current={active === "overview" ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${active === "overview" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => selectSheet("overview")}><LayoutDashboard size={16} />Tổng quan</button>
          {plan.sheets.map(s => <button key={s.id} type="button" aria-current={active === s.id ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold ${active === s.id ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => selectSheet(s.id)}>
            <span className={`size-2 rounded-full ${active === s.id ? "bg-white" : TONES[s.color].fill}`} />{s.name}
          </button>)}
        </div>
        {record.revision !== null && <button type="button" className={ICON_BUTTON} aria-label="Tải lại kế hoạch" title="Tải lại kế hoạch" disabled={saving} onClick={reload}><RefreshCw size={17} /></button>}
        <button type="button" className={ICON_BUTTON + " border border-slate-200"} aria-label="Thêm sheet" title="Thêm sheet" disabled={saving || plan.sheets.length >= MAX_SHEETS} onClick={() => openSheet()}><Plus size={20} /></button>
      </div>
    </div>
    {!sheetEditor && !taskEditor && <SaveError message={error} onDismiss={() => setError(null)} />}
    {error && record.revision === null && <button className={SECONDARY + " justify-self-start"} disabled={saving} type="button" onClick={reload}><RefreshCw size={15} />Tải lại kế hoạch</button>}
    {canImportOverview(plan) && <div className={PANEL + " flex flex-wrap items-center justify-between gap-2"}>
      <div className="min-w-0"><p className="text-sm font-semibold text-slate-800">Bắt đầu từ mẫu kế hoạch hoặc nhập CSV</p><p className="text-xs text-slate-500">Nhập tệp Tổng quan đúng năm; chỉ lưu vào tài khoản của bạn.</p></div>
      <input className="hidden" type="file" accept=".csv,text/csv" ref={importInput} onChange={e => { void importFile(e); }} aria-label="Tệp CSV tổng quan" />
      <button type="button" className={SECONDARY} disabled={saving} onClick={() => importInput.current?.click()}><FileUp size={16} />Nhập CSV</button>
      {record.revision === null && <button type="button" className={PRIMARY} disabled={saving} onClick={() => { void persist(plan); }}>Tạo kế hoạch</button>}
    </div>}
    {saving && <p role="status" className="text-xs font-medium text-blue-700">Đang lưu…</p>}

    {!sheet ? <>
      <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
        {[{ title: "Tiến độ đã nhập", value: `${total.percent}%`, icon: Target, color: "text-blue-700" }, { title: "Hoàn thành", value: `${total.done}/${total.total}`, icon: CircleCheck, color: "text-emerald-700" }, { title: "Mục tiêu", value: String(plan.sheets.length), icon: ClipboardList, color: "text-violet-700" }].map(stat => <section key={stat.title} className={PANEL + " flex min-h-24 flex-col gap-1 sm:min-h-28"}>
          <stat.icon size={18} className={stat.color} aria-hidden="true" /><p className="break-words text-[11px] font-semibold leading-4 text-slate-500 sm:text-sm">{stat.title}</p><p className={`break-words text-xl font-extrabold tabular-nums sm:text-3xl ${stat.color}`}>{stat.value}</p>
        </section>)}
      </div>
      {expected > total.total && <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs font-medium text-blue-800" role="status">Đã nhập {total.total}/{expected} việc dự kiến. Tiến độ chỉ tính trên công việc đã nhập chi tiết.</p>}
      <section className={PANEL}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Tiến độ theo mục tiêu</h2>
          <button type="button" className={SECONDARY} onClick={() => openSheet()} disabled={saving || plan.sheets.length >= MAX_SHEETS}><Plus size={16} />Thêm sheet</button>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 xl:grid-cols-3">
          {plan.sheets.map(s => {
            const stats = summarizeTasks(plan.tasks.filter(t => t.sheetId === s.id));
            return <button key={s.id} type="button" onClick={() => selectSheet(s.id)} className={`grid min-w-0 content-start gap-2 rounded-xl border border-slate-200 border-t-4 bg-white p-2.5 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 sm:p-4 ${TONES[s.color].edge}`}>
              <div className="flex min-w-0 items-start gap-1.5 sm:gap-2"><SheetIcon color={s.color} /><span className="min-w-0 flex-1 break-words pt-1 text-xs font-bold text-slate-900 sm:text-sm">{s.name}</span><ChevronRight size={15} className="mt-1 shrink-0 text-slate-400" /></div>
              <div className="flex flex-wrap items-baseline justify-between gap-1"><span className="text-xs text-slate-500">{stats.done}/{stats.total} việc</span><span className="text-sm font-bold tabular-nums text-slate-900">{stats.percent}%</span></div>
              <Progress percent={stats.percent} color={s.color} />
              {s.goal && <p className="line-clamp-3 break-words text-xs leading-5 text-slate-600">{s.goal}</p>}
              {s.metricLabel && <p className="break-words text-xs text-slate-500">{s.metricLabel}: <span className="font-semibold text-slate-800">{s.metricCurrent || "—"} / {s.metricTarget || "—"}</span></p>}
              {s.plannedTasks !== null && stats.total < s.plannedTasks && <p className="text-xs text-slate-500">Đã nhập {stats.total}/{s.plannedTasks}</p>}
            </button>;
          })}
        </div>
        {!plan.sheets.length && <p className="py-6 text-center text-sm text-slate-500">Thêm sheet đầu tiên để lập kế hoạch.</p>}
      </section>
      <section className={PANEL}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-slate-900">5 việc gần đến hạn</h2><button type="button" className={PRIMARY} onClick={() => openTask(plan.sheets[0]?.id ?? "")} disabled={saving || !plan.sheets.length || plan.tasks.length >= MAX_TASKS}><Plus size={16} />Thêm việc</button></div>
        <TaskList tasks={upcoming} {...taskListProps} />
      </section>
    </> : <>
      <section className={PANEL + " grid gap-3"}>
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2"><SheetIcon color={sheet.color} /><h2 className="min-w-0 break-words text-lg font-bold text-slate-900 sm:text-xl">{sheet.name}</h2></div>
          <div className="flex shrink-0 items-center">
            <button type="button" className={ICON_BUTTON} aria-label="Chuyển sheet sang trái" disabled={saving || plan.sheets[0]?.id === sheet.id} onClick={() => { void persist(moveSheet(plan, sheet.id, -1)); }}><ArrowLeft size={17} /></button>
            <button type="button" className={ICON_BUTTON} aria-label="Chuyển sheet sang phải" disabled={saving || plan.sheets.at(-1)?.id === sheet.id} onClick={() => { void persist(moveSheet(plan, sheet.id, 1)); }}><ArrowRight size={17} /></button>
            <button type="button" className={ICON_BUTTON} aria-label="Sửa sheet" disabled={saving} onClick={() => openSheet(sheet)}><Pencil size={17} /></button>
            <button type="button" className={ICON_BUTTON + " hover:text-rose-700"} aria-label="Xóa sheet" disabled={saving} onClick={() => setConfirm({ title: "Xóa sheet?", description: `Xóa "${sheet.name}" cùng ${sheetTasks.length} công việc. Không thể hoàn tác.`, confirmText: "Xóa sheet", variant: "danger", onConfirm: async () => { await persist(deleteSheet(plan, sheet.id), () => selectSheet("overview")); } })}><Trash2 size={17} /></button>
          </div>
        </div>
        <div className="grid min-w-0 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(160px,0.55fr)]">
          <div className="min-w-0"><p className="text-xs font-semibold text-slate-500">Mục tiêu cuối năm</p><p className="mt-1 whitespace-pre-wrap break-words text-sm font-medium text-slate-800">{sheet.goal || "Chưa đặt mục tiêu"}</p>{sheet.metricLabel && <p className="mt-2 break-words text-xs text-slate-600">{sheet.metricLabel}: <strong>{sheet.metricCurrent || "—"} / {sheet.metricTarget || "—"}</strong></p>}</div>
          <div className="min-w-0 self-center"><div className="mb-2 flex items-center justify-between gap-2 text-sm"><span className="text-slate-600">{sheetStats.done}/{sheetStats.total} việc</span><strong className="tabular-nums text-slate-900">{sheetStats.percent}%</strong></div><Progress percent={sheetStats.percent} color={sheet.color} />{sheet.plannedTasks !== null && sheetStats.total < sheet.plannedTasks && <p className="mt-2 text-xs text-slate-500">Đã nhập {sheetStats.total}/{sheet.plannedTasks} việc dự kiến</p>}</div>
        </div>
      </section>
      <section className={PANEL}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold text-slate-900">Kế hoạch hành động</h2><button type="button" className={PRIMARY} disabled={saving || plan.tasks.length >= MAX_TASKS} onClick={() => openTask(sheet.id)}><Plus size={16} />Thêm việc</button></div>
        <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Lọc công việc">
          {(["all", "todo", "doing", "done"] as const).map(status => <button type="button" key={status} aria-pressed={filter === status} className={`min-h-11 rounded-xl px-3 py-2 text-xs font-semibold ${filter === status ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`} onClick={() => setFilter(status)}>{status === "all" ? "Tất cả" : STATUSES[status].label}</button>)}
        </div>
        <TaskList tasks={filtered} {...taskListProps} />
      </section>
    </>}
    {sheetEditor && <SheetEditor key={sheetEditor.id} sheet={sheetEditor} saving={saving} error={error} onClose={() => { if (!busy.current) { setSheetEditor(null); setError(null); } }} onSave={next => { void persist({ ...plan, sheets: plan.sheets.some(s => s.id === next.id) ? plan.sheets.map(s => s.id === next.id ? next : s) : [...plan.sheets, next] }, () => { setSheetEditor(null); selectSheet(next.id); }); }} />}
    {taskEditor && <TaskEditor key={taskEditor.id} task={taskEditor} sheets={plan.sheets} year={year} saving={saving} error={error} onClose={() => { if (!busy.current) { setTaskEditor(null); setError(null); } }} onSave={next => { void saveTask(next); }} />}
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </div>;
}

export default function AnnualPlannerWorkspace() {
  const { user } = useAuth();
  // This workspace has its own task creation controls; keep the finance FAB
  // from obscuring them on phone-size screens. The lease is released on exit.
  useSuppressGlobalFabsWhileOpen(true);
  const [year, setYear] = useState(() => {
    const now = new Date();
    return Math.min(2100, now.getFullYear() + Number(now.getMonth() === 11));
  });
  return <div className="mx-auto grid w-full max-w-7xl min-w-0 gap-3 sm:gap-5">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 sm:size-12"><CalendarRange size={23} aria-hidden="true" /></span>
        <div className="min-w-0"><h1 className="break-words text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">Kế hoạch {year}</h1><p className="text-xs text-slate-500">01/01 – 31/12/{year}</p></div>
      </div>
      <select aria-label="Chọn năm kế hoạch" className={FIELD.replace("w-full", "w-auto") + " font-bold"} value={year} onChange={e => setYear(Number(e.target.value))}>
        {Array.from({ length: 101 }, (_, i) => 2000 + i).map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
    {user && <PlannerYear key={`${user.id}:${year}`} userId={user.id} year={year} />}
  </div>;
}
