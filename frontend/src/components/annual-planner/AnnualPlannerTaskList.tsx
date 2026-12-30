"use client";

import { useId, useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronRight, ListTodo, Pencil, Trash2 } from "lucide-react";
import { formatISODateForDisplay, DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { deadlineBucket, deadlineText } from "@/src/lib/annual-planner/annualPlannerDashboard";
import type { PlannerSheet, PlannerTask, SheetColor, TaskStatus } from "@/src/lib/annual-planner/annualPlanner";

export const STATUSES: Record<TaskStatus, { label: string; tone: string }> = {
  todo: { label: "Chưa làm", tone: "bg-slate-100 text-slate-700" },
  doing: { label: "Đang làm", tone: "bg-blue-50 text-blue-700" },
  done: { label: "Hoàn thành", tone: "bg-emerald-50 text-emerald-700" },
};
export const formatDue = (date: string) => date ? formatISODateForDisplay(date, DEFAULT_DATE_DISPLAY_FORMAT) : "Chưa đặt hạn";
const ICON_BUTTON = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const COMPACT_COLUMNS = "lg:grid-cols-[44px_minmax(0,1fr)_132px_108px_88px]";
const OVERVIEW_COLUMNS = "lg:grid-cols-[44px_minmax(0,1fr)_115px_115px_98px]";

const SHEET_TONES: Record<SheetColor, { badge: string; dot: string; edge: string }> = {
  pink: { badge: "bg-pink-50 text-pink-800", dot: "bg-pink-500", edge: "border-l-pink-500!" },
  emerald: { badge: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-500", edge: "border-l-emerald-500!" },
  blue: { badge: "bg-blue-50 text-blue-800", dot: "bg-blue-500", edge: "border-l-blue-500!" },
  violet: { badge: "bg-violet-50 text-violet-800", dot: "bg-violet-500", edge: "border-l-violet-500!" },
  amber: { badge: "bg-amber-50 text-amber-800", dot: "bg-amber-500", edge: "border-l-amber-500!" },
  cyan: { badge: "bg-cyan-50 text-cyan-800", dot: "bg-cyan-500", edge: "border-l-cyan-500!" },
  slate: { badge: "bg-slate-100 text-slate-700", dot: "bg-slate-500", edge: "border-l-slate-500!" },
};

type TaskListProps = {
  tasks: PlannerTask[]; sheets: PlannerSheet[]; today: string; saving: boolean;
  onToggle: (task: PlannerTask) => void; onEdit: (task: PlannerTask) => void; onDelete: (task: PlannerTask) => void;
  compact?: boolean; onEditDue?: (task: PlannerTask) => void; showHeader?: boolean;
};

function TaskColumns({ columns }: { columns: string }) {
  return <div className={`hidden items-center gap-2 border-b border-slate-100 px-2 py-2 text-xs font-semibold text-slate-500 lg:grid ${columns}`} aria-hidden="true">
    <span /><span>Công việc</span><span>Hạn</span><span>Trạng thái</span><span>Thao tác</span>
  </div>;
}

function SheetBadge({ sheet }: { sheet: PlannerSheet | undefined }) {
  const tone = SHEET_TONES[sheet?.color ?? "slate"];
  return <span className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 font-semibold ${tone.badge}`} data-task-sheet={sheet?.id ?? "unknown"}>
    <span className={`size-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" /><span className="min-w-0 break-words">{sheet?.name ?? "Chưa phân mục"}</span>
  </span>;
}

export default function TaskList({ tasks, sheets, today, saving, onToggle, onEdit, onDelete, compact = false, onEditDue, showHeader = true }: TaskListProps) {
  if (!tasks.length) return <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-slate-500">
    <ListTodo size={24} aria-hidden="true" /><p className="text-sm">Chưa có công việc trong danh sách.</p>
  </div>;
  const columns = compact ? COMPACT_COLUMNS : OVERVIEW_COLUMNS;
  return <div className="grid min-w-0 gap-2 lg:gap-0" aria-label="Danh sách công việc" data-task-list={compact ? "compact" : "overview"}>
    {showHeader && <TaskColumns columns={columns} />}
    {tasks.map(task => {
      const sheet = sheets.find(s => s.id === task.sheetId);
      const bucket = deadlineBucket(task, today);
      const relative = deadlineText(task, today);
      const dueClass = bucket === "overdue" ? "font-semibold text-rose-700" : bucket === "today" || bucket === "upcoming" ? "font-semibold text-amber-700" : "text-slate-500";
      const dueContent = <><span className="break-words"><CalendarDays size={13} className={`mr-1 inline ${onEditDue ? "" : "lg:hidden"}`} aria-hidden="true" />{formatDue(task.due)}</span>{relative && <span className="block text-xs">{relative}</span>}</>;
      return <article key={task.id} className={`grid min-w-0 grid-cols-[44px_minmax(0,1fr)_88px] items-start gap-x-2 gap-y-1 rounded-xl border border-slate-200 px-2 py-2 lg:items-center lg:rounded-none lg:border-0 lg:border-b lg:border-slate-100 ${columns} ${compact ? "lg:py-0.5 lg:hover:bg-slate-50" : ""}`} data-task-row={task.id} data-task-sheet-id={task.sheetId}>
        <button type="button" aria-pressed={task.status === "done"} aria-label={`${task.status === "done" ? "Bỏ đánh dấu" : "Hoàn thành"}: ${task.title}`} className={ICON_BUTTON} disabled={saving} onClick={() => onToggle(task)}>
          <span className={`flex size-5 items-center justify-center rounded-md border-2 ${task.status === "done" ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300"}`}>{task.status === "done" && <Check size={14} aria-hidden="true" />}</span>
        </button>
        <div className={`min-w-0 self-center ${compact ? "col-span-2 lg:col-span-1" : ""}`}>
          <p className={`break-words text-sm font-semibold ${task.status === "done" ? "text-slate-500 line-through" : "text-slate-900"}`}>{task.title}</p>
          {(!compact || task.priority === "high") && <p className="mt-0.5 flex flex-wrap items-center gap-1.5 break-words text-xs text-slate-500">
            {!compact && <SheetBadge sheet={sheet} />}{task.priority === "high" && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700">Ưu tiên cao</span>}
          </p>}
          {task.note && <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-600">{task.note}</p>}
        </div>
        <div className={compact ? "col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-1 lg:contents" : "contents"}>
          {onEditDue ? <button type="button" className={`min-h-11 min-w-0 rounded-lg px-1 text-left text-xs tabular-nums hover:bg-blue-50 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40 lg:col-start-3 lg:row-start-1 lg:text-sm ${dueClass}`} aria-label={`Đặt hạn: ${task.title}`} title="Đặt hoặc sửa hạn hoàn thành" disabled={saving} onClick={() => onEditDue(task)}>{dueContent}</button>
            : <span className={`col-start-2 row-start-2 min-w-0 self-center text-xs tabular-nums lg:col-start-3 lg:row-start-1 lg:text-sm ${dueClass}`}>{dueContent}</span>}
          <span className={`${compact ? "" : "col-start-2 row-start-3"} w-fit max-w-full break-words rounded-lg px-2 py-1 text-xs font-semibold lg:col-start-4 lg:row-start-1 ${STATUSES[task.status].tone}`}>{STATUSES[task.status].label}</span>
        </div>
        <div className={`col-start-3 flex shrink-0 lg:col-start-5 lg:row-start-1 ${compact ? "row-start-2" : "row-start-1"}`}>
          <button className={ICON_BUTTON} type="button" aria-label={`Sửa ${task.title}`} disabled={saving} onClick={() => onEdit(task)}><Pencil size={16} /></button>
          <button className={ICON_BUTTON + " hover:text-rose-700"} type="button" aria-label={`Xóa ${task.title}`} disabled={saving} onClick={() => onDelete(task)}><Trash2 size={16} /></button>
        </div>
      </article>;
    })}
  </div>;
}


const GROUP_PAGE_SIZE = 8;

function TaskGroup({ sheet, tasks, ...props }: TaskListProps & { sheet: PlannerSheet | undefined }) {
  const [expanded, setExpanded] = useState(true);
  const [limit, setLimit] = useState(GROUP_PAGE_SIZE);
  const bodyId = useId();
  const name = sheet?.name ?? "Chưa phân mục";
  const tone = SHEET_TONES[sheet?.color ?? "slate"];
  const overdue = tasks.filter(task => deadlineBucket(task, props.today) === "overdue").length;
  return <section className={`min-w-0 rounded-xl border border-l-4 border-slate-200 bg-white ${tone.edge}`} data-task-group={sheet?.id ?? "unknown"}>
    <h3>
      <button type="button" aria-expanded={expanded} aria-controls={bodyId} aria-label={`${expanded ? "Thu gọn" : "Mở"} nhóm ${name}, ${tasks.length} công việc`}
        onClick={() => setExpanded(v => !v)} className={`flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-tr-xl rounded-br-lg px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${tone.badge}`}>
        <span className="flex min-w-0 flex-1 basis-36 items-center gap-2">
          <span className={`size-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
          <span className="min-w-0 break-words text-sm font-bold">{name}</span>
          <span className="shrink-0 rounded-md bg-white/80 px-2 py-0.5 text-xs font-semibold tabular-nums">{tasks.length} việc</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs font-semibold">
          {!!overdue && <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-rose-800">{overdue} quá hạn</span>}
          {expanded ? <ChevronDown aria-hidden="true" size={17} /> : <ChevronRight aria-hidden="true" size={17} />}
        </span>
      </button>
    </h3>
    <div id={bodyId} hidden={!expanded} className={expanded ? "min-w-0 px-1.5 pb-1.5 pt-1.5 lg:px-2 lg:pt-0" : "hidden"}>
      {expanded && <>
        <TaskList {...props} tasks={tasks.slice(0, limit)} compact showHeader={false} />
        {tasks.length > limit && <button type="button" aria-label={`Xem thêm ${tasks.length - limit} công việc nhóm ${name}`}
          onClick={() => setLimit(n => n + GROUP_PAGE_SIZE)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">Xem thêm ({tasks.length - limit})</button>}
      </>}
    </div>
  </section>;
}

/** Group already filtered/sorted tasks by actual sheet order. Paginate inside
 * every group so one high-volume sheet never hides the other sheet headers. */
export function GroupedTaskList(props: TaskListProps) {
  const { tasks, sheets } = props;
  if (!tasks.length) return <TaskList {...props} />;
  const bySheet = new Map<string, PlannerTask[]>();
  for (const task of tasks) {
    const group = bySheet.get(task.sheetId) ?? [];
    group.push(task);
    bySheet.set(task.sheetId, group);
  }
  const known = new Set(sheets.map(sheet => sheet.id));
  const unknown = tasks.filter(task => !known.has(task.sheetId));
  return <div className="grid min-w-0 gap-3" data-task-list="grouped" aria-label="Công việc theo mục tiêu">
    <div className="px-3"><TaskColumns columns={COMPACT_COLUMNS} /></div>
    {sheets.map(sheet => {
      const group = bySheet.get(sheet.id);
      return group?.length ? <TaskGroup key={sheet.id} {...props} sheet={sheet} tasks={group} /> : null;
    })}
    {!!unknown.length && <TaskGroup key="unknown-sheet" {...props} sheet={undefined} tasks={unknown} />}
  </div>;
}
