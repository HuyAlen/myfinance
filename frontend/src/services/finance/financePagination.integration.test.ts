import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/src/lib/database.types";
import { getTotalExpense, getTotalIncome } from "./financeCalculations";
import type { AIFinanceToolContext } from "./ai-agent/tools/aiToolTypes";
import { buildServerFinanceContext } from "./ai-agent/server/aiFinanceContext.server";
import { buildAIFinanceRelevantContext } from "./ai-agent/context/aiRelevantContext.server";
import { getBudgetStatusTool, getFinancialSummaryTool, getRecentTransactionsTool, searchTransactionsTool } from "./ai-agent/tools/read/financeReadTools.server";

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/src/lib/supabase", () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
    auth: { getSession: async () => ({ data: { session: { user: { id: "user-1" } } } }) },
  },
}));
const storage = await import("./financeStorage");

type Row = Record<string, unknown>;
const owner = "user-1";
const month = "2026-11";
const day = month + "-15";
const count = 1_237;
const pageCap = 137;
const totalExpense = count * 100;
const rows: Row[] = Array.from({ length: count }, (_, index) => ({
  id: "tx-" + String(index).padStart(4, "0"),
  user_id: owner,
  date: day,
  type: "expense",
  amount: 100,
  categoryId: "cat-food",
  walletId: "w1",
  note: index >= 1200 ? "late-page-match" : "ordinary",
})).reverse();
const tables: Record<string, Row[]> = {
  transactions: [
    ...rows,
    { ...rows[0], id: "other-owner", user_id: "other", amount: 999_999 },
    { ...rows[0], id: "old-month", date: "2026-10-15", amount: 999_999, note: "old month" },
  ],
  categories: [{ id: "cat-food", user_id: owner, name: "Food", type: "expense", planning_group: "variable" }],
  wallets: [{ id: "w1", user_id: owner, name: "Cash", type: "cash", balance: 500_000 }],
  budgets: [{ id: "b1", user_id: owner, categoryId: "cat-food", month, limitAmount: 200_000 }],
};

/**
 * Exercise the actual Supabase/PostgREST SDK URL generation, HTTP response
 * parsing, exact counts and ranges. All HTTP calls stay inside this fixture.
 */
