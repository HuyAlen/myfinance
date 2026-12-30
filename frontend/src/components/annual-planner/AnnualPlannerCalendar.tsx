"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import { buildAnnualCalendar, defaultCalendarMonth, vietnamHolidays, type CalendarDay, type CalendarHolidayKind, type CalendarMonth } from "@/src/lib/annual-planner/annualCalendar";
import { lunarDateLabel, lunarDayLabel } from "@/src/lib/date/vietnameseLunar";
import type { AnnualPlan } from "@/src/lib/annual-planner/annualPlanner";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const CONTROLS = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const HOLIDAY_STYLE: Record<CalendarHolidayKind, { cell: string; label: string; legend: string }> = {
  holiday: { cell: "bg-rose-100 font-extrabold text-rose-800", label: "Ngày lễ / Tết", legend: "bg-rose-100 text-rose-800" },
  compensatory: { cell: "bg-amber-100 font-bold text-amber-800", label: "Nghỉ bù", legend: "bg-amber-100 text-amber-800" },
  swap: { cell: "bg-amber-100 font-bold text-amber-800", label: "Nghỉ hoán đổi", legend: "bg-amber-100 text-amber-800" },
  workday: { cell: "bg-slate-100 font-semibold text-slate-700 underline", label: "Ngày làm bù", legend: "bg-slate-100 text-slate-700" },
  reference: { cell: "border border-dashed border-violet-400 font-semibold text-violet-700", label: "Mốc tham khảo", legend: "bg-violet-50 text-violet-700" },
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
  const tone = holiday ? HOLIDAY_STYLE[holiday.kind].cell : day.weekend ? "text-slate-400" : "text-slate-700";
  const cellClass = `relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 pb-1.5 pt-0.5 text-xs leading-none tabular-nums sm:text-sm ${tone} ${day.today ? "ring-2 ring-inset ring-blue-600 font-extrabold" : ""}`;
  const name = [displayDate(day.date), day.lunar ? lunarDateLabel(day.lunar) : "", day.today ? "Hôm nay" : "", holiday?.name ?? "", day.tasks.length ? `${day.tasks.length} công việc` : ""].filter(Boolean).join(" · ");
  const contents = <>
    <span className="font-semibold">{day.day}</span>
    {day.lunar && <span data-calendar-lunar={lunarDateLabel(day.lunar)} aria-hidden="true"
      className={`max-w-full whitespace-nowrap text-[9px] font-medium leading-none tracking-tight sm:text-[10px] ${holiday ? "text-current opacity-90" : day.lunar.day === 1 || day.lunar.day === 15 ? "font-semibold text-teal-700" : "text-slate-500"}`}>{lunarDayLabel(day.lunar)}</span>}
    {!!day.tasks.length && <span aria-hidden="true" className={`absolute bottom-0.5 size-1 rounded-full ${activeTasks ? "bg-blue-600" : "bg-emerald-600"}`} />}
  </>;
  const attributes = {
    "data-calendar-date": day.date,
    "data-calendar-holiday": holiday?.kind,
    "data-calendar-task-count": day.tasks.length || undefined,
    "aria-current": day.today ? "date" as const : undefined,
  };
  return holiday || day.tasks.length
    ? <button type="button" className={cellClass + " hover:ring-2 hover:ring-inset hover:ring-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500"} {...attributes} aria-label={name} title={name} onClick={() => onSelect(day)}>{contents}</button>
    : <span className={cellClass} {...attributes} aria-label={name} title={name}>{contents}</span>;
}

function MonthCard({ month, selected, current, yearView, onSelect }: { month: CalendarMonth; selected: boolean; current: boolean; yearView: boolean; onSelect: (day: CalendarDay) => void }) {
  // Keep five rows minimum in the year grid for alignment; the focused
  // month uses only its actual weeks (e.g. February 2027 has four).
  const weeks = Math.ceil(month.cells.reduce((end, cell, i) => cell ? i + 1 : end, 0) / 7);
  const cells = month.cells.slice(0, Math.max(yearView ? 5 : 4, weeks) * 7);
  const holidayNames = Array.from(new Set(month.holidays.filter(h => h.kind === "holiday" || h.kind === "reference").map(h => h.name)));
  return <section data-calendar-month={month.month} data-calendar-current-month={current || undefined} data-calendar-selected-month={selected || undefined}
    className={`grid min-w-0 content-start gap-2 rounded-xl border p-2.5 sm:p-3 ${selected ? "border-blue-500! bg-blue-50/30" : "border-slate-200 bg-white"}`}>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
      <h3 className={`text-sm font-bold ${selected ? "text-blue-700" : "text-slate-900"}`}>Tháng {month.month}</h3>
      {current ? <span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">Hiện tại</span>
        : month.dueCount > 0 ? <span className="text-xs font-semibold text-slate-500">{month.dueCount} việc</span> : null}
    </div>
    <div className="grid min-w-0 grid-cols-7 gap-0.5" aria-label={`Lịch tháng ${month.month}`}>
      {WEEKDAYS.map((label, i) => <span key={label} className={`pb-1 text-center text-[11px] font-semibold ${i >= 5 ? "text-slate-400" : "text-slate-500"}`}>{label}</span>)}
      {cells.map((cell, i) => cell ? <DayCell key={cell.date} day={cell} onSelect={onSelect} /> : <span key={`empty-${i}`} aria-hidden="true" className="min-h-11" />)}
    </div>
    {!!holidayNames.length && <p className="break-words text-xs leading-4 text-slate-600">{holidayNames.join(" · ")}</p>}
  </section>;
}

