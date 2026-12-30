"use client";

import { ChevronRight, Link2, Pencil, RefreshCw } from "lucide-react";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import { WalletBrandLogo } from "@/src/components/wallets/WalletBrandLogo";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { FINANCIAL_SOURCES, type FinancialSource, type KpiSnapshot, type MetricDirection, type MetricLink, type PlannerSheet } from "@/src/lib/annual-planner/annualPlanner";
import { latestSnapshot, monthlySummary } from "@/src/lib/annual-planner/annualSnapshot";
import { evaluateFinancialKpi, SOURCE_META, sourceOptions, type FinancialResult, type FinancialState } from "@/src/lib/annual-planner/annualFinance";
import type { AnnualFinance } from "@/src/lib/annual-planner/useAnnualFinance";

export const STATES: Record<FinancialState, { label: string; badge: string; bar: string }> = {
  achieved: { label: "Đã đạt", badge: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
  "not-achieved": { label: "Chưa đạt", badge: "bg-amber-50 text-amber-700", bar: "bg-blue-500" },
  exceeded: { label: "Vượt giới hạn", badge: "bg-rose-50 text-rose-700", bar: "bg-rose-500" },
  "no-data": { label: "Chưa có dữ liệu", badge: "bg-slate-100 text-slate-600", bar: "bg-slate-500" },
  loading: { label: "Đang đồng bộ…", badge: "bg-blue-50 text-blue-700", bar: "bg-slate-500" },
  error: { label: "Lỗi đồng bộ", badge: "bg-rose-50 text-rose-700", bar: "bg-slate-500" },
};
export const stateLabel = (link: MetricLink, state: FinancialState) =>
  state === "achieved" && link.source === "expense" ? "Trong giới hạn" : STATES[state].label;

export function evaluateSheet(sheet: PlannerSheet, finance: AnnualFinance, year: number, today: string): FinancialResult | null {
  return sheet.metricLink ? evaluateFinancialKpi(sheet.metricLink, { year, today, scope: finance.scope, data: finance.data, errors: finance.errors }) : null;
}

export function sourceName(link: MetricLink, finance: AnnualFinance) {
  const meta = SOURCE_META[link.source];
  if (!link.refId) return meta.allLabel ?? meta.label;
  if (link.scope !== finance.scope) return meta.label;
  return sourceOptions(link.source, finance.data)?.find(o => o.id === link.refId)?.name ?? meta.label;
}

function SourceLine({ link, finance }: { link: MetricLink; finance: AnnualFinance }) {
  const wallet = link.source === "wallet" && link.scope === finance.scope ? finance.data.wallets?.find(w => w.id === link.refId) : undefined;
  return <p className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
    {wallet ? <WalletBrandLogo wallet={wallet} size="inline" /> : <Link2 size={13} className="shrink-0" aria-hidden="true" />}
    <span className="min-w-0 break-words">{SOURCE_META[link.source].label} · {sourceName(link, finance)}</span>
  </p>;
}

function Values({ link, result, emphasis = false }: { link: MetricLink; result: FinancialResult; emphasis?: boolean }) {
  const state = STATES[result.state];
  return <>
    <div className="grid min-w-0 grid-cols-1 gap-x-2 gap-y-1 min-[360px]:grid-cols-2">
      <span className="min-w-0"><span className="block text-xs text-slate-500">Hiện tại</span><strong className={`block break-words tabular-nums text-slate-900 ${emphasis ? "text-xl" : "text-base"}`} data-financial-current>{result.current === null ? "—" : formatVND(result.current)}</strong></span>
      <span className="min-w-0"><span className="block text-xs text-slate-500">Đích ({link.direction === "atMost" ? "≤" : "≥"})</span><span className={`block break-words font-semibold tabular-nums text-slate-700 ${emphasis ? "text-lg" : "text-base"}`}>{formatVND(link.target)}</span></span>
    </div>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
      <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${state.badge}`}>{stateLabel(link, result.state)}</span>
      {result.percent !== null && <strong className="text-xs tabular-nums text-slate-700">{result.percent}%</strong>}
    </div>
    {result.percent !== null && <div role="progressbar" aria-label="Tiến độ mục tiêu tài chính" aria-valuemin={0} aria-valuemax={100} aria-valuenow={result.percent} className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${state.bar}`} style={{ width: `${result.percent}%` }} />
    </div>}
    {result.gap && <p className="break-words text-xs text-slate-600">{result.gap.label}: <strong className="tabular-nums">{formatVND(result.gap.amount)}</strong></p>}
    {result.message && <p className="break-words text-xs text-slate-500">{result.message}</p>}
    {result.reference !== undefined && <p className="break-words text-xs text-slate-500">Số hiện có (tham khảo): <span className="tabular-nums">{formatVND(result.reference)}</span></p>}
  </>;
}

