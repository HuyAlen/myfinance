import { describe, expect, it } from "vitest";
import type { Transaction } from "@/src/types/finance";
import type { FinanceData } from "./annualFinance";
import { canImportOverview, defaultAnnualPlan, deleteSheet, MAX_SNAPSHOTS, validateAnnualPlan, type AnnualPlan, type KpiSnapshot, type MetricLink, type PlannerSheet } from "./annualPlanner";
import { addSnapshot, captureSnapshot, latestSnapshot, monthlySummary, periodRows, periodsOf, visibleSnapshots } from "./annualSnapshot";

const wallet: MetricLink = { source: "wallet", refId: "", target: 100, direction: "atLeast", currency: "VND", scope: "home" };
const income: MetricLink = { ...wallet, source: "income" };
const sheet: PlannerSheet = { ...defaultAnnualPlan().sheets[0], metricLabel: "KPI" };
const tx = (id: string, date: string, amount: number): Transaction => ({ id, type: "income", amount, date, categoryId: "pay", walletId: "w", note: "" });
const data: FinanceData = {
  wallets: [{ id: "w", name: "Ví", type: "cash", balance: 80 }], categories: [],
  transactions: [tx("1", "2028-02-29", 40), tx("2", "2028-03-01", 70)],
};
const capture = (patch: Partial<Parameters<typeof captureSnapshot>[0]> = {}) => captureSnapshot({
  id: "r1", sheet, link: wallet, refName: "Tất cả", owner: "alice", scope: "home", year: 2028, data,
  now: new Date(2028, 2, 15, 9), ...patch,
});
const record = (patch: Partial<KpiSnapshot>): KpiSnapshot => ({ ...capture(), ...patch });

describe("annual KPI periods", () => {
  it("covers months, quarters and the year with leap-day boundaries", () => {
    expect(periodsOf(2028, "month")).toHaveLength(12);
    expect(periodsOf(2028, "month")[1]).toMatchObject({ start: "2028-02-01", end: "2028-02-29" });
    expect(periodsOf(2027, "month")[1].end).toBe("2027-02-28");
    expect(periodsOf(2100, "month")[1].end).toBe("2100-02-28");
    expect(periodsOf(2028, "quarter").map(p => p.end)).toEqual(["2028-03-31", "2028-06-30", "2028-09-30", "2028-12-31"]);
    expect(periodsOf(2028, "year")).toEqual([expect.objectContaining({ start: "2028-01-01", end: "2028-12-31" })]);
  });
});

describe("annual KPI snapshot capture", () => {
  it("records the value, configuration, owner and the device-local date", () => {
    expect(capture()).toMatchObject({ value: 80, target: 100, percent: 80, state: "not-achieved", kind: "observed", asOf: "2028-03-15", owner: "alice", scope: "home", currency: "VND" });
    // Just after local midnight stays on the local day, whatever UTC says.
    expect(capture({ now: new Date(2028, 0, 1, 0, 1) }).asOf).toBe("2028-01-01");
    expect(capture({ now: new Date(2028, 11, 31, 23, 59) }).asOf).toBe("2028-12-31");
  });
  it("closes only finished flow periods, from rows dated up to the period end", () => {
    expect(capture({ link: income, closingDate: "2028-02-29" })).toMatchObject({ kind: "closing", asOf: "2028-02-29", value: 40 });
    expect(capture({ link: income }).value).toBe(110);
    expect(() => capture({ closingDate: "2028-02-29" })).toThrow("không thể chốt");
    expect(() => capture({ link: income, closingDate: "2028-03-31" })).toThrow("đã kết thúc");
    expect(() => capture({ link: income, closingDate: "2028-03-15", now: new Date(2028, 5, 1) })).toThrow("đã kết thúc");
    expect(() => capture({ link: income, closingDate: "2028-01-31" })).toThrow("Chưa có giao dịch");
  });
  it("never records today's balance for another year or without readable data", () => {
    expect(() => capture({ now: new Date(2029, 0, 1) })).toThrow("đang diễn ra");
    expect(() => capture({ now: new Date(2027, 11, 31) })).toThrow("đang diễn ra");
    expect(() => capture({ data: { wallets: [] } })).toThrow();
    expect(() => capture({ link: { ...wallet, refId: "deleted" } })).toThrow("đã bị xóa");
    expect(() => capture({ scope: "other" })).toThrow("không gian");
  });
});

