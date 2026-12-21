"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ResponsiveContainer,
  usePlotArea,
  useChartWidth,
  useChartHeight,
  useXAxisScale,
  useYAxisScale,
  XAxis,
  YAxis,
} from "recharts";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { getNetWorthRecordedRange, type NetWorthTrendPoint } from "@/src/lib/dashboard/netWorthHistory";
import { usePrefersReducedMotion } from "@/src/lib/ui/usePrefersReducedMotion";
import { DashboardChartTooltip, DASHBOARD_PLOT_FOCUS, useDashboardChartSelection } from "./DashboardChartTooltip";

export type { NetWorthTrendPoint } from "@/src/lib/dashboard/netWorthHistory";

type NetWorthDisplayPoint = NetWorthTrendPoint & {
  deltaFromPrevious: number | null;
};

function NetWorthTrendTooltip({ point }: { point: NetWorthDisplayPoint }) {
  if (!point.hasData || point.value === null) {
    return <DashboardChartTooltip title={"Tháng " + point.label.slice(1)} rows={[]} note="Chưa có bản ghi tài sản ròng" />;
  }

  return (
    <DashboardChartTooltip
      title={`Bản ghi ${point.label}`}
      rows={[
        { label: "Tài sản ròng", value: formatVND(point.value), color: "var(--finance-primary)" },
        ...(point.deltaFromPrevious !== null ? [{
          label: "So với bản ghi trước",
          value: (point.deltaFromPrevious > 0 ? "+" : "") + formatVND(point.deltaFromPrevious),
          color: point.deltaFromPrevious < 0 ? "#F43F5E" : "#10B981",
        }] : []),
      ]}
      note={point.deltaFromPrevious === null ? "Bản ghi đầu tiên trong chuỗi" : undefined}
    />
  );
}

type MonthPosition = { label: string; x: number | undefined };

/**
 * Partition the actual chart area at the midpoint of adjacent month coordinates.
 * The first and last month include the full leading/trailing plot edge.
 * Missing-data months retain their own hit region instead of snapping to a different month.
 */
export function getNetWorthMonthTargets(positions: MonthPosition[], left: number, width: number) {
  if (!Number.isFinite(left) || !Number.isFinite(width) || width <= 0 || positions.length === 0) return [];
  const right = left + width;
  const points = positions.flatMap(({ label, x }) =>
    typeof x === "number" && Number.isFinite(x) && x >= left && x <= right ? [{ label, x }] : []
  );
  if (points.length !== positions.length || points.some((point, i) => i > 0 && point.x <= points[i - 1].x)) return [];

  return points.map((point, i) => {
    const start = i === 0 ? left : (points[i - 1].x + point.x) / 2;
    const end = i === points.length - 1 ? right : (point.x + points[i + 1].x) / 2;
    return { ...point, left: start, width: end - start };
  });
}

/**
 * HTML hit targets use the real Recharts axis scale, not its previous hover payload.
 * They cover the plot and month labels, and the tooltip never intercepts a click.
 */
