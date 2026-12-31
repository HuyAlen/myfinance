"use client";

import { useState, type ReactNode } from "react";
import { Pill, Plus, Ruler, Thermometer } from "lucide-react";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import { dateOf, timeOf } from "@/src/lib/family-care/stamp";
import {
  ageText, byNewest, conditionLabel, filterLogs, formatDelta, formatNumber, latestMetric, logTitle, METRICS, ofKind, SYMPTOMS, upcomingFollowUps,
  type HealthEntry, type HealthKind, type HealthLog, type MedicalVisit,
} from "@/src/lib/family-care/healthLog";
import GrowthCharts from "./GrowthCharts";
import type { HealthDraft } from "./HealthDialog";
import { Avatar, CHILD_TONES, chip, Empty, FIELD, PANEL, PRIMARY, SECONDARY } from "./shared";

export const HEALTH_SECTIONS = [["growth", "Tăng trưởng"], ["journal", "Nhật ký sức khỏe"], ["visits", "Khám bệnh"], ["meds", "Thuốc"]] as const;
export type HealthSection = typeof HEALTH_SECTIONS[number][0];
type Open = (kind: HealthKind, extra?: Partial<HealthDraft>) => void;
type Props = { entries: HealthEntry[]; kids: Child[]; everyone: Child[]; images: Record<string, string>; today: string; open: Open };

const edit = (open: Open, entry: HealthEntry) => open(entry.kind, { entry, childIds: [entry.childId] });
const when = (at: string, time = true) => `${fullDate(dateOf(at))}${time ? " · " + timeOf(at) : ""}`;

