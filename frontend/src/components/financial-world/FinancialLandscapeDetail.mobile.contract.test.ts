import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";

const read = (name: string) => readFileSync(path.resolve(__dirname, name), "utf8");
const page = read("FinancialWorldPage.tsx");
const css = read("FinancialLandscape.module.css");
const noop = () => {};
const fixture: LandscapeInput = {
  wallets: [{ id: "cash", name: "Cash", type: "cash", balance: 1026941 }],
  savings: [], investments: [], debts: [], goals: [],
  goalFundingTransactions: [], forexAccounts: [], forexCashTransactions: [],
  transactions: [], categories: [], savingMovements: [], budgets: [],
  dateRange: { startDate: "2026-11-01", endDate: "2026-11-30" },
  budgetMonth: "2026-11",
};
const data = buildFinancialLandscape(fixture);
const renderDetail = (hidden = false, historicalMonth: string | null = null) => {
  const html = renderToStaticMarkup(createElement(FinancialLandscapeView, {
    state: { kind: "ready", data },
    period: "tháng 11 năm 2026",
    selected: "wallets",
    hidden,
    onSelect: noop,
    onToggle: noop,
    onRefresh: noop,
    motionEnabled: false,
    onToggleMotion: noop,
    historicalMonth,
  }));
  const detail = html.match(/<section[^>]*data-landscape-detail="true"[^>]*>[\s\S]*?<\/section>/)?.[0];
  if (!detail) throw new Error("Missing selected-region detail card");
  return detail;
};

describe("Financial Landscape selected-region mobile detail layout", () => {
  it("keeps the full-width text row independent of the action controls", () => {
    expect(css).toContain(".detailBar { display:grid; grid-template-columns:minmax(0,1fr); align-items:start; gap:8px; min-width:0; }");
    expect(css).toContain(".detailText { min-width:0; overflow-wrap:anywhere; }");
    expect(page).toContain('data-landscape-detail-copy="true" aria-live="polite" className={styles.detailText}');
    expect(page).toContain('data-landscape-detail-actions="true" className={styles.detailActions}');
    expect(page).not.toContain('styles.detailBar + " flex');
    expect(css).not.toContain(".detailBar > div:first-child");
  });

  it("provides wrapping two-column controls and one-column controls in very narrow containers", () => {
    expect(css).toContain(".detailActions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr));");
    expect(css).toContain(".detailActions > * { min-width:0; max-width:100%; }");
    expect(css).toContain("min-height:44px; text-align:center; white-space:normal; overflow-wrap:anywhere;");
    expect(css).toMatch(/@container landscape-timeline \(max-width:340px\)\s*\{\s*\.detailActions \{ grid-template-columns:minmax\(0,1fr\); \}/);
    expect(css).toContain(".detailActions > a svg { flex-shrink:0; }");
  });

  it("expands the mobile legend across the action grid and limits the desktop layout to sufficiently wide, tall containers", () => {
    expect(css).toContain(".legend[open] { grid-column:1 / -1; }");
    expect(css).toContain(".legendPanel { position:static; width:100%; max-width:100%; min-width:0;");
    expect(css).toMatch(/@media \(min-width:64rem\) and \(min-height:43rem\)\s*\{\s*@container landscape-timeline \(min-width:640px\)\s*\{\s*\.detailBar \{ grid-template-columns:minmax\(220px,1fr\) auto;/);
    expect(css).toContain(".legendPanel { position:absolute; right:0; bottom:calc(100% + 8px);");
    expect(css).not.toContain("width: min(400px, 80vw); max-height: none");
  });

  it("renders the actual selected liquidity amount and description before the two existing controls", () => {
    const html = renderDetail();
    expect(html).toContain("Thanh khoản");
    expect(html).toContain("1.026.941");
    expect(html).toContain("Tiền trong ví, ngân hàng và ví điện tử có thể sử dụng ngay.");
    expect(html.indexOf('data-landscape-detail-copy="true"')).toBeLessThan(html.indexOf('data-landscape-detail-actions="true"'));
    expect(html.match(/data-financial-world-open="wallets"/g)).toHaveLength(1);
    expect(html).toContain('href="/wallets"');
    expect(html).toContain("Xem chi tiết");
    expect(html).toContain("Chú giải &amp; hiệu ứng");
    expect(html.match(/<details\b/g)).toHaveLength(1);
    expect(html).toContain('aria-live="polite"');
  });

  it("keeps masked amounts and historical navigation semantics intact", () => {
    const hidden = renderDetail(true);
    expect(hidden).toContain("••••••");
    expect(hidden).not.toContain("1.026.941");
    const historical = renderDetail(false, "2026-10");
    expect(historical).toContain("Ví &amp; tài khoản");
    expect(historical).toContain("Mở chức năng");
    expect(historical).not.toContain("1.026.941");
    expect(historical).toContain('href="/wallets"');
  });
});
