"use client";

import { CalendarClock, ChevronRight, Pill, Plus, Ruler, Syringe, Thermometer } from "lucide-react";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import { ageText, byNewest, formatDelta, formatNumber, latestMetric, logTitle, METRICS, ofKind, type HealthEntry } from "@/src/lib/family-care/healthLog";
import { dateOf } from "@/src/lib/family-care/stamp";
import { pendingEvents, type CareEvent } from "@/src/lib/family-care/vaccination";
import { ChildBadge, edit, type Open } from "./HealthViews";
import { Avatar, CardTitle, CHILD_TONES, LINK, Metrics, PANEL } from "./shared";

/** One card per child: identity, latest measurements and latest health note. */
export function ChildOverview({ entries, kids, images, today, onProfile, onMeasure }: {
  entries: HealthEntry[]; kids: Child[]; images: Record<string, string>; today: string; onProfile: (childId: string) => void; onMeasure: (childId: string) => void;
}) {
  return <section className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr))]" data-today-overview aria-label="Tổng quan các bé">
    {kids.map(child => {
      const log = byNewest(ofKind(entries, "log")).find(l => l.childId === child.id);
      const measured = byNewest(ofKind(entries, "growth")).find(g => g.childId === child.id);
      const metrics = METRICS.slice(0, 2).map(([key, label, unit]) => {
        const m = latestMetric(entries, child.id, key);
        return { key: key as string, label, unit, value: m ? formatNumber(m.value) : "", note: m && m.delta !== null ? `${formatDelta(m.delta)} ${unit} so với ${shortDate(m.previousDate)}` : "" };
      });
      return <article key={child.id} className="relative grid min-w-0 grid-cols-1 content-start overflow-hidden rounded-2xl border border-slate-200 bg-white" data-child-overview={child.id}>
        <div className={`absolute inset-y-0 left-0 w-1 ${CHILD_TONES[child.color].dot}`} aria-hidden="true" />
        <div className="grid min-w-0 gap-2 py-3 pr-3 pl-4 sm:pr-4 sm:pl-5">
          {/* The overlay makes the whole card open this child's profile. */}
          <button type="button" className="flex min-h-11 min-w-0 items-center gap-3 text-left after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-blue-500 focus-visible:after:ring-inset focus-visible:outline-none" onClick={() => onProfile(child.id)} aria-label={`Mở hồ sơ ${child.nickname}`}>
            <Avatar child={child} images={images} size="size-12" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-lg font-extrabold leading-tight text-slate-900">{child.nickname}</span>
              <span className="block break-words text-xs text-slate-500">{child.birthDate ? `${ageText(child.birthDate, today)} · sinh ${fullDate(child.birthDate)}` : "Chưa nhập ngày sinh"}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
          </button>
          <Metrics large items={[...metrics, { key: "last", label: "Ngày đo", value: measured ? shortDate(dateOf(measured.at)) : "", note: measured ? dateOf(measured.at).slice(0, 4) : "" }]} />
          {!measured && <button type="button" className={LINK + " relative -my-1 -ml-2 justify-self-start"} aria-label={`Thêm số đo đầu tiên cho ${child.nickname}`} onClick={() => onMeasure(child.id)}><Plus size={15} />Thêm số đo đầu tiên</button>}
          {log && <p className="break-words border-t border-slate-100 pt-2 text-xs text-slate-600">{`Sức khỏe ${shortDate(dateOf(log.at))}: ${logTitle(log)}`}</p>}
        </div>
      </article>;
    })}
  </section>;
}

export function HealthShortcuts({ open }: { open: Open }) {
  const actions = [
    ["growth", "Đo số đo", "Đo số đo", Ruler, "text-blue-600"], ["log", "Triệu chứng", "Ghi nhận triệu chứng", Thermometer, "text-rose-600"],
    ["intake", "Thuốc", "Ghi nhận thuốc", Pill, "text-violet-600"], ["vaccine", "Lịch hẹn", "Tiêm chủng / lịch hẹn", Syringe, "text-emerald-600"],
  ] as const;
  return <section className="grid min-w-0 grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-0.5 sm:flex sm:w-fit" aria-label="Ghi nhận sức khỏe" data-health-shortcuts>
    {actions.map(([kind, label, name, Icon, tone]) => <button key={kind} type="button" aria-label={name} onClick={() => open(kind)}
      className="flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 sm:px-4">
      <Icon size={17} className={`shrink-0 ${tone}`} aria-hidden="true" /><span className="min-w-0 break-words">{label}</span>
    </button>)}
  </section>;
}

/** Planned vaccinations and follow-up visits, soonest first; passed vaccinations stay until marked. */
export function Appointments({ entries, kids, today, open, limit = 6, onMore }: { entries: HealthEntry[]; kids: Child[]; today: string; open: Open; limit?: number; onMore?: () => void }) {
  const events = pendingEvents(entries, kids.map(c => c.id), today);
  const openEvent = (event: CareEvent) => { const source = entries.find(e => e.id === event.id); if (source) edit(open, source); };
  return <section className={PANEL + " grid grid-cols-1 content-start gap-1 self-start py-1.5! sm:py-2!"} data-appointments>
    <CardTitle icon={CalendarClock} title="Lịch tiêm và tái khám">
      {onMore && events.length > limit && <button type="button" className={LINK + " -mr-2"} aria-label={`Xem tất cả ${events.length} lịch hẹn`} onClick={onMore}>Xem tất cả ({events.length})</button>}
    </CardTitle>
    {!events.length ? <p className="text-xs text-slate-500">Chưa có lịch hẹn. Thêm ngày hẹn tiêm hoặc ngày tái khám để theo dõi tại đây.</p>
      : <ul className="grid min-w-0 grid-cols-1 divide-y divide-slate-100">{events.slice(0, limit).map(event => {
        const days = Math.round((Date.parse(event.date) - Date.parse(today)) / 86_400_000);
        const Icon = event.kind === "vaccine" ? Syringe : Thermometer;
        return <li key={event.kind + event.id} className="min-w-0"><button type="button" onClick={() => openEvent(event)} data-appointment={event.kind}
          className="flex min-h-11 w-full min-w-0 items-start gap-2 rounded-lg px-1 py-2 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
          <Icon size={16} className={`mt-0.5 shrink-0 ${days < 0 ? "text-rose-600" : "text-emerald-600"}`} aria-hidden="true" />
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><ChildBadge id={event.childId} kids={kids} /><span className="text-xs font-bold tabular-nums text-slate-900">{fullDate(event.date)}{event.time && " · " + event.time}</span>
              <span className={`text-xs font-semibold ${days < 0 ? "text-rose-700" : "text-amber-700"}`}>{days < 0 ? `quá hẹn ${-days} ngày` : days ? `còn ${days} ngày` : "hôm nay"}</span></span>
            <span className="break-words text-xs text-slate-600">{event.title}</span>
          </span>
        </button></li>;
      })}</ul>}
  </section>;
}
