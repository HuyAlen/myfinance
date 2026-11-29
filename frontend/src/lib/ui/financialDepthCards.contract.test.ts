import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const frontendRoot = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(frontendRoot, file), "utf8");
const css = read("app/financial-depth-cards.css");
const wallet = read("src/components/wallets/WalletsPage.tsx");
const assets = read("src/components/investments/InvestmentsPage.tsx");

describe("MYFINANCE-UI-P3 financial depth card contracts", () => {
  it("loads the depth styles once after UI-P1 and supports dark and forced-color themes", () => {
    const layout = read("app/layout.tsx");
    const marker = 'import "./financial-depth-cards.css";';
    expect(layout.split(marker)).toHaveLength(2);
    expect(layout.indexOf(marker)).toBeGreaterThan(layout.indexOf('import "./premium-visual-motion.css";'));
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain("@media (forced-colors: active)");
  });

  it("opts in the original wallet card and full balance without changing its formula or compact geometry", () => {
    expect(wallet).toContain('data-finance-premium-card="wallet"');
    expect(wallet).toContain('data-finance-depth-card="wallet"');
    expect(wallet).toContain('data-finance-depth-value="wallet" className="mt-2.5 sm:mt-3"');
    expect(wallet).toContain("{formatVND(wallet.balance)}");
    expect(wallet).toContain('width: pct + "%", background: color');
  });

  it("opts in portfolio current value only, preserving profit, ROI and currency formatting", () => {
    expect(assets).toContain('data-finance-depth-card="asset"');
    expect(assets).toMatch(/label="Giá trị hiện tại"\s+value=\{formatMoney\(investment.currentValue\)\}\s+tone="blue"\s+depth/);
    expect(assets).toContain('data-finance-depth-value={depth ? "asset" : undefined}');
    expect(assets).toContain("investment.currentValue - investment.investedAmount");
    expect(assets).toContain("value={formatPercent(roi)}");
    expect(assets).toContain("depth = false");
  });

  it("keeps Forex as-of balances and unavailable/loading states unchanged", () => {
    expect(assets).toContain('data-finance-depth-card="forex"');
    expect(assets).toContain('data-finance-depth-value="forex"');
    expect(assets).toContain("account.hasAsOfPerformance && account.periodBalance !== null");
    expect(assets).toContain("formatMoney(account.periodBalance)");
    expect(assets).toContain("account.historicalBalanceMissing");
    expect(assets).toContain('"Chưa có lịch sử"');
    expect(assets).toContain('"Ngoài kỳ"');
  });

  it("limits the 3D transforms to decorative targets behind fine-pointer and motion preference gates", () => {
    const gate = "@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
    const start = css.indexOf(gate);
    const end = css.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const motion = css.slice(start, end);
    expect(motion.match(/transform:\s*perspective\(/g)).toHaveLength(2);
    expect(motion).toContain("[data-finance-depth-value] > p:first-child::before");
    expect(motion).toContain('[data-finance-depth-card="wallet"]:hover [data-finance-premium-icon]');
    expect(css.slice(0, start)).not.toMatch(/transform:\s*perspective\(/);
    expect(css.slice(end)).not.toMatch(/transform:\s*perspective\(/);
  });

  it("does not create a new stacking context or layout footprint on entity cards", () => {
    const rule = css.match(/\.finance-shell \[data-finance-depth-card\]\s*\{([^}]+)\}/)?.[1] ?? "";
    expect(rule).toContain("background-image:");
    expect(rule).not.toMatch(/(?:transform|translate|perspective|position|z-index|isolation|overflow|padding|margin|width|height|box-shadow|border)\s*:/);
    expect(css).not.toMatch(/\b(?:will-change|backdrop-filter|filter|animation-timeline)\s*:/);
    expect(css).not.toMatch(/animation\s*:[^;]*\binfinite\b/);
    expect(css).toContain('content: "";');
    expect(css).toContain("pointer-events: none;");
  });

  it("exposes existing desktop edit/delete controls to keyboard and wide touch devices", () => {
    expect(wallet).toContain('data-finance-depth-actions="true" className="hidden shrink-0 gap-1.5 opacity-0 transition-opacity sm:flex sm:group-hover:opacity-100"');
    expect(css).toMatch(/:focus-within \[data-finance-depth-actions\]\s*\{\s*opacity: 1;/);
    expect(css).toContain("@media (hover: none), (pointer: coarse)");
    expect(wallet).toContain('aria-haspopup="menu"');
    expect(wallet).toContain('role="menu"');
    expect(wallet).toContain("openEditForm(wallet)");
    expect(wallet).toContain("handleDelete(wallet.id)");
  });
});