export default function AnnualPlannerCalendar({ plan, year, today, onViewDate }: { plan: AnnualPlan; year: number; today: string; onViewDate: (date: string) => void }) {
  const wide = useSyncExternalStore(subscribeWide, getWide, getServerWide);
  const [mode, setMode] = useState<"year" | "month" | null>(null);
  const view = mode ?? (wide ? "year" : "month");
  const [pickedMonth, setPickedMonth] = useState<number | null>(null);
  const currentYear = today.startsWith(`${year}-`);
  const initialMonth = defaultCalendarMonth(year, today);
  const selectedMonth = pickedMonth ?? initialMonth;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const calendar = useMemo(() => vietnamHolidays(year), [year]);
  const months = useMemo(() => buildAnnualCalendar(year, today, plan.tasks, calendar.days), [year, today, plan.tasks, calendar.days]);
  const selectedDay = selectedDate ? months.flatMap(m => m.cells).find(day => day?.date === selectedDate) : null;

  function chooseMonth(value: number, jump = true) {
    setPickedMonth(value);
    if (jump && view === "year") wrapperRef.current?.querySelector(`[data-calendar-month="${value}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function openDay(day: CalendarDay) { setSelectedDate(day.date); setPickedMonth(Number(day.date.slice(5, 7))); }

  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5" data-annual-calendar="true" data-calendar-view={view}>
    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <CalendarDays className="shrink-0 text-blue-600" size={20} />
        <h2 className="text-base font-bold text-slate-900">Lịch năm {year}</h2>
      </div>
      <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1" aria-label="Chế độ lịch">
        {(["month", "year"] as const).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => setMode(v)}
          className={`min-h-10 rounded-lg px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${view === v ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-white"}`}>{v === "year" ? "12 tháng" : "Theo tháng"}</button>)}
      </div>
    </div>
    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <button type="button" className={CONTROLS + " w-11 shrink-0"} aria-label="Tháng trước" disabled={selectedMonth === 1} onClick={() => chooseMonth(selectedMonth - 1)}><ChevronLeft size={18} /></button>
        <select className={CONTROLS + " px-3 text-base"} aria-label="Chọn tháng lịch" value={selectedMonth} onChange={e => chooseMonth(Number(e.target.value))}>
          {MONTHS.map(m => <option key={m} value={m}>Tháng {m}</option>)}
        </select>
        <button type="button" className={CONTROLS + " w-11 shrink-0"} aria-label="Tháng sau" disabled={selectedMonth === 12} onClick={() => chooseMonth(selectedMonth + 1)}><ChevronRight size={18} /></button>
        {currentYear && <button type="button" className={CONTROLS + " px-2 text-xs"} onClick={() => chooseMonth(initialMonth)}>Hôm nay</button>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600" aria-label="Chú thích lịch">
        <span className="flex items-center gap-1"><span className="font-semibold text-teal-700 tabular-nums">1/8</span>Âm lịch · N: nhuận</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-rose-100 ring-1 ring-inset ring-rose-300" />Lễ / Tết</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded-sm bg-amber-100 ring-1 ring-inset ring-amber-300" />Nghỉ bù / hoán đổi</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-blue-600" />Có việc</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-emerald-600" />Đã xong</span>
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
    {selectedDay && <AppModal open title={displayDate(selectedDay.date)} description={[selectedDay.lunar ? lunarDateLabel(selectedDay.lunar) : "", selectedDay.today ? "Hôm nay" : ""].filter(Boolean).join(" · ") || undefined} icon={<CalendarDays size={20} />} onClose={() => setSelectedDate(null)}>
      <div className="grid gap-3 p-4 sm:p-6">
        {selectedDay.holiday && <div className={`grid gap-1 rounded-xl p-3 ${HOLIDAY_STYLE[selectedDay.holiday.kind].legend}`}>
          <p className="text-xs font-semibold">{HOLIDAY_STYLE[selectedDay.holiday.kind].label}</p>
          <p className="break-words text-sm font-bold">{selectedDay.holiday.name}</p>
        </div>}
        <p className="text-sm font-semibold text-slate-800">{selectedDay.tasks.length ? `${selectedDay.tasks.length} công việc đến hạn` : "Không có công việc đến hạn"}</p>
        {selectedDay.tasks.slice(0, 5).map(t => <div className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-slate-200 p-2" key={t.id}>
          <div className="min-w-0"><p className="break-words text-sm font-semibold text-slate-800">{t.title}</p><p className="break-words text-xs text-slate-500">{plan.sheets.find(s => s.id === t.sheetId)?.name}</p></div>
          <span className={`shrink-0 text-xs font-semibold ${t.status === "done" ? "text-emerald-700" : "text-blue-700"}`}>{t.status === "done" ? "Đã xong" : t.status === "doing" ? "Đang làm" : "Chưa làm"}</span>
        </div>)}
        {!!selectedDay.tasks.length && <button className="min-h-11 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500" type="button" onClick={() => { setSelectedDate(null); onViewDate(selectedDay.date); }}>Xem tất cả công việc ({selectedDay.tasks.length})</button>}
      </div>
    </AppModal>}
  </section>;
}
