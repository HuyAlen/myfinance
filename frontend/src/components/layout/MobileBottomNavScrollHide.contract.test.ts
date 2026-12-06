import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8");

const shell = read("src/components/layout/AppShell.tsx");
const controller = read("src/components/layout/MobileBottomNavScrollHide.tsx");
const css = read("src/components/layout/MobileBottomNavScrollHide.module.css");
const nav = read("src/components/layout/BottomNav.tsx");

describe("P17 mobile bottom navigation reliability contract", () => {
  it("preserves AppShell integration, modal awareness and the actual scroll owner", () => {
    expect(shell).toContain('import MobileBottomNavScrollHide from "./MobileBottomNavScrollHide";');
    expect(shell).toContain("<MobileBottomNavScrollHide");
    expect(shell).toContain("onMoreMenuOpenChange={setMoreMenuOpen}");
    expect(shell).toContain("holdVisible={shellChromeOverlayOpen || sidebarOpen}");
    expect(shell).toContain('className="finance-main ');
    expect(shell).toContain("--mobile-bottom-nav-height");
  });

  it("retires auto-hide and all imperative scroll-based interaction locks", () => {
    expect(controller).toContain('data-hidden="false"');
    expect(controller).not.toMatch(/\b(inert\s*=|MutationObserver|setHidden\(|addEventListener\(|findMobileBottomBar)\b/);
    expect(css).toContain("display: contents;");
    expect(css).not.toMatch(/(?:translate|transform|pointer-events|visibility)\s*:/);
  });

  it("keeps native links, More dialog, safe area and mobile breakpoint", () => {
    expect(controller).toContain('import BottomNav from "./BottomNav"');
    expect(controller).toContain("<BottomNav onMoreMenuOpenChange={onMoreMenuOpenChange} />");
    expect(nav).toContain('data-myfinance-mobile-bottom-nav-target="true"');
    expect(nav).toContain("MOBILE_PRIMARY_NAV_ITEMS.map");
    expect(nav).toContain("<Link");
    expect(nav).toContain("fixed inset-x-0 bottom-0 z-50 lg:hidden");
    expect(nav).toContain("pb-[max(env(safe-area-inset-bottom),0.5rem)]");
    expect(nav).toContain("touch-manipulation");
  });

  it("removes More overlays on navigation, desktop transition and BFCache restoration", () => {
    expect(nav).toContain("if (menuPath !== pathname)");
    expect(nav).toContain('matchMedia("(min-width: 1024px)")');
    expect(nav).toContain('window.addEventListener("pageshow", onPageShow)');
    expect(nav).toContain('window.removeEventListener("pageshow", onPageShow)');
    expect(nav).toContain("moreTriggerRef.current?.focus({ preventScroll: true })");
    expect(nav).toContain("moreOpen ? (");
  });
});
