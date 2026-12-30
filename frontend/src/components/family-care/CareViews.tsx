"use client";

import { Baby, Check, CircleDashed, Milk, Moon, Plus, Sparkles, UtensilsCrossed, type LucideIcon } from "lucide-react";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { addDays, entriesOn, fullDate, MEAL_SLOTS, shortDate, slotLabel, WEEKDAY_LONG, weekdayOf, type Child, type MealEntry } from "@/src/lib/family-care/familyCare";
import {
  CARE_KINDS, dateOf, daySummary, describe, EAT_LEVELS, eventsOn, formatDuration, groupEvents, instant, minutesBetween, planLog,
  runningSleeps, stampOf, timeOf, type CareEntry, type CareKind, type SleepLog,
} from "@/src/lib/family-care/careLog";
import { Avatar, CHILD_TONES, chip, Empty, FIELD, PANEL, PRIMARY, SECONDARY } from "./shared";

export const KIND_STYLE: Record<CareKind, { icon: LucideIcon; tone: string; action: string; short: string }> = {
  meal: { icon: UtensilsCrossed, tone: "bg-orange-500/15 text-orange-600", action: "Ghi nhận ăn", short: "Ăn" },
  milk: { icon: Milk, tone: "bg-blue-500/15 text-blue-600", action: "Ghi nhận sữa", short: "Sữa" },
  sleep: { icon: Moon, tone: "bg-violet-500/15 text-violet-600", action: "Bắt đầu ngủ", short: "Ngủ" },
  diaper: { icon: Baby, tone: "bg-cyan-500/15 text-cyan-600", action: "Thay tã", short: "Tã" },
  activity: { icon: Sparkles, tone: "bg-emerald-500/15 text-emerald-600", action: "Thêm hoạt động", short: "Khác" },
};
export type CareActions = {
  onNew: (kind: CareKind) => void;
  onEdit: (entry: CareEntry) => void;
  onRecordPlan: (plan: MealEntry, childIds: string[]) => void;
  onWake: (sleep: SleepLog) => void;
};

export function DayPicker({ date, today, onChange }: { date: string; today: string; onChange: (date: string) => void }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-1.5" data-day-picker>
    {([[addDays(today, -1), "Hôm qua"], [today, "Hôm nay"], [addDays(today, 1), "Ngày mai"]] as const).map(([day, label]) =>
      <button key={label} type="button" className={chip(date === day)} aria-pressed={date === day} onClick={() => onChange(day)}>{label}</button>)}
    <div className="w-48 min-w-0"><label htmlFor="care-day" className="sr-only">Chọn ngày</label>
      <FormattedDateInput id="care-day" format={DEFAULT_DATE_DISPLAY_FORMAT} min="2000-01-01" max="2100-12-31" value={date} onChange={v => { if (v) onChange(v); }} /></div>
    <p className="w-full text-sm font-bold text-slate-900 sm:w-auto" data-care-date-label>{WEEKDAY_LONG[weekdayOf(date)]}, {fullDate(date)}</p>
  </div>;
}

export function QuickActions({ disabled, onNew }: { disabled: boolean; onNew: CareActions["onNew"] }) {
  return <div className="grid min-w-0 grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:gap-2" role="group" aria-label="Ghi nhận nhanh" data-quick-actions>
    {CARE_KINDS.map(([kind]) => { const { icon: Icon, tone, action, short } = KIND_STYLE[kind]; return <button key={kind} type="button" aria-label={action} disabled={disabled} onClick={() => onNew(kind)}
      className="flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white px-0.5 py-1.5 sm:px-2 text-center text-xs font-bold text-slate-800 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 sm:min-h-11 sm:flex-row">
      <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon size={16} aria-hidden="true" /></span><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{action}</span>
    </button>; })}
  </div>;
}

export function RunningSleeps({ entries, kids, now, actions }: { entries: CareEntry[]; kids: Child[]; now: number; actions: CareActions }) {
  const running = runningSleeps(entries).filter(s => kids.some(c => c.id === s.childId));
  if (!running.length) return null;
  return <div className="grid min-w-0 gap-2 lg:grid-cols-2">{running.map(sleep => { const name = kids.find(c => c.id === sleep.childId)!.nickname; return <section key={sleep.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-2xl border border-violet-300 bg-violet-500/10 p-3" data-running-sleep={sleep.childId}>
    <Moon size={20} className="shrink-0 text-violet-600" aria-hidden="true" />
    <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => actions.onEdit(sleep)}>
      <span className="block break-words text-sm font-bold text-slate-900">{name} đang ngủ · {formatDuration(Math.max(0, minutesBetween(sleep.at, stampOf(new Date(now)))))}</span>
      <span className="block text-xs text-slate-500">Từ {timeOf(sleep.at)} {shortDate(dateOf(sleep.at))} · chạm để sửa hoặc hủy</span>
    </button>
    <button type="button" className={PRIMARY} onClick={() => actions.onWake(sleep)}>Bé đã thức dậy</button>
  </section>; })}</div>;
}

