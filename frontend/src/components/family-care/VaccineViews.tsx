"use client";

import { useState } from "react";
import { Check, Plus, Syringe } from "lucide-react";
import { fullDate, type Child } from "@/src/lib/family-care/familyCare";
import type { HealthEntry, VaccineRecord } from "@/src/lib/family-care/healthLog";
import { counts, groupShots, statusLabel, VACCINE_STATUSES, vaccinesOf, vaccineStatus, vaccineTitle, type ShotGroup, type VaccineStatus } from "@/src/lib/family-care/vaccination";
import { edit, type Open } from "./HealthViews";
import { Appointments } from "./TodayViews";
import { CostBadge } from "./costContext";
import { Avatar, CHILD_TONES, Empty, LINK, PRIMARY, SECONDARY } from "./shared";

export const STATUS_TONES: Record<VaccineStatus, { badge: string; dot: string; count: string }> = {
  overdue: { badge: "bg-rose-100 text-rose-700", dot: "bg-rose-500", count: "text-rose-700" },
  upcoming: { badge: "bg-amber-100 text-amber-700", dot: "bg-amber-500", count: "text-amber-700" },
  scheduled: { badge: "bg-blue-100 text-blue-700", dot: "bg-blue-500", count: "text-blue-700" },
  done: { badge: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500", count: "text-emerald-700" },
};

const RANK: Record<VaccineStatus, number> = { overdue: 0, upcoming: 1, scheduled: 2, done: 3 };
const shared = (values: string[]) => values.every(v => v === values[0]) ? values[0] : "";

/** One child's own record inside a shared card. */
function ShotRow({ record, consult, status, child, images, open, own }: { record: VaccineRecord; consult: boolean; status: VaccineStatus; child?: Child; images: Record<string, string>; open: Open; own: { time: boolean; place: boolean; note: boolean } }) {
  const details = [own.place && record.place, own.note && record.note].filter(Boolean).join(" · ");
  const when = record.doneDate ? `${consult ? "Đã tư vấn" : "Đã tiêm"} ${fullDate(record.doneDate)}` : own.time && record.time ? "Giờ hẹn " + record.time : "";
  return <li className={`${child ? CHILD_TONES[child.color].tone : "fc-tone-slate"} flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-(--tone-line) bg-(--tone-soft) px-2 py-1`} data-vaccine={status}>
    <button type="button" className="flex min-h-11 min-w-0 flex-1 basis-36 items-center sm:basis-52 gap-2 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => edit(open, record)} data-health-row="vaccine">
      {child && <Avatar child={child} images={images} size="size-9" />}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="break-words text-sm font-bold text-(--tone)">{child?.nickname ?? "Bé"}</span>
          <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${STATUS_TONES[status].badge}`}>{statusLabel(status, consult)}</span>
          {when && <span className="text-xs font-semibold tabular-nums text-slate-600">{when}</span>}
        </span>
        {details && <span className="line-clamp-2 whitespace-pre-wrap break-words text-xs text-slate-600">{details}</span>}
        <CostBadge entry={record} />
      </span>
    </button>
    {status !== "done" && <button type="button" className={SECONDARY + " ml-auto"} aria-label={`${consult ? "Hoàn thành tư vấn" : "Đã tiêm"}: ${child?.nickname ?? "bé"}`} onClick={() => open("vaccine", { entry: record, childIds: [record.childId], markDone: true })}><Check size={16} />{consult ? "Hoàn thành tư vấn" : "Đã tiêm"}</button>}
  </li>;
}

function Group({ group, kids, images, today, open }: { group: ShotGroup; kids: Child[]; images: Record<string, string>; today: string; open: Open }) {
  const { records, consult } = group;
  const rows = records.map(record => ({ record, status: vaccineStatus(record, today), child: kids.find(c => c.id === record.childId) }));
  const worst = rows.reduce<VaccineStatus>((found, r) => RANK[r.status] < RANK[found] ? r.status : found, "done");
  const time = shared(records.map(r => r.time)), place = shared(records.map(r => r.place)), note = shared(records.map(r => r.note));
  const done = rows.filter(r => r.status === "done").length;
  return <li className="relative min-w-0 pl-5" data-vaccine-group>
    <span className={`absolute top-5 left-0 size-2.5 rounded-full ${STATUS_TONES[worst].dot}`} aria-hidden="true" />
    <div className="grid min-w-0 grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="grid min-w-0 gap-0.5">
          <h4 className="break-words text-sm font-bold text-slate-900">{vaccineTitle(records[0])}</h4>
          <p className="break-words text-xs font-semibold tabular-nums text-slate-600">{[fullDate(group.date) + (time && " · " + time), place].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="flex shrink-0 flex-wrap items-center gap-1.5">
          {consult && <span className="fc-tone-violet rounded-md bg-(--tone-soft) px-1.5 py-0.5 text-xs font-semibold text-(--tone)">Tư vấn</span>}
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600" data-vaccine-progress>{done}/{rows.length} bé {consult ? "đã tư vấn" : "đã tiêm"}</span>
        </span>
      </div>
      {note && <p className="line-clamp-3 whitespace-pre-wrap break-words text-xs text-slate-600">{note}</p>}
      <ul className="grid min-w-0 grid-cols-1 gap-1.5">{rows.map(r => <ShotRow key={r.record.id} {...r} consult={consult} images={images} open={open} own={{ time: !time, place: !place, note: !note }} />)}</ul>
    </div>
  </li>;
}

export default function VaccineTab({ entries, kids, everyone, images, today, open }: { entries: HealthEntry[]; kids: Child[]; everyone: Child[]; images: Record<string, string>; today: string; open: Open }) {
  const [filter, setFilter] = useState<VaccineStatus | "">("");
  const [limit, setLimit] = useState(30);
  const records = vaccinesOf(entries, kids.map(c => c.id));
  // A card stays whole under a filter, so its progress is never partial.
  const shown = groupShots(records).filter(g => !filter || g.records.some(r => counts(r, today, filter)));
  const years = [...new Set(shown.slice(0, limit).map(g => g.date.slice(0, 4)))];
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-vaccines>
    <div className="grid min-w-0 grid-cols-4 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200" role="group" aria-label="Lọc theo trạng thái">
      {VACCINE_STATUSES.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(v => v === key ? "" : key)}
        className={`flex min-h-12 min-w-0 flex-col items-center justify-center bg-white px-1 py-1 text-center focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:flex-row sm:gap-2 ${filter === key ? "ring-2 ring-inset ring-blue-600" : ""}`}>
        <span className={`text-xl font-extrabold tabular-nums ${STATUS_TONES[key].count}`} data-count={key}>{records.filter(r => counts(r, today, key)).length}</span>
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
            <ol className="grid min-w-0 grid-cols-1 gap-2">{shown.slice(0, limit).filter(g => g.date.startsWith(year)).map(g => <Group key={g.key} group={g} kids={everyone} images={images} today={today} open={open} />)}</ol>
          </div>)}
        {shown.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 30)}>Xem thêm ({shown.length - limit})</button>}
        <p className="text-xs text-slate-500">Trạng thái chỉ so ngày bạn nhập với hôm nay. Ứng dụng không gợi ý vắc xin, lịch tiêm hay điều trị.</p>
      </section>
      <Appointments entries={entries} kids={kids} today={today} open={open} limit={10} />
    </div>
  </div>;
}
