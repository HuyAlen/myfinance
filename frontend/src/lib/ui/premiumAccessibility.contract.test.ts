import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FinancialWorldPage from "../../components/financial-world/FinancialWorldPage";

const root = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const cssFiles = ["premium-visual-motion.css", "financial-depth-cards.css", "goal-milestone-journey.css", "ai-companion.css", "premium-accessibility.css"];
const css = read("app/premium-accessibility.css");
const drawer = read("src/components/ai-agent/AIAgentDrawer.tsx");
const history = read("src/components/ai-agent/AIConversationHistory.tsx");

describe("MYFINANCE-UI-P7 performance and accessibility contracts", () => {
  it("keeps all six phases inside one small, local stylesheet budget", () => {
    const layout = read("app/layout.tsx");
    const sizes = cssFiles.map((file) => Buffer.byteLength(read("app/" + file), "utf8"));
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeLessThanOrEqual(24 * 1024);
    const indices = cssFiles.map((file) => {
      const marker = 'import "./' + file + '";';
      expect(layout.split(marker)).toHaveLength(2);
      return layout.indexOf(marker);
    });
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    for (const file of cssFiles) {
      const styles = read("app/" + file);
      expect(styles).not.toMatch(/will-change\s*:|backdrop-filter\s*:|animation\s*:[^;]*\binfinite\b|url\(\s*["']?https?:/);
    }
  });

  it("keeps optional cash-flow aggregation off the default chart path", () => {
    const explorer = read("src/components/dashboard/DashboardCashFlowExplorer.tsx");
    expect(explorer).toContain('view === "flow" ? getOperatingFlowMonthOptions(data) : []');
    expect(explorer).toContain('view === "flow" ? buildOperatingFlowModel(getOperatingFlowPeriod(data, period)) : null');
    expect(explorer).toContain('view === "trend" ? children');
    expect(explorer).toContain("min-h-11 min-w-0");
    expect(read("src/components/dashboard/DashboardVisualOverview.tsx")).toContain("motion-safe:animate-pulse");
  });

  it("renders one financial landscape with eight accessible regions within the static markup budget", () => {
    const html = renderToStaticMarkup(createElement(FinancialWorldPage));
    expect(Buffer.byteLength(html, "utf8")).toBeLessThanOrEqual(64 * 1024);
    expect(html.match(/data-landscape-scene="true"/g)).toHaveLength(1);
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toMatch(/<canvas|<iframe|<video|<script|<image/);
    expect(css).toMatch(/\[data-landscape-scene\]\s*\{[^}]*transform: none;[^}]*transition: none;/);
    expect(css).toContain("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  });

  it("schedules immediate reader-controlled scrolling without re-rendering old message trees on every chunk", () => {
    expect(drawer).toContain("createChatScrollScheduler({");
    expect(drawer).toContain("memo(MessageBubble)");
    expect(drawer).toContain("<MemoizedMessageBubble");
    expect(drawer).toContain("if (open) scrollScheduler.schedule()");
    expect(drawer).toContain("() => scrollScheduler.cancel(), [open, scrollScheduler]");
    expect(drawer).toContain("onScroll={(event) => setFollowLatest(isChatNearBottom(event.currentTarget))}");
    expect(drawer).toContain("if (!follow) scrollScheduler.cancel()");
    expect(drawer).toContain('behavior: "instant"');
    expect(drawer).not.toContain('behavior: "smooth"');
    expect(drawer).toContain('data-ai-jump-latest="true"');
    expect(drawer).toContain("onClick={jumpToLatest}");
    expect(drawer).toContain("scrollRef.current?.focus({ preventScroll: true })");
  });

  it("retains chat lifecycle and explicit approval while preventing hidden history focus and IME submits", () => {
    expect(drawer).toContain('event.nativeEvent.isComposing || event.keyCode === 229');
    expect(drawer).toContain('aria-label="Nhập câu hỏi cho trợ lý AI"');
    expect(drawer).toContain('event.key !== "Escape"');
    expect(drawer).toContain("if (historyOpen) closeHistory()");
    expect(drawer).toContain("aria-expanded={historyOpen}");
    expect(drawer).toContain('aria-controls="ai-companion-history"');
    expect(drawer).toContain("historyToggleRef.current?.focus({ preventScroll: true })");
    expect(drawer).toContain('aria-pressed={developerMode}');
    expect(drawer).toContain('fetch("/api/ai-finance/chat/stream", {');
    expect(drawer).toContain("<AIPendingActionCard");
    expect(drawer).toContain("<AIActionFormCard");
    expect(history).toContain('id="ai-companion-history"');
    expect(history).toContain("inert={!open}");
    expect(history).toContain("aria-hidden={!open}");
    expect(history).toContain('aria-label="Tìm cuộc trò chuyện"');
    expect(history).toContain("closeButtonRef.current?.focus({ preventScroll: true })");
  });

  it("covers scoped reduced-motion, high-contrast selected states and keyboard focus", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":is(.animate-spin, .animate-pulse)");
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain('button[aria-pressed="true"]');
    expect(css).toContain("outline: 2px solid Highlight");
    expect(css).toContain("[data-finance-premium-card]");
    expect(css).toContain("[data-goal-journey]");
    expect(css).toContain("[data-dashboard-operating-flow]");
    expect(css).toContain("[data-financial-world]");
    expect(css).toContain("[data-ai-companion-entry]");
    expect(css).not.toMatch(/\.finance-(?:main|sidebar|header|bottom-nav)\b|overflow\s*:|position\s*:/);
    const shell = read("src/components/layout/AppShell.tsx");
    expect(shell).toContain("finance-main min-h-0 flex-1 overflow-x-clip overflow-y-auto");
    expect(shell).toContain("const SHOW_AI_FLOATING_BUTTON = false;");
  });
});
