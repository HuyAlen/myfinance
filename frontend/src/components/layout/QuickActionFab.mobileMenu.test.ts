import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * MOBILE QUICK ACTION FOLLOW-FAB POSITION.
 *
 * The actual placement math (above/below, left/right, viewport clamping,
 * BottomNav/safe-area boundaries) is genuinely unit-tested as a pure
 * function — `computeQuickActionPanelPosition` in fabPosition.test.ts — not
 * re-derived here by string matching. What remains here is genuinely only
 * testable by source inspection (no React Testing Library in this project,
 * see AGENTS.md, and QuickActionFab can't be safely mounted): that the
 * component actually WIRES that pure helper into a real FAB-rect
 * measurement instead of a fixed canonical anchor, that the 2x2 compact
 * grid / no-backdrop presentation from the prior ticket survived, and that
 * the desktop stack and drag architecture remain untouched.
 */
describe("QuickActionFab mobile panel follows the draggable FAB", () => {
  const source = readFileSync(
    path.resolve(__dirname, "QuickActionFab.tsx"),
    "utf8",
  );

  function extractPanelSource() {
    const start = source.indexOf("function renderMobileActionPanel(");
    const end = source.indexOf("\n  }", start);
    return source.slice(start, end);
  }

  function extractRepositionEffectSource() {
    const start = source.indexOf(
      "// Follows the FAB's CURRENT on-screen rect",
    );
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf("}, [isQuickActionOpen, position, viewportBounds]);", start);
    expect(end).toBeGreaterThan(start);
    return source.slice(start, end);
  }

  it("still renders a mobile-only panel gated by lg:hidden, separate from the desktop stack", () => {
    expect(source).toContain("function renderMobileActionPanel(");
    expect(extractPanelSource()).toContain("lg:hidden");
  });

  it("uses a compact grid (3/4 actions) or a compact vertical stack (exactly 2) — never the old tall items-end stack from before the compact panel existed", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).toContain("grid-cols-2");
    expect(panelSource).not.toContain("items-end");
  });

  it("still has NO full-screen dark backdrop element — remains a lightweight popover, not a modal", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).not.toContain("inset-0");
    expect(panelSource).not.toContain("bg-slate-900");
    expect(panelSource).not.toMatch(/bg-black/);
  });

  it("the panel's position is now driven by computed left/top (from the FAB rect), not a fixed bottom/left/right CSS anchor", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).toContain("left: panelPos.left");
    expect(panelSource).toContain("top: panelPos.top");
    expect(panelSource).not.toContain("bottom:");
    expect(panelSource).not.toContain("var(--mobile-bottom-nav-height)");
  });

  it("renders the width and maximum height returned by the viewport-aware positioning helper", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).toContain("width: panelPos.width");
    expect(panelSource).toContain("maxHeight: panelPos.maxHeight");
    expect(source).toContain("getViewportBounds(), EFFECTIVE_MOBILE_PANEL_WIDTH, EFFECTIVE_MOBILE_PANEL_HEIGHT, MOBILE_PANEL_GAP,");
    expect(source).toContain("const MOBILE_PANEL_WIDTH = ");
  });

  it("the panel reuses the FAB's existing z-100 tier, not an arbitrary new z-index", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).not.toMatch(/z-\[\d{4,}\]/);
    expect(panelSource).toContain("z-100");
  });

  it("one stable render path mounts the mobile panel only when positive fitted space is known", () => {
    expect(source.split("renderMobileActionPanel(").length - 1).toBe(2); // definition + one call
    expect(source).toContain("isQuickActionOpen && panelPosition && panelPosition.maxHeight > 0 &&");
    expect(source.match(/ref=\{wrapperRef\}/g)).toHaveLength(1);
    expect(source.match(/\{renderFabButton\(\)\}/g)).toHaveLength(1);
  });

  it("action cells call the SAME selectAction/VISIBLE_QUICK_ACTIONS used by the desktop stack — no duplicated action registry", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).toContain("VISIBLE_QUICK_ACTIONS.map((action) =>");
    expect(panelSource).toContain("onClick={() => selectAction(action.href)}");
  });

  it("all four actions are still defined with their original hrefs, unchanged by this positioning-only patch", () => {
    expect(source).toContain('buildQuickActionCreateHref("/transactions")');
    expect(source).toContain('buildQuickActionCreateHref("/wallets")');
    expect(source).toContain('buildQuickActionCreateHref("/goals")');
    expect(source).toContain('buildQuickActionCreateHref("/budgets")');
  });

  it("action labels stay on one line at normal width and wrap only if the viewport is too narrow", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).toContain('panelPos.width >= EFFECTIVE_MOBILE_PANEL_WIDTH ? "whitespace-nowrap" : "break-words"');
    expect(panelSource).not.toContain("truncate");
  });

  it("mobile cells still use light tinted-icon styling, not the desktop's solid saturated color blocks", () => {
    const panelSource = extractPanelSource();
    expect(panelSource).toContain("action.mobileIconBg");
    expect(panelSource).toContain("action.mobileIconColor");
    expect(panelSource).not.toContain("action.cls");
  });

  it("the desktop action stack is still hidden below lg and only shown at lg and up (no new breakpoint invented)", () => {
    expect(source).toContain("hidden flex-col items-end gap-2 lg:flex");
  });

  it("outside-tap-to-close is still wired via a document-level pointerdown listener using the shared pure decision helper, not a full-viewport click-catcher div", () => {
    expect(source).toContain('from "@/src/lib/ui/fabPosition"');
    expect(source).toContain("shouldCloseMobileMenuOnOutsidePointerDown");
    expect(source).toContain(
      'document.addEventListener("pointerdown", handleOutsidePointerDown)',
    );
  });

  it("the reposition effect measures the FAB's actual current rect via getBoundingClientRect, not an assumed default location", () => {
    const effectSource = extractRepositionEffectSource();
    expect(effectSource).toContain("fabButtonRef.current?.getBoundingClientRect()");
    expect(effectSource).toContain("fitQuickActionPanel(");
  });

  it("the reposition effect is mobile-only (skips on desktop widths) and only runs while the menu is open", () => {
    const effectSource = extractRepositionEffectSource();
    expect(effectSource).toContain("if (!isQuickActionOpen) return;");
    expect(effectSource).toContain("if (window.innerWidth >= 1024) return;");
  });

  it("the reposition effect re-runs when the FAB's own dragged position changes, so a completed drag is reflected on the next open (no stale coordinates)", () => {
    expect(source).toContain("}, [isQuickActionOpen, position, viewportBounds]);");
  });

  it("the reposition effect follows Safari visualViewport changes, coalesces them with rAF, and cleans up every listener", () => {
    const effectSource = extractRepositionEffectSource();
    expect(effectSource).toContain("const visualViewport = window.visualViewport;");
    expect(effectSource).toContain('visualViewport?.addEventListener("resize", scheduleReposition)');
    expect(effectSource).toContain('visualViewport?.addEventListener("scroll", scheduleReposition)');
    expect(effectSource).toContain('window.addEventListener("resize", scheduleReposition)');
    expect(effectSource).toContain(
      'window.addEventListener("orientationchange", scheduleReposition)',
    );
    expect(effectSource).toContain("window.requestAnimationFrame(() => {");
    expect(effectSource).toContain('visualViewport?.removeEventListener("resize", scheduleReposition)');
    expect(effectSource).toContain('visualViewport?.removeEventListener("scroll", scheduleReposition)');
    expect(effectSource).toContain("window.cancelAnimationFrame(repositionFrameId)");
  });

  it("positioning uses useLayoutEffect (not useEffect) to avoid a visible flash at a stale position when the menu opens", () => {
    const start = source.indexOf(
      "// Follows the FAB's CURRENT on-screen rect",
    );
    const nextEffectCall = source.indexOf("useLayoutEffect(() => {", start);
    const nextPlainEffectCall = source.indexOf("useEffect(() => {", start);
    expect(nextEffectCall).toBeGreaterThan(start);
    // Whichever effect hook call comes first after this comment must be
    // useLayoutEffect, not a plain useEffect.
    expect(
      nextPlainEffectCall === -1 || nextEffectCall < nextPlainEffectCall,
    ).toBe(true);
  });

  it("dragging still closes an open menu before continuing (unchanged from prior tickets)", () => {
    const moveStart = source.indexOf("function handlePointerMove(");
    const moveEnd = source.indexOf("function handlePointerUp(");
    const moveSource = source.slice(moveStart, moveEnd);

    expect(moveSource).toContain(
      "if (isQuickActionOpen) setIsQuickActionOpen(false);",
    );
  });

  it("scopes click suppression to a gesture and recovers from interrupted capture", () => {
    expect(source).toContain("const gestureRef = useRef(createFabGestureGate());");
    expect(source).toContain("gestureRef.current.begin(event.pointerId, event.isPrimary, event.button)");
    expect(source).toContain("gestureRef.current.allowClick(event.detail)");
    expect(source).toContain("onLostPointerCapture={handlePointerCancel}");
    expect(source).not.toContain("suppressNextClickRef");
  });

  it("the drag position math/refs/rAF architecture from the prior smoothness ticket is untouched", () => {
    expect(source).toContain("requestAnimationFrame(() => {");
    expect(source).toContain("translate3d(${latest.x}px, ${latest.y}px, 0)");
    expect(source).toContain("computeDraggedPosition(");
  });

  it("keeps the same FAB icon/rotate toggle while using the true soft-blue reduced-prominence treatment", () => {
    expect(source).toContain(
      '"bg-[#6F8AA3] hover:bg-[#617D96] rotate-45"',
    );
    expect(source).toContain(
      '"bg-[#2F80ED] hover:bg-[#2676DE] hover:scale-105"',
    );
    expect(source).toContain("const FAB_SIZE = 48;");
    expect(source).toContain("flex size-12 touch-none");
    expect(source).toContain("<X size={20}");
    expect(source).toContain("<Zap size={20}");
    expect(source).not.toContain("bg-slate-700");
  });

  it("localStorage persistence, viewport clamping, and drag threshold constants are untouched", () => {
    expect(source).toContain(
      'const POSITION_STORAGE_KEY = "myfinance:quick-action-fab-position";',
    );
    expect(source).toContain("const DRAG_THRESHOLD = 5;");
    expect(source).toContain("clampFabPosition(");
  });
});