describe("annual KPI history", () => {
  it("is append-only, deduplicated per day and configuration, and bounded", () => {
    const first = addSnapshot(defaultAnnualPlan(), capture());
    expect(() => addSnapshot(first, record({ id: "r2", value: 999 }))).toThrow("không bị ghi đè");
    const changed = addSnapshot(first, record({ id: "r3", target: 500 }));
    expect(changed.snapshots?.map(r => r.target)).toEqual([100, 500]);
    const full: AnnualPlan = { ...defaultAnnualPlan(), snapshots: Array.from({ length: MAX_SNAPSHOTS }, (_, i) => record({ id: `x${i}`, target: i + 1 })) };
    expect(() => addSnapshot(full, record({ id: "over", target: 9_999 }))).toThrow("giới hạn");
    expect(() => validateAnnualPlan(full, 2028)).not.toThrow();
  });
  it("prefers the closing record, leaves unrecorded periods empty and compares only the same source", () => {
    const records = [
      record({ id: "a", asOf: "2028-01-10", value: 10 }),
      record({ id: "b", asOf: "2028-03-31", value: 30, kind: "closing", source: "income" }),
      record({ id: "c", asOf: "2028-03-31", value: 99, source: "income", recordedAt: "2029-01-01T00:00:00.000Z" }),
      record({ id: "d", asOf: "2028-05-02", value: 55, source: "income" }),
    ];
    const months = periodRows(records, 2028, "month");
    expect(months.map(m => m.record?.id ?? null)).toEqual(["a", null, "b", null, "d", null, null, null, null, null, null, null]);
    expect(months[2].change).toBeNull();
    expect(months[4].change).toBe(25);
    expect(periodRows(records, 2028, "quarter").map(q => q.record?.id ?? null)).toEqual(["b", "d", null, null]);
    expect(periodRows(records, 2028, "year")[0].record?.id).toBe("d");
    expect(monthlySummary(records, 2028)[0]).toEqual({ month: 1, recorded: 1, achieved: 0 });
    expect(monthlySummary(records, 2028)[1]).toEqual({ month: 2, recorded: 0, achieved: 0 });
  });
  it("hides other accounts and households", () => {
    const plan: AnnualPlan = { ...defaultAnnualPlan(), snapshots: [record({ id: "a" }), record({ id: "b", owner: "bob" }), record({ id: "c", scope: "other" })] };
    expect(visibleSnapshots(plan, "alice", "home").map(r => r.id)).toEqual(["a"]);
    expect(visibleSnapshots(plan, "alice", null)).toEqual([]);
    expect(latestSnapshot(plan.snapshots!, sheet.id, { ...wallet, refId: "w" })).toBeUndefined();
  });
  it("survives reload, keeps history after unlinking and follows sheet deletion", () => {
    const plan = addSnapshot(defaultAnnualPlan(), capture());
    const reloaded = validateAnnualPlan(JSON.parse(JSON.stringify(plan)), 2028);
    expect(reloaded.snapshots).toEqual(plan.snapshots);
    expect(reloaded.sheets[0].metricLink).toBeUndefined();
    expect(canImportOverview(reloaded)).toBe(false);
    expect(deleteSheet(reloaded, sheet.id).snapshots).toEqual([]);
    expect(() => validateAnnualPlan(defaultAnnualPlan(), 2028)).not.toThrow();
  });
  it("stays loadable and hidden when an older client removed the sheet", () => {
    const orphaned: AnnualPlan = { ...defaultAnnualPlan(), snapshots: [record({ sheetId: "removed" })] };
    expect(() => validateAnnualPlan(orphaned, 2028)).not.toThrow();
    expect(visibleSnapshots(orphaned, "alice", "home")).toEqual([]);
  });
  it("rejects malformed or duplicated stored records", () => {
    const bad: Partial<KpiSnapshot>[] = [
      { asOf: "2027-12-31" }, { asOf: "2028-02-30" }, { sheetId: "not an id" }, { owner: "" }, { value: Number.NaN },
      { percent: 101 }, { recordedAt: "yesterday" }, { state: "loading" as never }, { kind: "guess" as never }, { currency: "USD" as never },
    ];
    for (const patch of bad) expect(() => validateAnnualPlan({ ...defaultAnnualPlan(), snapshots: [record(patch)] }, 2028)).toThrow();
    expect(() => validateAnnualPlan({ ...defaultAnnualPlan(), snapshots: [record({ id: "a" }), record({ id: "b" })] }, 2028)).toThrow();
  });
});
