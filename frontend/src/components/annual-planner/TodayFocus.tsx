"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Settings, Sun } from "lucide-react";
import type { SheetColor } from "@/src/lib/annual-planner/annualPlanner";
import { reminderHref, type Reminder } from "@/src/lib/annual-planner/annualReminders";

const LIMIT = 6;
const DOTS: Record<SheetColor, string> = {
  pink: "bg-pink-500", emerald: "bg-emerald-500", blue: "bg-blue-500", violet: "bg-violet-500",
  amber: "bg-amber-500", cyan: "bg-cyan-500", slate: "bg-slate-500",
};

/** What needs attention now; upcoming work stays in the bell and the deadline list. */
export default function TodayFocus({ reminders, today }: { reminders: Reminder[]; today: string }) {
  const [all, setAll] = useState(false);
  const items = reminders.filter(r => r.group !== "upcoming");
  const shown = all ? items : items.slice(0, LIMIT);
  const groups = new Map<string, Reminder[]>();
  for (const item of shown) {
    const key = `${item.year}:${item.sheetId ?? "review"}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const count = (...names: Reminder["group"][]) => items.filter(r => names.includes(r.group)).length;
  const chips = [
    ["Quá hạn", count("overdue"), "bg-rose-50 text-rose-700"], ["Hôm nay", count("today"), "bg-amber-50 text-amber-700"],
    ["Thói quen", count("habit"), "bg-emerald-50 text-emerald-700"], ["KPI & tổng kết", count("kpi", "review"), "bg-blue-50 text-blue-700"],
  ] as const;

  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-today-focus="true" aria-label="Cần chú ý hôm nay">
    <div className="flex min-w-0 items-center justify-between gap-2">
      <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900"><Sun size={18} className="shrink-0 text-amber-600" aria-hidden="true" />Hôm nay</h2>
      <Link href="/settings#settings-notifications" aria-label="Cài đặt nhắc nhở" title="Cài đặt nhắc nhở" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"><Settings size={17} /></Link>
    </div>
    {items.length ? <>
      <div className="flex flex-wrap gap-1.5">{chips.map(([label, value, tone]) => value > 0 && <span key={label} className={`rounded-lg px-2 py-1 text-xs font-semibold ${tone}`}>{label} <span className="tabular-nums">{value}</span></span>)}</div>
      <div className="mt-2 grid min-w-0 gap-x-4 gap-y-2 lg:grid-cols-2 2xl:grid-cols-3">
        {[...groups].map(([key, list]) => <div key={key} className="min-w-0" data-focus-group={key}>
          <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700"><span className={`size-2 shrink-0 rounded-full ${DOTS[list[0].color]}`} />{list[0].sheetName}{String(list[0].year) !== today.slice(0, 4) && ` · ${list[0].year}`}</p>
          {list.map(item => <Link key={item.key} href={reminderHref(item)} scroll={false} data-focus-item={item.group} className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
            <span className="min-w-0"><span className="block break-words text-sm font-semibold text-slate-900">{item.title}</span><span className={`block text-xs ${item.group === "overdue" ? "text-rose-700" : "text-slate-500"}`}>{item.detail}</span></span>
            <ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
          </Link>)}
        </div>)}
      </div>
      {items.length > LIMIT && <button type="button" aria-expanded={all} className="mt-1 min-h-11 rounded-lg px-2 text-sm font-semibold text-blue-700 hover:bg-blue-50" onClick={() => setAll(v => !v)}>{all ? "Thu gọn" : `Xem thêm ${items.length - LIMIT}`}</button>}
    </> : <p className="text-sm text-slate-500">Không có việc cần chú ý.</p>}
  </section>;
}
