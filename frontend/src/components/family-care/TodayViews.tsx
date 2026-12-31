"use client";

import { ChevronRight, Pill, Ruler, Syringe, Thermometer } from "lucide-react";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import { ageText, byNewest, formatDelta, formatNumber, latestMetric, logTitle, METRICS, ofKind, type HealthEntry } from "@/src/lib/family-care/healthLog";
import { dateOf } from "@/src/lib/family-care/stamp";
import { pendingEvents, type CareEvent } from "@/src/lib/family-care/vaccination";
import { ChildBadge, edit, type Open } from "./HealthViews";
import { Avatar, CHILD_TONES, PANEL } from "./shared";

/** One card per child: identity, latest measurements and latest health note. */
export function ChildOverview({ entries, kids, images, today, onProfile }: {
  entries: HealthEntry[]; kids: Child[]; images: Record<string, string>; today: string; onProfile: (childId: string) => void;
}) {
  return <section className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr))]" data-today-overview aria-label="Tổng quan các bé">
    {kids.map(child => {
      const log = byNewest(ofKind(entries, "log")).find(l => l.childId === child.id);
      const measured = byNewest(ofKind(entries, "growth")).find(g => g.childId === child.id);
      return <article key={child.id} className="relative grid min-w-0 grid-cols-1 content-start overflow-hidden rounded-2xl border border-slate-200 bg-white" data-child-overview={child.id}>
        <div className={`h-1 ${CHILD_TONES[child.color].dot}`} aria-hidden="true" />
        <div className="grid min-w-0 gap-3 p-3 sm:p-4">
          {/* The overlay makes the whole card open this child's profile. */}
          <button type="button" className="flex min-h-11 min-w-0 items-center gap-3 text-left after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-blue-500 focus-visible:after:ring-inset focus-visible:outline-none" onClick={() => onProfile(child.id)} aria-label={`Mở hồ sơ ${child.nickname}`}>
            <Avatar child={child} images={images} size="size-14 sm:size-16" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-xl font-extrabold leading-tight text-slate-900">{child.nickname}</span>
              <span className="block break-words text-xs text-slate-500">{child.birthDate ? `Sinh ${fullDate(child.birthDate)} · ${ageText(child.birthDate, today)}` : "Chưa nhập ngày sinh"}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
          </button>
          <dl className="grid min-w-0 grid-cols-2 gap-2">
            {METRICS.slice(0, 2).map(([key, label, unit]) => { const m = latestMetric(entries, child.id, key); return <div key={key} className="min-w-0 rounded-xl bg-slate-50 p-2.5" data-metric={key}>
              <dt className="text-xs font-semibold text-slate-500">{label}</dt>
              <dd className={m ? "text-2xl font-extrabold tabular-nums text-slate-900" : "py-1 text-sm font-semibold text-slate-400"}>{m ? <>{formatNumber(m.value)} <span className="text-sm font-bold text-slate-500">{unit}</span></> : "Chưa ghi nhận"}</dd>
              {m && m.delta !== null && <dd className="break-words text-xs text-slate-500">{formatDelta(m.delta)} {unit} so với {shortDate(m.previousDate)}</dd>}
            </div>; })}
          </dl>
          <p className="break-words text-xs text-slate-500">{measured ? `Đo gần nhất ${fullDate(dateOf(measured.at))}` : "Chưa có lần đo nào"}</p>
          <p className="break-words border-t border-slate-100 pt-2 text-xs text-slate-600">{log ? `Sức khỏe ${shortDate(dateOf(log.at))}: ${logTitle(log)}` : "Chưa có ghi nhận sức khỏe"}</p>
        </div>
      </article>;
    })}
  </section>;
}

export function HealthShortcuts({ open }: { open: Open }) {
  const actions = [
    ["growth", "Đo số đo", Ruler, "text-blue-600"], ["log", "Ghi nhận triệu chứng", Thermometer, "text-rose-600"],
    ["intake", "Ghi nhận thuốc", Pill, "text-violet-600"], ["vaccine", "Tiêm chủng / lịch hẹn", Syringe, "text-emerald-600"],
  ] as const;
  return <section className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Ghi nhận sức khỏe" data-health-shortcuts>
    {actions.map(([kind, label, Icon, tone]) => <button key={kind} type="button" onClick={() => open(kind)}
      className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-2 py-1 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
      <Icon size={18} className={`shrink-0 ${tone}`} aria-hidden="true" /><span className="min-w-0 break-words">{label}</span>
    </button>)}
  </section>;
}

/** Planned vaccinations and follow-up visits, soonest first; passed vaccinations stay until marked. */
export function Appointments({ entries, kids, today, open, limit = 6, onMore }: { entries: HealthEntry[]; kids: Child[]; today: string; open: Open; limit?: number; onMore?: () => void }) {
  const events = pendingEvents(entries, kids.map(c => c.id), today);
  const openEvent = (event: CareEvent) => { const source = entries.find(e => e.id === event.id); if (source) edit(open, source); };
  return <section className={PANEL + " grid grid-cols-1 content-start gap-2 self-start"} data-appointments>
    <h2 className="text-sm font-bold text-slate-900">Lịch tiêm và tái khám</h2>
    {!events.length ? <p className="text-xs text-slate-500">Chưa có lịch hẹn. Thêm ngày hẹn tiêm hoặc ngày tái khám để theo dõi tại đây.</p>
      : <ul className="grid min-w-0 grid-cols-1 gap-2">{events.slice(0, limit).map(event => {
        const days = Math.round((Date.parse(event.date) - Date.parse(today)) / 86_400_000);
        const Icon = event.kind === "vaccine" ? Syringe : Thermometer;
        return <li key={event.kind + event.id} className="min-w-0"><button type="button" onClick={() => openEvent(event)} data-appointment={event.kind}
          className="flex w-full min-w-0 items-start gap-2 rounded-xl border border-slate-200 p-2.5 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
          <Icon size={16} className={`mt-0.5 shrink-0 ${days < 0 ? "text-rose-600" : "text-emerald-600"}`} aria-hidden="true" />
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><ChildBadge id={event.childId} kids={kids} /><span className="text-xs font-bold tabular-nums text-slate-900">{fullDate(event.date)}{event.time && " · " + event.time}</span>
              <span className={`text-xs font-semibold ${days < 0 ? "text-rose-700" : "text-amber-700"}`}>{days < 0 ? `quá hẹn ${-days} ngày` : days ? `còn ${days} ngày` : "hôm nay"}</span></span>
            <span className="break-words text-xs text-slate-600">{event.title}</span>
          </span>
        </button></li>;
      })}</ul>}
    {onMore && events.length > limit && <button type="button" className="min-h-11 rounded-xl text-sm font-semibold text-blue-700 hover:bg-blue-50" onClick={onMore}>Xem tất cả ({events.length})</button>}
  </section>;
}
