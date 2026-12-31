import { describe, expect, it } from "vitest";
import { calculateFinanceFlowSnapshot, getTotalExpense } from "@/src/services/finance/financeCalculations";
import type { Category, Transaction } from "@/src/types/finance";
import {
  changePercent, computeShares, emptyExpenses, expenseRows, isLinkable, linkProblem, monthlyTrend, periodRange,
  previousRange, putLink, removeLink, splitAmount, summarize, unlinkRecord, validateExpenses, type ExpenseLink,
} from "./expenses";

const categories: Category[] = [
  { id: "c1", name: "Sữa", type: "expense", planningGroup: "variable" },
  { id: "c2", name: "Tích lũy", type: "expense", planningGroup: "saving" },
];
const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type: "expense", amount, categoryId: "c1", walletId: "w1", note: id, date: "2027-01-05", ...extra });
const link = (extra: Partial<ExpenseLink> = {}): ExpenseLink =>
  ({ scope: "s1", txId: "t1", base: 1_000_000, portion: 1_000_000, mode: "amount", kids: ["matcha", "mochi"], values: [400_000, 400_000], group: "", records: [], refunds: [], ...extra });
const january = { from: "2027-01-01", to: "2027-01-31" };
const docOf = (...links: ExpenseLink[]) => links.reduce(putLink, emptyExpenses());

describe("allocation", () => {
  it("keeps the unallocated rest as shared and counts the transaction once", () => {
    const rows = expenseRows(docOf(link()), "s1", [tx("t1", 1_000_000)], categories);
    const summary = summarize(rows, january);
    expect(summary).toMatchObject({ total: 1_000_000, shared: 200_000, perChild: { matcha: 400_000, mochi: 400_000 } });
    expect(summary.total).toBe(getTotalExpense([tx("t1", 1_000_000)], categories));
    const flow = calculateFinanceFlowSnapshot({ transactions: [tx("t1", 1_000_000)], categories, dateRange: { startDate: january.from, endDate: january.to } });
    expect(summary.total).toBe(flow.realExpense);
  });

  it("splits whole dong deterministically", () => {
    expect(splitAmount(100_001, [1, 1])).toEqual([50_001, 50_000]);
    expect(splitAmount(10, [1, 1, 1])).toEqual([4, 3, 3]);
    const a = computeShares({ portion: 100_001, mode: "equal", kids: ["mochi", "matcha"], values: [] });
    const b = computeShares({ portion: 100_001, mode: "equal", kids: ["matcha", "mochi"], values: [] });
    expect(Object.fromEntries(a.shares.map(s => [s.childId, s.amount]))).toEqual(Object.fromEntries(b.shares.map(s => [s.childId, s.amount])));
    expect(a.shared).toBe(0);
  });

  it("splits by percent, leaving the rest shared", () => {
    const result = computeShares({ portion: 1_000_001, mode: "percent", kids: ["a", "b"], values: [33.33, 33.33] });
    expect(result.shares.reduce((s, x) => s + x.amount, 0) + result.shared).toBe(1_000_001);
    expect(result.shares[0].amount).toBeGreaterThanOrEqual(333_300);
  });

  it("supports a single child, shared only and a partial portion", () => {
    expect(computeShares({ portion: 300, mode: "equal", kids: ["a"], values: [] })).toEqual({ shares: [{ childId: "a", amount: 300 }], shared: 0 });
    expect(computeShares({ portion: 300, mode: "shared", kids: [], values: [] })).toEqual({ shares: [], shared: 300 });
    const rows = expenseRows(docOf(link({ portion: 250_000, mode: "shared", kids: [], values: [] })), "s1", [tx("t1", 1_000_000)], categories);
    expect(summarize(rows, january).total).toBe(250_000);
  });

  it("refuses over-allocation", () => {
    const list = [tx("t1", 1_000_000)];
    expect(linkProblem(emptyExpenses(), link({ values: [700_000, 400_000] }), list, categories)).toMatch(/vượt/);
    expect(linkProblem(emptyExpenses(), link({ portion: 1_000_001 }), list, categories)).toMatch(/vượt/);
    expect(linkProblem(emptyExpenses(), link({ mode: "percent", values: [60, 60] }), list, categories)).toMatch(/100%/);
    expect(linkProblem(emptyExpenses(), link(), list, categories)).toBeNull();
    expect(() => validateExpenses({ ...emptyExpenses(), links: [link({ values: [700_000, 400_000] })] })).toThrow();
  });
});

