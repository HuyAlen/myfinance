import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { getLandscapeVisual } from "./financialLandscapeVisual";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";
import { FINANCIAL_WORLD_ZONES } from "./financialWorldZones";
import { MOBILE_MORE_ROUTES, isMobileMorePath } from "../layout/mobileNavigation";

const root = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const page = read("src/components/financial-world/FinancialWorldPage.tsx");
const loader = read("src/components/financial-world/loadFinancialLandscape.ts");
const noop = () => {};
const empty: LandscapeInput = {
  wallets: [], savings: [], investments: [], debts: [], goals: [],
  goalFundingTransactions: [], forexAccounts: [], forexCashTransactions: [],
  transactions: [], categories: [], savingMovements: [], budgets: [],
  dateRange: { startDate: "2026-11-01", endDate: "2026-11-30" }, budgetMonth: "2026-11",
};
const data = buildFinancialLandscape({
  ...empty,
  wallets: [{ id: "cash", name: "Wallet", type: "cash", balance: 123456789 }],
  savings: [{ id: "reserve", name: "Reserve", type: "emergency_fund", balance: 1000000 }],
  debts: [{ id: "d", name: "Debt", totalAmount: 500000, remainingAmount: 500000 }],
  investments: [{ id: "i", name: "Gold", type: "gold", investedAmount: 1000000, currentValue: 2000000 }],
  goals: [{ id: "g", name: "Goal", currentAmount: 200, targetAmount: 1000 }],
});
const view = (state: Parameters<typeof FinancialLandscapeView>[0]["state"], hidden = false) =>
  renderToStaticMarkup(createElement(FinancialLandscapeView, { state, hidden, period: "tháng 11 năm 2026", selected: "overview", onSelect: noop, onToggle: noop, onRefresh: noop, motionEnabled: true, onToggleMotion: noop }));

describe("Financial Landscape 3D overview", () => {
  it("keeps the existing authenticated route and real module destinations", () => {
    expect(new Set(FINANCIAL_WORLD_ZONES.map((zone) => zone.id)).size).toBe(8);
    for (const zone of FINANCIAL_WORLD_ZONES) {
      expect(existsSync(path.join(root, "app", zone.href === "/" ? "" : zone.href.slice(1), "page.tsx"))).toBe(true);
    }
    expect(read("app/financial-world/page.tsx")).toContain("<AppShell>");
    expect(read("src/components/layout/Sidebar.tsx").match(/href: "\/financial-world"/g)).toHaveLength(1);
    expect(MOBILE_MORE_ROUTES.filter((href) => href === "/financial-world")).toHaveLength(1);
    expect(isMobileMorePath("/financial-world")).toBe(true);
    expect(read("src/components/layout/Header.tsx")).toContain('"/financial-world": { title: "Bức tranh tài chính"');
  });

  it("renders one landscape, eight selectable regions and actual values together", () => {
    const html = view({ kind: "ready", data });
    expect(html.match(/data-landscape-scene="true"/g)).toHaveLength(1);
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).toContain('data-financial-world-open="overview"');
    expect(html).toContain("Bức tranh tài chính");
    expect(html).toContain("125.956.789");
    expect(html).toContain("123.456.789");
    expect(html).toContain("1.000.000");
    expect(html).toContain("2.000.000");
    expect(html).toContain("500.000");
    expect(html).toContain("20%");
    expect(html).toContain("Chưa lập ngân sách");
  });

  it("never displays previous values or false zeros on loading and error", () => {
    for (const kind of ["loading", "error"] as const) {
      const html = view({ kind });
      expect(html).not.toContain("123.456.789");
      expect(html).not.toContain("0 đ");
      expect(html).toContain("—");
    }
  });

  it("masks money, counts and data-driven scene state", () => {
    const html = view({ kind: "ready", data }, true);
    expect(html).toContain("••••••");
    expect(html).not.toContain("123.456.789");
    expect(html).not.toContain("125.956.789");
    expect(html).not.toContain("20%");
  });

  it("keeps the scene decorative and native controls accessible", () => {
    const html = renderToStaticMarkup(createElement(FinancialLandscapeScene, { visual: getLandscapeVisual(null, false) }));
    expect(html).toContain('viewBox="0 0 1000 520"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/<a\s|<script|<foreignObject|<image/);
    expect(page).toContain("onClick={() => onSelect(zone.id)}");
    expect(page).toContain("aria-pressed={selected === zone.id}");
    expect(page).toContain("focus-visible:outline-2");
    expect(page).toContain("min-h-11");
    expect(page).toContain("styles.label");
    expect(page).not.toContain("zone.marker");
    expect(page).toContain("prefetch={false}");
  });

  it("guards scope and period, uses read-only services and isolates WebGL in a lazy renderer", () => {
    expect(page).toContain("key={JSON.stringify([user.id, financeOwnerUserId");
    expect(loader).toContain("getCachedFinanceOwnerUserId(userId) !== ownerId");
    expect(loader).toContain("getTransactionsInRange(start, end)");
    expect(loader).toContain("getSavingTransactionsInRange(start, end)");
    expect(loader).not.toMatch(/\.insert\(|\.update\(|\.delete\(|\.upsert\(|\.rpc\(/);
    expect(page).not.toMatch(/localStorage|sessionStorage|requestAnimationFrame|setInterval|<canvas|WebGLRenderer|from\s+["']three["']/);
    const webgl = read("src/components/financial-world/FinancialLandscapeWebGL.tsx");
    const engine = read("src/components/financial-world/landscape3DEngine.js");
    expect(webgl).toContain('import("./landscape3DEngine")');
    expect(webgl).not.toMatch(/localStorage|sessionStorage|requestAnimationFrame|setInterval|from\s+["']three["']/);
    expect(engine).toContain("new THREE.WebGLRenderer");
    expect(engine).toContain("cancelAnimationFrame(frame)");
    expect(engine).toContain("renderer.dispose()");
    expect(engine).not.toMatch(/localStorage|sessionStorage|setInterval/);
    expect(view({ kind: "ready", data })).not.toMatch(/<canvas/);
  });
});
