"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { usePrefersReducedMotion } from "@/src/lib/ui/usePrefersReducedMotion";
import { DashboardChartTooltip, DASHBOARD_PLOT_FOCUS, useDashboardChartSelection } from "./DashboardChartTooltip";
import { DashboardMonthHitOverlay } from "./DashboardMonthHitOverlay";

export type CashFlowChartPoint = {
  label: string;
  cashIn: number | null;
  cashOut: number | null;
  netCashMovement: number | null;
};

function isNonZeroNumber(value: number | null) {
  return typeof value === "number" && Number.isFinite(value) && value !== 0;
}

export function hasCashFlowActivity(point: CashFlowChartPoint) {
  return isNonZeroNumber(point.cashIn) || isNonZeroNumber(point.cashOut);
}

export function normalizeCashFlowPointForChart(
  point: CashFlowChartPoint,
): CashFlowChartPoint {
  if (hasCashFlowActivity(point)) return point;

  return {
    ...point,
    cashIn: null,
    cashOut: null,
    netCashMovement: null,
  };
}

/**
 * Focus the shared chart on the months surrounding actual activity.
 * No rows are fabricated or re-ordered; the full year remains in the source.
 * Empty years continue to show their complete T1-T12 timeline.
 */
export function getVisibleCashFlowPoints(data: CashFlowChartPoint[]) {
  const firstActive = data.findIndex(hasCashFlowActivity);
  if (firstActive === -1) return data;

  let lastActive = firstActive;
  for (let index = firstActive + 1; index < data.length; index += 1) {
    if (hasCashFlowActivity(data[index])) lastActive = index;
  }

  // Leave one preceding month for visual context without wasting most
  // of the plot on empty historical/future months.
  return data.slice(Math.max(0, firstActive - 1), lastActive + 1);
}

/** Explicit month selection never falls through to a different month. Only the default/stale selection falls back to the latest observed month. */
export function getCashFlowSelectedPoint(
  data: CashFlowChartPoint[],
  label: string | null,
): CashFlowChartPoint | null {
  const selected = data.find((point) => point.label === label);
  if (selected) return normalizeCashFlowPointForChart(selected);
  return data.filter(hasCashFlowActivity).at(-1) ?? null;
}

function formatCashFlowMonth(label: string) {
  return label.replace(/^T(\d+)$/, "Tháng $1");
}

function formatCashFlowReadoutValue(value: number | null) {
  return typeof value === "number" && Number.isFinite(value) ? formatVND(value) : "—";
}

function getCashFlowValues(data: CashFlowChartPoint[]) {
  return data.flatMap((point) =>
    [point.cashIn, point.cashOut, point.netCashMovement].filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value),
    ),
  );
}

function getNiceCashFlowStep(rawStep: number) {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 250_000;

  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const niceFactor =
    normalized <= 1
      ? 1
      : normalized <= 2
        ? 2
        : normalized <= 2.5
          ? 2.5
          : normalized <= 5
            ? 5
            : 10;

  return niceFactor * magnitude;
}

function getCashFlowScale(data: CashFlowChartPoint[]) {
  const values = getCashFlowValues(data);

  if (values.length === 0) {
    return {
      domain: [0, 1_000_000] as [number, number],
      ticks: [0, 250_000, 500_000, 750_000, 1_000_000],
    };
  }

  const dataMin = Math.min(0, ...values);
  const dataMax = Math.max(0, ...values);

  if (dataMin === 0 && dataMax === 0) {
    return {
      domain: [0, 1_000_000] as [number, number],
      ticks: [0, 250_000, 500_000, 750_000, 1_000_000],
    };
  }

  const span = Math.max(dataMax - dataMin, Math.abs(dataMax), 1);
  const padding = span * 0.05;
  const paddedMin = dataMin < 0 ? dataMin - padding : 0;
  const paddedMax = dataMax + padding;
  const step = getNiceCashFlowStep((paddedMax - paddedMin) / 5);
  const domainMin = dataMin < 0 ? Math.floor(paddedMin / step) * step : 0;
  const domainMax = Math.max(step, Math.ceil(paddedMax / step) * step);

  const ticks: number[] = [];
  for (let value = domainMin; value <= domainMax + step / 2; value += step) {
    ticks.push(Math.abs(value) < step / 1000 ? 0 : value);
  }

  return {
    domain: [domainMin, domainMax] as [number, number],
    ticks,
  };
}

