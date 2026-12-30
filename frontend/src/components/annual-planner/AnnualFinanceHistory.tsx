"use client";

import { useState } from "react";
import { Camera, Lock } from "lucide-react";
import { formatVND } from "@/src/services/finance/financeCalculations";
import type { KpiSnapshot, PlannerSheet } from "@/src/lib/annual-planner/annualPlanner";
import { SOURCE_META } from "@/src/lib/annual-planner/annualFinance";
import { periodRows, type Cadence } from "@/src/lib/annual-planner/annualSnapshot";
import type { AnnualFinance } from "@/src/lib/annual-planner/useAnnualFinance";
import { evaluateSheet, stateLabel } from "./AnnualFinance";

const CADENCES: readonly [Cadence, string][] = [["month", "Tháng"], ["quarter", "Quý"], ["year", "Năm"]];
const day = (date: string) => date.split("-").reverse().join("/");

export default function FinancialHistory({ sheet, records, hidden, finance, year, today, saving, onRecord }: {
  sheet: PlannerSheet; records: KpiSnapshot[]; hidden: number; finance: AnnualFinance; year: number; today: string; saving: boolean;
  onRecord: (closingDate?: string) => void;
}) {
  const [cadence, setCadence] = useState<Cadence>("month");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = periodRows(records, year, cadence);
  const detail = rows.find(row => row.key === selected && row.record) ?? [...rows].reverse().find(row => row.record);
  const link = sheet.metricLink;
  const state = evaluateSheet(sheet, finance, year, today)?.state;
  const current = today.slice(0, 4) === String(year);
  const ready = state === "achieved" || state === "not-achieved" || state === "exceeded";
  const flow = link ? SOURCE_META[link.source].kind === "flow" : false;
  const closable = (end: string) => flow && end < today && !records.some(r => r.kind === "closing" && r.asOf === end && r.source === link?.source && r.refId === link?.refId && r.target === link?.target && r.direction === link?.direction);

  return <section className="grid min-w-0 gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5" data-financial-history="true">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0"><h2 className="text-base font-bold text-slate-900">Lịch sử KPI</h2><p className="text-xs text-slate-500">{records.length} bản ghi · mỗi ngày một bản ghi cho một cấu hình, không ghi đè</p></div>
      {link && current && <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50" disabled={saving || !ready} onClick={() => onRecord()}><Camera size={16} aria-hidden="true" />Ghi nhận hôm nay</button>}
    </div>
    {link && !current && <p className="text-xs text-slate-500">{flow ? "Năm này không ghi nhận số hiện tại; chỉ chốt được kỳ đã kết thúc." : "Số dư chỉ ghi nhận được trong năm kế hoạch đang diễn ra; không lấy số hiện tại cho kỳ khác."}</p>}
    <div className="flex gap-1" role="group" aria-label="Kỳ lịch sử">{CADENCES.map(([value, label]) => <button key={value} type="button" aria-pressed={cadence === value} className={`min-h-11 rounded-xl px-4 text-xs font-semibold ${cadence === value ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`} onClick={() => { setCadence(value); setSelected(null); }}>{label}</button>)}</div>
    <div>
      <p className="mb-1 text-xs text-slate-500">Tiến độ tại lần ghi nhận (%)</p>
      <div className={`grid min-w-0 items-end gap-0.5 sm:gap-1 ${cadence === "month" ? "grid-cols-12" : cadence === "quarter" ? "grid-cols-4" : "grid-cols-1"}`} data-financial-chart>
        {rows.map((row, i) => <button key={row.key} type="button" disabled={!row.record} aria-pressed={detail?.key === row.key} onClick={() => setSelected(row.key)}
          title={row.record ? `${row.label}: ${row.record.percent ?? 0}% · ${formatVND(row.record.value)}` : `${row.label}: chưa ghi nhận`}
          aria-label={row.record ? `${row.label}: ${row.record.percent ?? 0}%, ${stateLabel(row.record, row.record.state)}` : `${row.label}: chưa ghi nhận`}
          className={`grid min-w-0 gap-1 rounded-lg py-1 text-center ${detail?.key === row.key ? "bg-blue-50" : ""}`}>
          <span className="mx-auto flex h-20 w-full max-w-8 items-end justify-center border-b border-slate-200">{row.record && <span className={`w-3/4 rounded-t ${row.record.state === "exceeded" ? "bg-rose-500" : "bg-blue-500"}`} style={{ height: `${Math.max(3, row.record.percent ?? 0)}%` }} />}</span>
          <span className="text-[10px] font-semibold text-slate-600">{cadence === "month" ? `T${i + 1}` : cadence === "quarter" ? `Q${i + 1}` : year}</span>
        </button>)}
      </div>
    </div>
    {detail?.record && <div className="grid min-w-0 gap-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-600" data-financial-detail>
      <p className="text-sm font-bold text-slate-900">{detail.label} · {detail.record.kind === "closing" ? "Chốt kỳ" : "Ghi nhận tại thời điểm"}</p>
      <p>Số liệu đến ngày {day(detail.record.asOf)}{detail.record.kind === "closing" ? " (lũy kế từ 01/01)" : ""} · ghi lúc {new Date(detail.record.recordedAt).toLocaleString("vi-VN")}</p>
      <p className="break-words">{detail.record.label !== SOURCE_META[detail.record.source].label && `${detail.record.label} · `}{SOURCE_META[detail.record.source].label}{detail.record.refName ? ` · ${detail.record.refName}` : ""} · {detail.record.currency}</p>
    </div>}
    <ul className="grid min-w-0 gap-x-4 gap-y-1 lg:grid-cols-2 2xl:grid-cols-3">
      {rows.map(row => <li key={row.key} className="grid min-w-0 grid-cols-[72px_minmax(0,1fr)] items-center gap-2 border-b border-slate-100 py-1.5 text-xs" data-financial-period={row.record ? row.record.kind : "empty"}>
        <span className="font-semibold text-slate-700">{row.label}</span>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          {row.record ? <span className="min-w-0 break-words text-slate-600">
            <strong className="tabular-nums text-slate-900">{formatVND(row.record.value)}</strong> / {row.record.direction === "atMost" ? "≤" : "≥"} {formatVND(row.record.target)} · {stateLabel(row.record, row.record.state)} · {row.record.kind === "closing" ? "Chốt" : "Ghi"} {day(row.record.asOf)}
            {row.change !== null && <span className="block tabular-nums">So với kỳ trước: {row.change > 0 ? "+" : ""}{formatVND(row.change)}</span>}
          </span> : <span className="text-slate-500">Chưa ghi nhận</span>}
          {closable(row.end) && <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50" disabled={saving} onClick={() => onRecord(row.end)} aria-label={`Chốt ${row.label}`}><Lock size={13} aria-hidden="true" />Chốt kỳ</button>}
        </div>
      </li>)}
    </ul>
    {hidden > 0 && <p className="text-xs text-slate-500">{hidden} bản ghi thuộc không gian tài chính khác được ẩn.</p>}
  </section>;
}
