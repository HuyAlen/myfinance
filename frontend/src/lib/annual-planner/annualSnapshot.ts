import { formatLocalISODate, isValidISODate } from "@/src/lib/date/calendarDate";
import { evaluateFinancialKpi, SOURCE_META, type FinanceData } from "./annualFinance";
import { MAX_SNAPSHOTS, snapshotKey, type AnnualPlan, type KpiSnapshot, type MetricLink, type PlannerSheet } from "./annualPlanner";

export type Cadence = "month" | "quarter" | "year";
export type Period = { key: string; label: string; start: string; end: string };

const pad = (n: number) => String(n).padStart(2, "0");
/** Date-only arithmetic: the last day of a month, independent of the device zone. */
const monthEnd = (year: number, month: number) => `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;
export function periodsOf(year: number, cadence: Cadence): Period[] {
  const span = cadence === "month" ? 1 : cadence === "quarter" ? 3 : 12;
  return Array.from({ length: 12 / span }, (_, i) => ({
    key: `${cadence}-${i + 1}`,
    label: cadence === "month" ? `Tháng ${i + 1}` : cadence === "quarter" ? `Quý ${i + 1}` : `Năm ${year}`,
    start: `${year}-${pad(i * span + 1)}-01`,
    end: monthEnd(year, (i + 1) * span),
  }));
}

/** Only dated ledger rows can be cut at a past date; balances cannot. */
export function dataUpTo(data: FinanceData, asOf: string): FinanceData {
  return {
    ...data,
    ...(data.transactions ? { transactions: data.transactions.filter(t => t.date.slice(0, 10) <= asOf) } : {}),
    ...(data.forex ? { forex: data.forex.filter(t => t.transactionDate.slice(0, 10) <= asOf) } : {}),
  };
}

/** Build one record, or explain why the value cannot honestly be recorded. */
export function captureSnapshot(input: {
  id: string; sheet: PlannerSheet; link: MetricLink; refName: string; owner: string; scope: string;
  year: number; data: FinanceData; now: Date; closingDate?: string;
}): KpiSnapshot {
  const { link, year, closingDate } = input;
  const today = formatLocalISODate(input.now);
  if (closingDate) {
    if (SOURCE_META[link.source].kind !== "flow") throw new Error("Số dư quá khứ không tái lập được nên không thể chốt kỳ.");
    if (!isValidISODate(closingDate) || closingDate >= today || !periodsOf(year, "month").some(p => p.end === closingDate)) {
      throw new Error("Chỉ chốt được kỳ đã kết thúc.");
    }
  } else if (today.slice(0, 4) !== String(year)) {
    throw new Error("Chỉ ghi nhận số hiện tại trong năm kế hoạch đang diễn ra.");
  }
  const asOf = closingDate ?? today;
  const result = evaluateFinancialKpi(link, { year, today: asOf, scope: input.scope, data: dataUpTo(input.data, asOf) });
  if (result.current === null || (result.state !== "achieved" && result.state !== "not-achieved" && result.state !== "exceeded")) {
    throw new Error(result.message ?? "Chưa có dữ liệu để ghi nhận.");
  }
  return {
    ...link, id: input.id, sheetId: input.sheet.id, label: input.sheet.metricLabel, refName: input.refName.slice(0, 240),
    owner: input.owner, kind: closingDate ? "closing" : "observed", asOf, recordedAt: input.now.toISOString(),
    value: result.current, percent: result.percent, state: result.state,
  };
}

/** Append only: an existing record is never replaced. */
export function addSnapshot(plan: AnnualPlan, snapshot: KpiSnapshot): AnnualPlan {
  const snapshots = plan.snapshots ?? [];
  if (snapshots.some(r => snapshotKey(r) === snapshotKey(snapshot))) throw new Error("Đã có bản ghi cho ngày và cấu hình này. Lịch sử không bị ghi đè.");
  if (snapshots.length >= MAX_SNAPSHOTS) throw new Error(`Kế hoạch đã đạt giới hạn ${MAX_SNAPSHOTS} bản ghi KPI.`);
  return { ...plan, snapshots: [...snapshots, snapshot] };
}

/** Records of another login, workspace or a removed sheet are never displayed. */
export function visibleSnapshots(plan: AnnualPlan, owner: string, scope: string | null) {
  const sheets = new Set(plan.sheets.map(sheet => sheet.id));
  return (plan.snapshots ?? []).filter(r => r.owner === owner && r.scope === scope && sheets.has(r.sheetId));
}

const newest = (a: KpiSnapshot, b: KpiSnapshot) => b.asOf.localeCompare(a.asOf) || b.recordedAt.localeCompare(a.recordedAt);
export function latestSnapshot(records: readonly KpiSnapshot[], sheetId: string, link: MetricLink) {
  return records.filter(r => r.sheetId === sheetId && r.source === link.source && r.refId === link.refId).sort(newest)[0];
}

export type PeriodRow = Period & {
  record: KpiSnapshot | null;
  /** Change from the previous recorded period of the same source. */
  change: number | null;
};
/** A closing record at the period end wins; otherwise the latest observation
 * made inside the period. Periods without either stay empty. */
export function periodRows(records: readonly KpiSnapshot[], year: number, cadence: Cadence): PeriodRow[] {
  let previous: KpiSnapshot | null = null;
  return periodsOf(year, cadence).map(period => {
    const inside = records.filter(r => r.asOf >= period.start && r.asOf <= period.end).sort(newest);
    const record = inside.find(r => r.kind === "closing" && r.asOf === period.end) ?? inside[0] ?? null;
    const change: number | null = record && previous && previous.source === record.source && previous.refId === record.refId ? record.value - previous.value : null;
    if (record) previous = record;
    return { ...period, record, change };
  });
}

export function monthlySummary(records: readonly KpiSnapshot[], year: number) {
  const sheets = [...new Set(records.map(r => r.sheetId))].map(id => periodRows(records.filter(r => r.sheetId === id), year, "month"));
  return Array.from({ length: 12 }, (_, i) => {
    const found = sheets.flatMap(rows => rows[i].record ?? []);
    return { month: i + 1, recorded: found.length, achieved: found.filter(r => r.state === "achieved").length };
  });
}
