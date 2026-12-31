"use client";

import { CalendarClock, ChevronRight, Pill, Plus, Ruler, Syringe, Thermometer } from "lucide-react";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import { ageText, byNewest, formatDelta, formatNumber, latestMetric, logTitle, METRICS, ofKind, type HealthEntry } from "@/src/lib/family-care/healthLog";
import { dateOf } from "@/src/lib/family-care/stamp";
import { groupEvents, groupShots, pendingEvents, vaccinesOf } from "@/src/lib/family-care/vaccination";
import { ChildBadge, edit, type Open } from "./HealthViews";
import { Avatar, CardTitle, CHILD_TONES, LINK, PANEL } from "./shared";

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
      return <article key={child.id} className={`fc-tint ${CHILD_TONES[child.color].tone} relative grid min-w-0 grid-cols-1 content-start gap-2 rounded-3xl border border-(--tone-line) bg-(--tone-soft) p-3 sm:px-4`} data-child-overview={child.id}>
        {/* The overlay makes the whole card open this child's profile. */}
        <button type="button" className="flex min-h-11 min-w-0 items-center gap-3 text-left after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-2 focus-visible:after:ring-blue-500 focus-visible:outline-none" onClick={() => onProfile(child.id)} aria-label={`Mở hồ sơ ${child.nickname}`}>
          <Avatar child={child} images={images} size="size-14" />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-xl font-extrabold leading-tight text-(--tone)">{child.nickname}</span>
            <span className="block break-words text-xs text-slate-500">{child.birthDate ? `${ageText(child.birthDate, today)} · sinh ${fullDate(child.birthDate)}` : "Chưa nhập ngày sinh"}</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-(--tone)" aria-hidden="true" />
        </button>
        <dl className="grid min-w-0 grid-cols-2 gap-3">
          {metrics.map(item => <div key={item.key} className="min-w-0" data-metric={item.key}>
            <dt className="break-words text-xs font-semibold text-slate-500">{item.label}</dt>
            <dd className="break-words text-2xl font-extrabold leading-8 tabular-nums text-(--tone)">{item.value || <span className="text-slate-500">—</span>}{item.value && <span className="text-sm font-bold"> {item.unit}</span>}</dd>
            {item.note && <dd className="break-words text-[11px] text-slate-500">{item.note}</dd>}
          </div>)}
        </dl>
        {!measured && <button type="button" className={LINK + " relative -my-1 -ml-2 justify-self-start"} aria-label={`Thêm số đo đầu tiên cho ${child.nickname}`} onClick={() => onMeasure(child.id)}><Plus size={15} />Thêm số đo đầu tiên</button>}
        {(measured || log) && <p className="break-words border-t border-(--tone-line) pt-1.5 text-xs text-slate-500" data-overview-footer>
          {[measured && `Đo ngày ${fullDate(dateOf(measured.at))}`, log && `Sức khỏe ${shortDate(dateOf(log.at))}: ${logTitle(log)}`].filter(Boolean).join(" · ")}
        </p>}
      </article>;
    })}
  </section>;
}

export function HealthShortcuts({ open }: { open: Open }) {
  const actions = [
    ["growth", "Đo số đo", "Đo số đo", Ruler, "fc-tone-blue"], ["log", "Triệu chứng", "Ghi nhận triệu chứng", Thermometer, "fc-tone-rose"],
    ["intake", "Thuốc", "Ghi nhận thuốc", Pill, "fc-tone-violet"], ["vaccine", "Lịch hẹn", "Tiêm chủng / lịch hẹn", Syringe, "fc-tone-mint"],
  ] as const;
  return <section className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Ghi nhận sức khỏe" data-health-shortcuts>
    {actions.map(([kind, label, name, Icon, tone]) => <button key={kind} type="button" aria-label={name} onClick={() => open(kind)}
      className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
      <span className={`${tone} flex size-9 shrink-0 items-center justify-center rounded-xl bg-(--tone-soft) text-(--tone)`}><Icon size={17} aria-hidden="true" /></span><span className="min-w-0 break-words">{label}</span>
    </button>)}
  </section>;
}

