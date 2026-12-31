"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, Syringe } from "lucide-react";
import { fullDate, type Child } from "@/src/lib/family-care/familyCare";
import type { HealthEntry, VaccineRecord } from "@/src/lib/family-care/healthLog";
import { completedOn, counts, dueText, groupShots, orderGroups, statusLabel, VACCINE_STATUSES, vaccinesOf, vaccineStatus, vaccineTitle, type ShotGroup, type VaccineStatus } from "@/src/lib/family-care/vaccination";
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

/** Two lines until asked for more; the button only appears when something is cut off. */
function Note({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const observer = new ResizeObserver(() => setCut(el.scrollHeight > el.clientHeight + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, text]);
  return <div className="grid min-w-0 justify-items-start" data-note>
    <p ref={ref} className={`${open ? "" : "line-clamp-2"} w-full whitespace-pre-wrap break-words text-xs text-slate-600`}>{text}</p>
    {(cut || open) && <button type="button" className={LINK + " -ml-2"} aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? "Thu gọn" : "Xem thêm"}</button>}
  </div>;
}

/** One child's own record inside a shared card. */
function ShotRow({ record, consult, status, child, images, open, own }: { record: VaccineRecord; consult: boolean; status: VaccineStatus; child?: Child; images: Record<string, string>; open: Open; own: { time: boolean; place: boolean; note: boolean } }) {
  const details = own.place ? record.place : "";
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
        {details && <span className="break-words text-xs text-slate-600">{details}</span>}
        <CostBadge entry={record} />
      </span>
    </button>
    {own.note && record.note && <div className="order-last w-full min-w-0"><Note text={record.note} /></div>}
    {status !== "done" && <button type="button" className={SECONDARY + " ml-auto"} aria-label={`${consult ? "Hoàn thành tư vấn" : "Đã tiêm"}: ${child?.nickname ?? "bé"}`} onClick={() => open("vaccine", { entry: record, childIds: [record.childId], markDone: true })}><Check size={16} />{consult ? "Hoàn thành tư vấn" : "Đã tiêm"}</button>}
  </li>;
}

function Group({ group, kids, images, today, open }: { group: ShotGroup; kids: Child[]; images: Record<string, string>; today: string; open: Open }) {
  const { records, consult } = group;
  const rows = records.map(record => ({ record, status: vaccineStatus(record, today), child: kids.find(c => c.id === record.childId) }));
  const worst = rows.reduce<VaccineStatus>((found, r) => RANK[r.status] < RANK[found] ? r.status : found, "done");
  const time = shared(records.map(r => r.time)), place = shared(records.map(r => r.place)), note = shared(records.map(r => r.note));
  const done = rows.filter(r => r.status === "done").length;
  const finished = completedOn(group), date = finished || group.date;
  const due = finished ? null : dueText(group.date, today);
  return <li className="relative min-w-0 pl-5" data-vaccine-group>
    <span className={`absolute top-5 left-0 size-2.5 rounded-full ${STATUS_TONES[worst].dot}`} aria-hidden="true" />
    <div className="grid min-w-0 grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="grid min-w-0 gap-0.5">
          <h4 className="break-words text-sm font-bold text-slate-900">{vaccineTitle(records[0])}</h4>
          <p className="break-words text-xs font-semibold tabular-nums text-slate-600">{[fullDate(date) + (time && !finished ? " · " + time : ""), place].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="flex shrink-0 flex-wrap items-center gap-1.5">
          {due && <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${due.days < 0 ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`} data-due>{due.text}</span>}
          {consult && <span className="fc-tone-violet rounded-md bg-(--tone-soft) px-1.5 py-0.5 text-xs font-semibold text-(--tone)">Tư vấn</span>}
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600" data-vaccine-progress>{done}/{rows.length} bé {consult ? "đã tư vấn" : "đã tiêm"}</span>
        </span>
      </div>
      {note && <Note text={note} />}
      <ul className="grid min-w-0 grid-cols-1 gap-1.5">{rows.map(r => <ShotRow key={r.record.id} {...r} consult={consult} images={images} open={open} own={{ time: !time, place: !place, note: !note }} />)}</ul>
    </div>
  </li>;
}

/** Cards in the order given, under a heading for each year they reach. */
function Timeline({ groups, dateOf, card, label }: { groups: ShotGroup[]; dateOf: (g: ShotGroup) => string; card: (g: ShotGroup) => ReactNode; label: string }) {
  const [limit, setLimit] = useState(30);
  const shown = groups.slice(0, limit);
  return <div className="grid min-w-0 grid-cols-1 gap-2" role="group" aria-label={label}>
    {[...new Set(shown.map(g => dateOf(g).slice(0, 4)))].map(year => <div key={year} className="grid min-w-0 grid-cols-1 gap-2">
      <h3 className="flex items-center gap-2 text-xs font-bold text-slate-500"><Syringe size={14} aria-hidden="true" />{year}</h3>
      <ol className="grid min-w-0 grid-cols-1 gap-2">{shown.filter(g => dateOf(g).startsWith(year)).map(card)}</ol>
    </div>)}
    {groups.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 30)}>Xem thêm ({groups.length - limit})</button>}
  </div>;
}

export default function VaccineTab({ entries, kids, everyone, images, today, open }: { entries: HealthEntry[]; kids: Child[]; everyone: Child[]; images: Record<string, string>; today: string; open: Open }) {
  const [filter, setFilter] = useState<VaccineStatus | "">("");
  const [history, setHistory] = useState(false);
  const records = vaccinesOf(entries, kids.map(c => c.id));
  // A card stays whole under a filter, so its progress is never partial.
  const ordered = orderGroups(groupShots(records).filter(g => !filter || g.records.some(r => counts(r, today, filter))));
  const showDone = history || filter === "done";
  const card = (g: ShotGroup) => <Group key={g.key} group={g} kids={everyone} images={images} today={today} open={open} />;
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
        {!ordered.open.length && !ordered.done.length ? <Empty title={records.length ? "Không có mũi tiêm ở trạng thái này" : "Chưa có mũi tiêm nào"}>
          {!records.length && <p className="text-sm text-slate-500">Nhập các mũi đã tiêm hoặc ngày hẹn theo sổ tiêm của bé.</p>}</Empty> : <>
          {!ordered.open.length && filter !== "done" && <p className="py-2 text-sm text-slate-500">Không còn lịch nào đang chờ.</p>}
          {ordered.open.length > 0 && <Timeline groups={ordered.open} dateOf={g => g.date} card={card} label="Lịch đang chờ" />}
          {ordered.done.length > 0 && <div className="grid min-w-0 grid-cols-1 gap-2" data-vaccine-history>
            <button type="button" className={SECONDARY + " justify-between"} aria-expanded={showDone} disabled={filter === "done"} onClick={() => setHistory(v => !v)}>
              <span>Đã hoàn thành ({ordered.done.length})</span><ChevronDown size={16} className={showDone ? "rotate-180" : ""} aria-hidden="true" />
            </button>
            {showDone && <Timeline groups={ordered.done} dateOf={completedOn} card={card} label="Đã hoàn thành" />}
          </div>}
        </>}
        <p className="text-xs text-slate-500">Trạng thái chỉ so ngày bạn nhập với hôm nay. Ứng dụng không gợi ý vắc xin, lịch tiêm hay điều trị.</p>
      </section>
      <Appointments entries={entries} kids={kids} today={today} open={open} limit={10} />
    </div>
  </div>;
}
