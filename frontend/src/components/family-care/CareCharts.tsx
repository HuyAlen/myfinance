"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { shortDate, type Child, type ChildColor } from "@/src/lib/family-care/familyCare";
import { daysEnding, daySummary, formatDuration, type CareEntry } from "@/src/lib/family-care/careLog";
import { chip, PANEL } from "./shared";

const HEX: Record<ChildColor, string> = { mint: "#10b981", pink: "#ec4899", blue: "#3b82f6", violet: "#8b5cf6", amber: "#f59e0b", slate: "#64748b" };
/** Lighter step of the same hue for day sleep, so the legend can tell it from night. */
const LIGHT: Record<ChildColor, string> = { mint: "#6ee7b7", pink: "#f9a8d4", blue: "#93c5fd", violet: "#c4b5fd", amber: "#fcd34d", slate: "#cbd5e1" };
type Series = { key: string; name: string; color: string; stack: string };

function ChartPanel({ title, rows, series, format, empty, note }: {
  title: string; rows: Record<string, string | number | null>[]; series: Series[]; format: (value: number) => string; empty: boolean; note?: string;
}) {
  return <section className={PANEL + " grid content-start gap-2"} data-care-chart={title}>
    <h2 className="text-sm font-bold text-slate-900">{title}</h2>
    {note && <p className="text-xs text-slate-500">{note}</p>}
    {empty ? <p className="py-6 text-center text-sm text-slate-500">Chưa ghi nhận trong khoảng này.</p> : <>
      <div className="h-56 min-w-0 text-slate-500">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={rows} accessibilityLayer margin={{ top: 4, right: 4, bottom: 0, left: -12 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
            <XAxis dataKey="day" tick={{ fontSize: 11, fill: "currentColor" }} tickLine={false} axisLine={false} minTickGap={8} />
            <YAxis tick={{ fontSize: 11, fill: "currentColor" }} tickLine={false} axisLine={false} width={48} />
            <Tooltip cursor={{ fillOpacity: 0.08 }} formatter={value => format(Number(value))} contentStyle={{ borderRadius: 12, fontSize: 12, color: "#0f172a" }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {series.map(s => <Bar key={s.key} dataKey={s.key} name={s.name} stackId={s.stack} fill={s.color} maxBarSize={24} radius={[3, 3, 0, 0]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs text-slate-600">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Xem bảng số liệu</summary>
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-left"><thead><tr><th className="p-1">Ngày</th>{series.map(s => <th key={s.key} className="p-1">{s.name}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={String(row.day)} className="border-t border-slate-200"><td className="p-1 tabular-nums">{row.day}</td>
              {series.map(s => <td key={s.key} className="p-1 tabular-nums">{row[s.key] === null ? "Chưa ghi nhận" : format(Number(row[s.key]))}</td>)}</tr>)}</tbody></table>
        </div>
      </details>
    </>}
  </section>;
}

const hours = (value: number) => formatDuration(Math.round(value * 60));
const round = (minutes: number | null) => minutes === null ? null : Math.round(minutes / 6) / 10;

export default function CareCharts({ entries, kids, date, now }: { entries: CareEntry[]; kids: Child[]; date: string; now: number }) {
  const [range, setRange] = useState<7 | 30>(7);
  const days = daysEnding(date, range).map(day => ({ day, byChild: kids.map(child => ({ child, s: daySummary(entries, child.id, day, now) })) }));
  const milk = days.map(d => ({ day: shortDate(d.day), ...Object.fromEntries(d.byChild.map(({ child, s }) => [child.id, s.milkMl])) }));
  const sleep = days.map(d => ({ day: shortDate(d.day), ...Object.fromEntries(d.byChild.flatMap(({ child, s }) => [[child.id + ":d", round(s.daySleep)], [child.id + ":n", round(s.nightSleep)]])) }));
  return <div className="grid min-w-0 gap-2">
    <div className="flex gap-2" role="group" aria-label="Khoảng lịch sử">
      {([7, 30] as const).map(value => <button key={value} type="button" className={chip(range === value)} aria-pressed={range === value} onClick={() => setRange(value)}>{value} ngày</button>)}
    </div>
    <div className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,26rem),1fr))]">
      <ChartPanel title="Lượng sữa đã uống (ml)" rows={milk} empty={!days.some(d => d.byChild.some(({ s }) => s.milkMl !== null))}
        series={kids.map(c => ({ key: c.id, name: c.nickname, color: HEX[c.color], stack: c.id }))} format={v => `${v} ml`} />
      <ChartPanel title="Thời gian ngủ đã ghi nhận (giờ)" note="Phần đậm là ngủ đêm, phần nhạt là ngủ ngày." rows={sleep} empty={!days.some(d => d.byChild.some(({ s }) => s.sleepMinutes !== null))}
        series={kids.flatMap(c => [{ key: c.id + ":n", name: `${c.nickname} · đêm`, color: HEX[c.color], stack: c.id }, { key: c.id + ":d", name: `${c.nickname} · ngày`, color: LIGHT[c.color], stack: c.id }])} format={hours} />
    </div>
  </div>;
}
