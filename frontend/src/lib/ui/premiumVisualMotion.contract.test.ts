import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const frontendRoot = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(frontendRoot, file), "utf8");
const css = read("app/premium-visual-motion.css");

describe("MYFINANCE-UI-P1 premium visual and motion contracts", () => {
  it("loads one opt-in stylesheet after existing theme and polish CSS", () => {
    const layout = read("app/layout.tsx");
    const marker = 'import "./premium-visual-motion.css";';
    expect(layout.split(marker)).toHaveLength(2);
    expect(layout.indexOf(marker)).toBeGreaterThan(layout.indexOf('import "./dashboard-professional-polish.css";'));
    expect(css).toContain(':root[data-theme="dark"]');
  });

  it.each([
    ["wallets/WalletsPage.tsx", "wallet", 'width: pct + "%", background: color'],
    ["savings/SavingsPage.tsx", "saving", 'width: `${progress}%`'],
    ["budgets/BudgetsPage.tsx", "budget", 'width: Math.min(pct, 100) + "%"'],
  ])("opts %s in without replacing its progress formula", (file, variant, formula) => {
    const source = read("src/components/" + file);
    expect(source).toContain('data-finance-premium-card="' + variant + '"');
    expect(source).toContain('data-finance-premium-icon="true"');
    expect(source).toContain('data-finance-premium-progress="true"');
    expect(source).toContain(formula);
  });

  it("keeps static mobile defaults and gates motion on fine pointer plus OS preference", () => {
    expect(css).toContain("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toMatch(/\[data-finance-premium-progress\]\s*\{\s*transition: none;/);
    expect(css).toContain("transition: width 240ms");
    expect(css).not.toMatch(/\b(?:will-change|backdrop-filter|filter|animation-timeline)\s*:/);
    expect(css).not.toMatch(/animation\s*:[^;]*\binfinite\b/);
  });

  it("keeps entity card stacking and semantic borders/rings intact", () => {
    const cardRule = css.match(/\.finance-shell \[data-finance-premium-card\]\s*\{([^}]+)\}/)?.[1] ?? "";
    expect(cardRule).toContain("translate: none;");
    expect(cardRule).toContain("transform: none;");
    expect(cardRule).not.toMatch(/(?:overflow|z-index|isolation|border-color|box-shadow)\s*:/);
    expect(css).not.toMatch(/\.finance-(?:main|header|sidebar|bottom-nav)\b/);
  });

  it("uses an opacity-only entry on the existing shared modal panel", () => {
    const modal = read("src/components/ui/AppModal.tsx");
    expect(modal).toContain('data-finance-premium-modal="true"');
    expect(modal).toContain('aria-modal="true"');
    expect(css).toContain("@keyframes finance-premium-modal-enter");
    const animation = css.slice(css.indexOf("@keyframes finance-premium-modal-enter"), css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(animation).toContain("opacity: 1");
    expect(animation).not.toContain("transform:");
  });
});
