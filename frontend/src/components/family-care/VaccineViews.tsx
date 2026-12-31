"use client";

import { useState } from "react";
import { Check, Plus, Syringe } from "lucide-react";
import { fullDate, type Child } from "@/src/lib/family-care/familyCare";
import type { HealthEntry, VaccineRecord } from "@/src/lib/family-care/healthLog";
import { statusLabel, VACCINE_STATUSES, vaccineDate, vaccinesOf, vaccineStatus, vaccineTitle, type VaccineStatus } from "@/src/lib/family-care/vaccination";
import { ChildBadge, edit, type Open } from "./HealthViews";
import { Appointments } from "./TodayViews";
import { CostBadge } from "./costContext";
import { Empty, LINK, PRIMARY, SECONDARY } from "./shared";

export const STATUS_TONES: Record<VaccineStatus, { badge: string; dot: string; count: string }> = {
  overdue: { badge: "bg-rose-100 text-rose-700", dot: "bg-rose-500", count: "text-rose-700" },
  upcoming: { badge: "bg-amber-100 text-amber-700", dot: "bg-amber-500", count: "text-amber-700" },
  scheduled: { badge: "bg-blue-100 text-blue-700", dot: "bg-blue-500", count: "text-blue-700" },
  done: { badge: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500", count: "text-emerald-700" },
};

function Item({ record, status, kids, open }: { record: VaccineRecord; status: VaccineStatus; kids: Child[]; open: Open }) {
  return <li className="relative min-w-0 pl-5" data-vaccine={status}>
    <span className={`absolute top-5 left-0 size-2.5 rounded-full ${STATUS_TONES[status].dot}`} aria-hidden="true" />
    <div className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <button type="button" className="grid min-w-0 gap-1 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => edit(open, record)} data-health-row="vaccine">
        <span className="flex min-w-0 flex-wrap items-center gap-2"><ChildBadge id={record.childId} kids={kids} />
          <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${STATUS_TONES[status].badge}`}>{statusLabel(status)}</span>
          <span className="text-xs font-semibold tabular-nums text-slate-500">{fullDate(vaccineDate(record))}{!record.doneDate && record.time && " · " + record.time}</span></span>
        <span className="break-words text-sm font-bold text-slate-900">{vaccineTitle(record)}</span>
        {(record.place || record.note) && <span className="whitespace-pre-wrap break-words text-xs text-slate-600">{[record.place, record.note].filter(Boolean).join(" · ")}</span>}
        <CostBadge entry={record} />
      </button>
      {status !== "done" && <button type="button" className={SECONDARY + " justify-self-start"} onClick={() => open("vaccine", { entry: record, childIds: [record.childId], markDone: true })}><Check size={16} />Đã tiêm</button>}
    </div>
  </li>;
}

export default function VaccineTab({ entries, kids, everyone, today, open }: { entries: HealthEntry[]; kids: Child[]; everyone: Child[]; today: string; open: Open }) {
  const [filter, setFilter] = useState<VaccineStatus | "">("");
  const [limit, setLimit] = useState(30);
  const records = vaccinesOf(entries, kids.map(c => c.id)).map(record => ({ record, status: vaccineStatus(record, today) }));
  const shown = records.filter(r => !filter || r.status === filter);
  const years = [...new Set(shown.slice(0, limit).map(r => vaccineDate(r.record).slice(0, 4)))];
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-vaccines>
    <div className="grid min-w-0 grid-cols-4 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200" role="group" aria-label="Lọc theo trạng thái">
      {VACCINE_STATUSES.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(v => v === key ? "" : key)}
        className={`flex min-h-12 min-w-0 flex-col items-center justify-center bg-white px-1 py-1 text-center focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:flex-row sm:gap-2 ${filter === key ? "ring-2 ring-inset ring-blue-600" : ""}`}>
        <span className={`text-xl font-extrabold tabular-nums ${STATUS_TONES[key].count}`} data-count={key}>{records.filter(r => r.status === key).length}</span>
        <span className="text-xs font-semibold text-slate-500">{label}</span>
      </button>)}
    </div>
    <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="grid min-w-0 grid-cols-1 content-start gap-2" data-vaccine-timeline>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Sổ tiêm chủng</h2>
          <div className="flex flex-wrap gap-2">
            {filter && <button type="button" className={LINK} onClick={() => setFilter("")}>Bỏ lọc</button>}
            <button type="button" className={PRIMARY} onClick={() => open("vaccine")}><Plus size={16} />Thêm mũi / lịch tiêm</button>
          </div>
        </div>
        {!shown.length ? <Empty title={records.length ? "Không có mũi tiêm ở trạng thái này" : "Chưa có mũi tiêm nào"}>
          {!records.length && <p className="text-sm text-slate-500">Nhập các mũi đã tiêm hoặc ngày hẹn theo sổ tiêm của bé.</p>}</Empty>
          : years.map(year => <div key={year} className="grid min-w-0 grid-cols-1 gap-2">
            <h3 className="flex items-center gap-2 text-xs font-bold text-slate-500"><Syringe size={14} aria-hidden="true" />{year}</h3>
            <ol className="grid min-w-0 grid-cols-1 gap-2">{shown.slice(0, limit).filter(r => vaccineDate(r.record).startsWith(year)).map(r => <Item key={r.record.id} {...r} kids={everyone} open={open} />)}</ol>
          </div>)}
        {shown.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 30)}>Xem thêm ({shown.length - limit})</button>}
        <p className="text-xs text-slate-500">Trạng thái chỉ so ngày bạn nhập với hôm nay. Ứng dụng không gợi ý vắc xin, lịch tiêm hay điều trị.</p>
      </section>
      <Appointments entries={entries} kids={kids} today={today} open={open} limit={10} />
    </div>
  </div>;
}