export function ChildSummaries({ entries, kids, images, date, now, actions }: { entries: CareEntry[]; kids: Child[]; images: Record<string, string>; date: string; now: number; actions: CareActions }) {
  return <div className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,24rem),1fr))]">
    {kids.map(child => {
      const s = daySummary(entries, child.id, date, now);
      const events = eventsOn(entries, date, child.id).reverse();
      const latest = events.find(e => instant(e.at) <= now + 60_000);
      const tiles = [
        ["meal", "Bữa ăn", s.meals === null ? "" : `${s.meals} bữa`, ""],
        ["milk", "Sữa", s.milkMl === null ? "" : `${s.milkMl} ml`, s.feeds ? `${s.feeds} cữ` : ""],
        ["sleep", "Giấc ngủ", s.sleepMinutes === null ? "" : formatDuration(s.sleepMinutes), s.sleepMinutes === null ? "" : `Ngày ${s.daySleep === null ? "–" : formatDuration(s.daySleep)} · Đêm ${s.nightSleep === null ? "–" : formatDuration(s.nightSleep)}`],
        ["diaper", "Thay tã", s.diapers === null ? "" : `${s.diapers} lần`, ""],
      ] as const;
      return <article key={child.id} className={PANEL + " @container grid grid-cols-1 content-start gap-2"} data-child-summary={child.id}>
        <h3 className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900"><Avatar child={child} images={images} size="size-8" /><span className="min-w-0 break-words">{child.nickname}</span><span className={`size-2.5 shrink-0 rounded-full ${CHILD_TONES[child.color].dot}`} aria-hidden="true" /></h3>
        <dl className="grid min-w-0 grid-cols-2 gap-2 @min-[34rem]:grid-cols-4">
          {tiles.map(([kind, label, value, sub]) => { const Icon = KIND_STYLE[kind].icon; return <div key={kind} className="min-w-0 rounded-xl border border-slate-200 p-2" data-tile={kind}>
            <dt className="flex items-center gap-1 text-xs font-semibold text-slate-500"><span className={`flex size-5 shrink-0 items-center justify-center rounded ${KIND_STYLE[kind].tone}`}><Icon size={12} aria-hidden="true" /></span>{label}</dt>
            <dd className={value ? "break-words text-base font-extrabold tabular-nums text-slate-900" : "text-xs font-semibold text-slate-400"}>{value || "Chưa ghi nhận"}</dd>
            {sub && <dd className="break-words text-[11px] text-slate-500">{sub}</dd>}
          </div>; })}
        </dl>
        <p className="break-words text-xs text-slate-600">{latest ? <>Gần nhất: <span className="font-semibold text-slate-800">{latest.time} {describe(latest.entry, latest.event).title}</span></> : "Chưa có hoạt động nào được ghi nhận."}</p>
        {events.length > 0 && <ul className="grid grid-cols-1 gap-0.5" aria-label={`Nhật ký ${child.nickname}`}>{events.slice(0, 4).map(e => { const d = describe(e.entry, e.event); return <li key={e.entry.id + e.event}>
          <button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-1 text-left text-xs hover:bg-slate-50" onClick={() => actions.onEdit(e.entry)}>
            <span className="w-12 shrink-0 font-bold tabular-nums text-slate-700">{e.time}</span>
            <span className="min-w-0 flex-1 truncate text-slate-600">{d.title}{d.detail && " · " + d.detail}</span>
          </button></li>; })}</ul>}
      </article>;
    })}
  </div>;
}

