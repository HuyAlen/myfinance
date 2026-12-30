"use client";

import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, ChevronRight, Minus } from "lucide-react";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { REVIEW_TEXT_MAX, type AnnualPlan, type PeriodReview, type PlannerTask, type ReviewStats, type ReviewTextField } from "@/src/lib/annual-planner/annualPlanner";
import {
  captureReviewStats, carryCandidates, carryForward, draftOf, financialChange, findReview, improvementReasons, percentOf, periodRates,
  periodStats, periodTasks, reopenReview, saveReview, suggestedDue, trend, type PeriodStats, type ReviewDraft,
} from "@/src/lib/annual-planner/annualReview";
import { periodsOf, visibleSnapshots, type Cadence } from "@/src/lib/annual-planner/annualSnapshot";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { SOURCE_META } from "@/src/lib/annual-planner/annualFinance";

const PANEL = "min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5";
const PRIMARY = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50";
const SECONDARY = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const AREA = "w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50";
const STATE = { achieved: ["Đạt", "bg-emerald-50 text-emerald-700"], "not-achieved": ["Chưa đạt", "bg-amber-50 text-amber-700"], exceeded: ["Vượt giới hạn", "bg-rose-50 text-rose-700"] } as const;
const CADENCES: readonly [Cadence, string][] = [["month", "Tháng"], ["quarter", "Quý"], ["year", "Năm"]];
const PROMPTS: Record<ReviewTextField, string> = {
  achievements: "Thành tựu nổi bật", wentWell: "Điều đã làm tốt", wentBadly: "Điều chưa làm tốt",
  difficulties: "Khó khăn gặp phải", lessons: "Bài học kinh nghiệm", priorities: "Mục tiêu ưu tiên kỳ tiếp theo",
};
const day = (date: string) => date.split("-").reverse().join("/");
const time = (value: string) => new Date(value).toLocaleString("vi-VN");
const rate = (value: number | null) => value === null ? "Chưa có dữ liệu" : `${value}%`;
const keyLabel = (key: string, year: number) => {
  const [cadence, index] = key.split("-");
  return cadence === "month" ? `Tháng ${index}` : cadence === "quarter" ? `Quý ${index}` : `Năm ${year}`;
};

export type ReviewSelection = { cadence: Cadence; index: number };
/** Unsaved text lives in the parent so switching tabs or reloading keeps it. */
export type ReviewDrafts = Record<string, { base: string | null; value: ReviewDraft }>;

function TrendMark({ current, previous }: { current: number | null; previous: number | null }) {
  const change = trend(current, previous);
  if (!change) return <span className="text-slate-500">Không đủ dữ liệu so sánh</span>;
  const [Icon, tone, label] = change.direction === "up" ? [ArrowUpRight, "text-emerald-700", "Tăng"] as const
    : change.direction === "down" ? [ArrowDownRight, "text-amber-700", "Giảm"] as const : [Minus, "text-slate-600", "Không đổi"] as const;
  return <span className={`inline-flex items-center gap-1 font-semibold ${tone}`}><Icon size={14} aria-hidden="true" />{label}{change.delta ? ` ${Math.abs(change.delta)} điểm %` : ""}</span>;
}

function Tile({ label, value, hint, tone = "text-slate-900" }: { label: string; value: string; hint?: string; tone?: string }) {
  return <div className="grid min-w-0 content-start gap-0.5 rounded-2xl border border-slate-200 bg-white p-3">
    <p className="text-xs font-semibold text-slate-600">{label}</p>
    <p className={`break-words text-xl font-extrabold tabular-nums ${tone}`}>{value}</p>
    {hint && <p className="break-words text-xs text-slate-500">{hint}</p>}
  </div>;
}

