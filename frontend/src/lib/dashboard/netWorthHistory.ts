import type { NetWorthSnapshot } from "@/src/types/finance";

export type NetWorthTrendPoint = {
  label: string;
  month: number;
  value: number | null;
  hasData: boolean;
  isSnapshotMonth: boolean;
};

export type NetWorthHistorySummary = {
  snapshotCount: number;
  firstPoint: NetWorthTrendPoint | null;
  latestPoint: NetWorthTrendPoint | null;
  previousPoint: NetWorthTrendPoint | null;
  hasComparison: boolean;
  changeFromPrevious: number | null;
};

const NET_WORTH_SNAPSHOT_MONTH_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * NETWORTH-MONTH-KEY-INTEGRITY-1
 *
 * `net_worth_snapshots.snapshot_month` is a Postgres DATE and therefore
 * reaches the client as YYYY-MM-DD. Dashboard period state, however, uses the
 * canonical YYYY-MM month key. Normalize that boundary once here so History,
 * Attribution, Data Health and Month-End Closeout never compare incompatible
 * string shapes or invent a missing current-month snapshot.
 */
export function getNetWorthSnapshotMonthKey(value: string): string | null {
  const match = NET_WORTH_SNAPSHOT_MONTH_SHAPE.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[1]}-${match[2]}`;
}

export function buildCanonicalNetWorthTrend(input: {
  snapshots: NetWorthSnapshot[];
  selectedYear: number;
  selectedMonth: number;
  now?: Date;
}): NetWorthTrendPoint[] {
  const now = input.now ?? new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const latestRealMonth =
    input.selectedYear < currentYear
      ? 12
      : input.selectedYear === currentYear
        ? currentMonth
        : 0;

  // Period semantics: history must never reveal a later month while the
  // Dashboard is intentionally reviewing an earlier month. A future selected
  // month still caps at the latest real calendar month, so selecting September
  // in August can truthfully show August as the latest recorded snapshot.
  const latestVisibleMonth = Math.min(
    latestRealMonth,
    Math.max(0, Math.min(input.selectedMonth, 12)),
  );

  const snapshotsByMonth = new Map<number, NetWorthSnapshot>();
  for (const snapshot of input.snapshots) {
    const monthKey = getNetWorthSnapshotMonthKey(snapshot.snapshotMonth);
    if (!monthKey) continue;

    const year = Number(monthKey.slice(0, 4));
    const month = Number(monthKey.slice(5, 7));
    if (
      year !== input.selectedYear ||
      month < 1 ||
      month > 12 ||
      month > latestVisibleMonth
    ) {
      continue;
    }

    // DB uniqueness guarantees one row per user/month. Last-write-wins here is
    // only defensive for malformed test/local data and never fabricates a row.
    snapshotsByMonth.set(month, snapshot);
  }

  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const snapshot = snapshotsByMonth.get(month);
    const hasData = Boolean(snapshot) && month <= latestVisibleMonth;

    return {
      label: `T${month}`,
      month,
      value: hasData ? snapshot!.netWorth : null,
      hasData,
      isSnapshotMonth: hasData && month === input.selectedMonth,
    };
  });
}

export function summarizeCanonicalNetWorthHistory(
  trend: NetWorthTrendPoint[],
): NetWorthHistorySummary {
  const points = trend.filter(
    (point) =>
      point.hasData &&
      typeof point.value === "number" &&
      Number.isFinite(point.value),
  );

  const firstPoint = points.at(0) ?? null;
  const latestPoint = points.at(-1) ?? null;
  const previousPoint = points.length >= 2 ? points.at(-2) ?? null : null;

  return {
    snapshotCount: points.length,
    firstPoint,
    latestPoint,
    previousPoint,
    hasComparison: Boolean(latestPoint && previousPoint),
    changeFromPrevious:
      latestPoint && previousPoint
        ? Number(latestPoint.value) - Number(previousPoint.value)
        : null,
  };
}

/** Presentation-only zoom: trim empty edges but keep missing months between snapshots. */
export function getNetWorthRecordedRange<T extends NetWorthTrendPoint>(trend: readonly T[]): T[] {
  const isRecorded = (point: T) => point.hasData && point.value !== null && Number.isFinite(point.value);
  const first = trend.findIndex(isRecorded);
  if (first === -1) return [];
  let last = trend.length - 1;
  while (last > first && !isRecorded(trend[last])) last--;
  return trend.slice(first, last + 1);
}

/** A relative change is meaningful only against a positive, recorded baseline. */
export function getNetWorthHistoryChangeRate(summary: NetWorthHistorySummary): number | null {
  const previous = summary.previousPoint?.value;
  const change = summary.changeFromPrevious;
  if (!summary.hasComparison || typeof previous !== "number" || previous <= 0 ||
      !Number.isFinite(previous) || change === null || !Number.isFinite(change)) return null;
  const rate = change / previous;
  return Number.isFinite(rate) ? rate : null;
}
