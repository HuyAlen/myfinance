import { describe, expect, it } from "vitest";
import { getTotalExpense } from "@/src/services/finance/financeCalculations";
import type { Category, Transaction } from "@/src/types/finance";
import { applyAllocations, buildLink, matchesSearch, methodOf, overwritten, pickState, type Split } from "./allocation";
import { computeShares, emptyExpenses, expenseRows, putLink, summarize, validateExpenses, type ExpenseDoc } from "./expenses";

const categories: Category[] = [
  { id: "kid", name: "Con cái", type: "expense", planningGroup: "variable" },
  { id: "food", name: "Ăn uống", type: "expense", planningGroup: "variable" },
];
const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type: "expense", amount, categoryId: "kid", walletId: "w1", note: id, date: "2027-01-05", ...extra });
const ledger = [tx("a", 1_000_000), tx("b", 100_001), tx("c", 300_000)];
const split = (method: Split["method"], kids: string[] = [], values: Record<string, string> = {}): Split => ({ method, kids, values });
const january = { from: "2027-01-01", to: "2027-01-31" };
const run = (doc: ExpenseDoc, ids: string[], choice: Split) => applyAllocations(doc,
  ids.map(id => ({ link: buildLink(doc, "s1", ledger.find(t => t.id === id)!, choice, categories), method: choice.method })), ledger, categories);
const total = (doc: ExpenseDoc) => summarize(expenseRows(doc, "s1", ledger, categories), january);

describe("bulk allocation", () => {
  it("splits each transaction by its own amount, to the dong, without changing the total", () => {
    const before = total(emptyExpenses());
    const { doc, saved, failed } = run(emptyExpenses(), ["a", "b"], split("equal", ["matcha", "mochi", "bo"]));
    expect([saved, failed]).toEqual([["a", "b"], []]);
    expect(() => validateExpenses(doc)).not.toThrow();
    for (const link of doc.links) expect(computeShares(link).shares.reduce((s, x) => s + x.amount, 0)).toBe(link.base);
    expect(total(doc).total).toBe(before.total);
    expect(total(doc).total).toBe(getTotalExpense(ledger, categories));
    expect(ledger.map(t => t.amount)).toEqual([1_000_000, 100_001, 300_000]);
  });

  it("gives a whole expense to one child, and returns it to shared without leaving a link", () => {
    const one = run(emptyExpenses(), ["a"], split("one", ["mochi", "matcha"])).doc;
    expect(one.links[0]).toMatchObject({ mode: "equal", kids: ["mochi"] });
    expect(methodOf(one.links[0])).toBe("one");
    const back = run(one, ["a", "c"], split("shared")).doc;
    expect(back.links).toEqual([]);
    expect(total(back).shared).toBe(1_400_001);
  });

  it("keeps paid records and refunds when going back to shared", () => {
    const linked = putLink(emptyExpenses(), { ...buildLink(emptyExpenses(), "s1", ledger[0], split("one", ["matcha"]), categories), records: ["r1"] });
    expect(run(linked, ["a"], split("shared")).doc.links[0]).toMatchObject({ mode: "shared", kids: [], records: ["r1"] });
  });

  it("saves the valid ones and names each that cannot be saved", () => {
    const choice = split("amount", ["matcha"], { matcha: "200000" });
    const { doc, saved, failed } = run(emptyExpenses(), ["a", "b"], choice);
    expect(saved).toEqual(["a"]);
    expect(failed).toEqual([{ txId: "b", problem: "Tổng phân bổ cho các bé vượt quá số tiền dành cho con." }]);
    expect(doc.links.map(l => l.txId)).toEqual(["a"]);
    expect(run(emptyExpenses(), ["a"], split("amount", ["matcha"])).failed[0].problem).toContain("Nhập số tiền");
    expect(run(emptyExpenses(), ["a"], split("percent", ["matcha", "mochi"], { matcha: "70", mochi: "40" })).failed).toHaveLength(1);
  });

  it("reports only real replacements of an earlier split", () => {
    const doc = run(emptyExpenses(), ["a"], split("equal", ["matcha", "mochi"])).doc;
    const again = (choice: Split) => overwritten(doc, ["a", "b"].map(id => buildLink(doc, "s1", ledger.find(t => t.id === id)!, choice, categories)));
    expect(again(split("equal", ["mochi", "matcha"]))).toEqual([]);
    expect(again(split("one", ["matcha"]))).toEqual(["a"]);
    expect(again(split("shared"))).toEqual(["a"]);
  });
});

describe("picker filters", () => {
  it("tells shared, allocated and review rows apart", () => {
    const doc = run(emptyExpenses(), ["a"], split("one", ["matcha"])).doc;
    const state = (list: Transaction[], id: string) => pickState(expenseRows(doc, "s1", list, categories).find(r => r.link.txId === id));
    expect([state(ledger, "a"), state(ledger, "b")]).toEqual(["allocated", "shared"]);
    expect(state([tx("a", 900_000)], "a")).toBe("review");
    expect(pickState(undefined)).toBe("shared");
  });

  it("searches description, amount, date and wallet", () => {
    const item = tx("Sữa bột", 650_000);
    for (const query of ["sữa", "650000", "650.000", "2027-01-05", "05/01/2027", "momo"]) expect(matchesSearch(item, "Ví MoMo", query)).toBe(true);
    expect(matchesSearch(item, "Ví MoMo", "tã")).toBe(false);
  });
});
