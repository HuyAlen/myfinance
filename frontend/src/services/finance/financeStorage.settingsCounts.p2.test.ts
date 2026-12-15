import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  actor: "actor-1",
  owner: "finance-owner",
  revision: 1,
  from: vi.fn(),
  session: vi.fn(),
}));
vi.mock("@/src/lib/supabase", () => ({
  supabase: { from: fixture.from, auth: { getSession: fixture.session } },
}));
vi.mock("@/src/services/finance/householdService", () => ({
  getCachedFinanceOwnerUserId: () => fixture.owner,
  getFinanceScopeRevision: () => fixture.revision,
}));

const { getFinanceRowCount } = await import("./financeStorage");
const domains = ["wallets", "categories", "transactions", "debts", "goals", "budgets", "investments", "savings", "forex_accounts"] as const;
const root = "https://finance-counts-fixture.invalid";
beforeEach(() => {
  fixture.actor = "actor-1";
  fixture.owner = "finance-owner";
  fixture.revision = 1;
  fixture.session.mockReset().mockImplementation(async () => ({ data: { session: { user: { id: fixture.actor } } } }));
  fixture.from.mockReset();
});

function sdkFixture(mode: "ok" | "missing" | "error" | "switch" = "ok") {
  const network = vi.fn<typeof fetch>(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const table = url.pathname.split("/").at(-1);
    expect(request.method).toBe("HEAD");
    expect(url.searchParams.get("select")).toBe("id");
    expect(url.searchParams.get("user_id")).toBe("eq.finance-owner");
    expect(request.headers.get("prefer")).toContain("count=exact");
    expect(url.searchParams.has("offset")).toBe(false);
    expect(url.searchParams.has("limit")).toBe(false);
    if (table === "categories") expect(url.searchParams.get("id")).toBe("not.in.(saving-demo,trading-capital)");
    if (table === "transactions" || table === "budgets") expect(url.searchParams.get("or")).toBe("(categoryId.is.null,categoryId.not.in.(saving-demo,trading-capital))");
    if (mode === "error") return new Response(null, { status: 400, statusText: "Bad Request" });
    if (mode === "switch") { fixture.owner = "another-owner"; fixture.revision++; }
    const count = table === "transactions" ? 1237 : table === "savings" ? 0 : 10;
    return new Response(null, { status: 200, headers: mode === "missing" ? {} : { "content-range": "*/" + count } });
  });
  const client = createClient(root, "fixture-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: network },
  });
  fixture.from.mockImplementation((table: string) => client.from(table));
  return network;
}

describe("P2 Settings exact counts via actual Supabase SDK", () => {
  it("uses nine count-only HEADs with owner and legacy category filters; no row payload or pagination", async () => {
    const network = sdkFixture();
    const counts = await Promise.all(domains.map(getFinanceRowCount));
    expect(counts).toEqual([10, 10, 1237, 10, 10, 10, 10, 0, 10]);
    expect(network).toHaveBeenCalledTimes(9);
  });
  it("rejects missing count or server failure, instead of reporting zero", async () => {
    sdkFixture("missing");
    await expect(getFinanceRowCount("transactions")).rejects.toThrow();
    sdkFixture("error");
    await expect(getFinanceRowCount("transactions")).rejects.toThrow();
  });
  it("discards a count when the finance scope changes while reading", async () => {
    sdkFixture("switch");
    await expect(getFinanceRowCount("transactions")).rejects.toThrow("Không gian tài chính đã thay đổi");
  });
  it("does not query without an authenticated session", async () => {
    const network = sdkFixture();
    fixture.session.mockResolvedValue({ data: { session: null } });
    await expect(getFinanceRowCount("transactions")).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
});
