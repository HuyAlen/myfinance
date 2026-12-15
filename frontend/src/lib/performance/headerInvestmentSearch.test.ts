import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadHeaderInvestmentSearch, takeHeaderSearchMatches } from "./headerInvestmentSearch";

describe("P2 demand-loaded Header search", () => {
  it("loads both search-only domains and rejects a failed domain", async () => {
    const investments = vi.fn(async () => []);
    const forex = vi.fn(async () => []);
    expect(investments).not.toHaveBeenCalled();
    expect(forex).not.toHaveBeenCalled();
    expect(await loadHeaderInvestmentSearch(investments, forex)).toEqual({ investments: [], forexAccounts: [] });
    expect(investments).toHaveBeenCalledTimes(1);
    expect(forex).toHaveBeenCalledTimes(1);
    forex.mockRejectedValueOnce(new Error("offline"));
    await expect(loadHeaderInvestmentSearch(investments, forex)).rejects.toThrow("offline");
  });
  it("stops a large transaction search after the same first two results", () => {
    const rows = Array.from({ length: 10000 }, (_, index) => ({ id: index, note: index % 3 === 0 ? "coffee" : "food" }));
    const matches = vi.fn((row: (typeof rows)[number]) => row.note === "coffee");
    expect(takeHeaderSearchMatches(rows, matches, 2)).toEqual(rows.filter(row => row.note === "coffee").slice(0, 2));
    expect(matches).toHaveBeenCalledTimes(4);
    expect(takeHeaderSearchMatches(rows, row => row.note === "missing", 2)).toEqual([]);
  });
  it("keeps all seven notification dependencies, including wallets, offloads both search-only reads, and checks scope/revision", () => {
    const source = readFileSync(path.resolve(__dirname, "../../components/layout/Header.tsx"), "utf8");
    const begin = source.indexOf("const reloadHeaderData = useCallback");
    const end = source.indexOf("const reloadHeaderDataRef", begin);
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(begin);
    const reload = source.slice(begin, end);
    for (const read of ["getTransactions", "getWallets", "getCategories", "getGoals", "getBudgets", "getDebts", "getSavings"]) expect(reload).toContain(read + "()");
    expect(reload).not.toContain("getInvestments()");
    expect(reload).not.toContain("getForexAccounts()");
    expect(source).toContain("if (!showDrop || !notificationScope) return;");
    expect(source).toContain("scopeRevision === getFinanceScopeRevision()");
    expect(source).toContain("notifDataScope === notificationScope && searchInvestmentReady");
    expect(source).toContain("investmentSearch.revision === investmentSearchRevision");
    expect(source).toContain('["investments", "forex_accounts"],');
    expect(source).toContain("requestSearchRefresh,");
  });
});
