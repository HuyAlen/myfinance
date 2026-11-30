import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import { getLandscapeVisual } from "./financialLandscapeVisual";
const read = (name: string) => readFileSync(path.resolve(__dirname, name), "utf8");
const css = read("FinancialLandscape.module.css");
const hook = read("useLandscapeMotion.ts");
const page = read("FinancialWorldPage.tsx");
const noop = () => {};
const view = (motionEnabled: boolean) => renderToStaticMarkup(createElement(FinancialLandscapeView, {
  state: { kind: "loading" }, selected: "overview", period: "tháng 11", hidden: false,
  onSelect: noop, onToggle: noop, onRefresh: noop, motionEnabled, onToggleMotion: noop,
}));
describe("P3 living landscape", () => {
  it("renders a native pause/play control and starts static during SSR", () => {
    expect(view(true)).toContain('aria-label="Chuyển động 3D" aria-pressed="true"');
    expect(view(false)).toContain('aria-label="Chuyển động 3D" aria-pressed="false"');
    expect(view(true)).toContain("Tắt chuyển động");
    expect(view(false)).toContain("Bật chuyển động");
    expect(view(true)).toContain('data-landscape-motion="paused"');
    expect(view(true).match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(Buffer.byteLength(view(true), "utf8")).toBeLessThan(64 * 1024);
  });
  it("pauses offscreen, in hidden documents and for reduced motion, with cleanup", () => {
    expect(hook).toContain("new IntersectionObserver");
    expect(hook).toContain("entry.intersectionRatio >= .2");
    expect(hook).toContain('document.visibilityState === "visible"');
    expect(hook).toContain('preference.addEventListener("change", sync)');
    expect(hook).toContain("observer.disconnect()");
    expect(hook).toContain('document.removeEventListener("visibilitychange", sync)');
    expect(hook).toContain('preference.removeEventListener("change", sync)');
    expect(hook).not.toMatch(/setInterval|requestAnimationFrame/);
  });
  it("keeps the art and HTML labels in one tilted plane with desktop-only pointer input", () => {
    expect(page).toContain("className={styles.depthPlane}");
    expect(page).toContain("onPointerMove={onPointerMove}");
    expect(page).toContain("onPointerLeave={resetTilt}");
    expect(page).toContain("onPointerCancel={resetTilt}");
    expect(page).toContain('event.pointerType !== "mouse"');
    expect(page).toContain("const stageRef = useRef<HTMLDivElement>(null)");
    expect(page).toContain("ref={stageRef}");
    expect(page).toContain("useLandscapeMotion(motionEnabled, stageRef)");
    expect(hook).not.toContain("return { stageRef");
    expect(css).toContain("perspective(1300px) rotateX(");
    expect(css).toContain("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(css).toContain("@media (hover: none), (pointer: coarse)");
    expect(css).toContain("animation-play-state: paused");
    expect(css).toContain("animation-play-state: running");
  });
  it("renders ambient artwork without leaking hidden budget or share signals", () => {
    const neutral = getLandscapeVisual(null, false);
    const html = renderToStaticMarkup(createElement(FinancialLandscapeScene, { visual: neutral, selected: "goals" }));
    expect(html).toContain('data-landscape-selection="true"');
    expect(html).not.toContain("data-landscape-budget-alert");
    expect(html).not.toContain("data-landscape-liquid-fill");
    expect(html).not.toContain("data-landscape-goal-fill");
    const active = renderToStaticMarkup(createElement(FinancialLandscapeScene, { visual: { ...neutral, budgetWarning: true, flow: "positive" } }));
    expect(active).toContain('data-landscape-budget-alert="true"');
    expect(active).not.toMatch(/<canvas|<script|<image|<foreignObject/);
  });
});
