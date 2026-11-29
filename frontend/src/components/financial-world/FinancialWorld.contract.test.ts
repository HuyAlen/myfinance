import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FinancialWorldPage from "./FinancialWorldPage";
import FinancialWorldBuilding from "./FinancialWorldBuilding";
import { DEFAULT_FINANCIAL_WORLD_ZONE, FINANCIAL_WORLD_ZONES, getFinancialWorldZone } from "./financialWorldZones";
import { MOBILE_MORE_ROUTES, isMobileMorePath } from "../layout/mobileNavigation";

const root = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const page = read("src/components/financial-world/FinancialWorldPage.tsx");
const art = read("src/components/financial-world/FinancialWorldBuilding.tsx");

describe("MYFINANCE-UI-P5 financial world navigation", () => {
  it("maps six distinct districts to existing first-party routes", () => {
    expect(FINANCIAL_WORLD_ZONES.map((zone) => zone.href)).toEqual(["/wallets", "/savings", "/investments", "/budgets", "/", "/goals"]);
    expect(new Set(FINANCIAL_WORLD_ZONES.map((zone) => zone.id)).size).toBe(6);
    for (const zone of FINANCIAL_WORLD_ZONES) {
      expect(existsSync(path.join(root, "app", zone.href === "/" ? "" : zone.href.slice(1), "page.tsx"))).toBe(true);
      expect(getFinancialWorldZone(zone.id)).toBe(zone);
    }
    expect(getFinancialWorldZone(DEFAULT_FINANCIAL_WORLD_ZONE).href).toBe("/");
  });

  it("uses the existing authenticated AppShell and one new menu entry per navigation surface", () => {
    const route = read("app/financial-world/page.tsx");
    expect(route).toContain("<AppShell>");
    expect(route).toContain("<FinancialWorldPage />");
    expect(read("src/components/layout/Sidebar.tsx").match(/href: "\/financial-world"/g)).toHaveLength(1);
    expect(MOBILE_MORE_ROUTES.filter((href) => href === "/financial-world")).toHaveLength(1);
    expect(isMobileMorePath("/financial-world")).toBe(true);
    expect(read("src/components/layout/Header.tsx")).toContain('"/financial-world": { title: "Thế giới tài chính"');
  });

  it("server-renders all six selectable regions and the selected real destination", () => {
    const html = renderToStaticMarkup(createElement(FinancialWorldPage));
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(6);
    expect(html).toContain('data-financial-world-open="overview"');
    expect(html).toContain('href="/"');
    expect(html).toContain("Mở khu vực");
    expect(html).toContain("Kích thước và màu sắc không thể hiện số dư");
    expect(html).toContain("Không gian 3D");
    expect(html).toContain("Danh sách");
  });

  it.each(FINANCIAL_WORLD_ZONES)("renders decorative isometric art for $id without interactive SVG controls", (zone) => {
    const html = renderToStaticMarkup(createElement(FinancialWorldBuilding, { zone }));
    expect(html).toContain('viewBox="0 0 180 124"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('focusable="false"');
    expect(html).not.toMatch(/<a\s|<script|<foreignObject|<image/);
  });

  it("uses native interactive state, list links, focus rings and normal responsive flow", () => {
    expect(page).toContain("onClick={() => setSelected(zone.id)}");
    expect(page).toContain('onClick={() => setView("list")}');
    expect(page).toContain("aria-pressed={selected === zone.id}");
    expect(page).toContain('aria-live="polite"');
    expect(page).toContain("href={active.href}");
    expect(page).toContain("href={zone.href}");
    expect(page).toContain("prefetch={false}");
    expect(page).toContain("grid-cols-2 gap-2 sm:grid-cols-3");
    expect(page).toContain("focus-visible:outline-2");
    expect(page).toContain("min-h-11");
    expect(page).not.toMatch(/overflow-[xy]-auto|fixed inset|touch-none/);
  });

  it("adds no page-level finance reads, mutations, persistence or continuous rendering loop", () => {
    const sources = page + art + read("src/components/financial-world/financialWorldZones.ts");
    expect(sources).not.toMatch(/financeStorage|financeCalculations|supabase|fetch\(|localStorage|sessionStorage|requestAnimationFrame|setInterval|<canvas|WebGL/);
    expect(art).toContain('data-financial-world-art="true"');
    expect(art).toContain("export default memo(FinancialWorldBuilding)");
    const motion = read("app/premium-accessibility.css");
    expect(motion).toContain("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(motion).toContain("[data-financial-world-zone]:hover [data-financial-world-art]");
  });
});
