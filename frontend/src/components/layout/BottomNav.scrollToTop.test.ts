import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { scrollMobileNavigationToTop } from "./mobileNavScrollToTop";

const source = readFileSync(path.resolve(__dirname, "BottomNav.tsx"), "utf8");
const shell = readFileSync(path.resolve(__dirname, "AppShell.tsx"), "utf8");

describe("mobile bottom navigation scroll to top", () => {
  it("resets the actual authenticated scroll container immediately", () => {
    const scrollTo = vi.fn();
    const querySelector = vi.fn().mockReturnValue({ scrollTo });
    scrollMobileNavigationToTop({ querySelector });
    expect(shell).toContain('className="finance-main ');
    expect(querySelector).toHaveBeenCalledExactlyOnceWith("main.finance-main");
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: "instant" });
  });

  it("is safe when the shell scroll owner is not mounted", () => {
    expect(() => scrollMobileNavigationToTop({ querySelector: () => null })).not.toThrow();
  });

  it("routes both primary and More destinations through the same handler", () => {
    expect(source).toMatch(/href=\{href\}\s+scroll=\{false\}\s+onNavigate=\{\(event\) => handleMobileNavigation\(href, event\)\}/);
    expect(source).toMatch(/href=\{item\.href\}\s+scroll=\{false\}\s+onNavigate=\{\(event\) => \{[\s\S]*?setMoreOpen\(false\);\s+handleMobileNavigation\(item\.href, event\);/);
  });

  it("scrolls a reselected tab without clearing its URL filters", () => {
    expect(source).toMatch(/if \(href === pathname\) \{[\s\S]*?event\.preventDefault\(\);\s+pendingScrollPathRef\.current = null;\s+scrollMobileNavigationToTop\(\);\s+return;/);
  });

  it("resets after the selected destination commits, not for ordinary filter changes", () => {
    expect(source).toMatch(/useLayoutEffect\(\(\) => \{\s+const target = pendingScrollPathRef\.current;\s+pendingScrollPathRef\.current = null;\s+if \(target === pathname\) scrollMobileNavigationToTop\(\);\s+\}, \[pathname\]\);/);
    expect(source).toContain("pendingScrollPathRef.current = href;");
  });

  it("leaves opening the More menu as a dialog action rather than a page navigation", () => {
    expect(source).toContain("onClick={() => setMoreOpen(true)}");
  });
});
