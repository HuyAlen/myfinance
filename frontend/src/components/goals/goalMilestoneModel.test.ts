import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GoalMilestoneJourney from "./GoalMilestoneJourney";
import { buildGoalMilestoneModel } from "./goalMilestoneModel";

const result = (currentAmount: number, targetAmount = 100, ready = true) =>
  buildGoalMilestoneModel(targetAmount, currentAmount, ready);

describe("MYFINANCE-UI-P4 goal milestones", () => {
  it.each([0, 24.999, 25, 49.999, 50, 74.999, 75, 99.5, 99.999, 100, 125])("uses exact amount thresholds at %s percent", (current) => {
    const model = result(current);
    expect(model.state).toBe("ready");
    if (model.state !== "ready") throw new Error("Expected ready model");
    expect(model.milestones.map((m) => m.reached)).toEqual([25, 50, 75, 100].map((threshold) => current >= threshold));
    expect(model.next).toBe([25, 50, 75, 100].find((threshold) => current < threshold) ?? null);
    expect(model.complete).toBe(current >= 100);
  });

  it("uses the effective amount and recalculates after a balance decrease", () => {
    expect(result(750_000, 1_000_000)).toMatchObject({ state: "ready", next: 100 });
    expect(result(490_000, 1_000_000)).toMatchObject({ state: "ready", next: 50, milestones: [{ percent: 25, reached: true, remaining: 0 }, { percent: 50, reached: false, remaining: 10_000 }, { percent: 75, reached: false, remaining: 260_000 }, { percent: 100, reached: false, remaining: 510_000 }] });
  });

  it("keeps fractional threshold gaps precise until formatting", () => {
    expect(result(25, 101)).toMatchObject({ state: "ready", next: 25, milestones: [{ percent: 25, reached: false, remaining: 0.25 }, { percent: 50, reached: false, remaining: 25.5 }, { percent: 75, reached: false, remaining: 50.75 }, { percent: 100, reached: false, remaining: 76 }] });
  });

  it.each([[100, 0], [100, -1], [100, Infinity], [100, NaN], [-1, 100], [Infinity, 100], [NaN, 100]])("fails closed for invalid amount %s or target %s", (current, target) => {
    expect(result(current, target)).toEqual({ state: "unavailable" });
  });

  it("does not confirm cached achievements during a loading/error state", () => {
    expect(result(100, 100, false)).toEqual({ state: "unavailable" });
    const html = renderToStaticMarkup(createElement(GoalMilestoneJourney, { targetAmount: 100, currentAmount: 100, ready: false }));
    expect(html).toContain('data-goal-journey="unavailable"');
    expect(html).not.toContain('data-goal-milestone="reached"');
    expect(html).not.toContain("Đủ số tiền mục tiêu");
  });

  it("renders native accessible milestone buttons and the actual next amount", () => {
    const html = renderToStaticMarkup(createElement(GoalMilestoneJourney, { targetAmount: 1_000_000, currentAmount: 495_000, ready: true }));
    expect((html.match(/data-goal-milestone="reached"/g) ?? []).length).toBe(1);
    expect((html.match(/data-goal-milestone="pending"/g) ?? []).length).toBe(3);
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect(html).toContain('aria-label="Mốc 50 phần trăm, chưa đạt"');
    expect(html).toContain("5.000 đ");
  });

  it("renders completion only for an actually funded goal", () => {
    const render = (currentAmount: number) => renderToStaticMarkup(createElement(GoalMilestoneJourney, { targetAmount: 100, currentAmount, ready: true }));
    expect(render(99.5)).not.toContain("Đủ số tiền mục tiêu");
    expect(render(100)).toContain("Đủ số tiền mục tiêu");
    expect((render(100).match(/data-goal-milestone="reached"/g) ?? []).length).toBe(4);
  });
});

describe("MYFINANCE-UI-P4 integration contracts", () => {
  const page = readFileSync(path.resolve(__dirname, "GoalsPage.tsx"), "utf8");
  const css = readFileSync(path.resolve(__dirname, "../../../app/goal-milestone-journey.css"), "utf8");
  const layout = readFileSync(path.resolve(__dirname, "../../../app/layout.tsx"), "utf8");
  const component = readFileSync(path.resolve(__dirname, "GoalMilestoneJourney.tsx"), "utf8");
  it("uses the authoritative funding snapshot without modifying CRUD or original progress", () => {
    expect(page).toContain("calculateGoalFundingSnapshot({");
    expect(page).toContain("targetAmount={g.targetAmount}");
    expect(page).toContain("currentAmount={g.effectiveCurrentAmount}");
    expect(page).toContain("ready={!isLoadingGoals && !goalsLoadError}");
    expect(page).toContain('width: Math.min(g.pct, 100) + "%"');
    expect(page).toContain("await deleteGoal(id)");
    expect(page).toContain('data-finance-premium-card="goal"');
    expect(page).toContain('data-finance-premium-progress="true"');
  });
  it("has theme-aware, decorative-only motion and no autonomous rewards", () => {
    expect(layout).toContain('import "./goal-milestone-journey.css";');
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    const gate = css.indexOf("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(gate).toBeGreaterThan(-1);
    expect(css.slice(0, gate)).not.toContain("perspective(");
    expect(css.slice(gate)).toContain("[data-goal-milestone-emblem]");
    expect(css).not.toMatch(/@keyframes|will-change|backdrop-filter|animation:\s*[^;]*infinite/);
    expect(component).not.toMatch(/localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|<canvas/);
    expect(component).toContain('aria-live="polite"');
    expect(component).toContain("min-h-11");
  });
});
