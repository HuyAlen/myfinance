import { describe, expect, it } from "vitest";
import { calculateBudgetSpending, getTotalExpense } from "@/src/services/finance/financeCalculations";
import type { Category, Transaction } from "@/src/types/finance";
import { familyReturnHref, readFamilyReturn } from "./expenseReturn";
import {
  childCategory, emptyExpenses, expenseRows, putLink, resetAllocation, setChildCategory, summarize, validateExpenses, type ExpenseLink,
} from "./expenses";

const categories: Category[] = [
  { id: "kid", name: "Con cái", type: "expense", planningGroup: "variable" },
  { id: "food", name: "Ăn uống", type: "expense", planningGroup: "variable" },
];
const tx = (id: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, type: "expense", amount, categoryId: "kid", walletId: "w1", note: id, date: "2027-01-05", ...extra });
const link = (extra: Partial<ExpenseLink> = {}): ExpenseLink =>
  ({ scope: "s1", txId: "t1", base: 1_000_000, portion: 1_000_000, mode: "amount", kids: ["matcha"], values: [400_000], group: "", records: [], refunds: [], ...extra });
const january = { from: "2027-01-01", to: "2027-01-31" };
const rows = (list: Transaction[], doc = emptyExpenses(), names = categories) => expenseRows(doc, "s1", list, names);

describe("child category", () => {
  it("resolves by a unique name, then keeps the id through a rename", () => {
    expect(childCategory(emptyExpenses(), "s1", categories)?.id).toBe("kid");
    expect(childCategory(emptyExpenses(), "s1", [{ ...categories[0], name: "  CON   CÁI " }])?.id).toBe("kid");
    const saved = setChildCategory(emptyExpenses(), "s1", "kid");
    expect(childCategory(saved, "s1", [{ ...categories[0], name: "Bé yêu" }, categories[1]])?.id).toBe("kid");
    expect(() => validateExpenses(saved)).not.toThrow();
  });

  it("asks instead of guessing, and keeps each workspace's own choice", () => {
    expect(childCategory(emptyExpenses(), "s1", [categories[1]])).toBeNull();
    expect(childCategory(emptyExpenses(), "s1", [categories[0], { ...categories[0], id: "kid2" }])).toBeNull();
    const doc = setChildCategory(setChildCategory(emptyExpenses(), "s1", "food"), "s2", "kid");
    expect(childCategory(doc, "s1", categories)?.id).toBe("food");
    expect(childCategory(doc, "s2", categories)?.id).toBe("kid");
    expect(childCategory(setChildCategory(doc, "s1", "gone"), "s1", categories)?.id).toBe("kid");
  });

  it("rejects a malformed choice and accepts an old document", () => {
    expect(() => validateExpenses({ ...emptyExpenses(), roots: [{ scope: "s1", id: "a" }, { scope: "s1", id: "b" }] })).toThrow();
    expect(() => validateExpenses({ version: 1, links: [], categories: [], funds: [] })).not.toThrow();
  });
});