/** Planned vaccinations and follow-up visits, soonest first; passed vaccinations stay until marked. */
export function Appointments({ entries, kids, today, open, limit = 6, onMore }: { entries: HealthEntry[]; kids: Child[]; today: string; open: Open; limit?: number; onMore?: () => void }) {
  const events = groupEvents(pendingEvents(entries, kids.map(c => c.id), today));
  const shots = groupShots(vaccinesOf(entries, kids.map(c => c.id)));
  const openEvent = (id: string) => { const source = entries.find(e => e.id === id); if (source) edit(open, source); };
  return <section className={PANEL + " grid grid-cols-1 content-start gap-1 self-start py-1.5! sm:py-2!"} data-appointments>
    <CardTitle icon={CalendarClock} tone="text-(--fc-appointment)" title="Lịch tiêm và tái khám">
      {onMore && events.length > limit && <button type="button" className={LINK + " -mr-2"} aria-label={`Xem tất cả ${events.length} lịch hẹn`} onClick={onMore}>Xem tất cả ({events.length})</button>}
    </CardTitle>
    {!events.length ? <p className="text-xs text-slate-500">Chưa có lịch hẹn. Thêm ngày hẹn tiêm hoặc ngày tái khám để theo dõi tại đây.</p>
      : <ul className="grid min-w-0 grid-cols-1 divide-y divide-slate-100">{events.slice(0, limit).map(event => {
        const days = Math.round((Date.parse(event.date) - Date.parse(today)) / 86_400_000);
        const Icon = event.kind === "vaccine" ? Syringe : Thermometer;
        const shot = shots.find(g => g.records.some(r => r.id === event.id));
        const many = event.members.length > 1;
        const body = <>
          <Icon size={16} className={`mt-0.5 shrink-0 ${days < 0 ? "text-rose-600" : "text-(--fc-appointment)"}`} aria-hidden="true" />
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">{!many && <ChildBadge id={event.childId} kids={kids} />}<span className="text-xs font-bold tabular-nums text-slate-900">{fullDate(event.date)}{event.time && " · " + event.time}</span>
              <span className={`text-xs font-semibold ${days < 0 ? "text-rose-700" : "text-amber-700"}`}>{days < 0 ? `quá hẹn ${-days} ngày` : days ? `còn ${days} ngày` : "hôm nay"}</span></span>
            <span className="break-words text-xs text-slate-600">{event.title}{shot && shot.records.length > 1 && ` · ${shot.records.filter(r => r.doneDate).length}/${shot.records.length} bé ${shot.consult ? "đã tư vấn" : "đã tiêm"}`}</span>
          </span>
        </>;
        if (!many) return <li key={event.kind + event.id} className="min-w-0"><button type="button" onClick={() => openEvent(event.id)} data-appointment={event.kind}
          className="flex min-h-11 w-full min-w-0 items-start gap-2 rounded-lg px-1 py-2 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">{body}</button></li>;
        return <li key={event.kind + event.id} className="grid min-w-0 gap-1 px-1 py-2" data-appointment={event.kind}>
          <div className="flex min-w-0 items-start gap-2">{body}</div>
          <div className="flex min-w-0 flex-wrap gap-2 pl-6">{event.members.map(member => { const child = kids.find(c => c.id === member.childId); return <button key={member.id} type="button" onClick={() => openEvent(member.id)}
            className={`${child ? CHILD_TONES[child.color].tone : "fc-tone-slate"} inline-flex min-h-11 items-center gap-1 rounded-full border border-(--tone-line) bg-(--tone-soft) px-3 text-xs font-bold text-(--tone) focus-visible:ring-2 focus-visible:ring-blue-500`}>{child?.nickname ?? "Bé"}<ChevronRight size={14} aria-hidden="true" /></button>; })}</div>
        </li>;
      })}</ul>}
  </section>;
}
