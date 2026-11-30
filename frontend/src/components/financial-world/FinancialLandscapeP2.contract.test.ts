import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { FINANCIAL_WORLD_ZONES } from "./financialWorldZones";
import { getLandscapeVisual } from "./financialLandscapeVisual";

const css = readFileSync(path.resolve(__dirname, "FinancialLandscape.module.css"), "utf8");
const page = readFileSync(path.resolve(__dirname, "FinancialWorldPage.tsx"), "utf8");
describe("P2 immersive scene", () => {
  it("anchors eight distinct labels to artwork rather than stretching overlay cards", () => {
    expect(new Set(FINANCIAL_WORLD_ZONES.map((zone) => JSON.stringify(zone.anchor.point))).size).toBe(8);
    for (const { anchor } of FINANCIAL_WORLD_ZONES) {
      expect(anchor.x).toBeGreaterThan(0);
      expect(anchor.x).toBeLessThan(1000);
      expect(anchor.y).toBeGreaterThan(0);
      expect(anchor.y).toBeLessThan(520);
    }
    expect(page).not.toContain("xl:grid-rows-3");
    expect(page).not.toContain("zone.marker");
    expect(css).toContain("width: 19%");
    expect(css).toContain("width: min(100%, 1060px)");
  });
  it("uses a container-width breakpoint and native mobile grid", () => {
    expect(css).toContain("container-type: inline-size");
    expect(css).toContain("@container (min-width: 880px)");
    expect(css).toContain("repeat(2, minmax(0, 1fr))");
    expect(css).toContain("@container (max-width: 340px)");
    expect(css).toContain("min-height: 44px");
  });
  it("keeps missing and masked visual gauges neutral", () => {
    const html = renderToStaticMarkup(createElement(FinancialLandscapeScene, { visual: getLandscapeVisual(null, false) }));
    expect(html).not.toContain("data-landscape-liquid-fill");
    expect(html).not.toContain("data-landscape-goal-fill");
    expect(html).toContain("aria-hidden");
    expect(html).not.toMatch(/<canvas|<image|<foreignObject|<script/);
    expect(Buffer.byteLength(html, "utf8")).toBeLessThan(32 * 1024);
  });
  it("keeps river motion paused by default, explicitly gated and reduced-motion-safe", () => {
    expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
    expect(css).toContain("animation: landscape-flow 2.4s linear infinite");
    expect(css).toContain("animation-play-state: paused");
    expect(css).toContain('[data-landscape-motion="running"]');
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).not.toMatch(/will-change|backdrop-filter/);
    expect(css).toContain(":focus-visible");
    expect(css).toContain("@media (forced-colors: active)");
  });
});