function SyncStatus({ finance }: { finance: AnnualFinance }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-slate-500">
    <span>{finance.updatedAt ? `Cập nhật ${finance.updatedAt.toLocaleString("vi-VN")}` : "Đang đồng bộ…"}</span>
    <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-semibold text-blue-700 hover:bg-blue-50" onClick={finance.refresh}><RefreshCw size={13} aria-hidden="true" />Làm mới</button>
  </div>;
}

/** Shown when live data cannot be evaluated but the KPI was recorded before. */
function LastRecorded({ record, result }: { record: KpiSnapshot | undefined; result: FinancialResult }) {
  if (!record || result.state !== "no-data") return null;
  return <p className="break-words rounded-lg bg-slate-50 px-2 py-1.5 text-xs text-slate-600" data-financial-last-record>
    {record.kind === "closing" ? "Chốt kỳ" : "Ghi nhận"} gần nhất {record.asOf.split("-").reverse().join("/")}: <strong className="tabular-nums">{formatVND(record.value)}</strong> · {stateLabel(record, record.state)}
  </p>;
}

/** Sheet view of one linked KPI. */
export function FinancialKpiCard({ sheet, records, finance, year, today, saving, onEdit, onHistory }: {
  sheet: PlannerSheet & { metricLink: MetricLink }; records: KpiSnapshot[]; finance: AnnualFinance; year: number; today: string; saving: boolean; onEdit: () => void; onHistory?: () => void;
}) {
  const result = evaluateSheet(sheet, finance, year, today)!;
  return <article className="grid min-w-0 content-start gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-financial-kpi={result.state} data-sheet-kpi="financial">
    <div className="flex min-w-0 items-start justify-between gap-2">
      <div className="min-w-0"><p className="text-xs font-semibold text-slate-500">KPI tài chính năm {year}</p><h3 className="break-words text-sm font-bold text-slate-900">{sheet.metricLabel}</h3><SourceLine link={sheet.metricLink} finance={finance} /></div>
      <button type="button" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40" onClick={onEdit} disabled={saving} aria-label={`Cấu hình liên kết ${sheet.name}`} title="Cấu hình liên kết"><Pencil size={17} /></button>
    </div>
    <Values link={sheet.metricLink} result={result} emphasis />
    <LastRecorded record={latestSnapshot(records, sheet.id, sheet.metricLink)} result={result} />
    <SyncStatus finance={finance} />
    {onHistory && <button type="button" className="inline-flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-lg px-2 text-left text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500" onClick={onHistory}>Lịch sử KPI<ChevronRight size={15} className="shrink-0" aria-hidden="true" /></button>}
  </article>;
}