describe("automatic expenses", () => {
  const ledger = [
    tx("old", 250_000, { date: "2024-03-01" }), tx("t1", 1_000_000), tx("t2", 300_000), tx("other", 999_000, { categoryId: "food" }),
    tx("income", 5_000, { type: "income" }), tx("move", 7_000, { type: "transfer" }),
  ];

  it("shows every category expense as shared, matching the finance total and budget", () => {
    const found = rows(ledger);
    expect(found.map(r => r.link.txId)).toEqual(["old", "t1", "t2"]);
    const summary = summarize(found, january);
    expect(summary).toMatchObject({ total: 1_300_000, shared: 1_300_000, perChild: {} });
    const month = ledger.filter(t => t.categoryId === "kid" && t.date.startsWith("2027-01"));
    expect(summary.total).toBe(getTotalExpense(month, categories));
    const budget = calculateBudgetSpending({ budget: { id: "b", categoryId: "kid", month: "2027-01", limitAmount: 2_000_000 }, transactions: ledger, categories });
    expect(budget.spent).toBe(summary.total);
    expect(summarize(found, { from: "2024-01-01", to: "2024-12-31" }).total).toBe(250_000);
  });

  it("follows creation, editing, deletion and recategorising", () => {
    const total = (list: Transaction[]) => summarize(rows(list), january).total;
    expect(total([tx("t1", 100)])).toBe(100);
    expect(total([tx("t1", 100), tx("new", 50)])).toBe(150);
    expect(total([tx("t1", 80)])).toBe(80);
    expect(total([])).toBe(0);
    expect(total([tx("t1", 100, { categoryId: "food" })])).toBe(0);
    expect(total([tx("t1", 100, { categoryId: "kid" })])).toBe(100);
  });

  it("merges an existing allocation instead of counting it twice", () => {
    const found = rows(ledger, putLink(emptyExpenses(), link()));
    expect(found.filter(r => r.link.txId === "t1")).toHaveLength(1);
    expect(summarize(found, january)).toMatchObject({ total: 1_300_000, perChild: { matcha: 400_000 }, shared: 900_000 });
  });

  it("counts the whole amount of a partial link and keeps the child's part", () => {
    const found = rows([tx("t1", 1_000_000)], putLink(emptyExpenses(), link({ portion: 600_000 })));
    expect(summarize(found, january)).toMatchObject({ total: 1_000_000, perChild: { matcha: 400_000 }, shared: 600_000 });
  });

  it("applies the split to an edited amount and flags it", () => {
    const percent = putLink(emptyExpenses(), link({ mode: "percent", values: [25] }));
    const [row] = rows([tx("t1", 800_000)], percent);
    expect([row.status, row.stale, row.shares[0].amount, row.shared]).toEqual(["ok", true, 200_000, 600_000]);
    const [small] = rows([tx("t1", 300_000)], putLink(emptyExpenses(), link()));
    expect([small.status, small.stale, small.shares, small.shared]).toEqual(["ok", true, [], 300_000]);
  });

  it("keeps a link outside the category for review without counting it", () => {
    const doc = putLink(emptyExpenses(), link({ txId: "other", base: 999_000, portion: 999_000, records: ["r1"] }));
    const found = rows(ledger, doc);
    expect(found.find(r => r.link.txId === "other")).toMatchObject({ status: "outside", saved: true });
    expect(summarize(found, january).total).toBe(1_300_000);
    expect(doc.links).toHaveLength(1);
  });

  it("shows a refund beside the gross amount and never refunds more than is left", () => {
    const refunded = putLink(emptyExpenses(), link({ refunds: [{ txId: "r", amount: 200_000 }] }));
    const income = tx("r", 200_000, { type: "income" });
    expect(summarize(rows([tx("t1", 1_000_000), income], refunded), january)).toMatchObject({ total: 1_000_000, refunded: 200_000, net: 800_000 });
    const [shrunk] = rows([tx("t1", 100_000), income], refunded);
    expect([shrunk.refunded, shrunk.refundBroken]).toEqual([0, true]);
  });

  it("resets a split without losing the health records it paid", () => {
    const plain = resetAllocation(putLink(emptyExpenses(), link()), "s1", "t1");
    expect(plain.links).toEqual([]);
    const paid = resetAllocation(putLink(emptyExpenses(), link({ records: ["r1"] })), "s1", "t1");
    expect(paid.links[0]).toMatchObject({ mode: "shared", kids: [], values: [], records: ["r1"] });
  });
});

describe("new expense round trip", () => {
  it("carries only ids", () => {
    const params = new URLSearchParams({ familyReturn: "1", familyCategory: "kid" });
    expect(readFamilyReturn(params)).toEqual({ childId: "", recordId: "", categoryId: "kid" });
    expect(familyReturnHref({ childId: "", recordId: "" }, "t9")).toBe("/family-care?tab=expenses&link=t9");
  });
});