/** The P1 plan beside what was actually recorded. "Not recorded" never means "not eaten". */
export function PlannedMeals({ plan, entries, kids, date, childId, canRecord, actions, onAdd, onOpenPlan }: {
  plan: MealEntry[]; entries: CareEntry[]; kids: Child[]; date: string; childId: string; canRecord: boolean;
  actions: CareActions; onAdd: (slot: typeof MEAL_SLOTS[number][0]) => void; onOpenPlan: () => void;
}) {
  const items = entriesOn(plan, date, childId);
  const planned = new Set(items.map(e => e.slot));
  const missing = MEAL_SLOTS.filter(([slot]) => slot !== "other" && !planned.has(slot));
  return <section className={PANEL + " grid grid-cols-1 gap-2"} data-planned-meals>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-bold text-slate-900">Thực đơn đã lên kế hoạch</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={SECONDARY} onClick={() => onAdd(missing[0]?.[0] ?? "lunch")}><Plus size={16} />Thêm món</button>
        <button type="button" className={SECONDARY} onClick={onOpenPlan}>Mở thực đơn</button>
      </div>
    </div>
    {!items.length ? <p className="text-sm text-slate-500">Chưa lên kế hoạch cho ngày này.</p>
      : <ul className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2 2xl:grid-cols-3">{items.map(item => {
        const applied = kids.filter(c => item.childIds.includes(c.id) && (!childId || c.id === childId));
        const open = applied.filter(c => !planLog(entries, item.id, c.id));
        return <li key={item.id} className="grid min-w-0 content-start gap-1.5 rounded-xl border border-slate-200 p-2" data-planned-item={item.id}>
          <p className="break-words text-sm font-bold text-slate-900"><span className="font-semibold text-slate-500">{slotLabel(item)} · </span>{item.foodName}</p>
          <div className="flex flex-wrap gap-1.5">{applied.map(child => {
            const log = planLog(entries, item.id, child.id);
            const level = EAT_LEVELS.find(([key]) => key === log?.level)?.[1];
            return <button key={child.id} type="button" disabled={!log && !canRecord} onClick={() => log ? actions.onEdit(log) : actions.onRecordPlan(item, [child.id])}
              className={`inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg border px-2 text-xs font-semibold disabled:opacity-60 ${log ? "border-emerald-300 bg-emerald-500/10 text-emerald-700" : "border-dashed border-slate-300 text-slate-600"}`}>
              {log ? <Check size={13} aria-hidden="true" /> : <CircleDashed size={13} aria-hidden="true" />}<span className="truncate">{child.nickname}: {log ? `Đã ghi nhận${level ? " · " + level : ""}` : "Chưa ghi nhận"}</span>
            </button>;
          })}
          {open.length > 1 && canRecord && <button type="button" className={SECONDARY} onClick={() => actions.onRecordPlan(item, open.map(c => c.id))}>Ghi nhận chung</button>}</div>
        </li>;
      })}</ul>}
    {missing.length > 0 && <p className="break-words text-xs text-slate-500">Chưa có thực đơn: {missing.map(([, label]) => label).join(", ")}</p>}
  </section>;
}

export function Timeline({ entries, kids, date, childId, kind, onKind, actions }: {
  entries: CareEntry[]; kids: Child[]; date: string; childId: string; kind: CareKind | ""; onKind: (kind: CareKind | "") => void; actions: CareActions;
}) {
  const groups = groupEvents(eventsOn(entries, date, childId, kind));
  return <div className="grid min-w-0 gap-2">
    <select className={FIELD + " sm:hidden"} aria-label="Lọc loại hoạt động" value={kind} onChange={e => onKind(e.target.value as CareKind | "")}>
      <option value="">Tất cả hoạt động</option>{CARE_KINDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <div className="hidden flex-wrap gap-2 sm:flex" role="group" aria-label="Lọc loại hoạt động">
      {([["", "Tất cả"], ...CARE_KINDS] as const).map(([key, label]) => <button key={key} type="button" className={chip(kind === key)} aria-pressed={kind === key} onClick={() => onKind(key as CareKind | "")}>{label}</button>)}
    </div>
    {!groups.length ? <Empty title="Chưa có ghi nhận nào cho ngày này" />
      : <ol className="grid min-w-0 gap-2" data-timeline>{groups.map(group => { const Icon = KIND_STYLE[group.kind].icon; return <li key={group.key} className="grid min-w-0 grid-cols-[3rem_minmax(0,1fr)] gap-2" data-timeline-row={group.kind}>
        <span className="pt-3 text-sm font-extrabold tabular-nums text-slate-700">{group.time}</span>
        <div className={PANEL + " grid gap-1 p-2!"}>
          <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900"><span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${KIND_STYLE[group.kind].tone}`}><Icon size={15} aria-hidden="true" /></span><span className="min-w-0 break-words">{group.title}</span></p>
          {group.events.map(event => { const child = kids.find(c => c.id === event.entry.childId); return <button key={event.entry.id} type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-1 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => actions.onEdit(event.entry)}>
            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold ${child ? CHILD_TONES[child.color].badge : "bg-slate-100 text-slate-600"}`}>{child?.nickname ?? "Bé"}</span>
            <span className="min-w-0 flex-1 break-words text-xs text-slate-600">{describe(event.entry, event.event).detail || "Chạm để sửa"}</span>
          </button>; })}
        </div>
      </li>; })}</ol>}
  </div>;
}