export function getCashFlowDomain(
  data: CashFlowChartPoint[],
): [number, number] {
  return getCashFlowScale(data).domain;
}

export function getCashFlowTicks(data: CashFlowChartPoint[]) {
  return getCashFlowScale(data).ticks;
}

export function formatCashFlowTickValue(value: string | number): string {
  const amount = Number(value);
  return Number.isFinite(amount) ? formatVND(amount) : "";
}

/**
 * Reserve only enough space for the actual fully-formatted VND axis labels.
 * The former fixed 127px gutter wasted plot width for ordinary values.
 * Scale the gutter for unusually large/negative values so labels stay intact.
 */
export function getCashFlowYAxisWidth(ticks: number[]): number {
  const longestLabelLength = ticks.reduce(
    (maxLength, value) => Math.max(maxLength, formatCashFlowTickValue(value).length),
    0,
  );
  return Math.max(88, Math.ceil(longestLabelLength * 6 + 16));
}


/**
 * Mobile axis labels are concise but represent the SAME tick values.
 * Exact VND (including sign and currency) remains in the SVG accessible
 * label and the existing chart tooltip. Desktop retains full VND ticks.
 */
export function formatCashFlowMobileTickValue(value: string | number): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "";
  if (amount === 0) return "0";

  const format = (number: number) =>
    new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(number);
  const magnitude = Math.abs(amount);

  if (magnitude >= 1_000_000_000) return format(amount / 1_000_000_000) + "tỷ";
  if (magnitude >= 1_000_000) return format(amount / 1_000_000) + "tr";
  if (magnitude >= 1_000) return format(amount / 1_000) + "k";
  return format(amount) + "đ";
}

export function getCashFlowMobileYAxisWidth(ticks: number[]): number {
  const maxLength = ticks.reduce(
    (length, tick) => Math.max(length, formatCashFlowMobileTickValue(tick).length),
    0,
  );
  return Math.max(42, Math.ceil(maxLength * 5.5 + 12));
}

const COMPACT_CASH_FLOW_MEDIA = "(max-width: 639px)";

