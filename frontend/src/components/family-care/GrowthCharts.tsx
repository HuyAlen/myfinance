"use client";

import { useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import { dateOf, stampOf } from "@/src/lib/family-care/careLog";
import { formatNumber, growthSeries, METRICS, RANGES, type HealthEntry, type Metric } from "@/src/lib/family-care/healthLog";
import { chip, CHILD_HEX, PANEL } from "./shared";

const dayOf = (t: number) => dateOf(stampOf(new Date(t)));

function MetricChart({ entries, kids, metric, label, unit, months, today }: {
  entries: HealthEntry[]; kids: Child[]; metric: Metric; label: string; unit: string; months: number; today: string;
}) {
  const rows = growthSeries(entries, kids.map(c => c.id), metric, months, today);
  const title = `${label} (${unit})${kids.length === 1 ? " · " + kids[0].nickname : ""}`;
  return <section className={PANEL + " grid grid-cols-1 content-start gap-2"} data-growth-chart={metric}>
    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
    {!rows.length ? <p className="py-6 text-center text-sm text-slate-500">Chưa ghi nhận trong khoảng này.</p> : <>
      <div className="h-60 min-w-0 text-slate-500">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={rows} accessibilityLayer margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
            {/* A time axis, so the spacing between measurements is real. */}
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={t => shortDate(dayOf(t))} tick={{ fontSize: 11, fill: "currentColor" }} tickLine={false} axisLine={false} minTickGap={28} />
            <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "currentColor" }} tickLine={false} axisLine={false} width={52} />
            <Tooltip labelFormatter={t => "Đo ngày " + fullDate(dayOf(Number(t)))} formatter={value => `${formatNumber(Number(value))} ${unit}`} contentStyle={{ borderRadius: 12, fontSize: 12, color: "#0f172a" }} />
            {kids.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {kids.map(child => <Line key={child.id} dataKey={child.id} name={child.nickname} stroke={CHILD_HEX[child.color]} strokeWidth={2} dot={{ r: 4, fill: CHILD_HEX[child.color] }} connectNulls isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>}
  </section>;
}

export default function GrowthCharts({ entries, kids, today }: { entries: HealthEntry[]; kids: Child[]; today: string }) {
  const [months, setMonths] = useState<number>(12);
  const [together, setTogether] = useState(true);
  const groups = together || kids.length < 2 ? [kids] : kids.map(child => [child]);
  return <div className="grid min-w-0 grid-cols-1 gap-2">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Khoảng thời gian">
        {RANGES.map(([value, label]) => <button key={value} type="button" className={chip(months === value)} aria-pressed={months === value} onClick={() => setMonths(value)}>{label}</button>)}
      </div>
      {kids.length > 1 && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700">
        <input type="checkbox" className="size-5" checked={together} onChange={e => setTogether(e.target.checked)} />Hiển thị các bé trên cùng biểu đồ
      </label>}
    </div>
    <div className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr))]">
      {METRICS.flatMap(([metric, label, unit]) => groups.map(group =>
        <MetricChart key={metric + group.map(c => c.id).join()} entries={entries} kids={group} metric={metric} label={label} unit={unit} months={months} today={today} />))}
    </div>
    <p className="text-xs text-slate-500">Biểu đồ chỉ thể hiện số đo đã nhập, không đối chiếu chuẩn tăng trưởng và không đánh giá sức khỏe.</p>
  </div>;
}