function Breakdown({ title, rows }: { title: string; rows: { label: string; stats: PeriodStats }[] }) {
  return <section className={PANEL}>
    <h3 className="mb-2 text-base font-bold text-slate-900">{title}</h3>
    <ul className="grid min-w-0 gap-1">{rows.map(({ label, stats }) => {
      const rates = periodRates(stats);
      return <li key={label} className="grid min-w-0 grid-cols-[64px_minmax(0,1fr)] gap-2 border-b border-slate-100 py-1.5 text-xs" data-review-breakdown>
        <span className="font-semibold text-slate-700">{label}</span>
        {stats.timing === "future" ? <span className="text-slate-500">Chưa bắt đầu</span> : <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-slate-600">
          <span>Việc {stats.tasks.total ? `${stats.tasks.done}/${stats.tasks.total} (${rates.tasks}%)` : "—"}</span>
          <span>KPI {stats.kpi.total ? `${stats.kpi.achieved}/${stats.kpi.total} đạt` : "—"}</span>
          <span>Thói quen {rates.habit === null ? "—" : `${rates.habit}%`}</span>
        </span>}
      </li>;
    })}</ul>
  </section>;
}

function TaskGroup({ title, tasks, plan }: { title: string; tasks: PlannerTask[]; plan: AnnualPlan }) {
  return <details className="min-w-0 rounded-xl border border-slate-200 px-3">
    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-800">{title} ({tasks.length})</summary>
    {tasks.length ? <ul className="grid gap-1 pb-3">{tasks.map(task => <li key={task.id} className="break-words text-xs text-slate-600"><strong className="text-slate-900">{task.title}</strong> · {plan.sheets.find(s => s.id === task.sheetId)?.name} · hạn {day(task.due)}</li>)}</ul>
      : <p className="pb-3 text-xs text-slate-500">Không có công việc.</p>}
  </details>;
}

function CarryForward({ plan, year, today, selection, saving, onSave }: {
  plan: AnnualPlan; year: number; today: string; selection: ReviewSelection; saving: boolean; onSave: (next: AnnualPlan) => Promise<boolean>;
}) {
  const period = periodsOf(year, selection.cadence)[selection.index - 1];
  const candidates = carryCandidates(plan, period, today);
  const suggestion = suggestedDue(year, selection.cadence, selection.index, today);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const moves = candidates.filter(t => picked[t.id] !== undefined).map(t => ({ id: t.id, due: picked[t.id] }));
  function review() {
    try {
      const next = carryForward(plan, moves, year, today);
      setError(null);
      setConfirm({ title: "Chuyển deadline?", description: moves.map(m => `${plan.tasks.find(t => t.id === m.id)!.title}: ${day(plan.tasks.find(t => t.id === m.id)!.due)} → ${day(m.due)}`).join("; "), variant: "info", confirmText: "Chuyển", onConfirm: async () => { if (await onSave(next)) setPicked({}); } });
    } catch (e) { setError(e instanceof Error ? e.message : "Không chuyển được công việc."); }
  }
  if (!candidates.length) return null;
  return <section className={PANEL} data-carry-forward="true">
    <h3 className="text-base font-bold text-slate-900">Công việc đề xuất chuyển tiếp</h3>
    <p className="mb-2 text-xs text-slate-500">Chỉ đổi deadline của việc bạn chọn; không tạo bản sao. Kỳ cũ vẫn ghi nhận là đã chuyển.</p>
    {suggestion ? <>
      <ul className="grid min-w-0 gap-1">{candidates.map(task => <li key={task.id} className="grid min-w-0 gap-2 border-b border-slate-100 py-1.5 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center">
        <label className="flex min-h-11 min-w-0 items-center gap-2 text-sm text-slate-800">
          <input type="checkbox" className="size-5 shrink-0" checked={picked[task.id] !== undefined} onChange={e => setPicked(prev => { const next = { ...prev }; if (e.target.checked) next[task.id] = suggestion; else delete next[task.id]; return next; })} />
          <span className="min-w-0 break-words">{task.title}<span className="block text-xs text-slate-500">{plan.sheets.find(s => s.id === task.sheetId)?.name} · hạn {day(task.due)}</span></span>
        </label>
        {picked[task.id] !== undefined && <div className="min-w-0"><label className="sr-only" htmlFor={`carry-${task.id}`}>Hạn mới của {task.title}</label><FormattedDateInput id={`carry-${task.id}`} format={DEFAULT_DATE_DISPLAY_FORMAT} min={today > task.due ? today : task.due} max={`${year}-12-31`} value={picked[task.id]} disabled={saving} onChange={value => setPicked(prev => ({ ...prev, [task.id]: value }))} onValidityChange={valid => setInvalid(prev => ({ ...prev, [task.id]: !valid }))} /></div>}
      </li>)}</ul>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">{error}</p>}
      <button type="button" className={PRIMARY + " mt-3"} disabled={saving || !moves.length || moves.some(m => invalid[m.id])} onClick={review}>Xem lại và chuyển ({moves.length})</button>
    </> : <p className="text-xs text-slate-600">{candidates.length} việc chưa xong. Năm {year} không còn ngày phù hợp; hãy tạo việc trong kế hoạch năm sau.</p>}
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </section>;
}