function ChildBadge({ id, kids }: { id: string; kids: Child[] }) {
  const child = kids.find(c => c.id === id);
  return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold ${child ? CHILD_TONES[child.color].badge : "bg-slate-100 text-slate-600"}`}>{child?.nickname ?? "Bé"}</span>;
}
function Row({ entry, kids, title, lines, stamp, open }: { entry: HealthEntry; kids: Child[]; title: string; lines: ReactNode[]; stamp: string; open: Open }) {
  return <li className="min-w-0"><button type="button" data-health-row={entry.kind} onClick={() => edit(open, entry)}
    className="grid w-full min-w-0 grid-cols-1 gap-1 rounded-2xl border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
    <span className="flex min-w-0 flex-wrap items-center gap-2"><ChildBadge id={entry.childId} kids={kids} /><span className="text-xs font-semibold tabular-nums text-slate-500">{stamp}</span></span>
    <span className="break-words text-sm font-bold text-slate-900">{title}</span>
    {lines.filter(Boolean).map((line, i) => <span key={i} className="whitespace-pre-wrap break-words text-xs text-slate-600">{line}</span>)}
  </button></li>;
}

function Growth({ entries, kids, everyone, images, today, open }: Props) {
  const records = byNewest(ofKind(entries, "growth")).filter(r => kids.some(c => c.id === r.childId));
  const [limit, setLimit] = useState(12);
  return <div className="grid min-w-0 grid-cols-1 gap-3">
    <button type="button" className={PRIMARY + " justify-self-start"} onClick={() => open("growth")}><Plus size={16} />Thêm lần đo</button>
    <div className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,26rem),1fr))]">
      {kids.map(child => {
        const last = records.find(r => r.childId === child.id);
        return <article key={child.id} className={PANEL + " @container grid grid-cols-1 content-start gap-2"} data-growth-summary={child.id}>
          <h3 className="flex min-w-0 flex-wrap items-center gap-2 text-base font-bold text-slate-900"><Avatar child={child} images={images} size="size-8" /><span className="min-w-0 break-words">{child.nickname}</span>
            <span className="text-xs font-semibold text-slate-500">{ageText(child.birthDate, today) || "Chưa nhập ngày sinh"}</span></h3>
          <dl className="grid min-w-0 grid-cols-2 gap-2 @min-[34rem]:grid-cols-4">
            {METRICS.map(([key, label, unit]) => { const m = latestMetric(entries, child.id, key); return <div key={key} className="min-w-0 rounded-xl border border-slate-200 p-2" data-metric={key}>
              <dt className="text-xs font-semibold text-slate-500">{label}</dt>
              <dd className={m ? "text-lg font-extrabold tabular-nums text-slate-900" : "text-xs font-semibold text-slate-400"}>{m ? <>{formatNumber(m.value)} <span className="text-xs font-bold text-slate-500">{unit}</span></> : "Chưa ghi nhận"}</dd>
              {m && <dd className="break-words text-[11px] text-slate-500">{m.delta === null ? "Lần đo đầu tiên" : `${formatDelta(m.delta)} ${unit} so với ${shortDate(m.previousDate)}`}</dd>}
            </div>; })}
            <div className="min-w-0 rounded-xl border border-slate-200 p-2" data-metric="last">
              <dt className="text-xs font-semibold text-slate-500">Lần đo cuối</dt>
              <dd className={last ? "text-sm font-extrabold tabular-nums text-slate-900" : "text-xs font-semibold text-slate-400"}>{last ? fullDate(dateOf(last.at)) : "Chưa ghi nhận"}</dd>
            </div>
          </dl>
        </article>;
      })}
    </div>
    <GrowthCharts entries={entries} kids={kids} today={today} />
    <section className="grid min-w-0 grid-cols-1 gap-2">
      <h3 className="text-sm font-bold text-slate-900">Lịch sử đo</h3>
      {!records.length ? <Empty title="Chưa có lần đo nào" /> : <ul className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {records.slice(0, limit).map(r => <Row key={r.id} entry={r} kids={everyone} open={open} stamp={when(r.at)}
          title={METRICS.filter(([key]) => r[key] !== null).map(([key, label, unit]) => `${label} ${formatNumber(r[key]!)} ${unit}`).join(" · ")} lines={[r.note]} />)}
      </ul>}
      {records.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 24)}>Xem thêm ({records.length - limit})</button>}
    </section>
  </div>;
}

function Journal({ entries, kids, everyone, open, childId }: Props & { childId: string }) {
  const [query, setQuery] = useState("");
  const [symptom, setSymptom] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [grouped, setGrouped] = useState(false);
  const [limit, setLimit] = useState(20);
  const logs = filterLogs(entries, { childId, symptom, from, to, query });
  const episodes = byNewest(ofKind(entries, "episode")).filter(e => kids.some(c => c.id === e.childId));
  const visits = ofKind(entries, "visit");
  const logRow = (log: HealthLog) => <Row key={log.id} entry={log} kids={everyone} open={open} stamp={when(log.at)} title={logTitle(log)}
    lines={[conditionLabel(log.condition), log.note, !grouped && episodes.find(e => e.id === log.episodeId)?.title && "Đợt: " + episodes.find(e => e.id === log.episodeId)!.title]} />;
  const visitRow = (visit: MedicalVisit) => <Row key={visit.id} entry={visit} kids={everyone} open={open} stamp={when(visit.at, false)} title={"Khám: " + (visit.place || visit.reason)} lines={[visit.conclusion]} />;
  return <div className="grid min-w-0 grid-cols-1 gap-3">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={PRIMARY} onClick={() => open("log")}><Plus size={16} />Ghi nhận triệu chứng</button>
      <button type="button" className={SECONDARY} onClick={() => open("episode")}><Plus size={16} />Đợt bệnh</button>
      <button type="button" className={chip(grouped)} aria-pressed={grouped} onClick={() => setGrouped(v => !v)}>Xem theo đợt bệnh</button>
    </div>
    {!grouped && <>
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input type="search" className={FIELD} aria-label="Tìm trong nhật ký sức khỏe" placeholder="Tìm triệu chứng, ghi chú…" value={query} onChange={e => setQuery(e.target.value)} />
        <select className={FIELD} aria-label="Lọc triệu chứng" value={symptom} onChange={e => setSymptom(e.target.value)}><option value="">Tất cả triệu chứng</option>{SYMPTOMS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        {([["health-from", "Từ ngày", from, setFrom], ["health-to", "Đến ngày", to, setTo]] as const).map(([id, label, value, change]) => <div key={id} className="min-w-0">
          <label htmlFor={id} className="text-xs font-semibold text-slate-500">{label}</label>
          <FormattedDateInput id={id} format={DEFAULT_DATE_DISPLAY_FORMAT} min="2000-01-01" max="2100-12-31" value={value} onChange={change} />
        </div>)}
      </div>
      {!logs.length ? <Empty title={ofKind(entries, "log").length ? "Không có ghi nhận phù hợp" : "Chưa có ghi nhận sức khỏe"} />
        : <ul className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2" data-health-journal>{logs.slice(0, limit).map(logRow)}</ul>}
      {logs.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 30)}>Xem thêm ({logs.length - limit})</button>}
    </>}
    {grouped && (!episodes.length ? <Empty title="Chưa có đợt bệnh nào" /> : <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
      {episodes.map(episode => {
        const timeline = [...ofKind(entries, "log"), ...visits].filter(e => e.episodeId === episode.id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
        return <article key={episode.id} className={PANEL + " grid grid-cols-1 content-start gap-2"} data-episode={episode.id}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <ChildBadge id={episode.childId} kids={everyone} />
            <h3 className="min-w-0 flex-1 break-words text-sm font-bold text-slate-900">{episode.title}<span className="ml-1 text-xs font-semibold text-slate-500">từ {fullDate(dateOf(episode.at))}{episode.closed ? " · đã kết thúc" : ""}</span></h3>
            <button type="button" className={SECONDARY} onClick={() => edit(open, episode)}>Sửa đợt</button>
            {!episode.closed && <button type="button" className={SECONDARY} onClick={() => open("log", { childIds: [episode.childId], episodeId: episode.id })}>Ghi diễn biến</button>}
          </div>
          {episode.note && <p className="break-words text-xs text-slate-600">{episode.note}</p>}
          {!timeline.length ? <p className="text-xs text-slate-500">Chưa có diễn biến.</p> : <ol className="grid min-w-0 grid-cols-1 gap-2">{timeline.map(e => e.kind === "log" ? logRow(e) : visitRow(e))}</ol>}
        </article>;
      })}
    </div>)}
  </div>;
}

function Visits({ entries, kids, everyone, open }: Props) {
  const visits = byNewest(ofKind(entries, "visit")).filter(v => kids.some(c => c.id === v.childId));
  const episodes = ofKind(entries, "episode");
  return <div className="grid min-w-0 grid-cols-1 gap-3">
    <button type="button" className={PRIMARY + " justify-self-start"} onClick={() => open("visit")}><Plus size={16} />Thêm lần khám</button>
    {!visits.length ? <Empty title="Chưa có lịch sử khám" /> : <ul className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2">{visits.map(v => <Row key={v.id} entry={v} kids={everyone} open={open} stamp={when(v.at, false)}
      title={v.place || v.reason} lines={[v.doctor && "Bác sĩ: " + v.doctor, v.place && v.reason && "Lý do: " + v.reason, v.conclusion && "Kết luận của bác sĩ: " + v.conclusion,
        v.advice && "Dặn dò: " + v.advice, v.followUp && "Tái khám: " + fullDate(v.followUp), episodes.find(e => e.id === v.episodeId)?.title && "Đợt: " + episodes.find(e => e.id === v.episodeId)!.title, v.note]} />)}</ul>}
  </div>;
}

function Medications({ entries, kids, everyone, open }: Props) {
  const mine = <T extends HealthEntry>(list: T[]) => byNewest(list).filter(e => kids.some(c => c.id === e.childId));
  const prescriptions = mine(ofKind(entries, "medication"));
  const intakes = mine(ofKind(entries, "intake"));
  const [limit, setLimit] = useState(20);
  return <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
    <section className="grid min-w-0 grid-cols-1 content-start gap-2" data-prescriptions>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-900">Đơn thuốc đã lưu</h3>
        <button type="button" className={SECONDARY} onClick={() => open("medication")}><Plus size={16} />Thêm đơn thuốc</button></div>
      {!prescriptions.length ? <Empty title="Chưa lưu đơn thuốc nào" /> : <ul className="grid min-w-0 grid-cols-1 gap-2">{prescriptions.map(m => <li key={m.id} className="grid min-w-0 grid-cols-1 gap-1">
        <ul><Row entry={m} kids={everyone} open={open} stamp={[m.startDate && "Từ " + fullDate(m.startDate), m.endDate && "đến " + fullDate(m.endDate)].filter(Boolean).join(" ") || "Chưa ghi thời gian dùng"}
          title={m.name} lines={[m.instructions && "Theo đơn: " + m.instructions, m.prescriber && "Người kê: " + m.prescriber, m.note]} /></ul>
        <button type="button" className={SECONDARY + " justify-self-start"} onClick={() => open("intake", { childIds: [m.childId], medicationId: m.id })}><Pill size={15} />Ghi nhận đã dùng {m.name}</button>
      </li>)}</ul>}
    </section>
    <section className="grid min-w-0 grid-cols-1 content-start gap-2" data-intakes>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-900">Lần dùng đã ghi nhận</h3>
        <button type="button" className={PRIMARY} onClick={() => open("intake")}><Plus size={16} />Ghi nhận dùng thuốc</button></div>
      {!intakes.length ? <Empty title="Chưa ghi nhận lần dùng nào" /> : <ul className="grid min-w-0 grid-cols-1 gap-2">{intakes.slice(0, limit).map(i => <Row key={i.id} entry={i} kids={everyone} open={open} stamp={when(i.at)} title={i.name} lines={[i.amount && "Lượng: " + i.amount, i.note]} />)}</ul>}
      {intakes.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 30)}>Xem thêm ({intakes.length - limit})</button>}
    </section>
    <p className="text-xs text-slate-500 xl:col-span-2">Chỉ để ghi chép và tra cứu. Ứng dụng không tính liều, không nhắc hay tự đánh dấu đã dùng thuốc.</p>
  </div>;
}

export function HealthTab({ section, onSection, childId, ...props }: Props & { section: HealthSection; onSection: (s: HealthSection) => void; childId: string }) {
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-health={section}>
    <div className="grid min-w-0 grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-white p-1" role="group" aria-label="Phân mục sức khỏe">
      {HEALTH_SECTIONS.map(([key, label]) => <button key={key} type="button" aria-pressed={section === key} onClick={() => onSection(key)}
        className={`min-h-11 min-w-0 rounded-xl px-1 text-xs font-bold leading-4 sm:text-sm ${section === key ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</button>)}
    </div>
    {section === "growth" ? <Growth {...props} /> : section === "journal" ? <Journal {...props} childId={childId} />
      : section === "visits" ? <Visits {...props} /> : <Medications {...props} />}
  </div>;
}

