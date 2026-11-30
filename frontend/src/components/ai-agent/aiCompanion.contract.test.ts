import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AICompanionEntry from "./AICompanionEntry";
import { AICompanionOrb, AICompanionStatus } from "./AICompanionVisual";
import { AI_COMPANION_STATUS, getAICompanionState, type AICompanionState } from "./aiCompanionState";

const root = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.resolve(root, file), "utf8");
const base = { authLoading: false, hasSession: true, hydrated: true, historyLoading: false, streaming: false };

describe("MYFINANCE-UI-P6 truthful companion states", () => {
  it("shows readiness, not an unverified online or provider-health claim", () => {
    expect(getAICompanionState(base)).toBe("ready");
    expect(AI_COMPANION_STATUS.ready.label).toBe("Có thể đặt câu hỏi");
  });

  it("prioritizes auth loading and a missing session over chat state", () => {
    expect(getAICompanionState({ ...base, authLoading: true, streaming: true })).toBe("checking");
    expect(getAICompanionState({ ...base, hasSession: false, streaming: true })).toBe("unavailable");
    expect(getAICompanionState({ ...base, hydrated: false, latestAssistantStatus: "completed" })).toBe("checking");
  });

  it("uses actual request and history flags instead of synthetic analysis stages", () => {
    expect(getAICompanionState({ ...base, streaming: true, latestAssistantStatus: "completed" })).toBe("responding");
    expect(getAICompanionState({ ...base, historyLoading: true })).toBe("history");
    expect(getAICompanionState({ ...base, historyLoading: true, streaming: true })).toBe("responding");
  });

  it("represents stopped, failed, completed and interrupted restored messages without implying action success", () => {
    expect(getAICompanionState({ ...base, latestAssistantStatus: "completed" })).toBe("received");
    expect(getAICompanionState({ ...base, latestAssistantStatus: "error" })).toBe("error");
    expect(getAICompanionState({ ...base, latestAssistantStatus: "stopped" })).toBe("stopped");
    expect(getAICompanionState({ ...base, latestAssistantStatus: "streaming" })).toBe("stopped");
  });

  it.each(Object.keys(AI_COMPANION_STATUS) as AICompanionState[])("renders decorative orb and spoken status for %s", (state) => {
    const orb = renderToStaticMarkup(createElement(AICompanionOrb, { state }));
    const status = renderToStaticMarkup(createElement(AICompanionStatus, { state }));
    expect(orb).toContain('aria-hidden="true"');
    expect(orb).toContain('data-ai-companion-orb="' + state + '"');
    expect(status).toContain('role="status"');
    expect(status).toContain(AI_COMPANION_STATUS[state].label);
  });

  it("renders a native, explicit page launcher with correct dialog and disabled semantics", () => {
    const render = (open: boolean, disabled: boolean) => renderToStaticMarkup(createElement(AICompanionEntry, { buttonRef: null, open, disabled, onOpen: () => undefined }));
    expect(render(false, false)).toContain('aria-haspopup="dialog"');
    expect(render(false, false)).toContain('aria-expanded="false"');
    expect(render(false, false)).toContain("Mở trợ lý AI");
    expect(render(true, true)).toContain('aria-expanded="true"');
    expect(render(true, true)).toContain('disabled=""');
  });
});

describe("MYFINANCE-UI-P6 integration contracts", () => {
  const shell = read("src/components/layout/AppShell.tsx");
  const drawer = read("src/components/ai-agent/AIAgentDrawer.tsx");
  const entry = read("src/components/ai-agent/AICompanionEntry.tsx");
  const css = read("app/ai-companion.css");

  it("opts in only on the AI insights route and preserves the disabled global FAB", () => {
    expect(read("app/ai-insights/page.tsx")).toContain("<AppShell showAICompanionEntry>");
    expect(shell).toContain("showAICompanionEntry = false");
    expect(shell).toContain("const SHOW_AI_FLOATING_BUTTON = false;");
    // P7 additionally suppresses the entry while immersive presentation owns the shell.
    expect(shell).toContain("{!immersive && showAICompanionEntry && (");
    expect(shell).toContain("onOpen={openAICompanion}");
    expect(shell).toContain("{hasOpenedAI && (");
    expect(shell).toContain('() => import("@/src/components/ai-agent/AIAgentDrawer")');
    expect(shell).toContain("aiAgentOpen || isGlobalFabSuppressed || shellChromeOverlayOpen");
    expect(shell).toContain("aiCompanionEntryRef.current?.focus({ preventScroll: true })");
  });

  it("uses existing authentication, stream status and latest assistant message only", () => {
    expect(drawer).toContain("hasSession: Boolean(session?.access_token)");
    expect(drawer).toContain("hydratedUserId === userId");
    expect(drawer).toContain('latestMessage?.role === "assistant"');
    expect(drawer).toContain("<AICompanionStatus state={companionState} />");
    expect(drawer).toContain("!streaming || index !== messages.length - 1");
    expect(drawer).not.toContain("BYOK an toàn");
    expect(drawer).not.toContain('"Trực tuyến"');
    expect(drawer).not.toContain("Hiểu yêu cầu và chọn dữ liệu phù hợp");
    expect(drawer).not.toContain("Kiểm tra dữ liệu tài chính");
  });

  it("retains the original explicit chat, stop, history, retry and action-form paths", () => {
    expect(drawer).toContain('fetch("/api/ai-finance/chat/stream", {');
    expect(drawer).toContain("onClick={stopGenerating}");
    expect(drawer).toContain("onClick={handleSubmit}");
    expect(drawer).toContain("getAIConversationMessages(");
    expect(drawer).toContain("<AIPendingActionCard");
    expect(drawer).toContain("<AIActionFormCard");
    expect(drawer).toContain("sourceLabel(message.source)");
    expect(drawer).toContain("closeButtonRef.current?.focus({ preventScroll: true })");
    expect(entry).not.toMatch(/fetch\(|askQuestion|localStorage|sessionStorage|useEffect|setInterval/);
  });

  it("keeps theme-aware decorative depth and OS reduced-motion behavior", () => {
    expect(read("app/layout.tsx")).toContain('import "./ai-companion.css";');
    expect(css).toContain(':root[data-theme="dark"]');
    expect(css).toContain("@media (forced-colors: active)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    const gate = css.indexOf("@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    expect(gate).toBeGreaterThan(-1);
    expect(css.slice(0, gate)).not.toContain("perspective(");
    expect(css).not.toMatch(/@keyframes|will-change|backdrop-filter|animation:\s*[^;]*infinite/);
    expect(drawer).toContain('behavior: "instant"');
    expect(drawer).toContain('data-ai-stream-caret="true"');
    expect(drawer).not.toContain("animate-pulse");
    expect(drawer).toContain("motion-reduce:transition-none");
  });
});
