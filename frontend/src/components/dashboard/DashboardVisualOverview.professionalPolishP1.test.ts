import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BudgetSpending } from "@/src/services/finance/financeCalculations";
import type { Category, Transaction, Wallet } from "@/src/types/finance";
import DashboardVisualOverview, {
  getDashboardWalletVisualRows,
  getDashboardWalletDonutSegments,
  getDashboardWalletDonutSlicePath,
  INITIAL_WALLET_DONUT_INTERACTION,
  getWalletDonutTooltipId,
  reduceWalletDonutInteraction,
  getDashboardExpenseBarScale,
  getDashboardBudgetVisualRows,
  groupDashboardExpenseSlices,
} from "./DashboardVisualOverview";
import { getDashboardWalletDistribution } from "./DashboardVisualMetrics";

describe("MYFINANCE DASHBOARD PROFESSIONAL POLISH P1 visual semantics", () => {
  it("uses each positive wallet's share of all positive balances, never relative to the largest wallet", () => {
    const wallets: Wallet[] = [
      { id: "cash", name: "Tiền mặt", type: "cash", balance: 3_000_000 },
      { id: "bank", name: "Ngân hàng", type: "bank", balance: 1_000_000 },
      { id: "debt", name: "Số dư âm", type: "ewallet", balance: -200_000 },
    ];
    const rows = getDashboardWalletVisualRows(wallets);
    expect(rows.map((row) => ({ id: row.id, balance: row.balance, sharePercent: row.sharePercent })))
      .toEqual([
        { id: "cash", balance: 3_000_000, sharePercent: 75 },
        { id: "bank", balance: 1_000_000, sharePercent: 25 },
      ]);
  });

  it("returns no bogus percentage for zero, empty or invalid wallet amounts", () => {
    const rows = getDashboardWalletVisualRows([
      { id: "zero", name: "Zero", type: "cash", balance: 0 },
      { id: "invalid", name: "Invalid", type: "ewallet", balance: Number.NaN },
      { id: "negative", name: "Negative", type: "bank", balance: -1 },
    ]);
    expect(rows).toEqual([]);
  });

  it("preserves actual budget usage without capping the chart", () => {
    const rows = getDashboardBudgetVisualRows([
      {
        budgetId: "food", categoryId: "food", month: "2026-10", limit: 1_000_000,
        spent: 4_460_000, remaining: -3_460_000, usagePercent: 446,
        isOverBudget: true, overAmount: 3_460_000, status: "over",
      },
      {
        budgetId: "home", categoryId: "home", month: "2026-10", limit: 5_000_000,
        spent: 4_250_000, remaining: 750_000, usagePercent: 85,
        isOverBudget: false, overAmount: 0, status: "near",
      },
    ], [
      { id: "food", name: "Ăn uống", type: "expense" },
      { id: "home", name: "Nhà ở", type: "expense" },
    ]);
    expect(rows.map((row) => ({ percent: row.percent, actualPercent: row.actualPercent })))
      .toEqual([{ percent: 446, actualPercent: 446 }, { percent: 85, actualPercent: 85 }]);
  });

  it("preserves every observed expense cent when grouping a long-tail donut", () => {
    const items = [
      { name: "1", value: 400 },
      { name: "2", value: 300 },
      { name: "3", value: 200 },
      { name: "4", value: 100 },
      { name: "5", value: 90 },
      { name: "6", value: 10 },
    ];
    const grouped = groupDashboardExpenseSlices(items);
    expect(grouped).toEqual([
      ...items.slice(0, 4),
      { name: "Danh mục khác", value: 100, aggregateCount: 2 },
    ]);
  });
  it("renders one shared-axis chart with distinct overage lengths, links and no progress cards", () => {
    const categories = ["Y tế", "Giải trí", "Ăn uống", "Nhà ở", "Ví dụ khác", "Chưa đặt"].map((name, i) => ({
      id: "category-" + i, name, type: "expense" as const,
    }));
    const amounts = [2_004_832, 690_000, 475_000, 300_000, 0, 20_000];
    const budgets: BudgetSpending[] = categories.map((category, i) => {
      const limit = i === 5 ? 0 : 500_000;
      const spent = amounts[i];
      return {
        budgetId: category.id, categoryId: category.id, month: "2026-12",
        spent, limit, remaining: limit - spent, usagePercent: limit ? spent / limit * 100 : 0,
        isOverBudget: limit > 0 && spent > limit,
        overAmount: limit > 0 ? Math.max(0, spent - limit) : 0,
        status: !limit || !spent ? "no-spend" : spent > limit ? "over" : spent >= limit * .85 ? "near" : "on-track",
      };
    });
    const html = renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
      cashFlowChart: null, cashFlowReady: true, spendingReady: true, budgetReady: true,
      walletsReady: true, monthMode: true, year: 2026, month: 12,
      categories, transactions: [], budgetSpending: budgets, wallets: [],
    }));
    expect(html).toContain('data-dashboard-budget-chart="horizontal"');
    expect(html).toContain('data-dashboard-budget-axis="true"');
    expect(html).toContain('data-dashboard-budget-scale="450"');
    expect(html).toContain("Hạn mức 100%");
    expect(html).toContain("401% đã dùng");
    expect(html).toContain("138% đã dùng");
    expect(html).toContain("2.004.832 đ");
    expect(html).toContain("Chưa đặt hạn mức");
    expect((html.match(/data-dashboard-budget-row="true"/g) ?? [])).toHaveLength(5);
    expect((html.match(/data-dashboard-budget-reference="true"/g) ?? [])).toHaveLength(5);
    expect((html.match(/data-dashboard-budget-drilldown="transactions"/g) ?? [])).toHaveLength(6);
    expect(html).not.toContain('role="progressbar"');
    const excess = [...html.matchAll(/data-dashboard-budget-bar="excess"[^>]*style="width:([\d.]+)%"/g)]
      .map((match) => Number(match[1]));
    expect(excess).toHaveLength(2);
    expect(excess[0]).toBeCloseTo((2_004_832 / 500_000 * 100 - 100) / 450 * 100);
    expect(excess[1]).toBeCloseTo(38 / 450 * 100);
    expect(excess[0]).toBeGreaterThan(excess[1]);
    expect(html).toContain('href="/transactions?categoryId=category-0&amp;month=2026-12&amp;type=expense"');
  });

  it("computes contiguous proportional donut arcs without losing the grouped long tail", () => {
    const wallets: Wallet[] = [50, 20, 10, 8, 6, 4, 2].map((balance, i) => ({
      id: "w" + i, name: "Ví " + i, balance, type: "cash",
    }));
    const rows = getDashboardWalletDistribution(getDashboardWalletVisualRows(wallets));
    const segments = getDashboardWalletDonutSegments(rows);
    expect(segments.map(({ startPercent, endPercent }) => [startPercent, endPercent])).toEqual([
      [0, 50], [50, 70], [70, 80], [80, 88], [88, 94], [94, 100],
    ]);
    expect(segments[5].name).toBe("Ví khác");
    expect(new Set(segments.map((segment) => segment.color)).size).toBe(6);
    expect(getDashboardWalletDonutSegments([])).toEqual([]);
    expect(getDashboardWalletDonutSegments(getDashboardWalletVisualRows([wallets[0]]))[0])
      .toMatchObject({ startPercent: 0, endPercent: 100 });
  });

  it("gives each real donut slice an exact annular hit area, including a full-circle wallet", () => {
    expect(getDashboardWalletDonutSlicePath(0, 25)).toBe("M 50 0 A 50 50 0 0 1 100 50 L 80 50 A 30 30 0 0 0 50 20 Z");
    expect(getDashboardWalletDonutSlicePath(25, 100)).toContain("A 50 50 0 1 1");
    expect(getDashboardWalletDonutSlicePath(0, 100)).toContain("A 50 50 0 1 1 50 100 A 50 50 0 1 1 50 0");
    expect(getDashboardWalletDonutSlicePath(0, 100)).toContain("A 30 30 0 1 0 50 80 A 30 30 0 1 0 50 20");
    expect(getDashboardWalletDonutSlicePath(25, 25)).toBe("");
    expect(getDashboardWalletDonutSlicePath(-1, 25)).toBe("");
    expect(getDashboardWalletDonutSlicePath(0, NaN)).toBe("");
  });

  it("previews on mouse hover, restores a pinned wallet after leaving, and dismisses on a second click", () => {
    let state = INITIAL_WALLET_DONUT_INTERACTION;
    expect(getWalletDonutTooltipId(state)).toBeNull();
    state = reduceWalletDonutInteraction(state, { type: "hover", walletId: "momo" });
    expect(getWalletDonutTooltipId(state)).toBe("momo");
    expect(state.selectedWalletId).toBeNull();
    state = reduceWalletDonutInteraction(state, { type: "hover", walletId: "bank" });
    state = reduceWalletDonutInteraction(state, { type: "leave", walletId: "momo" });
    expect(getWalletDonutTooltipId(state)).toBe("bank");
    state = reduceWalletDonutInteraction(state, { type: "leave", walletId: "bank" });
    expect(getWalletDonutTooltipId(state)).toBeNull();

    state = reduceWalletDonutInteraction(state, { type: "toggle", walletId: "momo" });
    expect(state.selectedWalletId).toBe("momo");
    state = reduceWalletDonutInteraction(state, { type: "hover", walletId: "bank" });
    expect(getWalletDonutTooltipId(state)).toBe("bank");
    expect(state.selectedWalletId).toBe("momo");
    state = reduceWalletDonutInteraction(state, { type: "leave", walletId: "bank" });
    expect(getWalletDonutTooltipId(state)).toBe("momo");
    state = reduceWalletDonutInteraction(state, { type: "toggle", walletId: "bank" });
    expect(getWalletDonutTooltipId(state)).toBe("bank");
    expect(state.selectedWalletId).toBe("bank");
    state = reduceWalletDonutInteraction(state, { type: "toggle", walletId: "bank" });
    expect(getWalletDonutTooltipId(state)).toBeNull();
  });

  it("clears both hover and pin on outside dismissal without leaving a stuck tooltip", () => {
    let state = reduceWalletDonutInteraction(INITIAL_WALLET_DONUT_INTERACTION, { type: "toggle", walletId: "momo" });
    state = reduceWalletDonutInteraction(state, { type: "hover", walletId: "bank" });
    expect(getWalletDonutTooltipId(state)).toBe("bank");
    state = reduceWalletDonutInteraction(state, { type: "dismiss" });
    expect(state).toEqual(INITIAL_WALLET_DONUT_INTERACTION);
    expect(getWalletDonutTooltipId(state)).toBeNull();
  });

  it("connects the interaction reducer to SVG pointer and keyboard events while the tooltip cannot intercept slices", () => {
    const source = readFileSync(path.resolve(__dirname, "DashboardVisualOverview.tsx"), "utf8");
    const donut = source.slice(source.indexOf("function WalletBalanceDonut("), source.indexOf("function ExpenseCategoryBarChart("));
    expect(donut).toContain('event.pointerType === "mouse" || event.pointerType === "pen"');
    expect(donut).toContain('onPointerEnter={(event) =>');
    expect(donut).toContain('onPointerLeave={() => dispatchInteraction({ type: "leave", walletId: wallet.id })}');
    expect(donut).toContain('onClick={() => toggleWallet(wallet.id)}');
    expect(donut).toContain('event.key === "Enter" || event.key === " "');
    expect(donut).toContain('event.key === "Escape"');
    expect(donut).toContain('document.addEventListener("pointerdown", handleOutsidePointerDown)');
    expect(donut).toContain('aria-pressed={selected}');
    const tooltip = donut.slice(donut.indexOf('data-dashboard-wallet-tooltip="true"'), donut.indexOf('<span role="status"'));
    expect(tooltip).toContain('data-tooltip-mode={isPinnedTooltip ? "pinned" : "hover"}');
    expect(tooltip).toContain('className="pointer-events-none absolute');
    expect(tooltip).toContain('className="pointer-events-auto');
    expect(tooltip).toContain('onClick={dismissTooltip}');
    expect(donut).not.toContain("focus-visible:stroke-[#183C5A]");
    expect(donut).not.toContain("fill-white/20 stroke-white");
  });

  it("renders the actual wallet donut, exact positive balance and a matching linked legend", () => {
    const wallets: Wallet[] = [
      { id: "momo", name: "Momo Con cái", balance: 750_000, type: "ewallet" },
      { id: "bank", name: "Ngân hàng", balance: 250_000, type: "bank" },
      { id: "negative", name: "Ví âm", balance: -100_000, type: "cash" },
      { id: "zero", name: "Ví trống", balance: 0, type: "cash" },
    ];
    const render = (rows: Wallet[]) => renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
      cashFlowChart: null, cashFlowReady: true, spendingReady: true, budgetReady: true,
      walletsReady: true, monthMode: true, year: 2026, month: 12,
      categories: [], transactions: [], budgetSpending: [], wallets: rows,
    }));
    const html = render(wallets);
    expect(html).toContain('data-dashboard-wallet-donut="true"');
    expect(html).toContain("conic-gradient(#327DE3 0% 75%, #16A39B 75% 100%)");
    const hitAreas = [...html.matchAll(/<path[^>]*data-dashboard-wallet-segment="([^"]+)"[^>]*>/g)];
    expect(hitAreas.map((match) => match[1])).toEqual(["momo", "bank"]);
    for (const [tag] of hitAreas) {
      expect(tag).toContain('role="button"');
      expect(tag).toContain('tabindex="0"');
      expect(tag).toContain('aria-pressed="false"');
      expect(tag).toContain('pointer-events="fill"');
      expect(tag).toContain("outline-none");
      expect(tag).toContain("focus:outline-none");
      expect(tag).toContain("focus-visible:stroke-white");
      expect(tag).toContain("stroke-transparent");
    }
    expect(hitAreas[0][0]).toContain("Momo Con cái: 750.000 đ, 75% tổng số dư dương");
    expect(hitAreas[1][0]).toContain("Ngân hàng: 250.000 đ, 25% tổng số dư dương");
    expect(html).not.toContain('data-dashboard-wallet-tooltip="true"');
    expect(render(wallets.slice(0, 1))).toContain(getDashboardWalletDonutSlicePath(0, 100));
    expect(html).toContain("Tổng số dư dương");
    const total = html.match(/<p[^>]*data-dashboard-wallet-total="true"[^>]*>[^<]*<\/p>/)?.[0];
    expect(total).toContain("1.000.000 đ");
    expect(total).toContain("text-[#1D5DB5]");
    expect(total).toContain("[html[data-theme=dark]_&amp;]:text-[#93C5FD]");
    const css = readFileSync(path.resolve(__dirname, "../../../app/dashboard-professional-polish.css"), "utf8");
    expect(css).toContain('[data-dashboard-polish-amount="true"]:not([data-dashboard-wallet-total="true"])');
    expect(html).toContain("1.000.000 đ");
    expect(html).toContain('data-dashboard-wallet-legend="true"');
    expect(html).toContain("750.000 đ");
    expect(html).toContain("250.000 đ");
    expect(html).toContain('href="/wallets?walletId=momo"');
    expect(html).toContain('href="/wallets?walletId=bank"');
    expect(html).not.toContain('href="/wallets?walletId=negative"');
    expect(html).not.toContain("flex-grow:75");
    expect((html.match(/data-dashboard-wallet-swatch="true"/g) ?? [])).toHaveLength(2);
    expect((html.match(/data-dashboard-wallet-row="true"/g) ?? [])).toHaveLength(2);
    expect(html).toContain("1 ví số dư âm không nằm trong tổng số dư dương");

    const noPositive = render(wallets.slice(2));
    expect(noPositive).not.toContain('data-dashboard-wallet-donut="true"');
    expect(noPositive).toContain("Chưa có ví với số dư dương");
    expect(noPositive).toContain("1 ví số dư âm không nằm trong tổng số dư dương");
  });

  it("uses a zero-based common currency scale and exact proportional lengths on the expense chart", () => {
    const amounts = [6_400_000, 4_200_000, 3_000_000, 2_000_000, 900_000, 800_000];
    const categories: Category[] = amounts.map((_, i) => ({
      id: "category-" + i, name: i === 2 ? "Con Cái (Sữa + Tã + Phát Sinh)" : "Nhóm chi " + i, type: "expense",
      planningGroup: i === 0 ? "fixed" : "variable",
    }));
    const transactions: Transaction[] = amounts.map((amount, i) => ({
      id: "tx-" + i, type: "expense", amount, categoryId: categories[i].id,
      walletId: "wallet", note: "", date: "2026-12-01",
    }));
    const render = (rows: Transaction[]) => renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
      cashFlowChart: null, cashFlowReady: true, spendingReady: true, budgetReady: true,
      walletsReady: true, monthMode: true, year: 2026, month: 12,
      categories, transactions: rows, budgetSpending: [], wallets: [],
    }));

    expect(getDashboardExpenseBarScale([])).toBe(0);
    expect(getDashboardExpenseBarScale([{ name: "invalid", value: NaN }, { name: "zero", value: 0 }])).toBe(0);
    expect(getDashboardExpenseBarScale([{ name: "large", value: 6_400_000 }])).toBe(8_000_000);
    const html = render(transactions);
    expect(html).toContain('data-dashboard-expense-chart="horizontal"');
    expect(html).toContain('data-dashboard-expense-scale="8000000"');
    expect(html).toContain('data-dashboard-expense-axis="true"');
    expect(html).toContain("Số tiền (triệu đồng)");
    expect(html).toContain("17.300.000 đ");
    expect(html).toContain("6.400.000 đ");
    expect(html).toContain("1.700.000 đ");
    expect(html).toContain("Gộp 2 danh mục còn lại");
    expect((html.match(/data-dashboard-expense-chart="horizontal"/g) ?? [])).toHaveLength(1);
    expect((html.match(/data-dashboard-expense-bar-row="true"/g) ?? [])).toHaveLength(5);
    const widths = [...html.matchAll(/data-dashboard-expense-bar="true"[^>]*style="width:([\d.]+)%/g)].map((match) => Number(match[1]));
    expect(widths).toHaveLength(5);
    [80, 52.5, 37.5, 25, 21.25].forEach((expected, index) => expect(widths[index]).toBeCloseTo(expected, 6));
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain("data-dashboard-expense-mobile-meter");
    expect(html).not.toContain("data-dashboard-expense-desktop-composition");
    expect(html).toContain("Tỷ trọng trong tổng chi");
    expect(html).toContain("Con Cái (Sữa + Tã + Phát Sinh)");
    const expense = html.slice(html.indexOf('data-dashboard-insight-card="expenses"'));
    const summary = expense.slice(expense.indexOf('data-dashboard-expense-summary="true"'), expense.indexOf('data-dashboard-expense-chart="horizontal"'));
    expect(summary).toContain('data-dashboard-expense-planning-summary="true"');
    expect(summary).toContain("6.400.000 đ");
    expect(summary).toContain("10.900.000 đ");
    expect(summary).not.toContain("whitespace-nowrap");
    expect(expense).toContain("min-h-6 w-auto");
    expect(expense).not.toContain("min-h-[260px]");
    const axis = expense.match(/<div[^>]*data-dashboard-expense-axis="true"[^>]*>/);
    expect(axis?.[0]).toContain("w-full");
    expect(axis?.[0]).toContain("grid-cols-3");
    const bands = [...expense.matchAll(/<div[^>]*data-dashboard-expense-bar-band="true"[^>]*>/g)];
    expect(bands).toHaveLength(5);
    for (const band of bands) {
      expect(band[0]).toContain("w-full");
      expect(band[0]).toContain("border-x");
    }
    expect((expense.match(/data-dashboard-expense-row-label="true"/g) ?? [])).toHaveLength(5);
    expect(expense).toContain("grid-cols-[minmax(0,1fr)_minmax(0,46%)]");
    expect(expense).not.toContain("grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]");

    expect(render([])).toContain("Chưa có khoản chi thực tế trong kỳ");
    expect(render([])).not.toContain('data-dashboard-expense-chart="horizontal"');
    expect(render(transactions.slice(0, 1))).toContain(">100%");
  });

  it("keeps a single compact annual summary with all amounts and an accessible view switch", () => {
    const html = renderToStaticMarkup(React.createElement(DashboardVisualOverview, {
      cashFlowChart: React.createElement("span", null, "cash-flow chart"),
      cashFlowData: [
        { label: "T1", cashIn: 20_000_000, cashOut: 25_000_000, netCashMovement: -5_000_000 },
        { label: "T2", cashIn: null, cashOut: null, netCashMovement: null },
      ],
      cashFlowReady: true, spendingReady: true, budgetReady: true, walletsReady: true,
      monthMode: true, year: 2026, month: 2,
      categories: [], transactions: [], budgetSpending: [], wallets: [],
    }));
    expect((html.match(/data-dashboard-cashflow-summary="true"/g) ?? [])).toHaveLength(1);
    expect(html).toContain('data-dashboard-cashflow-amount="in"');
    expect(html).toContain('data-dashboard-cashflow-amount="out"');
    expect(html).toContain('data-dashboard-cashflow-amount="net"');
    expect(html).toContain("20.000.000 đ");
    expect(html).toContain("25.000.000 đ");
    expect(html).toContain("-5.000.000 đ");
    expect(html).toContain("text-[#C8536A]");
    expect(html).toContain('data-dashboard-cash-flow-tabs="true"');
    expect(html).toContain("Luồng tiền");
    expect(html).toContain("cash-flow chart");
    expect(html).not.toContain(">Năm 2026<");
  });

});
