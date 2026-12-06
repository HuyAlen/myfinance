import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * TEMP HIDE SELECTED QUICK ACTIONS & AI FLOATING BUTTON.
 *
 * Source-inspection, not component mounting — no React Testing Library in
 * this project (see AGENTS.md), and QuickActionFab can't be safely
 * mounted. These tests prove the hide is a presentation-only visibility
 * filter keyed by a stable id (never by display text), that none of the
 * four action definitions were deleted, and that both the desktop and
 * mobile render paths consume the SAME filtered list — no duplicated
 * registry, no risk of one path forgetting to apply the filter.
 */
describe("QuickActionFab temporary action visibility", () => {
  const source = readFileSync(
    path.resolve(__dirname, "QuickActionFab.tsx"),
    "utf8",
  );

  it("defines a stable id for every action, independent of its display label", () => {
    expect(source).toContain('id: "transaction",');
    expect(source).toContain('id: "transfer",');
    expect(source).toContain('id: "wallet",');
    expect(source).toContain('id: "goal",');
    expect(source).toContain('id: "budget",');
  });

  it("none of the four action definitions (label/href/icon/colors) were deleted", () => {
    expect(source).toContain('label: "Thêm giao dịch",');
    expect(source).toContain('label: "Tạo ví tiền",');
    expect(source).toContain('label: "Tạo mục tiêu",');
    expect(source).toContain('label: "Tạo ngân sách",');
    expect(source).toContain('buildQuickActionCreateHref("/transactions")');
    expect(source).toContain('buildQuickActionCreateHref("/wallets")');
    expect(source).toContain('buildQuickActionCreateHref("/goals")');
    expect(source).toContain('buildQuickActionCreateHref("/budgets")');
  });

  function extractVisibilityMapSource() {
    const start = source.indexOf(
      "const QUICK_ACTION_VISIBILITY: Record<string, boolean> = {",
    );
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf("};", start);
    return source.slice(start, end);
  }

  it("keeps transaction and transfer enabled while wallet/goal/budget remain hidden", () => {
    const mapSource = extractVisibilityMapSource();
    expect(mapSource).toContain("transaction: true");
    expect(mapSource).toContain("transfer: true");
    expect(mapSource).toContain("wallet: false");
    expect(mapSource).toContain("goal: false");
    expect(mapSource).toContain("budget: false");
  });

  it("the visibility map keys off the stable id, not the fragile display label", () => {
    const mapSource = extractVisibilityMapSource();
    expect(mapSource).not.toContain("Thêm giao dịch");
    expect(mapSource).not.toContain("Tạo ví tiền");
  });

  it("VISIBLE_QUICK_ACTIONS is derived by filtering on QUICK_ACTION_VISIBILITY[action.id], not a second hand-written list", () => {
    expect(source).toContain(
      "const VISIBLE_QUICK_ACTIONS = QUICK_ACTIONS.filter(",
    );
    expect(source).toContain("QUICK_ACTION_VISIBILITY[action.id]");
  });

  it("both the desktop stack and the mobile panel render VISIBLE_QUICK_ACTIONS — no separately duplicated filtered list", () => {
    expect(source).toContain("return VISIBLE_QUICK_ACTIONS.map((action) =>");
    expect(source).toContain("{VISIBLE_QUICK_ACTIONS.map((action) => {");

    // Every occurrence of "QUICK_ACTIONS.map(" in the file is part of
    // "VISIBLE_QUICK_ACTIONS.map(" — i.e. the raw, unfiltered QUICK_ACTIONS
    // array is only ever consumed by the .filter() that builds
    // VISIBLE_QUICK_ACTIONS, never mapped over directly for rendering.
    const totalMapOccurrences = source.split("QUICK_ACTIONS.map(").length - 1;
    const visibleMapOccurrences =
      source.split("VISIBLE_QUICK_ACTIONS.map(").length - 1;
    expect(visibleMapOccurrences).toBe(2); // desktop stack + mobile panel
    expect(totalMapOccurrences).toBe(visibleMapOccurrences);
  });

  it("the mobile panel drops the 2x2 grid for a single compact row once only one action is visible — never an empty-celled grid", () => {
    expect(source).toContain(
      "const IS_SINGLE_MOBILE_ACTION = VISIBLE_QUICK_ACTIONS.length <= 1;",
    );
    expect(source).toContain("grid grid-cols-2 gap-2");
    expect(source).toContain("IS_SINGLE_MOBILE_ACTION");
  });

  it("the single-action layout uses the fitted width returned by the same positioning helper", () => {
    expect(source).toContain("const MOBILE_SINGLE_ACTION_WIDTH = ");
    expect(source).toContain("const MOBILE_SINGLE_ACTION_HEIGHT = ");
    expect(source).toContain("width: panelPos.width");
    expect(source).toContain("getViewportBounds(), EFFECTIVE_MOBILE_PANEL_WIDTH, EFFECTIVE_MOBILE_PANEL_HEIGHT, MOBILE_PANEL_GAP,");
  });

  it("preserves smooth drag, localStorage and shared viewport-aware menu positioning", () => {
    expect(source).toContain("requestAnimationFrame(() => {");
    expect(source).toContain("computeDraggedPosition(");
    expect(source).toContain("fitQuickActionPanel(");
    expect(source).toContain(
      'const POSITION_STORAGE_KEY = "myfinance:quick-action-fab-position";',
    );
    expect(source).toContain("gestureRef.current.allowClick(event.detail)");
  });
});

describe("AppShell AI launcher and QuickActionFab visibility ownership", () => {
  const source = readFileSync(
    path.resolve(__dirname, "AppShell.tsx"),
    "utf8",
  );

  it("keeps the named AI visibility flag and suppresses the launcher during modal or immersive interaction", () => {
    expect(source).toContain("const SHOW_AI_FLOATING_BUTTON = false;");
    expect(source).toMatch(
      /\{!immersive\s*&&\s*SHOW_AI_FLOATING_BUTTON\s*&&\s*!aiAgentOpen\s*&&\s*!isGlobalFabSuppressed\s*&&\s*!shellChromeOverlayOpen\s*&&\s*\(/,
    );
  });

  it("retains the existing AI/page and shell-chrome suppression conditions and the immersive ownership guard", () => {
    expect(source.split("<AIFloatingButton").length - 1).toBe(1);
    expect(source).toContain("!aiAgentOpen");
    expect(source).toContain("!isGlobalFabSuppressed");
    expect(source).toContain("!shellChromeOverlayOpen");
    expect(source).toContain("!immersive && SHOW_AI_FLOATING_BUTTON");
  });

  it("keeps QuickActionFab available when normal chrome is idle and suppresses it during immersive or other shell-owned interaction", () => {
    expect(source).toMatch(
      /\{!immersive\s*&&\s*!aiAgentOpen\s*&&\s*!isGlobalFabSuppressed\s*&&\s*!shellChromeOverlayOpen\s*&&\s*<QuickActionFab\s*\/>\}/,
    );
  });

  it("the AI drawer/history/pending-actions mount (AIAgentDrawer) and its hasOpenedAI gating are untouched — implementation stays intact, only the floating launcher is hidden", () => {
    expect(source).toContain("{hasOpenedAI && (");
    expect(source).toContain("<AIAgentDrawer");
    expect(source).toContain("open={aiAgentOpen}");
  });

  it("AIFloatingButton is still imported (not deleted) even though temporarily ungated to render", () => {
    expect(source).toContain(
      'import AIFloatingButton from "@/src/components/ai-agent/AIFloatingButton";',
    );
  });
});