/** One card per child for the Today tab: age, latest measurements and latest health note. */
export function TodayOverview({ entries, kids, images, today, open, onMore }: {
  entries: HealthEntry[]; kids: Child[]; images: Record<string, string>; today: string; open: Open; onMore: () => void;
}) {
  return <section className="grid min-w-0 grid-cols-1 gap-2" data-today-overview>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-bold text-slate-900">Tổng quan các bé</h2>
      <button type="button" className={SECONDARY} onClick={onMore}>Mở sổ sức khỏe</button>
    </div>
    <div className="grid min-w-0 gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr))]">
      {kids.map(child => {
        const log = byNewest(ofKind(entries, "log")).find(l => l.childId === child.id);
        return <article key={child.id} className={PANEL + " grid grid-cols-1 content-start gap-2"} data-child-overview={child.id}>
          <h3 className="flex min-w-0 flex-wrap items-center gap-2 text-base font-bold text-slate-900"><Avatar child={child} images={images} size="size-8" /><span className="min-w-0 break-words">{child.nickname}</span>
            <span className="text-xs font-semibold text-slate-500">{ageText(child.birthDate, today) || "Chưa nhập ngày sinh"}</span></h3>
          <dl className="grid min-w-0 grid-cols-2 gap-2">
            {METRICS.slice(0, 2).map(([key, label, unit]) => { const m = latestMetric(entries, child.id, key); return <div key={key} className="min-w-0 rounded-xl border border-slate-200 p-2" data-metric={key}>
              <dt className="text-xs font-semibold text-slate-500">{label}</dt>
              <dd className={m ? "text-lg font-extrabold tabular-nums text-slate-900" : "text-xs font-semibold text-slate-400"}>{m ? <>{formatNumber(m.value)} <span className="text-xs font-bold text-slate-500">{unit}</span></> : "Chưa ghi nhận"}</dd>
              {m && <dd className="text-[11px] text-slate-500">Đo ngày {shortDate(m.date)}</dd>}
            </div>; })}
          </dl>
          <p className="break-words text-xs text-slate-600">{log ? `Sức khỏe ${shortDate(dateOf(log.at))}: ${logTitle(log)}` : "Chưa có ghi nhận sức khỏe"}</p>
        </article>;
      })}
    </div>
    <div className="grid grid-cols-3 gap-1 sm:flex sm:gap-2" role="group" aria-label="Ghi nhận sức khỏe nhanh">
      {([["growth", "Đo cân nặng", "Đo", Ruler], ["log", "Ghi nhận triệu chứng", "Triệu chứng", Thermometer], ["intake", "Ghi nhận thuốc đã dùng", "Thuốc", Pill]] as const).map(([kind, label, short, Icon]) =>
        <button key={kind} type="button" aria-label={label} className={SECONDARY + " px-1! max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs sm:px-3!"} onClick={() => open(kind)}><Icon size={15} aria-hidden="true" /><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></button>)}
    </div>
  </section>;
}