function SavedFigures({ stats, scope }: { stats: ReviewStats; scope: string | null }) {
  const finance = stats.scope === scope ? stats.finance : [];
  return <div className="grid min-w-0 gap-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-600" data-review-saved-figures>
    <p className="font-bold text-slate-900">Số liệu tại thời điểm lưu · {time(stats.at)}</p>
    <p>Việc {stats.tasks.total ? `${stats.tasks.done}/${stats.tasks.total}` : "chưa có dữ liệu"} · quá hạn {stats.tasks.overdue} · KPI {stats.kpi.total ? `${stats.kpi.achieved}/${stats.kpi.total} đạt` : "chưa có dữ liệu"} · Thói quen {rate(percentOf(stats.habit.achieved, stats.habit.total))}</p>
    {finance.map(line => <p key={line.sheetId} className="break-words">{line.sheet} · {line.label}: <strong className="tabular-nums">{formatVND(line.value)}</strong> · {STATE[line.state][0]} · {line.kind === "closing" ? "chốt" : "ghi"} {day(line.asOf)}</p>)}
  </div>;
}

export default function AnnualReview({ plan, owner, year, today, scope, saving, selection, drafts, onSelection, onDrafts, onSave, onBack, onOpenSheet }: {
  plan: AnnualPlan; owner: string; year: number; today: string; scope: string | null; saving: boolean;
  selection: ReviewSelection; drafts: ReviewDrafts; onSelection: (value: ReviewSelection) => void; onDrafts: (value: ReviewDrafts) => void;
  onSave: (next: AnnualPlan) => Promise<boolean>; onBack: () => void; onOpenSheet: (id: string) => void;
}) {
  const [refreshStats, setRefreshStats] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cadence, index } = selection;
  const key = `${cadence}-${index}`;
  // Computed once per data change, not on every keystroke in the journal.
  const all = useMemo(() => {
    const records = visibleSnapshots(plan, owner, scope);
    const build = (kind: Cadence) => periodsOf(year, kind).map((_, i) => periodStats(plan, records, year, kind, i + 1, today));
    return { month: build("month"), quarter: build("quarter"), year: build("year") };
  }, [plan, owner, scope, year, today]);
  const stats = all[cadence][index - 1];
  const rates = periodRates(stats);
  const previous = cadence !== "year" && index > 1 ? all[cadence][index - 2] : null;
  const previousRates = previous ? periodRates(previous) : null;
  const months = all.month;
  const saved: PeriodReview | undefined = findReview(plan, key);
  const local = drafts[key];
  const draft = local?.value ?? draftOf(saved);
  const locked = saved?.status === "done";
  const stale = Boolean(local && local.base !== (saved?.updatedAt ?? null));
  const tasks = periodTasks(plan.tasks, stats.period);
  const future = stats.timing === "future";
  const improvements = stats.sheets.map(s => ({ ...s, reasons: improvementReasons(s, stats.timing) })).filter(s => s.reasons.length);
  const achievedSheets = future ? [] : stats.sheets.filter(s => s.kpi === "achieved" || (s.tasks.total > 0 && s.tasks.done === s.tasks.total));
  const undated = plan.tasks.filter(t => !t.due).length;

  const edit = (patch: Partial<ReviewDraft>) => onDrafts({ ...drafts, [key]: { base: local ? local.base : saved?.updatedAt ?? null, value: { ...draft, ...patch } } });
  const discard = () => { const next = { ...drafts }; delete next[key]; onDrafts(next); setError(null); };
  async function store(status: "draft" | "done") {
    if (!scope) return;
    try {
      const next = saveReview(plan, { key, draft, status, baseUpdatedAt: local ? local.base : saved?.updatedAt ?? null, current: captureReviewStats(stats, scope, new Date()), refreshStats, now: new Date() });
      setError(null);
      if (await onSave(next)) { discard(); setRefreshStats(false); }
    } catch (e) { setError(e instanceof Error ? e.message : "Không lưu được bản tổng kết."); }
  }
  const choose = (next: ReviewSelection) => { setError(null); setRefreshStats(false); onSelection(next); };

  return <div className="grid min-w-0 gap-3 sm:gap-4" data-period-review={key}>
    <section className={PANEL + " grid gap-3"}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0"><h2 className="text-lg font-bold text-slate-900">Tổng kết {keyLabel(key, year).toLowerCase()}</h2><p className="text-xs text-slate-500">{day(stats.period.start)} – {day(stats.period.end)} · {future ? "Chưa bắt đầu" : stats.timing === "current" ? "Đang diễn ra" : "Đã kết thúc"}</p></div>
        <button type="button" className={SECONDARY} onClick={onBack}><ArrowLeft size={16} />Tổng quan</button>
      </div>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:w-80" role="group" aria-label="Loại kỳ tổng kết">{CADENCES.map(([value, label]) => <button key={value} type="button" aria-pressed={cadence === value} className={`min-h-11 rounded-lg text-sm font-semibold ${cadence === value ? "bg-blue-600 text-white" : "text-slate-600"}`} onClick={() => choose({ cadence: value, index: value === "year" || !today.startsWith(year + "-") ? 1 : value === "month" ? Number(today.slice(5, 7)) : Math.ceil(Number(today.slice(5, 7)) / 3) })}>{label}</button>)}</div>
      {cadence !== "year" && <div className={`grid min-w-0 gap-1 ${cadence === "month" ? "grid-cols-4 min-[360px]:grid-cols-6 lg:grid-cols-12" : "grid-cols-4"}`} role="group" aria-label="Kỳ tổng kết">{periodsOf(year, cadence).map((period, i) => <button key={period.key} type="button" aria-pressed={index === i + 1} aria-label={period.label} className={`min-h-11 rounded-lg border text-sm font-semibold ${index === i + 1 ? "border-blue-500! bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`} onClick={() => choose({ cadence, index: i + 1 })}>{cadence === "month" ? `T${i + 1}` : `Q${i + 1}`}</button>)}</div>}
      <p className="text-xs text-slate-500">Công việc tính theo deadline và trạng thái hiện tại, không phải lịch sử ngày hoàn thành. Tài chính lấy từ bản ghi KPI đã lưu trong kỳ.{undated ? ` ${undated} việc chưa có hạn không thuộc kỳ nào.` : ""}</p>
    </section>

    <div className="grid min-w-0 grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6" data-review-summary="true">
      <Tile label="Tiến độ công việc" value={rate(rates.tasks)} hint={stats.tasks.total ? `${stats.tasks.total} việc trong kỳ` : undefined} tone="text-blue-700" />
      <Tile label="Hoàn thành" value={future || !stats.tasks.total ? "—" : String(stats.tasks.done)} tone="text-emerald-700" />
      <Tile label="Chưa hoàn thành" value={stats.tasks.total ? String(stats.tasks.open) : "—"} hint={stats.tasks.carried ? `${stats.tasks.carried} đã chuyển tiếp` : undefined} tone="text-amber-700" />
      <Tile label="Quá hạn" value={future || !stats.tasks.total ? "—" : String(stats.tasks.overdue)} tone="text-rose-700" />
      <Tile label="KPI đạt" value={stats.kpi.total ? `${stats.kpi.achieved}/${stats.kpi.total}` : "Chưa có dữ liệu"} hint={stats.kpi.total ? `${stats.kpi.total - stats.kpi.achieved} chưa đạt` : undefined} />
      <Tile label="Duy trì thói quen" value={rate(rates.habit)} hint={stats.habit.total ? `${stats.habit.achieved}/${stats.habit.total} kỳ đạt` : undefined} />
    </div>

    <section className={PANEL}>
      <h3 className="mb-2 text-base font-bold text-slate-900">Tiến độ công việc theo tháng</h3>
      <div className="grid min-w-0 grid-cols-12 items-end gap-0.5 sm:gap-1" data-review-chart="true">{months.map((month, i) => {
        const value = periodRates(month).tasks;
        const highlighted = month.period.start >= stats.period.start && month.period.end <= stats.period.end;
        return <button key={i} type="button" className={`grid min-w-0 gap-1 rounded-lg py-1 text-center ${highlighted ? "bg-blue-50" : ""}`} aria-label={`Tháng ${i + 1}: ${value === null ? "chưa có dữ liệu" : `${value}%`}`} title={`Tháng ${i + 1}: ${rate(value)}`} onClick={() => choose({ cadence: "month", index: i + 1 })}>
          <span className="text-[10px] tabular-nums text-slate-600">{value === null ? "—" : value}</span>
          <span className="mx-auto flex h-20 w-full max-w-8 items-end justify-center border-b border-slate-200">{value !== null && <span className="w-3/4 rounded-t bg-blue-500" style={{ height: `${Math.max(3, value)}%` }} />}</span>
          <span className="text-[10px] font-semibold text-slate-600">T{i + 1}</span>
        </button>;
      })}</div>
      {previous && previousRates && <dl className="mt-3 grid min-w-0 gap-1 text-xs sm:grid-cols-3" data-review-compare="true">
        {([["Công việc", "tasks"], ["KPI đạt", "kpi"], ["Thói quen", "habit"]] as const).map(([label, field]) => <div key={field} className="rounded-xl bg-slate-50 px-3 py-2"><dt className="text-slate-500">{label} so với {previous.period.label.toLowerCase()}{stats.timing === "current" ? " (kỳ này chưa kết thúc)" : ""}</dt><dd className="mt-0.5"><span className="mr-2 tabular-nums text-slate-700">{previousRates[field] ?? "—"} → {rates[field] ?? "—"}</span><TrendMark current={rates[field]} previous={previousRates[field]} /></dd></div>)}
      </dl>}
      {cadence !== "year" && index === 1 && <p className="mt-2 text-xs text-slate-500">Kỳ đầu năm chưa so sánh được với năm trước.</p>}
    </section>

    {cadence === "quarter" && <Breakdown title="So sánh ba tháng trong quý" rows={months.slice((index - 1) * 3, index * 3).map((month, i) => ({ label: `Tháng ${(index - 1) * 3 + i + 1}`, stats: month }))} />}
    {cadence === "year" && <Breakdown title="So sánh bốn quý" rows={all.quarter.map((quarter, i) => ({ label: `Quý ${i + 1}`, stats: quarter }))} />}

    <section className={PANEL} data-review-finance="true">
      <h3 className="mb-2 text-base font-bold text-slate-900">Kết quả tài chính đã ghi nhận</h3>
      {stats.sheets.some(s => s.record) ? <ul className="grid min-w-0 gap-1 lg:grid-cols-2">{stats.sheets.flatMap(({ sheet, record, previousRecord }) => {
        if (!record) return [];
        const change = cadence === "year" ? null : financialChange(record, previousRecord);
        return [<li key={sheet.id} className="min-w-0 break-words rounded-xl border border-slate-200 p-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-900">{sheet.name} · {record.label} · {SOURCE_META[record.source].label}</p>
          <p><strong className="text-sm tabular-nums text-slate-900">{formatVND(record.value)}</strong> / {record.direction === "atMost" ? "≤" : "≥"} {formatVND(record.target)} <span className={`ml-1 rounded px-1.5 py-0.5 font-semibold ${STATE[record.state][1]}`}>{STATE[record.state][0]}</span></p>
          <p>{record.kind === "closing" ? "Chốt kỳ, lũy kế đến" : "Ghi nhận tại thời điểm"} {day(record.asOf)}</p>
          {change && <p className="tabular-nums">So với kỳ trước: {change.value > 0 ? "tăng " : change.value < 0 ? "giảm " : "không đổi"}{change.value ? formatVND(Math.abs(change.value)) : ""}{change.targetChanged ? " (mục tiêu đã đổi)" : ""}</p>}
        </li>];
      })}</ul> : <p className="text-sm text-slate-500">Chưa có dữ liệu. Ghi nhận KPI trong từng sheet để kết quả xuất hiện ở đây.</p>}
    </section>

    <section className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="Kết quả theo mục tiêu" data-review-goals="true">
      {stats.sheets.map(({ sheet, tasks: counts, habit, kpi, record }) => <article key={sheet.id} className="grid min-w-0 content-start gap-2 rounded-2xl border border-slate-200 bg-white p-3" data-review-goal={sheet.id}>
        <div className="flex min-w-0 items-center justify-between gap-2"><h3 className="min-w-0 break-words text-sm font-bold text-slate-900">{sheet.name}</h3><button type="button" className="inline-flex min-h-11 shrink-0 items-center text-xs font-semibold text-blue-700" onClick={() => onOpenSheet(sheet.id)}>Mở sheet<ChevronRight size={14} /></button></div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          <dt className="text-slate-500">Công việc</dt><dd className="text-slate-800">{future ? (counts.total ? `${counts.total} việc theo kế hoạch` : "Chưa có dữ liệu") : counts.total ? `${counts.done}/${counts.total} · ${percentOf(counts.done, counts.total)}%` : "Chưa có dữ liệu"}</dd>
          <dt className="text-slate-500">KPI</dt><dd>{kpi ? <span className={`rounded px-1.5 py-0.5 font-semibold ${STATE[kpi][1]}`}>{STATE[kpi][0]}</span> : <span className="text-slate-800">{sheet.metricLabel ? "Chưa có dữ liệu" : "Chưa đặt"}</span>}</dd>
          <dt className="text-slate-500">Thói quen</dt><dd className="text-slate-800">{rate(percentOf(habit.achieved, habit.total))}</dd>
          {record && <><dt className="text-slate-500">Tài chính</dt><dd className="break-words tabular-nums text-slate-800">{formatVND(record.value)}</dd></>}
        </dl>
        <label className="grid gap-1 text-xs font-semibold text-slate-600">Đánh giá cá nhân<textarea className={AREA} rows={2} maxLength={REVIEW_TEXT_MAX} disabled={locked || saving} value={draft.sheetNotes[sheet.id] ?? ""} onChange={e => edit({ sheetNotes: { ...draft.sheetNotes, [sheet.id]: e.target.value } })} /></label>
      </article>)}
    </section>

    <section className={PANEL + " grid gap-2"}>
      <h3 className="text-base font-bold text-slate-900">Mục tiêu và công việc trong kỳ</h3>
      {achievedSheets.length > 0 && <p className="break-words text-xs text-emerald-700">KPI đạt hoặc đã xong hết việc: {achievedSheets.map(s => s.sheet.name).join(", ")}</p>}
      {improvements.length > 0 ? <ul className="grid gap-1" data-review-improve="true">{improvements.map(s => <li key={s.sheet.id} className="break-words text-xs text-amber-700"><strong>{s.sheet.name}</strong> cần cải thiện: {s.reasons.join(", ")}</li>)}</ul> : <p className="text-xs text-slate-500">{future ? "Kỳ chưa bắt đầu." : "Chưa có mục nào cần cải thiện theo dữ liệu đã có."}</p>}
      <TaskGroup title="Công việc hoàn thành" tasks={future ? [] : tasks.due.filter(t => t.status === "done")} plan={plan} />
      <TaskGroup title="Công việc chưa hoàn thành" tasks={tasks.due.filter(t => t.status !== "done")} plan={plan} />
    </section>

    <CarryForward key={key} plan={plan} year={year} today={today} selection={selection} saving={saving} onSave={onSave} />

    <section className={PANEL + " grid gap-3"} data-reflection="true">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-900">Nhật ký tổng kết</h3>
        <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${locked ? "bg-emerald-50 text-emerald-700" : saved ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`} data-review-status>{locked ? "Đã tổng kết" : saved ? "Bản nháp" : "Chưa lưu"}</span>
      </div>
      {saved && <p className="text-xs text-slate-500">Cập nhật {time(saved.updatedAt)}{saved.completedAt ? ` · hoàn tất ${time(saved.completedAt)}` : ""}{local ? " · có thay đổi chưa lưu" : ""}</p>}
      {stale && <div role="alert" className="flex flex-wrap items-center gap-2 text-xs font-medium text-rose-700">Bản đã lưu vừa thay đổi ở nơi khác.<button type="button" className={SECONDARY} onClick={discard}>Bỏ thay đổi và xem bản đã lưu</button></div>}
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        {(Object.keys(PROMPTS) as ReviewTextField[]).map(field => <label key={field} className="grid min-w-0 gap-1 text-sm font-semibold text-slate-700">{field === "priorities" && cadence === "year" ? "Định hướng năm tiếp theo" : PROMPTS[field]}
          <textarea className={AREA} rows={3} maxLength={REVIEW_TEXT_MAX} disabled={locked || saving} value={draft[field]} onChange={e => edit({ [field]: e.target.value })} /></label>)}
      </div>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Mức độ hài lòng"><span className="mr-1 text-sm font-semibold text-slate-700">Hài lòng</span>{[1, 2, 3, 4, 5].map(score => <button key={score} type="button" disabled={locked || saving} aria-pressed={draft.rating === score} aria-label={`${score} trên 5 điểm`} className={`size-11 rounded-xl text-sm font-bold ${draft.rating === score ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`} onClick={() => edit({ rating: draft.rating === score ? null : score })}>{score}</button>)}</div>
      {saved && <SavedFigures stats={saved.stats} scope={scope} />}
      {error && <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
      {locked ? <button type="button" className={SECONDARY + " justify-self-start"} disabled={saving} onClick={() => { void onSave(reopenReview(plan, key, new Date())); }}>Mở lại để chỉnh sửa</button> : <>
        {saved && <label className="flex min-h-11 items-center gap-2 text-xs text-slate-700"><input type="checkbox" className="size-5" checked={refreshStats} onChange={e => setRefreshStats(e.target.checked)} />Cập nhật số liệu đã lưu theo hiện tại</label>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={SECONDARY} disabled={saving || !scope} onClick={() => { void store("draft"); }}>Lưu bản nháp</button>
          <button type="button" className={PRIMARY} disabled={saving || !scope || future} onClick={() => { void store("done"); }}>Đánh dấu đã tổng kết</button>
        </div>
        <p className="text-xs text-slate-500">{future ? "Chỉ đánh dấu hoàn tất khi kỳ đã bắt đầu." : "Đánh dấu đã tổng kết sẽ lưu số liệu tại thời điểm này."}</p>
      </>}
    </section>

    {(plan.reviews?.length ?? 0) > 0 && <section className={PANEL} data-review-history="true">
      <h3 className="mb-2 text-base font-bold text-slate-900">Lịch sử tổng kết</h3>
      <ul className="grid gap-1 lg:grid-cols-2">{[...plan.reviews!].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(review => <li key={review.key}>
        <button type="button" className={SECONDARY + " w-full justify-between! text-left"} onClick={() => { const [c, i] = review.key.split("-"); choose({ cadence: c as Cadence, index: Number(i) }); }}>
          <span>{keyLabel(review.key, year)} · {review.status === "done" ? "Đã tổng kết" : "Bản nháp"}{review.rating ? ` · ${review.rating}/5` : ""}</span><span className="text-xs font-normal text-slate-500">{time(review.updatedAt)}</span>
        </button>
      </li>)}</ul>
    </section>}
  </div>;
}
