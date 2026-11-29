import type { CashFlowChartPoint } from "./CashFlowChart";
import { getDashboardObservedCashFlowTotals } from "./DashboardVisualMetrics";

/** A view model for the existing operating chart, not a new finance ledger. */
export type OperatingFlowModel =
  | { state: "unavailable" | "inconsistent" }
  | {
      state: "ready";
      cashIn: number;
      cashOut: number;
      netCashMovement: number;
      matchedShare: number;
      gapShare: number;
      direction: "surplus" | "shortfall" | "balanced";
    };

function isObserved(point: CashFlowChartPoint): boolean {
  return point.cashIn !== null || point.cashOut !== null || point.netCashMovement !== null;
}

function isFiniteNumber(value: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isReconciled(point: Omit<CashFlowChartPoint, "label">): boolean {
  const { cashIn, cashOut, netCashMovement } = point;
  if (!isFiniteNumber(cashIn) || !isFiniteNumber(cashOut) ||
      !isFiniteNumber(netCashMovement) || cashIn < 0 || cashOut < 0) {
    return false;
  }
  // Permit only floating-point arithmetic noise, not a monetary discrepancy.
  const tolerance = Number.EPSILON * 32 * Math.max(1, cashIn, cashOut);
  return Math.abs(cashIn - cashOut - netCashMovement) <= tolerance;
}

export function getOperatingFlowMonthOptions(data: CashFlowChartPoint[]) {
  return data.flatMap((point, index) =>
    isObserved(point) ? [{ value: String(index), label: point.label }] : [],
  );
}

export function getOperatingFlowPeriod(data: CashFlowChartPoint[], period: string) {
  if (period === "year") return data;
  const option = getOperatingFlowMonthOptions(data).find((item) => item.value === period);
  return option ? [data[Number(option.value)]] : [];
}

export function buildOperatingFlowModel(data: CashFlowChartPoint[]): OperatingFlowModel {
  const observed = data.filter(isObserved);
  if (observed.length === 0) return { state: "unavailable" };
  // Incomplete/invalid rows must not silently become successful partial totals.
  if (observed.some((point) => !isReconciled(point))) return { state: "inconsistent" };
  const totals = getDashboardObservedCashFlowTotals(observed);
  if (!totals || !isReconciled(totals)) return { state: "inconsistent" };
  const { cashIn, cashOut, netCashMovement } = totals;
  // Explicit narrowing for TypeScript; values remain the canonical chart totals.
  if (!isFiniteNumber(cashIn) || !isFiniteNumber(cashOut) || !isFiniteNumber(netCashMovement)) {
    return { state: "inconsistent" };
  }
  const extent = Math.max(cashIn, cashOut);
  const matchedShare = extent > 0 ? Math.min(cashIn, cashOut) / extent : 0;
  const gapShare = extent > 0 ? Math.abs(cashIn - cashOut) / extent : 0;
  return {
    state: "ready",
    cashIn,
    cashOut,
    netCashMovement,
    matchedShare,
    gapShare,
    direction: cashIn > cashOut ? "surplus" : cashOut > cashIn ? "shortfall" : "balanced",
  };
}