/** Follow-up dates the parent entered on medical visits. */
export function Appointments({ entries, kids, today, open }: { entries: HealthEntry[]; kids: Child[]; today: string; open: Open }) {
  const visits = upcomingFollowUps(entries, kids.map(c => c.id), today);
  return <section className={PANEL + " grid grid-cols-1 content-start gap-2 self-start"} data-appointments>
    <h2 className="text-sm font-bold text-slate-900">Lịch hẹn sắp tới</h2>
    {!visits.length ? <p className="text-xs text-slate-500">Chưa có lịch tái khám. Nhập ngày tái khám trong mục Khám bệnh.</p>
      : <ul className="grid min-w-0 grid-cols-1 gap-2">{visits.map(visit => {
        const days = Math.round((Date.parse(visit.followUp) - Date.parse(today)) / 86_400_000);
        return <li key={visit.id} className="min-w-0"><button type="button" onClick={() => edit(open, visit)} data-appointment
          className="grid w-full min-w-0 grid-cols-1 gap-1 rounded-xl border border-slate-200 p-2 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500">
          <span className="flex min-w-0 flex-wrap items-center gap-2"><ChildBadge id={visit.childId} kids={kids} /><span className="text-xs font-bold tabular-nums text-slate-900">{fullDate(visit.followUp)}</span>
            <span className="text-xs font-semibold text-amber-700">{days ? `còn ${days} ngày` : "hôm nay"}</span></span>
          <span className="break-words text-xs text-slate-600">Tái khám · {visit.place || visit.reason}</span>
        </button></li>;
      })}</ul>}
  </section>;
}
