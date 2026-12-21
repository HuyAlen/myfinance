"use client";

import { createPortal } from "react-dom";
import type { KeyboardEvent, ReactNode } from "react";
import { usePlotArea, useChartWidth, useChartHeight, useXAxisScale, useYAxisScale } from "recharts";
import type { useDashboardChartSelection } from "./DashboardChartTooltip";

type MonthScale = (value: string, options: { position: "middle" }) => number | undefined;

export type DashboardMonthDatum = {
  label: string;
  ariaLabel: string;
  markerValue: number | null;
  tooltip: ReactNode;
};

/**
 * Use the center of each category (point OR band scale). A bar chart's raw
 * scale value can be the left edge of a band, not the center of the month.
 * Partition at adjacent centers; retain separate targets for missing months.
 */
export function getDashboardMonthTargets(labels: string[], xScale: MonthScale, left: number, width: number) {
  if (!Number.isFinite(left) || !Number.isFinite(width) || width <= 0 || labels.length === 0) return [];
  const right = left + width;
  const points = labels.flatMap((label) => {
    const x = xScale(label, { position: "middle" });
    return typeof x === "number" && Number.isFinite(x) && x >= left && x <= right ? [{ label, x }] : [];
  });
  if (points.length !== labels.length || points.some((point, i) => i > 0 && point.x <= points[i - 1].x)) return [];

  return points.map((point, i) => {
    const start = i === 0 ? left : (points[i - 1].x + point.x) / 2;
    const end = i === points.length - 1 ? right : (point.x + points[i + 1].x) / 2;
    return { ...point, left: start, width: end - start };
  });
}

/**
 * Shared month hit layer for both dashboard time-series charts. HTML buttons
 * span the entire plot column and X-axis labels, with one explicit month key.
 * Neither the prior hover payload nor floating tooltip can capture selection.
 */
export function DashboardMonthHitOverlay({
  data, host, selection, guideColor, surfaceColor, onSelect,
}: {
  data: DashboardMonthDatum[];
  host: HTMLDivElement | null;
  selection: ReturnType<typeof useDashboardChartSelection>;
  guideColor: string;
  surfaceColor: string;
  onSelect?: (label: string) => void;
}) {
  const plot = usePlotArea();
  const chartWidth = useChartWidth();
  const chartHeight = useChartHeight();
  const xScale = useXAxisScale(0);
  const yScale = useYAxisScale(0);
  if (!host || !plot || !xScale || !chartWidth || !chartHeight) return null;

  const targets = getDashboardMonthTargets(data.map((point) => point.label), xScale, plot.x, plot.width);
  const active = targets.find((target) => target.label === selection.activeKey);
  const point = active ? data.find((item) => item.label === active.label) : undefined;
  const y = typeof point?.markerValue === "number" && Number.isFinite(point.markerValue) ? yScale?.(point.markerValue) : undefined;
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
    const buttons = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[data-dashboard-month-target]") ?? []);
    const current = buttons.indexOf(event.currentTarget);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : Math.max(0, Math.min(buttons.length - 1, current + (event.key === "ArrowLeft" ? -1 : 1)));
    buttons[next]?.focus();
  }

  return createPortal(
    <>
      {targets.map((target, index) => (
        <button
          key={target.label}
          type="button"
          data-dashboard-month-target={target.label}
          aria-label={data[index].ariaLabel}
          aria-pressed={selection.pinnedKey === target.label}
          className="pointer-events-auto absolute cursor-crosshair appearance-none border-0 bg-transparent p-0 outline-none focus:outline-none focus-visible:outline-none"
          style={{ left: target.left, top: plot.y, width: target.width, height: Math.max(0, chartHeight - plot.y) }}
          onPointerEnter={(event) => selection.preview(target.label, event.pointerType)}
          onPointerLeave={() => selection.leave(target.label)}
          onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) selection.focus(target.label); }}
          onBlur={() => selection.leave(target.label)}
          onClick={() => {
            selection.toggle(target.label);
            onSelect?.(target.label);
          }}
          onKeyDown={handleKeyDown}
        />
      ))}
      {active && point ? (
        <>
          <div aria-hidden="true" data-dashboard-month-guide={active.label} className="pointer-events-none absolute border-l border-dashed opacity-60" style={{ left: active.x, top: plot.y, height: plot.height, borderColor: guideColor }} />
          {typeof y === "number" && Number.isFinite(y) ? (
            <div aria-hidden="true" className="pointer-events-none absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px]" style={{ left: active.x, top: y, backgroundColor: surfaceColor, borderColor: guideColor }} />
          ) : null}
          <div data-dashboard-month-tooltip={active.label} className="pointer-events-none absolute z-20" style={{ left: tooltipLeft, top: plot.y, width: tooltipWidth }}>
            {point.tooltip}
          </div>
        </>
      ) : null}
    </>,
    host,
  );
}