/** Overview section. Each KPI keeps its own amounts; they are never added up. */
export function FinancialGoalsPanel({ sheets, records, finance, year, today, onOpen }: {
  sheets: PlannerSheet[]; records: KpiSnapshot[]; finance: AnnualFinance; year: number; today: string; onOpen: (sheetId: string) => void;
}) {
  const linked = sheets.flatMap(sheet => sheet.metricLink ? [{ sheet, link: sheet.metricLink, result: evaluateSheet(sheet, finance, year, today)! }] : []);
  const achieved = linked.filter(item => item.result.state === "achieved").length;
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5" data-financial-goals="true">
    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0"><h2 className="text-base font-bold text-slate-900">Mục tiêu tài chính năm</h2><p className="mt-0.5 text-xs text-slate-500" data-financial-summary>{linked.length} KPI đã liên kết · {achieved} mục tiêu đạt</p></div>
      {linked.length > 0 && <SyncStatus finance={finance} />}
    </div>
    {linked.length ? <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {linked.map(({ sheet, link, result }) => <button key={sheet.id} type="button" onClick={() => onOpen(sheet.id)} className="grid min-w-0 content-start gap-2 rounded-xl border border-slate-200 bg-white p-3 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500" data-financial-card={result.state}>
        <span className="flex min-w-0 items-start gap-1"><span className="min-w-0 flex-1"><span className="block break-words text-xs font-semibold text-slate-500">{sheet.name}</span><span className="block break-words text-sm font-bold text-slate-900">{sheet.metricLabel}</span></span><ChevronRight size={15} className="shrink-0 text-slate-400" aria-hidden="true" /></span>
        <SourceLine link={link} finance={finance} />
        <Values link={link} result={result} />
        <LastRecorded record={latestSnapshot(records, sheet.id, link)} result={result} />
      </button>)}
    </div> : <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">Chưa liên kết KPI nào. Mở một sheet và chọn &quot;Liên kết dữ liệu tài chính&quot;.</p>}
    {records.length > 0 && <div className="mt-3" data-financial-monthly="true">
      <h3 className="mb-1.5 text-xs font-semibold text-slate-600">KPI đã ghi nhận theo tháng · đạt/ghi nhận</h3>
      <ol className="grid min-w-0 grid-cols-4 gap-1 min-[360px]:grid-cols-6 lg:grid-cols-12">
        {monthlySummary(records, year).map(month => <li key={month.month} className="grid min-w-0 gap-0.5 rounded-lg border border-slate-200 px-1 py-1.5 text-center" aria-label={month.recorded ? `Tháng ${month.month}: ${month.achieved} đạt trên ${month.recorded} KPI đã ghi nhận` : `Tháng ${month.month}: chưa ghi nhận`}>
          <span className="text-xs font-semibold text-slate-600">T{month.month}</span>
          <span className="text-xs font-bold tabular-nums text-slate-900">{month.recorded ? `${month.achieved}/${month.recorded}` : "—"}</span>
          <span className="mx-auto h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-500" style={{ width: `${month.recorded ? month.achieved / month.recorded * 100 : 0}%` }} /></span>
        </li>)}
      </ol>
    </div>}
  </section>;
}

/** Draft of the link while the form is open; the target stays a digit string. */
export type LinkDraft = { source: FinancialSource; refId: string; target: string; direction: MetricDirection };
export const toLinkDraft = (link?: MetricLink): LinkDraft => link
  ? { source: link.source, refId: link.refId, target: String(Math.round(link.target)), direction: link.direction }
  : { source: "wallet", refId: "", target: "", direction: "atLeast" };
export function toMetricLink(draft: LinkDraft, scope: string | null): MetricLink | null {
  const target = Number(draft.target);
  if (!scope || draft.target === "" || !Number.isSafeInteger(target) || (draft.direction === "atLeast" && target <= 0) || (draft.source === "goal" && !draft.refId)) return null;
  return { source: draft.source, refId: draft.refId, target, direction: draft.direction, currency: "VND", scope };
}

export function FinancialLinkFields({ draft, finance, fieldClass, onChange }: {
  draft: LinkDraft; finance: AnnualFinance; fieldClass: string; onChange: (draft: LinkDraft) => void;
}) {
  const meta = SOURCE_META[draft.source];
  const options = sourceOptions(draft.source, finance.data);
  const failed = meta.domains.some(domain => finance.errors[domain]);
  const missing = Boolean(draft.refId && options && !options.some(o => o.id === draft.refId));
  const label = "grid min-w-0 gap-1.5 text-sm font-semibold text-slate-700";
  return <>
    <label className={label}>Nguồn dữ liệu<select className={fieldClass} value={draft.source} onChange={e => {
      const source = e.target.value as FinancialSource;
      onChange({ ...draft, source, refId: "", direction: SOURCE_META[source].direction });
    }}>{FINANCIAL_SOURCES.map(source => <option key={source} value={source}>{SOURCE_META[source].label}</option>)}</select></label>
    <label className={label}>{meta.refLabel}<select className={fieldClass} value={draft.refId} required={!meta.allLabel} disabled={!options} onChange={e => {
      const refId = e.target.value;
      const goal = draft.source === "goal" ? finance.data.goals?.find(g => g.id === refId) : undefined;
      onChange({ ...draft, refId, target: goal && !draft.target ? String(Math.round(goal.targetAmount)) : draft.target });
    }}>
      <option value="">{options ? meta.allLabel ?? "Chọn mục tiêu" : "Đang tải…"}</option>
      {missing && <option value={draft.refId}>Nguồn không còn khả dụng</option>}
      {options?.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select></label>
    {failed && <p role="alert" className="text-xs font-medium text-rose-700">Không tải được danh sách nguồn dữ liệu. Vui lòng thử lại.</p>}
    <div className="min-w-0"><CurrencyInput label="Giá trị mục tiêu (VND)" value={draft.target} onChange={target => onChange({ ...draft, target })} required /></div>
    <label className={label}>Điều kiện đạt<select className={fieldClass} value={draft.direction} onChange={e => onChange({ ...draft, direction: e.target.value as MetricDirection })}>
      <option value="atLeast">Đạt hoặc vượt đích (≥)</option><option value="atMost">Không vượt giới hạn (≤)</option>
    </select></label>
    <p className="text-xs text-slate-500">{meta.kind === "flow" ? "Tổng giao dịch từ 01/01 đến 31/12 của năm kế hoạch, không tính chuyển tiền nội bộ." : "Số dư/giá trị tại thời điểm hiện tại; chỉ đánh giá trong năm kế hoạch đang diễn ra."} Chỉ đọc dữ liệu, không thay đổi sổ tài chính.</p>
  </>;
}
