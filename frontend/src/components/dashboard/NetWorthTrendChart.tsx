"use client";

import { useId, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { getNetWorthRecordedRange, type NetWorthTrendPoint } from "@/src/lib/dashboard/netWorthHistory";
import { usePrefersReducedMotion } from "@/src/lib/ui/usePrefersReducedMotion";

export type { NetWorthTrendPoint } from "@/src/lib/dashboard/netWorthHistory";

type NetWorthDisplayPoint = NetWorthTrendPoint & {
  deltaFromPrevious: number | null;
};

type NetWorthTooltipProps = {
  active?: boolean;
  payload?: Array<{
    payload?: NetWorthDisplayPoint;
  }>;
};

function NetWorthTrendTooltip({ active, payload }: NetWorthTooltipProps) {
  const point = payload?.[0]?.payload;

  if (!active || !point?.hasData || point.value === null) return null;

  return (
    <div className="max-w-[180px] min-w-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2.5 shadow-[var(--finance-shadow-card)]">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--finance-text-secondary)]">
          Bản ghi {point.label}
        </span>
        <span className="size-1.5 rounded-full bg-[var(--finance-primary)]" />
      </div>
      <p className="mt-1 break-words text-sm font-black tabular-nums text-[var(--finance-text)]">
        {formatVND(point.value)}
      </p>
      {point.deltaFromPrevious !== null ? (
        <p className="mt-1.5 text-[10px] font-semibold text-[var(--finance-text-secondary)]">
          So với bản ghi trước{" "}
          <span
            className={
              point.deltaFromPrevious > 0
                ? "font-black text-emerald-600"
                : point.deltaFromPrevious < 0
                  ? "font-black text-rose-600"
                  : "font-black text-[var(--finance-text-secondary)]"
            }
          >
            {point.deltaFromPrevious > 0 ? "+" : ""}
            {formatVND(point.deltaFromPrevious)}
          </span>
        </p>
      ) : (
        <p className="mt-1.5 text-[10px] font-semibold text-[var(--finance-text-secondary)]">
          Bản ghi đầu tiên trong chuỗi
        </p>
      )}
    </div>
  );
}

function getDynamicYAxisDomain(points: NetWorthDisplayPoint[]): [number, number] {
  const values = points
    .filter((point) => point.hasData && point.value !== null)
    .map((point) => Number(point.value));

  if (values.length === 0) return [0, 1];

  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const magnitude = Math.max(Math.abs(minValue), Math.abs(maxValue), 1);
  const visibleSpan = Math.max(maxValue - minValue, magnitude * 0.08, 100_000);
  const padding = visibleSpan * 0.24;
  const rawMin = minValue - padding;
  const rawMax = maxValue + padding;
  const roundingStep = Math.max(
    10_000,
    10 ** Math.floor(Math.log10(visibleSpan)) / 2,
  );

  let domainMin = Math.floor(rawMin / roundingStep) * roundingStep;
  let domainMax = Math.ceil(rawMax / roundingStep) * roundingStep;

  if (minValue >= 0 && domainMin < 0) domainMin = 0;
  if (maxValue <= 0 && domainMax > 0) domainMax = 0;

  if (domainMin === domainMax) {
    domainMin -= roundingStep;
    domainMax += roundingStep;
  }

  return [domainMin, domainMax];
}

const axisNumberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

function formatNetWorthAxisValue(value: number) {
  if (Math.abs(value) >= 1_000_000) return axisNumberFormat.format(value / 1_000_000) + "M";
  if (Math.abs(value) >= 1_000) return axisNumberFormat.format(value / 1_000) + "K";
  return axisNumberFormat.format(value);
}