function fixture(failAfterFirstPage = false, includeNonFunding = false) {
  const requests: { table: string; offset: number; order: string; countExact: boolean }[] = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const table = url.pathname.split("/").at(-1) ?? "";
    const params = url.searchParams;
    const offset = Number(params.get("offset") ?? 0);
    const limit = Number(params.get("limit") ?? pageCap);
    const order = params.get("order") ?? "";
    const countExact = (request.headers.get("prefer") ?? "").includes("count=exact");
    requests.push({ table, offset, order, countExact });
    expect(url.hostname).toBe("pagination-fixture.invalid");
    expect(countExact).toBe(true);
    expect(order.split(",").at(-1)).toBe("id.asc");
    if (failAfterFirstPage && table === "transactions" && offset > 0) {
      return Response.json({ message: "fixture second page failed", code: "XX000", details: null, hint: null }, { status: 400 });
    }
    let selected = [...(tables[table] ?? [])];
    if (includeNonFunding && table === "transactions") {
      selected.push({ ...rows[0], id: "income-excluded-from-funding", type: "income" });
    }
    for (const [column, filter] of params) {
      if (["select", "order", "offset", "limit"].includes(column)) continue;
      const dot = filter.indexOf(".");
      const op = filter.slice(0, dot);
      const value = filter.slice(dot + 1);
      selected = selected.filter(row => {
        const candidate = String(row[column]);
        if (op === "eq") return candidate === value;
        if (op === "gte") return candidate >= value;
        if (op === "lte") return candidate <= value;
        if (op === "in" && value.startsWith("(") && value.endsWith(")")) {
          return value.slice(1, -1).split(",").includes(candidate);
        }
        throw new Error("Unexpected fixture filter: " + filter);
      });
    }
    selected.sort((a, b) => {
      for (const ordering of order.split(",")) {
        const [column, direction] = ordering.split(".");
        const result = String(a[column]).localeCompare(String(b[column]));
        if (result) return direction === "desc" ? -result : result;
      }
      return 0;
    });
    const data = selected.slice(offset, offset + Math.min(limit, pageCap));
    const contentRange = data.length
      ? offset + "-" + (offset + data.length - 1) + "/" + selected.length
      : "*/" + selected.length;
    return Response.json(data, { status: 200, headers: { "content-range": contentRange } });
  };
  const client = createClient<Database>("https://pagination-fixture.invalid", "fixture-key", {
    global: { fetch: mockFetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  mocks.from.mockImplementation((table) => client.from(table));
  const context: AIFinanceToolContext = { userId: owner, supabase: client };
  return { client, context, requests };
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.rpc.mockReset();
});

describe("MYFINANCE-P0.1 reader integration (actual SDK, fixture-only HTTP)", () => {
  it("loads all same-date rows in stable id order, scopes owner and inclusive dates, and reconciles UI totals", async () => {
    const { requests } = fixture();
    const [transactions, categories] = await Promise.all([
      storage.getTransactionsInRange(month + "-01", month + "-30"),
      storage.getCategories(),
    ]);
    expect(transactions.map(row => row.id)).toEqual([...rows].reverse().map(row => row.id));
    expect(getTotalExpense(transactions, categories)).toBe(totalExpense);
    expect(getTotalIncome(transactions)).toBe(0);
    const reads = requests.filter(request => request.table === "transactions");
    expect(reads.length).toBe(Math.ceil(count / pageCap));
    expect(reads.every(request => request.order === "date.desc,id.asc")).toBe(true);
    expect(reads.map(request => request.offset)).toEqual(Array.from({length: reads.length}, (_, i) => i * pageCap));
  });

  it("keeps cumulative goal funding and all-history readers complete", async () => {
    fixture(false, true);
    const all = await storage.getTransactions();
    const funding = await storage.getGoalFundingTransactions();
    expect(all).toHaveLength(count + 2);
    expect(all.some(row => row.id === "income-excluded-from-funding")).toBe(true);
    expect(funding.some(row => row.id === "income-excluded-from-funding")).toBe(false);
    expect(funding).toHaveLength(count + 1);
    expect(funding.some(row => row.id === "old-month")).toBe(true);
    expect(funding.some(row => row.id === "other-owner")).toBe(false);
  });

  it("matches the canonical budget calculation beyond the first 1,000 rows", async () => {
    const { context } = fixture();
    const result = await getBudgetStatusTool.execute(context, { month });
    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({ budgets: [{ spent: totalExpense, remaining: 200_000 - totalExpense }] });
  });

  it("finds matches beyond the old candidate cap and aggregates all matches despite a top-2 list", async () => {
    const { context } = fixture();
    const result = await searchTransactionsTool.execute(context, { from: month + "-01", to: month + "-30", query: "late-page-match", limit: 2 });
    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({
      count: 37, totalMatchedCount: 37, returnedCount: 2, totalExpense: 3_700, truncated: true,
      transactions: [{ id: "tx-1200" }, { id: "tx-1201" }],
    });
  });

  it("preserves stable top-N recent transaction ordering", async () => {
    const { context } = fixture();
    const result = await getRecentTransactionsTool.execute(context, { limit: 2 });
    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject([{ id: "tx-0000" }, { id: "tx-0001" }]);
  });

  it("does not publish any successful UI or AI total after a later page fails", async () => {
    const { context, client } = fixture(true);
    await expect(storage.getTransactionsInRange(month + "-01", month + "-30")).rejects.toThrow("fixture second page failed");
    const budget = await getBudgetStatusTool.execute(context, { month });
    expect(budget).toMatchObject({ ok: false, error: expect.stringContaining("fixture second page failed") });
    expect(budget.data).toBeUndefined();
    const search = await searchTransactionsTool.execute(context, { limit: 2 });
    expect(search.ok).toBe(false);
    expect(search.data).toBeUndefined();
    await expect(buildServerFinanceContext(client, owner)).rejects.toThrow("fixture second page failed");
    await expect(buildAIFinanceRelevantContext({ context, question: "Chi tiêu tháng 2026-11" })).rejects.toThrow("fixture second page failed");
  });

  it("reconciles full AI summary, planner context and UI expense totals", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-28T03:00:00Z"));
    try {
      const { context, client } = fixture();
      const [server, summary, relevant] = await Promise.all([
        buildServerFinanceContext(client, owner),
        getFinancialSummaryTool.execute(context, {}),
        buildAIFinanceRelevantContext({ context, question: "Chi tiêu tháng 2026-11" }),
      ]);
      expect(server.counts.transactions).toBe(count + 1);
      expect(server.totals.currentMonthExpense).toBe(totalExpense);
      expect(summary.ok).toBe(true);
      expect(summary.data).toMatchObject({ expense: totalExpense, income: 0 });
      expect(relevant.snapshot.transactions).toMatchObject({ expense: totalExpense, income: 0 });
      expect((relevant.snapshot.transactions as { recent: unknown[] }).recent).toHaveLength(12);
    } finally {
      vi.useRealTimers();
    }
  });
});