describe("transaction semantics", () => {
  it("accepts only ordinary expenses", () => {
    expect(isLinkable(tx("t", 1), categories)).toBe(true);
    for (const type of ["income", "transfer", "saving", "investment"] as const) expect(isLinkable(tx("t", 1, { type }), categories)).toBe(false);
    expect(isLinkable(tx("t", 1, { categoryId: "c2" }), categories)).toBe(false);
  });

  it("keeps changed, deleted and reclassified transactions out of the totals", () => {
    const doc = docOf(link(), link({ txId: "t2" }), link({ txId: "t3" }));
    const rows = expenseRows(doc, "s1", [tx("t1", 900_000), tx("t3", 1_000_000, { type: "transfer" })], categories);
    expect(rows.map(r => r.status)).toEqual(["changed", "missing", "ineligible"]);
    expect(summarize(rows, january).total).toBe(0);
  });

  it("handles a fractional ledger amount", () => {
    const list = [tx("t1", 1_000_000.4)];
    expect(linkProblem(emptyExpenses(), link(), list, categories)).toBeNull();
    expect(expenseRows(docOf(link()), "s1", list, categories)[0].status).toBe("ok");
  });

  it("follows the live category and wallet", () => {
    const doc = { ...docOf(link()), categories: [{ scope: "s1", id: "c1", group: "milk" as const }] };
    expect(expenseRows(doc, "s1", [tx("t1", 1_000_000)], categories)[0].group).toBe("milk");
    expect(expenseRows(doc, "s1", [tx("t1", 1_000_000, { categoryId: "c9", walletId: "w2" })], categories)[0].group).toBe("other");
  });

  it("never mixes workspaces", () => {
    expect(expenseRows(docOf(link()), "s2", [tx("t1", 1_000_000)], categories)).toEqual([]);
  });

  it("shows refunds beside the gross expense and caps them", () => {
    const income = tx("r1", 100_000, { type: "income" });
    const list = [tx("t1", 1_000_000), tx("t2", 1_000_000), income];
    const doc = docOf(link({ refunds: [{ txId: "r1", amount: 100_000 }] }));
    const summary = summarize(expenseRows(doc, "s1", list, categories), january);
    expect(summary).toMatchObject({ total: 1_000_000, refunded: 100_000, net: 900_000 });
    expect(linkProblem(doc, link({ txId: "t2", refunds: [{ txId: "r1", amount: 1 }] }), list, categories)).toMatch(/hoàn/);
    const broken = expenseRows(doc, "s1", [tx("t1", 1_000_000)], categories)[0];
    expect([broken.refunded, broken.refundBroken]).toEqual([0, true]);
  });
});

describe("links", () => {
  it("replaces instead of duplicating, and keeps one invoice per health record", () => {
    const doc = docOf(link({ records: ["r1", "r2"] }), link({ records: ["r1", "r2"] }));
    expect(doc.links).toHaveLength(1);
    const moved = putLink(doc, link({ txId: "t2", records: ["r2"] }));
    expect(moved.links.map(l => l.records)).toEqual([["r1"], ["r2"]]);
    expect(unlinkRecord(moved, "s1", "r1").links[0].records).toEqual([]);
    expect(removeLink(moved, "s1", "t1").links.map(l => l.txId)).toEqual(["t2"]);
    expect(() => validateExpenses(moved)).not.toThrow();
  });

  it("counts an invoice shared by several records once", () => {
    const rows = expenseRows(docOf(link({ records: ["r1", "r2", "r3"] })), "s1", [tx("t1", 1_000_000)], categories);
    expect(summarize(rows, january).total).toBe(1_000_000);
  });
});

describe("periods", () => {
  const custom = { from: "2027-01-10", to: "2027-01-19" };
  it("builds calendar periods", () => {
    expect(periodRange("month", "2027-02-14", custom)).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(periodRange("lastMonth", "2027-01-06", custom)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(periodRange("quarter", "2027-05-20", custom)).toEqual({ from: "2027-04-01", to: "2027-06-30" });
    expect(periodRange("year", "2027-05-20", custom)).toEqual({ from: "2027-01-01", to: "2027-12-31" });
    expect(periodRange("custom", "2027-05-20", { from: custom.to, to: custom.from })).toEqual(custom);
  });
  it("compares with the equivalent stretch and handles a zero base", () => {
    expect(previousRange("month", { from: "2027-01-01", to: "2027-01-31" }, "2027-01-06")).toEqual({ from: "2026-12-01", to: "2026-12-06" });
    expect(previousRange("lastMonth", { from: "2026-12-01", to: "2026-12-31" }, "2027-01-06")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(previousRange("custom", custom, "2027-05-20")).toEqual({ from: "2026-12-31", to: "2027-01-09" });
    expect(changePercent(150, 100)).toBe(50);
    expect(changePercent(150, 0)).toBeNull();
  });
  it("builds a twelve month trend with the year before", () => {
    const rows = expenseRows(docOf(link()), "s1", [tx("t1", 1_000_000)], categories);
    const trend = monthlyTrend(rows, "2027-01-31");
    expect(trend).toHaveLength(12);
    expect(trend[11]).toEqual({ month: "2027-01", current: 1_000_000, previous: 0 });
  });
});