export default function NetWorthTrendChart({
  trend,
}: {
  trend: NetWorthTrendPoint[];
}) {
  const display = useMemo(() => {
    let previousSnapshotValue: number | null = null;
    const trendWithDeltas: NetWorthDisplayPoint[] = [];
    for (const point of trend) {
      const hasSnapshot = point.hasData && point.value !== null;
      const deltaFromPrevious =
        hasSnapshot && previousSnapshotValue !== null
          ? Number(point.value) - previousSnapshotValue
          : null;

      if (hasSnapshot) previousSnapshotValue = Number(point.value);

      trendWithDeltas.push({ ...point, deltaFromPrevious });
    }

    const snapshotPoints = trendWithDeltas.filter(
      (point) => point.hasData && point.value !== null,
    );
    const latestPoint = snapshotPoints[snapshotPoints.length - 1] ?? null;
    return { trendWithDeltas, snapshotPoints, latestPoint };
  }, [trend]);

  const { trendWithDeltas, snapshotPoints, latestPoint } = display;
  const recordedTrend = useMemo(
    () => getNetWorthRecordedRange(trendWithDeltas),
    [trendWithDeltas],
  );
  const [showFullYear, setShowFullYear] = useState(false);
  const canExpandTimeline = recordedTrend.length < trendWithDeltas.length;
  const chartData = showFullYear ? trendWithDeltas : recordedTrend;
  const yDomain = useMemo(
    () => getDynamicYAxisDomain(chartData),
    [chartData],
  );
  const prefersReducedMotion = usePrefersReducedMotion();
  const gradientId = "dashboardNetWorth-" + useId().replace(/:/g, "");
  // Net worth direction is based on the latest recorded change, not cash flow.
  const trendColor =
    latestPoint?.deltaFromPrevious != null && latestPoint.deltaFromPrevious < 0
      ? "#F43F5E"
      : "var(--finance-primary)";
  const surfaceColor = "var(--finance-surface)";

  return (
    <div data-dashboard-chart-motion="net-worth" className="mt-2 min-w-0">
      {/* Recharts focuses its SVG plot on pointer activation. Keep the click
          tooltip without a browser outline; show one themed ring for keyboard focus. */}
      <div
        data-dashboard-chart={showFullYear ? "full-year-timeline" : "recorded-range"}
        data-net-worth-chart-focus="true"
        className="h-40 min-w-0 rounded-lg sm:h-52 [&_:focus]:outline-none [&:has(:focus-visible)]:outline-2 [&:has(:focus-visible)]:outline-solid [&:has(:focus-visible)]:outline-offset-2 [&:has(:focus-visible)]:outline-[var(--finance-primary)]"
      >
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={chartData}
            accessibilityLayer
            margin={{ top: 10, right: 4, bottom: 0, left: 6 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={trendColor} stopOpacity={0.24} />
                <stop offset="65%" stopColor={trendColor} stopOpacity={0.07} />
                <stop offset="100%" stopColor={trendColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="var(--finance-border)" strokeOpacity={0.55} />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              fontSize={11}
              tick={{ fill: "var(--finance-muted)" }}
              tickMargin={8}
              interval="preserveStartEnd"
              minTickGap={5}
              padding={{ left: 3, right: 3 }}
            />
            <YAxis
              orientation="right"
              axisLine={false}
              tickLine={false}
              width={48}
              fontSize={10}
              tick={{ fill: "var(--finance-muted)" }}
              tickCount={4}
              domain={yDomain}
              tickFormatter={(value) => formatNetWorthAxisValue(Number(value))}
            />
            <Tooltip
              trigger="click"
              cursor={{
                stroke: trendColor,
                strokeWidth: 1,
                strokeDasharray: "4 4",
                opacity: 0.55,
              }}
              content={<NetWorthTrendTooltip />}
              wrapperStyle={{ outline: "none" }}
            />
            <Area
              type="monotone"
              dataKey="value"
              connectNulls={false}
              stroke={trendColor}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill={`url(#${gradientId})`}
              isAnimationActive={!prefersReducedMotion}
              animationBegin={60}
              animationDuration={620}
              animationEasing="ease-out"
              dot={{
                r: 2.5,
                strokeWidth: 1.5,
                fill: surfaceColor,
                stroke: trendColor,
              }}
              activeDot={{
                r: 5.5,
                strokeWidth: 2.5,
                fill: surfaceColor,
                stroke: trendColor,
              }}
            />
            {latestPoint && latestPoint.value !== null ? (
              <ReferenceDot
                x={latestPoint.label}
                y={latestPoint.value}
                r={5.5}
                fill={trendColor}
                stroke={surfaceColor}
                strokeWidth={2}
              />
            ) : null}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex min-h-11 flex-wrap items-center justify-between gap-x-2 border-t border-[var(--finance-border)]">
        <p className="min-w-0 text-[11px] font-medium text-[var(--finance-text-secondary)]">
          {snapshotPoints.length}/12 tháng có bản ghi
        </p>
        {canExpandTimeline ? (
          <button
            type="button"
            aria-pressed={showFullYear}
            onClick={() => setShowFullYear((value) => !value)}
            className={`min-h-11 shrink-0 rounded-lg px-2.5 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${showFullYear ? "bg-[var(--finance-surface-muted)] text-[var(--finance-primary-text)]" : "text-[var(--finance-text-secondary)] hover:bg-[var(--finance-surface-soft)]"}`}
          >
            Cả năm
          </button>
        ) : null}
      </div>
    </div>
  );
}
