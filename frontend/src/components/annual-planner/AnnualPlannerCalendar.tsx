"use client";

import { createContext, useContext, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Info, StickyNote } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import { buildAnnualCalendar, defaultCalendarMonth, vietnamHolidays, type CalendarDay, type CalendarHolidayKind, type CalendarMonth } from "@/src/lib/annual-planner/annualCalendar";
import { lunarDateLabel, lunarDayLabel } from "@/src/lib/date/vietnameseLunar";
import { SaveError } from "@/src/components/ui/SaveError";
import { CALENDAR_NOTE_MAX, type AnnualPlan } from "@/src/lib/annual-planner/annualPlanner";

/** Dated items owned by another feature. They are shown, never copied into the plan. */
export type CalendarExtraEvent = { id: string; date: string; label: string; href: string; done: boolean };
export const CalendarEventsContext = createContext<readonly CalendarExtraEvent[]>([]);

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const CONTROLS = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 font-semibold! text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const PRIMARY = "inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const SECONDARY = "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const HOLIDAY_STYLE: Record<CalendarHolidayKind, { cell: string; label: string; legend: string }> = {
  holiday: { cell: "bg-rose-100 font-extrabold text-rose-800", label: "Ngày lễ / Tết", legend: "bg-rose-100 text-rose-800" },
  compensatory: { cell: "bg-amber-100 font-bold text-amber-800", label: "Nghỉ bù", legend: "bg-amber-100 text-amber-800" },
  swap: { cell: "bg-amber-100 font-bold text-amber-800", label: "Nghỉ hoán đổi", legend: "bg-amber-100 text-amber-800" },
  workday: { cell: "bg-slate-100 font-semibold text-slate-700 underline", label: "Ngày làm bù", legend: "bg-slate-100 text-slate-700" },
  reference: { cell: "border-dashed font-semibold text-violet-700", label: "Mốc tham khảo", legend: "bg-violet-50 text-violet-700" },
};

