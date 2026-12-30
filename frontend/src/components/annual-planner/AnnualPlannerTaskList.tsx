"use client";

import { CalendarDays, Check, ListTodo, Pencil, Trash2 } from "lucide-react";
import { formatISODateForDisplay, DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { deadlineBucket, deadlineText } from "@/src/lib/annual-planner/annualPlannerDashboard";
import type { PlannerSheet, PlannerTask, TaskStatus } from "@/src/lib/annual-planner/annualPlanner";

export const STATUSES: Record<TaskStatus, { label: string; tone: string }> = {
  todo: { label: "Chưa làm", tone: "bg-slate-100 text-slate-700" },
  doing: { label: "Đang làm", tone: "bg-blue-50 text-blue-700" },
  done: { label: "Hoàn thành", tone: "bg-emerald-50 text-emerald-700" },
};
export const formatDue = (date: string) => date ? formatISODateForDisplay(date, DEFAULT_DATE_DISPLAY_FORMAT) : "Chưa đặt hạn";
const ICON_BUTTON = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const COMPACT_COLUMNS = "lg:grid-cols-[44px_minmax(0,1fr)_132px_108px_88px]";
const OVERVIEW_COLUMNS = "lg:grid-cols-[44px_minmax(0,1fr)_115px_115px_98px]";

export default function TaskList({ tasks, sheets, today, saving, onToggle, onEdit, onDelete, compact = false, onEditDue }: {
  tasks: PlannerTask[]; sheets: PlannerSheet[]; today: string; saving: boolean;
  onToggle: (task: PlannerTask) => void; onEdit: (task: PlannerTask) => void; onDelete: (task: PlannerTask) => void;
  compact?: boolean; onEditDue?: (task: PlannerTask) => void;
}) {
  if (!tasks.length) return <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-slate-500">
    <ListTodo size={24} aria-hidden="true" /><p className="text-sm">Chưa có công việc trong danh sách.</p>
  </div>;
  const columns = compact ? COMPACT_COLUMNS : OVERVIEW_COLUMNS;
  return <div className="grid min-w-0 gap-2 lg:gap-0" aria-label="Danh sách công việc" data-task-list={compact ? "compact" : "overview"}>
    <div className={`hidden items-center gap-2 border-b border-slate-200 px-2 py-2 text-xs font-semibold text-slate-500 lg:grid ${columns}`} aria-hidden="true">
      <span /><span>Công việc</span><span>Hạn</span><span>Trạng thái</span><span>Thao tác</span>
    </div>
    {tasks.map(task => {
      const sheet = sheets.find(s => s.id === task.sheetId);
      const bucket = deadlineBucket(task, today);
      const relative = deadlineText(task, today);
      const dueClass = bucket === "overdue" ? "font-semibold text-rose-700" : bucket === "today" || bucket === "upcoming" ? "font-semibold text-amber-700" : "text-slate-500";
      const dueContent = <><span className="break-words"><CalendarDays size={13} className={`mr-1 inline ${onEditDue ? "" : "lg:hidden"}`} aria-hidden="true" />{formatDue(task.due)}</span>{relative && <span className="block text-xs">{relative}</span>}</>;
      return <article key={task.id} className={`grid min-w-0 grid-cols-[44px_minmax(0,1fr)_88px] items-start gap-x-2 gap-y-1 rounded-xl border border-slate-200 px-2 py-2 lg:items-center lg:rounded-none lg:border-0 lg:border-b lg:border-slate-100 ${columns} ${compact ? "lg:py-0.5 lg:hover:bg-slate-50" : ""}`} data-task-row={task.id}>
        <button type="button" aria-pressed={task.status === "done"} aria-label={`${task.status === "done" ? "Bỏ đánh dấu" : "Hoàn thành"}: ${task.title}`} className={ICON_BUTTON} disabled={saving} onClick={() => onToggle(task)}>
          <span className={`flex size-5 items-center justify-center rounded-md border-2 ${task.status === "done" ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300"}`}>{task.status === "done" && <Check size={14} aria-hidden="true" />}</span>
        </button>
        <div className={`min-w-0 self-center ${compact ? "col-span-2 lg:col-span-1" : ""}`}>
          <p className={`break-words text-sm font-semibold ${task.status === "done" ? "text-slate-500 line-through" : "text-slate-900"}`}>{task.title}</p>
          {(!compact || task.priority === "high") && <p className="mt-0.5 flex flex-wrap items-center gap-1.5 break-words text-xs text-slate-500">
            {!compact && <span>{sheet?.name}</span>}{task.priority === "high" && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700">Ưu tiên cao</span>}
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