function subscribeCompactCashFlow(onChange: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(COMPACT_CASH_FLOW_MEDIA);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getCompactCashFlowSnapshot(): boolean {
  return typeof window !== "undefined" &&
    Boolean(window.matchMedia?.(COMPACT_CASH_FLOW_MEDIA).matches);
}

function getServerCompactCashFlowSnapshot(): boolean {
  return false;
}

function CashFlowMoneyTick({
  x = 0,
  y = 0,
  payload,
  compact = false,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
  compact?: boolean;
}) {
  const fullVND = payload?.value == null ? "" : formatCashFlowTickValue(payload.value);
  const visible = payload?.value == null
    ? ""
    : compact
      ? formatCashFlowMobileTickValue(payload.value)
      : fullVND;

  return (
    <g role="img" aria-label={fullVND}>
      <title>{fullVND}</title>
      <text x={x - 4} y={y + 3} textAnchor="end" fill="var(--finance-text-secondary, #334F69)" fontSize={compact ? 9 : 10} fontWeight={700}>
        {visible}
      </text>
    </g>
  );
}

function CashFlowMonthTooltip({ point }: { point: CashFlowChartPoint }) {
  if (!hasCashFlowActivity(point)) {
    return <DashboardChartTooltip title={formatCashFlowMonth(point.label)} rows={[]} note="Chưa ghi nhận dòng tiền hoạt động" />;
  }
  return (
    <DashboardChartTooltip
      title={formatCashFlowMonth(point.label)}
      rows={[
        { label: "Thu vào", value: formatCashFlowReadoutValue(point.cashIn), color: "#34D399" },
        { label: "Chi ra", value: formatCashFlowReadoutValue(point.cashOut), color: "#FB7185" },
        { label: "Dòng tiền ròng", value: formatCashFlowReadoutValue(point.netCashMovement), color: "#3B82F6" },
      ]}
    />
  );
}

export default function CashFlowChart({
  data,
}: {
  data: CashFlowChartPoint[];
}) {
  const chartData = getVisibleCashFlowPoints(
    data.map(normalizeCashFlowPointForChart),
  );
  const activeMonths = data.filter(hasCashFlowActivity);
  const activeMonthCount = activeMonths.length;
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [tooltipHost, setTooltipHost] = useState<HTMLDivElement | null>(null);
  const selection = useDashboardChartSelection(rootRef);
  // Preview follows hover; the last explicit click/dropdown choice remains after dismissal.
  const selectedPoint = getCashFlowSelectedPoint(chartData, selection.activeKey ?? selectedLabel);
  const selectChartPoint = (label: string) => {
    if (chartData.some((point) => point.label === label)) setSelectedLabel(label);
  };
  const cashFlowDomain = getCashFlowDomain(chartData);
  const cashFlowTicks = getCashFlowTicks(chartData);
  const compactAxis = useSyncExternalStore(
    subscribeCompactCashFlow,
    getCompactCashFlowSnapshot,
    getServerCompactCashFlowSnapshot,
  );
  const cashFlowAxisWidth = compactAxis
    ? getCashFlowMobileYAxisWidth(cashFlowTicks)
    : getCashFlowYAxisWidth(cashFlowTicks);
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <div data-dashboard-chart-motion="cash-flow" className="mt-1 flex min-w-0 flex-1 flex-col">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
        <p
          data-dashboard-cash-flow-months="compact"
          aria-label={`${activeMonthCount}/12 tháng có dòng tiền`}
          title={`${activeMonthCount}/12 tháng có dòng tiền`}
          className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--finance-text-secondary)]"
        >
          {activeMonthCount}/12 tháng
        </p>

        <div
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-[var(--finance-text-secondary)]"
          aria-label="Chú thích biểu đồ dòng tiền"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#34D399]" />
            Thu vào
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#FB7185]" />
            Chi ra
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-3.5 rounded-full bg-[#3B82F6]" />
            Dòng tiền ròng
          </span>
        </div>
      </div>

      <div data-dashboard-cash-flow-plot="true" ref={rootRef} className={"h-[224px] min-w-0 shrink-0 sm:h-[280px] xl:h-[300px] rounded-lg relative " + DASHBOARD_PLOT_FOCUS}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={chartData}
            accessibilityLayer
            barGap={3}
            barCategoryGap={compactAxis ? 8 : 12}
            margin={{ top: 8, right: 6, bottom: 0, left: 0 }}
          >
            <CartesianGrid
              xAxisId={0}
              yAxisId={0}
              strokeDasharray="3 5"
              vertical={false}
              stroke="var(--finance-border, #E0EAF3)"
            />
            <ReferenceLine xAxisId={0} yAxisId={0} y={0} stroke="#A4B9CC" strokeWidth={1.1} />
            {!selection.activeKey && selectedPoint ? <ReferenceLine xAxisId={0} yAxisId={0} x={selectedPoint.label} stroke="var(--finance-border, #A4B9CC)" strokeDasharray="3 4" /> : null}
            <XAxis
              xAxisId={0}
              dataKey="label"
              axisLine={false}
              tickLine={false}
              interval={0}
              fontSize={compactAxis ? 10 : 11}
              fontWeight={600}
              tick={{ fill: "var(--finance-text-secondary, #3E5B74)" }}
              tickMargin={7}
            />
            <YAxis
              yAxisId={0}
              axisLine={false}
              tickLine={false}
              width={cashFlowAxisWidth}
              fontSize={compactAxis ? 9 : 10}
              fontWeight={600}
              tick={<CashFlowMoneyTick compact={compactAxis} />}
              tickFormatter={(value) => formatVND(Number(value))}
              domain={cashFlowDomain}
              ticks={cashFlowTicks}
            />
            <Bar
              xAxisId={0}
              yAxisId={0}
              dataKey="cashIn"
              name="Thu vào"
              fill="#34D399"
              stroke="#10B981"
              strokeWidth={0.5}
              radius={[4, 4, 1, 1]}
              maxBarSize={compactAxis ? 30 : 24}
              isAnimationActive={!prefersReducedMotion}
              animationBegin={0}
              animationDuration={520}
              animationEasing="ease-out"
            />
            <Bar
              xAxisId={0}
              yAxisId={0}
              dataKey="cashOut"
              name="Chi ra"
              fill="#FB7185"
              stroke="#F43F5E"
              strokeWidth={0.5}
              radius={[4, 4, 1, 1]}
              maxBarSize={compactAxis ? 30 : 24}
              isAnimationActive={!prefersReducedMotion}
              animationBegin={70}
              animationDuration={520}
              animationEasing="ease-out"
            />
            <Line
              xAxisId={0}
              yAxisId={0}
              type="monotone"
              dataKey="netCashMovement"
              name="Dòng tiền ròng"
              stroke="#3B82F6"
              strokeWidth={2.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              connectNulls={false}
              isAnimationActive={!prefersReducedMotion}
              animationBegin={120}
              animationDuration={650}
              animationEasing="ease-out"
              dot={{
                r: 3,
                fill: "#FFFFFF",
                stroke: "#3B82F6",
                strokeWidth: 1.75,
              }}
              activeDot={false}
            />
            <DashboardMonthHitOverlay
              data={chartData.map((point) => ({
                label: point.label,
                ariaLabel: hasCashFlowActivity(point)
                  ? point.label + ": Thu vào " + formatCashFlowReadoutValue(point.cashIn) + ", Chi ra " + formatCashFlowReadoutValue(point.cashOut) + ", Dòng tiền ròng " + formatCashFlowReadoutValue(point.netCashMovement)
                  : point.label + ": Chưa ghi nhận dòng tiền hoạt động",
                markerValue: hasCashFlowActivity(point) ? point.netCashMovement : null,
                tooltip: <CashFlowMonthTooltip point={point} />,
              }))}
              host={tooltipHost}
              selection={selection}
              guideColor="#3B82F6"
              surfaceColor="var(--finance-surface)"
              onSelect={selectChartPoint}
            />
          </ComposedChart>
        </ResponsiveContainer>
        <div ref={setTooltipHost} data-cash-flow-month-hit-layer="true" className="pointer-events-none absolute inset-0 z-10" />
      </div>
      {selectedPoint ? (
        <div data-dashboard-cash-flow-readout="true" className="mt-1.5 min-w-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-2.5 py-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <label className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[var(--finance-text-secondary)]">
              Kỳ xem
              <select
                aria-label="Tháng xem chi tiết dòng tiền"
                value={selectedPoint.label}
                onChange={(event) => { selection.dismiss(); selectChartPoint(event.target.value); }}
                className="min-h-8 min-w-0 rounded-md border border-[var(--finance-border)] bg-[var(--finance-surface-muted)] px-1.5 text-[12px]! font-bold! text-[var(--finance-text)] focus-visible:outline-2 focus-visible:outline-[var(--finance-primary)]"
              >
                {chartData.map((month) => <option key={month.label} value={month.label}>{formatCashFlowMonth(month.label)}</option>)}
              </select>
            </label>
            <div className="min-w-0 text-right">
              <p className="text-[10px] font-semibold text-[var(--finance-text-secondary)]">Dòng tiền ròng</p>
              <strong data-dashboard-cash-flow-readout-amount="net" className={"block break-words text-[13px] font-extrabold leading-5 tabular-nums " + (selectedPoint.netCashMovement !== null && selectedPoint.netCashMovement < 0 ? "text-[#C8536A] [html[data-theme=dark]_&]:text-[#FF93A3]" : "text-[#2874BF] [html[data-theme=dark]_&]:text-[#A5D7FF]")}>{formatCashFlowReadoutValue(selectedPoint.netCashMovement)}</strong>
            </div>
          </div>
          {!hasCashFlowActivity(selectedPoint) ? <p className="mt-1 text-[10px] font-semibold text-[var(--finance-text-secondary)]">Chưa ghi nhận dòng tiền hoạt động trong tháng này.</p> : null}
          <div className="mt-1.5 grid min-w-0 grid-cols-2 gap-2 border-t border-[var(--finance-border)] pt-1.5">
            <div className="min-w-0">
              <span className="text-[10px] font-semibold text-[var(--finance-text-secondary)]">Thu vào</span>
              <strong data-dashboard-cash-flow-readout-amount="in" className="block break-words text-[12px] font-bold leading-4 tabular-nums text-[#158364] [html[data-theme=dark]_&]:text-[#77DCC0]">{formatCashFlowReadoutValue(selectedPoint.cashIn)}</strong>
            </div>
            <div className="min-w-0 text-right">
              <span className="text-[10px] font-semibold text-[var(--finance-text-secondary)]">Chi ra</span>
              <strong data-dashboard-cash-flow-readout-amount="out" className="block break-words text-[12px] font-bold leading-4 tabular-nums text-[#C8536A] [html[data-theme=dark]_&]:text-[#FF93A3]">{formatCashFlowReadoutValue(selectedPoint.cashOut)}</strong>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
