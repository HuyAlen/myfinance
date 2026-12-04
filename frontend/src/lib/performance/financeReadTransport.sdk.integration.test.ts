import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { readCompleteRows } from "../finance/readCompleteRows";
import { createFinanceReadTransport } from "./financeReadTransport";

const root = "https://finance-perf-fixture.invalid";
const owner = "fixture-owner";
const domains = ["wallets", "savings", "categories", "transactions"];
const entries = Array.from({ length: 1_237 }, (_, i) => ({
  id: String(i).padStart(5, "0"), user_id: owner, amount: i + 1,
}));

function makeFixture(coalesce: boolean) {
  const network: typeof fetch = vi.fn(async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    // Keep independent SDK consumers overlapping, without asserting wall time.
    await new Promise<void>((resolve) => setTimeout(resolve, 15));
    const domain = url.pathname.split("/").at(-1);
    expect(url.origin).toBe(root);
    expect(domains).toContain(domain);
    expect(url.searchParams.get("user_id")).toBe("eq." + owner);
    expect(req.headers.get("prefer")).toContain("count=exact");
    const rows = domain === "transactions" ? entries : entries.slice(0, 10);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Number(url.searchParams.get("limit") ?? 500);
    const page = rows.slice(offset, offset + limit);
    return Response.json(page, {
      headers: { "content-range": page.length ? offset + "-" + (offset + page.length - 1) + "/" + rows.length : "*/" + rows.length },
    });
  });
  const client = createClient(root, "fixture-anon-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: coalesce ? createFinanceReadTransport(root, network) : network },
  });
  return { client, network };
}

describe("Performance V2 actual SDK request-count benchmark", () => {
  it("preserves independent results and exact counts while reducing concurrent shared reads from 12 to 4", async () => {
    const run = async (coalesce: boolean) => {
      const { client, network } = makeFixture(coalesce);
      const requests = Array.from({ length: 3 }, () => domains.map(table =>
        client.from(table).select("id,user_id,amount", { count: "exact" })
          .eq("user_id", owner).order("id").range(0, 9),
      )).flat();
      const responses = await Promise.all(requests);
      expect(responses.every(r => r.error === null && r.data?.length === 10)).toBe(true);
      return { results: responses.map(r => ({ data: r.data, count: r.count })), calls: vi.mocked(network).mock.calls.length };
    };
    const baseline = await run(false);
    const candidate = await run(true);
    expect(candidate.results).toEqual(baseline.results);
    expect(baseline.calls).toBe(12);
    expect(candidate.calls).toBe(4);
  });

  it("preserves complete paginated collections and never aliases different query ranges", async () => {
    const { client, network } = makeFixture(true);
    const query = () => client.from("transactions").select("id,user_id,amount", { count: "exact" })
      .eq("user_id", owner).order("id");
    const [first, second] = await Promise.all([readCompleteRows(query()), readCompleteRows(query())]);
    expect(first).toEqual({ data: entries, error: null });
    expect(second).toEqual(first);
    expect(vi.mocked(network).mock.calls.length).toBe(3);
  });
});