const WIDE_QUERY = "(min-width: 768px)";
function subscribeWide(callback: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const getWide = () => window.matchMedia(WIDE_QUERY).matches;
const getServerWide = () => false;

function displayDate(date: string) {
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

function DayCell({ day, onSelect }: { day: CalendarDay; onSelect: (day: CalendarDay) => void }) {
  const holiday = day.holiday;
  const activeTasks = day.tasks.filter(t => t.status !== "done").length;
  const family = useContext(CalendarEventsContext).filter(e => e.date === day.date).length;
  // Notes get a separate frame; holiday and compensatory-day fills take priority.
  const tone = holiday ? HOLIDAY_STYLE[holiday.kind].cell : day.note ? "bg-violet-100 text-violet-800" : day.weekend ? "text-slate-400" : "text-slate-700";
  const frame = day.note ? "border-violet-500" : holiday?.kind === "reference" ? "border-violet-400" : "border-transparent";
  // The shared unlayered font: inherit reset otherwise enlarges native buttons.
  const cellClass = `relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border px-0.5 py-0.5 text-[13px]! leading-none! tabular-nums sm:text-sm! ${tone} ${frame} ${day.today ? "ring-2 ring-inset ring-blue-600 font-extrabold" : ""}`;
  const name = [displayDate(day.date), day.lunar ? lunarDateLabel(day.lunar) : "", day.today ? "Hôm nay" : "", holiday?.name ?? "", day.tasks.length ? `${day.tasks.length} công việc` : "", day.note ? "Có ghi chú" : "", family ? `${family} lịch của con` : "", "Mở chi tiết ngày"].filter(Boolean).join(" · ");
  const contents = <>
    <span className={day.note || day.today ? "font-bold" : "font-semibold"}>{day.day}</span>
    {day.lunar && <span data-calendar-lunar={lunarDateLabel(day.lunar)} aria-hidden="true"
      className={`max-w-full whitespace-nowrap text-[9px] font-medium leading-none tracking-tight sm:text-[10px] ${holiday ? "text-current opacity-90" : day.lunar.day === 1 || day.lunar.day === 15 ? "font-semibold text-teal-700" : day.note ? "text-violet-700" : "text-slate-500"}`}>{lunarDayLabel(day.lunar)}</span>}
    <span aria-hidden="true" data-calendar-indicators className="flex h-2.5 shrink-0 items-center justify-center gap-1">
      {!!day.tasks.length && <span data-calendar-task-indicator className={`size-1.5 rounded-full ${activeTasks ? "bg-blue-600" : "bg-emerald-600"}`} />}
      {!!family && <span data-calendar-family-indicator className="size-1.5 rounded-full bg-pink-500" />}
      {day.note && <span data-calendar-note-indicator className="inline-flex shrink-0 text-violet-700"><StickyNote size={10} strokeWidth={2.5} /></span>}
    </span>
  </>;
  const attributes = {
    "data-calendar-date": day.date,
    "data-calendar-holiday": holiday?.kind,
    "data-calendar-task-count": day.tasks.length || undefined,
    "data-calendar-note": day.note ? true : undefined,
    "aria-current": day.today ? "date" as const : undefined,
  };
  return <button type="button" className={cellClass + " hover:ring-2 hover:ring-inset hover:ring-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500"} {...attributes} aria-label={name} title={name} onClick={() => onSelect(day)}>{contents}</button>;
}

function MonthCard({ month, selected, current, yearView, onSelect }: { month: CalendarMonth; selected: boolean; current: boolean; yearView: boolean; onSelect: (day: CalendarDay) => void }) {
  // Keep five rows minimum in the year grid for alignment; the focused
  // month uses only its actual weeks (e.g. February 2027 has four).
  const weeks = Math.ceil(month.cells.reduce((end, cell, i) => cell ? i + 1 : end, 0) / 7);
  const cells = month.cells.slice(0, Math.max(yearView ? 5 : 4, weeks) * 7);
  const holidayNames = Array.from(new Set(month.holidays.filter(h => h.kind === "holiday" || h.kind === "reference").map(h => h.name)));
  const hasSummary = current || month.dueCount > 0 || month.noteCount > 0;
  return <section data-calendar-month={month.month} data-calendar-current-month={current || undefined} data-calendar-selected-month={selected || undefined} data-calendar-month-layout={yearView ? "tile" : "focused"}
    className={`grid min-w-0 content-start gap-2 ${yearView ? `rounded-xl border p-2 sm:p-3 ${selected ? "border-blue-500! bg-blue-50/30" : "border-slate-200 bg-white"}` : "sm:rounded-xl sm:border sm:border-blue-500 sm:bg-blue-50/30 sm:p-3"}`}>
    <div className={`min-w-0 flex-wrap items-center justify-between gap-1 ${!yearView && !hasSummary ? "hidden sm:flex" : "flex"}`}>
      <h3 className={`text-sm font-bold ${selected ? "text-blue-700" : "text-slate-900"} ${yearView ? "" : "sr-only sm:not-sr-only"}`}>Tháng {month.month}</h3>
      <div className="flex flex-wrap items-center gap-1.5">
        {month.noteCount > 0 && <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700"><StickyNote size={12} aria-hidden="true" />{month.noteCount} ghi chú</span>}
        {current ? <span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">Hiện tại</span>
          : month.dueCount > 0 ? <span className="text-xs font-semibold text-slate-500">{month.dueCount} việc</span> : null}
      </div>
    </div>
    <div className="grid min-w-0 grid-cols-7 gap-0.5" aria-label={`Lịch tháng ${month.month}`}>
      {WEEKDAYS.map((label, i) => <span key={label} className={`pb-1 text-center text-[11px] font-semibold ${i >= 5 ? "text-slate-400" : "text-slate-500"}`}>{label}</span>)}
      {cells.map((cell, i) => cell ? <DayCell key={cell.date} day={cell} onSelect={onSelect} /> : <span key={`empty-${i}`} aria-hidden="true" className="min-h-11" />)}
    </div>
    {!yearView && month.noteCount > 0 && <div className="grid min-w-0 gap-1 border-t border-slate-100 pt-2">
      <h4 className="flex items-center gap-1.5 text-xs font-bold text-violet-700"><StickyNote size={14} aria-hidden="true" />Ghi chú tháng {month.month}</h4>
      {month.cells.flatMap(day => day?.note ? [day] : []).map(day => <button key={day.date} type="button" onClick={() => onSelect(day)} className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg bg-violet-50 px-2 py-1.5 text-left text-sm! leading-snug! hover:bg-violet-100 focus-visible:ring-2 focus-visible:ring-violet-500">
        <span className="shrink-0 font-semibold text-violet-700">{day.date.slice(8)}/{day.date.slice(5, 7)}</span>
        <span className="min-w-0 flex-1 line-clamp-2 break-words text-slate-700">{day.note}</span>
        <ChevronRight size={14} className="shrink-0 text-violet-600" />
      </button>)}
    </div>}
    {!!holidayNames.length && <p className="break-words text-xs leading-4 text-slate-600">{holidayNames.join(" · ")}</p>}
  </section>;
}

type SaveNote = (date: string, text: string | null) => Promise<boolean>;

export function CalendarDayDialog({ selectedDay, sheets, saving, error, onSaveNote, onClose, onViewTasks }: {
  selectedDay: CalendarDay; sheets: AnnualPlan["sheets"]; saving: boolean; error: string | null;
  onSaveNote: SaveNote; onClose: () => void; onViewTasks: () => void;
}) {
  const fieldId = useId();
  const [draft, setDraft] = useState(selectedDay.note ?? "");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [discardTarget, setDiscardTarget] = useState<"close" | "tasks" | null>(null);
  const submitting = useRef(false);
  const busy = saving || pending;
  const family = useContext(CalendarEventsContext).filter(e => e.date === selectedDay.date);
  const dirty = draft.trim() !== (selectedDay.note ?? "");
  function leave(target: "close" | "tasks") {
    if (busy || submitting.current) return;
    if (dirty) { setConfirmDelete(false); setDiscardTarget(target); }
    else if (target === "tasks") onViewTasks();
    else onClose();
  }
  async function save(value: string | null) {
    if (busy || submitting.current) return;
    submitting.current = true; setPending(true); setFailed(false);
    let ok = false;
    try { ok = await onSaveNote(selectedDay.date, value); }
    catch { /* Keep the draft and display a recoverable error. */ }
    finally { submitting.current = false; setPending(false); }
    if (ok) onClose();
    else { setFailed(true); setConfirmDelete(false); }
  }
  return <AppModal open title={displayDate(selectedDay.date)} description={[selectedDay.lunar ? lunarDateLabel(selectedDay.lunar) : "", selectedDay.today ? "Hôm nay" : ""].filter(Boolean).join(" · ") || undefined} icon={<CalendarDays size={20} />} onClose={() => leave("close")}>
    <div className="grid gap-3 p-4 sm:p-6">
      {selectedDay.holiday && <div className={`grid gap-1 rounded-xl p-3 ${HOLIDAY_STYLE[selectedDay.holiday.kind].legend}`}>
        <p className="text-xs font-semibold">{HOLIDAY_STYLE[selectedDay.holiday.kind].label}</p>
        <p className="break-words text-sm font-bold">{selectedDay.holiday.name}</p>
      </div>}
      <form className="grid min-w-0 gap-2 rounded-xl border border-violet-200 bg-violet-50/40 p-3" onSubmit={e => { e.preventDefault(); if (dirty && draft.trim() && !confirmDelete && !discardTarget) void save(draft.trim()); }}>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={fieldId} className="flex items-center gap-1.5 text-sm font-bold text-violet-800"><StickyNote size={16} aria-hidden="true" />Ghi chú ngày</label>
          <span className="text-xs tabular-nums text-slate-500">{draft.length}/{CALENDAR_NOTE_MAX}</span>
        </div>
        <textarea id={fieldId} className="min-h-28 w-full min-w-0 resize-y rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100 disabled:opacity-60" rows={4} maxLength={CALENDAR_NOTE_MAX} placeholder="Nhập ghi chú, sự kiện hoặc lời nhắc…" value={draft} disabled={busy} onChange={e => { setDraft(e.target.value); setConfirmDelete(false); setDiscardTarget(null); }} />
        <SaveError message={failed ? error || "Không lưu được ghi chú. Vui lòng thử lại." : null} />
        {confirmDelete ? <div className="grid gap-2">
          <p className="text-sm font-medium text-rose-700">Xóa ghi chú ngày này?</p>
          <div className="flex flex-wrap justify-end gap-2"><button type="button" className={SECONDARY} disabled={busy} onClick={() => setConfirmDelete(false)}>Hủy</button><button type="button" className={SECONDARY + " text-rose-700!"} disabled={busy} onClick={() => void save(null)}>Xóa ghi chú</button></div>
        </div> : discardTarget ? <div className="grid gap-2">
          <p className="text-sm font-medium text-slate-700">Bỏ thay đổi chưa lưu?</p>
          <div className="flex flex-wrap justify-end gap-2"><button type="button" className={SECONDARY} onClick={() => setDiscardTarget(null)}>Tiếp tục sửa</button><button type="button" className={SECONDARY} onClick={() => discardTarget === "tasks" ? onViewTasks() : onClose()}>Bỏ thay đổi</button></div>
        </div> : <div className="flex flex-wrap items-center justify-end gap-2">
          {selectedDay.note && <button type="button" className={SECONDARY + " mr-auto text-rose-700!"} disabled={busy} onClick={() => setConfirmDelete(true)}>Xóa ghi chú</button>}
          <button type="submit" className={PRIMARY} disabled={busy || !dirty || !draft.trim()}>{pending ? "Đang lưu…" : "Lưu ghi chú"}</button>
        </div>}
      </form>
      {!!family.length && <div className="grid min-w-0 gap-2" data-calendar-family>
        <p className="text-sm font-semibold text-slate-800">Lịch của con</p>
        {family.map(e => <Link key={e.id} href={e.href} className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg border border-pink-200 bg-pink-50 px-2 py-1.5 text-sm text-slate-800 hover:bg-pink-100 focus-visible:ring-2 focus-visible:ring-blue-500">
          <span className="min-w-0 break-words">{e.label}</span>{e.done && <span className="shrink-0 text-xs font-semibold text-emerald-700">Đã tiêm</span>}
        </Link>)}
      </div>}
      <p className="text-sm font-semibold text-slate-800">{selectedDay.tasks.length ? `${selectedDay.tasks.length} công việc đến hạn` : "Không có công việc đến hạn"}</p>
      {selectedDay.tasks.slice(0, 5).map(t => <div className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-slate-200 p-2" key={t.id}>
        <div className="min-w-0"><p className="break-words text-sm font-semibold text-slate-800">{t.title}</p><p className="break-words text-xs text-slate-500">{sheets.find(s => s.id === t.sheetId)?.name}</p></div>
        <span className={`shrink-0 text-xs font-semibold ${t.status === "done" ? "text-emerald-700" : "text-blue-700"}`}>{t.status === "done" ? "Đã xong" : t.status === "doing" ? "Đang làm" : "Chưa làm"}</span>
      </div>)}
      {!!selectedDay.tasks.length && <button className={SECONDARY} type="button" disabled={busy} onClick={() => leave("tasks")}>Xem tất cả công việc ({selectedDay.tasks.length})</button>}
    </div>
  </AppModal>;
}

export default function AnnualPlannerCalendar({ plan, year, today, onViewDate, saving, error, onSaveNote }: {
  plan: AnnualPlan; year: number; today: string; onViewDate: (date: string) => void;
  saving: boolean; error: string | null; onSaveNote: SaveNote;
}) {
  const wide = useSyncExternalStore(subscribeWide, getWide, getServerWide);
  const [mode, setMode] = useState<"year" | "month" | null>(null);
  const view = mode ?? (wide ? "year" : "month");
  const [pickedMonth, setPickedMonth] = useState<number | null>(null);
  const currentYear = today.startsWith(`${year}-`);
  const initialMonth = defaultCalendarMonth(year, today);
  const selectedMonth = pickedMonth ?? initialMonth;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const hasFamily = useContext(CalendarEventsContext).length > 0;
  const legendId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const calendar = useMemo(() => vietnamHolidays(year), [year]);
  const months = useMemo(() => buildAnnualCalendar(year, today, plan.tasks, calendar.days, plan.calendarNotes), [year, today, plan.tasks, calendar.days, plan.calendarNotes]);
  const selectedDay = selectedDate ? months.flatMap(m => m.cells).find(day => day?.date === selectedDate) : null;

  function chooseMonth(value: number, jump = true) {
    setPickedMonth(value);
    if (jump && view === "year") wrapperRef.current?.querySelector(`[data-calendar-month="${value}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function openDay(day: CalendarDay) { setSelectedDate(day.date); setPickedMonth(Number(day.date.slice(5, 7))); }

  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2 sm:p-5" data-annual-calendar="true" data-calendar-view={view}>
    <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-1.5 sm:mb-3 sm:gap-2" data-calendar-heading>
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <CalendarDays className="size-4 shrink-0 text-blue-600 sm:size-5" aria-hidden="true" />
        <h2 className="text-sm font-bold text-slate-900 sm:text-base">Lịch năm {year}</h2>
      </div>
      <div className="flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 sm:p-1" aria-label="Chế độ lịch">
        {(["month", "year"] as const).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => setMode(v)}
          className={`min-h-11 rounded-lg px-2 text-xs! font-semibold! sm:min-h-10 sm:px-3 sm:text-sm! focus-visible:ring-2 focus-visible:ring-blue-500 ${view === v ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-white"}`}>{v === "year" ? "12 tháng" : "Theo tháng"}</button>)}
      </div>
    </div>
    <div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-1.5 sm:mb-3 sm:gap-2" data-calendar-toolbar>
      <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto sm:gap-1">
        <div className="flex min-w-[11rem] flex-1 items-center gap-1 sm:min-w-0 sm:flex-none">
          <button type="button" className={CONTROLS + " w-11 shrink-0"} aria-label="Tháng trước" disabled={selectedMonth === 1} onClick={() => chooseMonth(selectedMonth - 1)}><ChevronLeft size={18} /></button>
          <select className={CONTROLS + " flex-1 px-2 text-center text-base! sm:flex-none sm:px-3"} aria-label="Chọn tháng lịch" value={selectedMonth} onChange={e => chooseMonth(Number(e.target.value))}>
            {MONTHS.map(m => <option key={m} value={m}>Tháng {m}</option>)}
          </select>
          <button type="button" className={CONTROLS + " w-11 shrink-0"} aria-label="Tháng sau" disabled={selectedMonth === 12} onClick={() => chooseMonth(selectedMonth + 1)}><ChevronRight size={18} /></button>
        </div>
        {currentYear && <button type="button" className={CONTROLS + " w-11 shrink-0 text-xs! sm:w-auto"} title="Hôm nay" onClick={() => chooseMonth(initialMonth)}><CalendarDays className="sm:hidden" size={16} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Hôm nay</span></button>}
        <button type="button" aria-label={legendOpen ? "Ẩn chú thích lịch" : "Hiện chú thích lịch"} aria-expanded={legendOpen} aria-controls={legendId} title="Chú thích lịch" onClick={() => setLegendOpen(open => !open)}
          className={CONTROLS + ` w-11 shrink-0 sm:hidden ${legendOpen ? "border-blue-500! text-blue-700" : ""}`} data-calendar-legend-toggle><Info size={18} aria-hidden="true" /></button>
      </div>
      <div id={legendId} data-calendar-legend className={`${legendOpen ? "flex" : "hidden"} min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 sm:flex`} aria-label="Chú thích lịch">
        <span className="flex items-center gap-1"><span className="font-semibold text-teal-700 tabular-nums">1/8</span>Âm lịch · N: nhuận</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-rose-100 ring-1 ring-inset ring-rose-300" />Lễ / Tết</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-amber-100 ring-1 ring-inset ring-amber-300" />Nghỉ bù / hoán đổi</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-blue-600" />Có việc</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-600" />Đã xong</span>
        <span className="flex items-center gap-1"><span className="inline-flex size-3 items-center justify-center rounded-sm border border-violet-500 bg-violet-100 text-violet-700"><StickyNote size={8} strokeWidth={2.5} aria-hidden="true" /></span>Ghi chú</span>
        {hasFamily && <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-pink-500" />Lịch của con</span>}
        {calendar.days.some(h => h.kind === "workday") && <span className="flex items-center gap-1"><span className="font-semibold underline">T7</span>Làm bù</span>}
        {calendar.days.some(h => h.kind === "reference") && <span className="flex items-center gap-1"><span className="size-3 rounded-sm border border-dashed border-violet-400" />Mốc tham khảo</span>}
      </div>
    </div>
    <div ref={wrapperRef} className={`grid min-w-0 gap-2.5 ${view === "year" ? "sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" : "mx-auto w-full max-w-xl"}`}>
      {months.filter(m => view === "year" || m.month === selectedMonth).map(m => <MonthCard key={m.month} month={m} selected={m.month === selectedMonth} current={currentYear && m.month === initialMonth} yearView={view === "year"} onSelect={openDay} />)}
    </div>
    <p className="mt-3 text-xs leading-5 text-slate-500">
      {calendar.reviewed ? <>Lịch tham khảo theo lịch nghỉ của công chức, viên chức và tuần làm việc T2–T6; lịch doanh nghiệp có thể khác. <a className="font-semibold text-blue-700 underline decoration-blue-300 underline-offset-2" href={calendar.source!} target="_blank" rel="noreferrer">Nguồn Chính phủ</a>.</>
        : "Năm này chưa có lịch nghỉ được đối chiếu. Chỉ hiển thị các mốc lễ cố định và mùng 1 Tết tham khảo (nếu có), chưa đánh dấu nghỉ bù."}
    </p>
    {selectedDay && <CalendarDayDialog key={selectedDay.date} selectedDay={selectedDay} sheets={plan.sheets} saving={saving} error={error} onSaveNote={onSaveNote}
      onClose={() => setSelectedDate(null)} onViewTasks={() => { setSelectedDate(null); onViewDate(selectedDay.date); }} />}
  </section>;
}
