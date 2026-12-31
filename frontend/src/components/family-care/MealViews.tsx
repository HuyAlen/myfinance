"use client";

import { AlertTriangle, Apple, Cookie, Moon, Plus, Sun, Sunrise, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { MouseEvent, PointerEvent } from "react";
import {
  allergyMatches, entriesOn, groupBySlot, MEAL_SLOTS, monthDates, shortDate, slotLabel, WEEKDAY_LONG, WEEKDAY_SHORT, weekdayOf,
  type Child, type MealEntry, type MealSlot,
} from "@/src/lib/family-care/familyCare";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { ChildTags, ICON_BUTTON, Thumb } from "./shared";

export type MealActions = {
  onAdd: (date: string, slot: MealSlot, slotName?: string) => void;
  onOpen: (entry: MealEntry) => void;
  dragging: { id: string; over: string } | null;
  onPointerDown: (id: string, event: PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: MouseEvent) => void;
};
type ViewProps = { data: FamilyCareData; entries: MealEntry[]; childId: string; actions: MealActions };

function MealCard({ entry, data, actions, compact = false }: { entry: MealEntry; data: FamilyCareData; actions: MealActions; compact?: boolean }) {
  const library = data.library!;
  const food = library.foods.find(f => f.id === entry.foodId);
  const applied: Child[] = library.children.filter(c => entry.childIds.includes(c.id));
  const warned = food ? allergyMatches(food, applied).length > 0 : false;
  const notes = [entry.note, ...applied.flatMap(c => entry.childNotes[c.id] ? [`${c.nickname}: ${entry.childNotes[c.id]}`] : [])].filter(Boolean);
  return <button type="button" data-meal-entry={entry.id} onPointerDown={e => actions.onPointerDown(entry.id, e)} onClickCapture={actions.onClickCapture} onClick={() => actions.onOpen(entry)}
    className={`flex w-full min-w-0 select-none items-start gap-2 rounded-xl border border-slate-200 bg-white text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 [-webkit-touch-callout:none] ${compact ? "flex-col p-1.5" : "p-2"} ${actions.dragging?.id === entry.id ? "opacity-60 ring-2 ring-blue-500" : ""}`}>
    {!compact && <Thumb src={food && data.images[food.photoId]} />}
    <span className="grid w-full min-w-0 gap-1">
      <span className={`break-words font-bold text-slate-900 ${compact ? "text-xs" : "text-sm"}`}>{warned && <AlertTriangle size={13} className="mr-1 inline text-amber-600" aria-label="Có cảnh báo dị ứng" />}{entry.foodName}</span>
      <ChildTags ids={entry.childIds} kids={library.children} />
      {!compact && notes.map(note => <span key={note} className="break-words text-xs text-slate-500">{note}</span>)}
    </span>
  </button>;
}

const zone = (date: string, slot: string, slotName: string, actions: MealActions) => ({
  "data-drop-date": date, "data-drop-slot": slot, "data-drop-name": slotName,
  "data-drop-over": actions.dragging?.over === `${date}|${slot}|${slotName}` ? "true" : undefined,
});
const OVER = "data-drop-over:outline-2 data-drop-over:outline-dashed data-drop-over:outline-blue-500";

/** Every standard meal is listed so an unplanned one is visible. */
export function DayMeals({ date, data, entries, childId, actions }: ViewProps & { date: string }) {
  const groups = groupBySlot(entriesOn(entries, date, childId));
  const rows = [
    ...MEAL_SLOTS.filter(([slot]) => slot !== "other").map(([slot]) => ({ slot, slotName: "", key: slot as string, entries: groups.find(g => g.key === slot)?.entries ?? [] })),
    ...groups.filter(g => g.slot === "other"),
  ];
  return <div className="grid min-w-0 gap-2" data-day-meals={date}>
    {rows.map(row => <section key={row.key} className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-2 ${OVER}`} {...zone(date, row.slot, row.slotName, actions)}>
      <div className="flex min-w-0 items-center justify-between gap-2 pl-1">
        <h3 className="min-w-0 break-words text-sm font-bold text-slate-800">{slotLabel(row)}{!row.entries.length && <span className="ml-2 text-xs font-medium text-slate-400">Chưa có món</span>}</h3>
        <button type="button" className={ICON_BUTTON} aria-label={`Thêm món vào ${slotLabel(row)}`} onClick={() => actions.onAdd(date, row.slot, row.slotName)}><Plus size={18} /></button>
      </div>
      {row.entries.length > 0 && <div className="grid min-w-0 gap-1.5 lg:grid-cols-2 2xl:grid-cols-3">{row.entries.map(entry => <MealCard key={entry.id} entry={entry} data={data} actions={actions} />)}</div>}
    </section>)}
  </div>;
}

const SLOT_ICONS: Record<MealSlot, LucideIcon> = { breakfast: Sunrise, snack_am: Apple, lunch: Sun, snack_pm: Cookie, dinner: Moon, other: UtensilsCrossed };

/** Today's plan as small cards; the full planner keeps its own views. */
export function TodayMeals({ date, data, entries, childId, actions }: ViewProps & { date: string }) {
  const library = data.library!;
  const groups = groupBySlot(entriesOn(entries, date, childId));
  const rows = [
    ...MEAL_SLOTS.filter(([slot]) => slot !== "other").map(([slot]) => ({ slot, slotName: "", key: slot as string, entries: groups.find(g => g.key === slot)?.entries ?? [] })),
    ...groups.filter(g => g.slot === "other"),
  ];
  return <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 md:grid-cols-3" data-day-meals={date}>
    {rows.map(row => { const Icon = SLOT_ICONS[row.slot]; return <section key={row.key} data-meal-slot={row.key} className={`flex min-w-0 flex-col gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 ${OVER}`} {...zone(date, row.slot, row.slotName, actions)}>
      <div className="flex min-w-0 items-center gap-1.5">
        <Icon size={15} className="shrink-0 text-amber-600" aria-hidden="true" />
        <h3 className="min-w-0 flex-1 break-words text-xs font-bold text-slate-800">{slotLabel(row)}</h3>
        <button type="button" className={ICON_BUTTON} aria-label={`Thêm món vào ${slotLabel(row)}`} onClick={() => actions.onAdd(date, row.slot, row.slotName)}><Plus size={18} /></button>
      </div>
      {!row.entries.length ? <p className="text-xs text-slate-400">Chưa có món</p> : row.entries.map(entry => {
        const food = library.foods.find(f => f.id === entry.foodId);
        const image = food && data.images[food.photoId];
        const warned = food ? allergyMatches(food, library.children.filter(c => entry.childIds.includes(c.id))).length > 0 : false;
        return <button key={entry.id} type="button" data-meal-entry={entry.id} onPointerDown={e => actions.onPointerDown(entry.id, e)} onClickCapture={actions.onClickCapture} onClick={() => actions.onOpen(entry)}
          className="grid w-full min-w-0 select-none gap-1 rounded-xl bg-slate-50 p-1.5 text-left hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 [-webkit-touch-callout:none]">
          {image && <Thumb src={image} className="h-20 w-full" />}
          <span className="break-words text-sm font-bold text-slate-900">{warned && <AlertTriangle size={13} className="mr-1 inline text-amber-600" aria-label="Có cảnh báo dị ứng" />}{entry.foodName}</span>
          <ChildTags ids={entry.childIds} kids={library.children} />
        </button>;
      })}
    </section>; })}
  </div>;
}

/** Seven columns; used only when the container is wide enough for them. */
export function WeekGrid({ dates, today, data, entries, childId, actions, onPickDay }: ViewProps & { dates: string[]; today: string; onPickDay: (date: string) => void }) {
  const week = dates.flatMap(date => entriesOn(entries, date, childId));
  const rows = [
    ...MEAL_SLOTS.filter(([slot]) => slot !== "other").map(([slot]) => ({ key: slot as string, slot, slotName: "" })),
    ...groupBySlot(week).filter(g => g.slot === "other").map(({ key, slot, slotName }) => ({ key, slot, slotName })),
  ];
  return <div className="grid min-w-0 grid-cols-[minmax(4.5rem,7rem)_repeat(7,minmax(0,1fr))] rounded-2xl border border-slate-200 bg-white" role="table" aria-label="Thực đơn tuần" data-week-grid>
    <div className="contents" role="row">
      <div role="columnheader" className="sticky top-0 z-10 rounded-tl-2xl border-b border-slate-200 bg-slate-50 p-2 text-xs font-bold text-slate-600">Bữa ăn</div>
      {dates.map((date, i) => <div key={date} role="columnheader" className="sticky top-0 z-10 border-b border-l border-slate-200 bg-slate-50 p-1 last:rounded-tr-2xl">
        <button type="button" className={`flex min-h-11 w-full flex-col items-center justify-center rounded-lg text-xs font-bold ${date === today ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-100"}`} onClick={() => onPickDay(date)} aria-label={`${WEEKDAY_LONG[i]} ${shortDate(date)}`}>
          <span>{WEEKDAY_SHORT[i]}</span><span className="tabular-nums">{shortDate(date)}</span>
        </button>
      </div>)}
    </div>
    {rows.map(row => <div key={row.key} className="contents" role="row">
      <div role="rowheader" className="min-w-0 break-words border-b border-slate-100 p-2 text-xs font-bold text-slate-700">{slotLabel(row)}</div>
      {dates.map(date => <div key={date} role="cell" className={`flex min-h-16 min-w-0 flex-col gap-1 border-b border-l border-slate-100 p-1 ${OVER}`} {...zone(date, row.slot, row.slotName, actions)}>
        {groupBySlot(entriesOn(entries, date, childId)).find(g => g.key === row.key)?.entries.map(entry => <MealCard key={entry.id} entry={entry} data={data} actions={actions} compact />)}
        <button type="button" className="mt-auto flex min-h-11 w-full items-center justify-center rounded-lg text-slate-400 hover:bg-blue-50 hover:text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500" aria-label={`Thêm món: ${slotLabel(row)} ${shortDate(date)}`} onClick={() => actions.onAdd(date, row.slot, row.slotName)}><Plus size={15} /></button>
      </div>)}
    </div>)}
  </div>;
}

export function WeekStrip({ dates, selected, today, entries, childId, onPick }: {
  dates: string[]; selected: string; today: string; entries: MealEntry[]; childId: string; onPick: (date: string) => void;
}) {
  return <div className="grid min-w-0 grid-cols-7 gap-0.5 sm:gap-1" aria-label="Các ngày trong tuần" data-week-strip>
    {dates.map(date => { const count = entriesOn(entries, date, childId).length; const on = date === selected; return <button key={date} type="button" aria-pressed={on} onClick={() => onPick(date)}
      aria-label={`${WEEKDAY_LONG[weekdayOf(date)]} ${shortDate(date)}: ${count} món`}
      className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-xl border text-xs font-bold ${on ? "border-blue-600 bg-blue-600 text-white" : date === today ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700"}`}>
      <span>{WEEKDAY_SHORT[weekdayOf(date)]}</span><span className="text-sm tabular-nums">{date.slice(8)}</span>
      <span className={`size-1.5 rounded-full ${count ? on ? "bg-current" : "bg-emerald-500" : ""}`} aria-hidden="true" />
    </button>; })}
  </div>;
}

export function MonthGrid({ date, today, entries, childId, onPickDay }: { date: string; today: string; entries: MealEntry[]; childId: string; onPickDay: (date: string) => void }) {
  return <div className="grid min-w-0 grid-cols-7 gap-0.5 rounded-2xl border border-slate-200 bg-white p-1 sm:gap-1 sm:p-1.5" data-month-grid>
    {WEEKDAY_SHORT.map(label => <span key={label} className="py-1 text-center text-xs font-bold text-slate-500">{label}</span>)}
    {monthDates(date).map(day => { const items = entriesOn(entries, day, childId); const inMonth = day.slice(0, 7) === date.slice(0, 7); return <button key={day} type="button" data-month-day={day} onClick={() => onPickDay(day)}
      aria-label={`${shortDate(day)}: ${items.length} món`}
      className={`flex min-h-14 min-w-0 flex-col items-center gap-0.5 rounded-lg border p-1 text-xs lg:min-h-24 lg:items-stretch ${day === today ? "border-blue-500 bg-blue-50" : "border-slate-100"} ${inMonth ? "text-slate-800" : "text-slate-400"}`}>
      <span className="font-bold tabular-nums">{Number(day.slice(8))}</span>
      {items.length > 0 && <span className="rounded-full bg-emerald-50 px-1.5 text-[11px] font-bold text-emerald-700 lg:hidden">{items.length}</span>}
      {items.slice(0, 3).map(item => <span key={item.id} className="hidden truncate rounded bg-emerald-50 px-1 text-left text-[11px] font-medium text-emerald-700 lg:block">{item.foodName}</span>)}
      {items.length > 3 && <span className="hidden text-left text-[11px] text-slate-500 lg:block">+{items.length - 3}</span>}
    </button>; })}
  </div>;
}
