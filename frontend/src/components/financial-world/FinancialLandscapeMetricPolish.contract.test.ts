import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";
import { buildHistoricalLandscape, emptyHistoricalLandscape } from "./financialLandscapeHistory";
import type { NetWorthSnapshot } from "@/src/types/finance";

const noop = () => {};
const input: LandscapeInput = {
  wallets: [{ id: "w", name: "Cash", type: "cash", balance: 1000000 }],
  savings: [], investments: [], debts: [], goals: [],
  goalFundingTransactions: [], forexAccounts: [], forexCashTransactions: [],
  transactions: [], categories: [], savingMovements: [], budgets: [],
  dateRange: { startDate: "2026-11-01", endDate: "2026-11-30" },
  budgetMonth: "2026-11",
};
const live = buildFinancialLandscape(input);
const snapshot: NetWorthSnapshot = {
  id: "record", snapshotMonth: "2026-10-01", capturedAt: "2026-10-20T12:00:00Z",
  cashAndWallets: 200000, savings: 500000, investments: 200000, forex: 100000,
  totalAssets: 1000000, totalDebt: 100000, netWorth: 900000,
};
const history = buildHistoricalLandscape("2026-10", [snapshot], input);
type State = Parameters<typeof FinancialLandscapeView>[0]["state"];
const view = (state: State, historicalMonth: string | null = null, hidden = false, futureMonth = false) =>
  renderToStaticMarkup(createElement(FinancialLandscapeView, {
    state, period: "tháng đang xem", selected: "overview", hidden, historicalMonth, futureMonth,
    onSelect: noop, onToggle: noop, onRefresh: noop, motionEnabled: false, onToggleMotion: noop,
  }));
function card(html: string, id: string) {
  const value = html.match(new RegExp('<button[^>]*data-financial-world-zone="' + id + '"[^>]*>[\\s\\S]*?<\\/button>'))?.[0];
  if (!value) throw new Error("Missing metric " + id);
  return value;
}

describe("Financial landscape metric polish and scope integrity", () => {
  it("distinguishes current balances from recorded historical balances without rounding money", () => {
    expect(card(view({ kind: "ready", data: live }), "overview")).toContain("1.000.000");
    expect(card(view({ kind: "ready", data: live }), "overview")).toContain("Số dư hiện tại");
    const html = view({ kind: "historical", history }, "2026-10");
    expect(card(html, "overview")).toContain("900.000");
    expect(card(html, "overview")).toContain("Số dư đã ghi nhận");
    expect(card(html, "wallets")).toContain("20%");
    expect(html).not.toContain("data-landscape-liquid-fill");
    expect(card(html, "goals")).toContain("Chưa lưu dữ liệu mục tiêu");
  });

  it("uses the same budget severity rules in live and historical mode", () => {
    for (const [over, atLimit, near, tone] of [[0, 0, 0, "positive"], [0, 0, 1, "caution"], [0, 1, 0, "caution"], [1, 0, 0, "warning"]] as const) {
      const budgets = { count: 10, over, atLimit, near };
      for (const html of [
        view({ kind: "ready", data: { ...live, budgets } }),
        view({ kind: "historical", history: { ...history, budgets } }, "2026-10"),
      ]) {
        const budget = card(html, "budgets");
        expect(budget).toContain(over + "/10 vượt mức");
        expect(budget).toContain('data-landscape-metric-tone="' + tone + '"');
      }
    }
  });

  it("does not disclose masked amounts, substitute live values, or report future data", () => {
    const hidden = view({ kind: "historical", history }, "2026-10", true);
    expect(card(hidden, "wallets")).not.toContain("200.000");
    expect(card(hidden, "wallets")).not.toContain("20%");
    expect(card(hidden, "overview")).not.toContain("900.000");
    const missing = view({ kind: "historical", history: emptyHistoricalLandscape("2026-09") }, "2026-09");
    expect(card(missing, "overview")).toContain("—");
    const future = view({ kind: "historical", history: emptyHistoricalLandscape("2026-12") }, "2026-12", false, true);
    expect(card(future, "cashflow")).toContain("Tháng chưa đến");
    expect(card(future, "cashflow")).not.toContain("0 đ");
  });

  it("keeps the dashboard live hero separate from its period history and scopes phone styling", () => {
    const dashboard = readFileSync(path.resolve(__dirname, "../dashboard/DashboardPage.tsx"), "utf8");
    const css = readFileSync(path.resolve(__dirname, "FinancialLandscape.module.css"), "utf8");
    expect(dashboard).toContain('data-dashboard-net-worth-scope="current"');
    expect(dashboard).toContain("Số dư hiện tại, không phụ thuộc kỳ đang xem.");
    expect(dashboard).toContain("formatVND(summary.netWorth)");
    expect(dashboard).toContain("so với bản ghi trước (kỳ xem)");
    expect(css).toContain("@media (max-width: 639px) and (orientation: portrait)");
    expect(css).toContain("grid-column: 1 / -1;");
  });
});