function NetWorthMonthOverlay({
  data, host, selection, trendColor, surfaceColor,
}: {
  data: NetWorthDisplayPoint[];
  host: HTMLDivElement | null;
  selection: ReturnType<typeof useDashboardChartSelection>;
  trendColor: string;
  surfaceColor: string;
}) {
  const plot = usePlotArea();
  const chartWidth = useChartWidth();
  const chartHeight = useChartHeight();
  const xScale = useXAxisScale(0);
  const yScale = useYAxisScale(0);
  if (!host || !plot || !xScale || !chartWidth || !chartHeight) return null;

  const targets = getNetWorthMonthTargets(data.map((point) => ({ label: point.label, x: xScale(point.label) })), plot.x, plot.width);
  const active = targets.find((target) => target.label === selection.activeKey);
  const point = active ? data.find((item) => item.label === active.label) : undefined;
  const y = point?.hasData && point.value !== null ? yScale?.(point.value) : undefined;
  const tooltipWidth = Math.min(220, chartWidth);
  const tooltipLeft = active
    ? Math.max(0, Math.min(chartWidth - tooltipWidth, active.x + 10 + tooltipWidth <= chartWidth ? active.x + 10 : active.x - tooltipWidth - 10))
    : 0;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      selection.dismiss();
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[data-net-worth-month-target]") ?? []);
    const current = buttons.indexOf(event.currentTarget);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, current + (event.key === "ArrowLeft" ? -1 : 1)));
    buttons[next]?.focus();
  }

  return createPortal(
    <>
      {targets.map((target, index) => {
        const item = data[index];
        const label = item.hasData && item.value !== null
          ? item.label + ": " + formatVND(item.value)
          : item.label + ": Chưa có bản ghi tài sản ròng";
        return (
          <button
            key={target.label}
            type="button"
            data-net-worth-month-target={target.label}
            aria-label={label}
            aria-pressed={selection.pinnedKey === target.label}
            className="pointer-events-auto absolute cursor-crosshair appearance-none border-0 bg-transparent p-0 outline-none focus:outline-none focus-visible:outline-none"
            style={{ left: target.left, top: plot.y, width: target.width, height: Math.max(0, chartHeight - plot.y) }}
            onPointerEnter={(event) => selection.preview(target.label, event.pointerType)}
            onPointerLeave={() => selection.leave(target.label)}
            onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) selection.focus(target.label); }}
            onBlur={() => selection.leave(target.label)}
            onClick={() => selection.toggle(target.label)}
            onKeyDown={handleKeyDown}
          />
        );
      })}
      {active && point ? (
        <>
          <div aria-hidden="true" data-net-worth-month-guide={active.label} className="pointer-events-none absolute border-l border-dashed opacity-60" style={{ left: active.x, top: plot.y, height: plot.height, borderColor: trendColor }} />
          {typeof y === "number" && Number.isFinite(y) ? (
            <div aria-hidden="true" className="pointer-events-none absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px]" style={{ left: active.x, top: y, backgroundColor: surfaceColor, borderColor: trendColor }} />
          ) : null}
          <div data-net-worth-month-tooltip={active.label} className="pointer-events-none absolute z-20" style={{ left: tooltipLeft, top: plot.y, width: tooltipWidth }}>
            <NetWorthTrendTooltip point={point} />
          </div>
        </>
      ) : null}
    </>,
    host,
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
  const rootRef = useRef<HTMLDivElement>(null);
  const selection = useDashboardChartSelection(rootRef);
  const [tooltipHost, setTooltipHost] = useState<HTMLDivElement | null>(null);
  const gradientId = "dashboardNetWorth-" + useId().replace(/:/g, "");
  // Net worth direction is based on the latest recorded change, not cash flow.
  const trendColor =
    latestPoint?.deltaFromPrevious != null && latestPoint.deltaFromPrevious < 0
      ? "#F43F5E"
      : "var(--finance-primary)";
  const surfaceColor = "var(--finance-surface)";

  return (
    <div data-dashboard-chart-motion="net-worth" className="mt-2 min-w-0">
      {/* Month hit targets are anchored to the real axes, independent of hover/click payload timing. */}
      <div
        data-dashboard-chart={showFullYear ? "full-year-timeline" : "recorded-range"}
        data-net-worth-chart-focus="true"
        ref={rootRef}
        className={"h-40 min-w-0 rounded-lg sm:h-52 relative " + DASHBOARD_PLOT_FOCUS}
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
            <CartesianGrid xAxisId={0} yAxisId={0} strokeDasharray="4 5" vertical={false} stroke="var(--finance-border)" strokeOpacity={0.55} />
            <XAxis
              xAxisId={0}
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
              yAxisId={0}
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
            <Area
              xAxisId={0}
              yAxisId={0}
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
              activeDot={false}
            />
            {latestPoint && latestPoint.value !== null ? (
              <ReferenceDot
                xAxisId={0}
                yAxisId={0}
                x={latestPoint.label}
                y={latestPoint.value}
                r={5.5}
                fill={trendColor}
                stroke={surfaceColor}
                strokeWidth={2}
              />
            ) : null}
            <NetWorthMonthOverlay data={chartData} host={tooltipHost} selection={selection} trendColor={trendColor} surfaceColor={surfaceColor} />
          </AreaChart>
        </ResponsiveContainer>
        <div ref={setTooltipHost} data-net-worth-month-hit-layer="true" className="pointer-events-none absolute inset-0 z-10" />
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
