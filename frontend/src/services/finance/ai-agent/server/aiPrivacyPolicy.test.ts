import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AIFinanceToolContext } from "../tools/aiToolTypes";
import { financeConsentRevision, assertFinanceEgress, publicAIError } from "./aiPrivacyPolicy.server";
import { postFinanceOpenAI, probeOpenAIConnection, safeProviderToolData } from "./aiOpenAITransport.server";
import { sealExternalFinanceTurn, selectExternalFinanceHistory, type PrivacyHistoryRow } from "./aiPrivacyHistory.server";
import { normalizeAIFinanceSettings } from "../aiSettings";

const revision = "2026-11-28T10:00:00Z";
const valid = { provider: "openai" as const, send_finance_context: true, send_rule_insights: true, updated_at: revision };
let row: unknown;
let readError: unknown;
let activeOwner: string | null;
const fetchMock = vi.fn();
const supabase = { rpc: async () => ({ data: activeOwner, error: null }), from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: readError }) }) }) }) } as unknown as AIFinanceToolContext["supabase"];
const privacy = { userId: "fixture-owner", supabase, consentRevision: revision };
const apiKey = "sk-fixture-secret-123456";
const request = () => postFinanceOpenAI({ privacy, apiKey, body: { model: "gpt-4.1-mini", input: "fixture financial amount" } });
beforeEach(() => {
  vi.stubEnv("AI_SETTINGS_ENCRYPTION_KEY", "ab".repeat(32));
  row = { ...valid }; readError = null; activeOwner = "fixture-owner";
  fetchMock.mockReset().mockImplementation(async () => Response.json({ output_text: "OK" }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("MYFINANCE-P0.2 external finance privacy", () => {
  it.each([[false,false],[false,true],[true,false]])("blocks consent matrix %s/%s", async (finance, rules) => {
    row = { ...valid, send_finance_context: finance, send_rule_insights: rules };
    await expect(request()).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([null, {}, { ...valid, send_finance_context: "true" }, { ...valid, provider: "local" }, { ...valid, updated_at: "" }])("denies missing or malformed settings", async (value) => {
    row = value;
    await expect(request()).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails closed on settings read failure", async () => {
    readError = { message: "private database details" };
    await expect(request()).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rechecks consent before each request, blocking synthesis after revocation", async () => {
    await request();
    row = { ...valid, send_rule_insights: false };
    await expect(request()).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("blocks external processing when the server resolves another finance owner", async () => {
    await request();
    activeOwner = "another-owner";
    await expect(request()).rejects.toThrow("AI_WORKSPACE_BLOCKED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    activeOwner = null;
    await expect(request()).rejects.toThrow("AI_WORKSPACE_BLOCKED");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("blocks stale revision even when both flags are enabled again", async () => {
    row = { ...valid, updated_at: "2026-11-28T10:01:00Z" };
    await expect(assertFinanceEgress(privacy)).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("sends only authorized stateless requests and redacts known credentials", async () => {
    await postFinanceOpenAI({ privacy, apiKey, body: { model: "gpt-4.1-mini", input: "secret " + apiKey, store: true } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init.redirect).toBe("error");
    expect(JSON.parse(init.body)).toMatchObject({ store: false, input: "secret [REDACTED]" });
    expect(init.body).not.toContain(apiKey);
  });
  it("rejects provider conversation state", async () => {
    await expect(postFinanceOpenAI({ privacy, apiKey, body: { model: "gpt-4.1-mini", previous_response_id: "old" } })).rejects.toThrow("AI_PROVIDER_STATE_NOT_ALLOWED");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("does not return raw upstream error details", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: { message: "PRIVATE_SENTINEL" } }, { status: 400 }));
    await expect(request()).rejects.toThrow(/^AI_PROVIDER_HTTP_400$/);
    expect(publicAIError(new Error("PRIVATE_SENTINEL"))).toBe("AI_REQUEST_FAILED");
    expect(safeProviderToolData({ error: "PRIVATE_SENTINEL", amount: 100 })).toEqual({ error: "AI_TOOL_DETAIL_REDACTED", amount: 100 });
  });
  it("allows only a fixed data-free connection probe with sharing disabled", async () => {
    row = null;
    await probeOpenAIConnection(apiKey, "gpt-4.1-mini");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ model: "gpt-4.1-mini", input: "Reply with OK only.", max_output_tokens: 8, store: false });
  });
  it("defaults both permissions off", () => {
    expect(normalizeAIFinanceSettings(null)).toMatchObject({ sendFinanceContext: false, sendRuleInsights: false });
    expect(financeConsentRevision(valid)).toBe(revision);
  });
});

describe("consent-bound history", () => {
  const user: PrivacyHistoryRow = { id: "u", role: "user", provider: null, status: "completed", content: "user text", metadata: { privacyHistoryRevision: revision } };
  const binding = { userId: "fixture-owner", conversationId: "fixture-conversation" };
  function assistant(): PrivacyHistoryRow {
    return { id: "a", role: "assistant", provider: "openai", status: "completed", content: "answer", metadata: {
      privacyHistoryRevision: revision, privacyUserMessageId: "u",
      privacyHistorySeal: sealExternalFinanceTurn({ ...binding, consentRevision: revision, userMessageId: "u", question: user.content, answer: "answer" }),
    } };
  }
  it("replays a matched authorized completed pair", () => {
    expect(selectExternalFinanceHistory([assistant(),user], revision, binding)).toEqual([{role:"user",content:"user text"},{role:"assistant",content:"answer"}]);
  });
  it.each([{provider:"local"},{provider:"fallback"},{status:"stopped"},{metadata:null},{metadata:{privacyHistoryRevision:"old",privacyUserMessageId:"u"}},{metadata:{privacyHistoryRevision:revision,privacyUserMessageId:"other"}}])("excludes untrusted history", (patch) => {
    expect(selectExternalFinanceHistory([{...assistant(),...patch},user], revision, binding)).toEqual([]);
  });
  it("rejects forged, edited and copied history even with a matching consent marker", () => {
    const signed = assistant();
    expect(selectExternalFinanceHistory([{ ...signed, metadata: { privacyHistoryRevision: revision, privacyUserMessageId: "u" } }, user], revision, binding)).toEqual([]);
    expect(selectExternalFinanceHistory([{ ...signed, content: "tampered" }, user], revision, binding)).toEqual([]);
    expect(selectExternalFinanceHistory([signed, { ...user, content: "tampered" }], revision, binding)).toEqual([]);
    expect(selectExternalFinanceHistory([signed, user], revision, { ...binding, conversationId: "other" })).toEqual([]);
    expect(selectExternalFinanceHistory([signed, user], revision, { ...binding, userId: "other" })).toEqual([]);
  });
  it("does not replay history without the server signing key", () => {
    const signed = assistant();
    vi.stubEnv("AI_SETTINGS_ENCRYPTION_KEY", "");
    expect(selectExternalFinanceHistory([signed,user], revision, binding)).toEqual([]);
  });
  it("redacts nested credential fields and structured errors before serializing tool data", () => {
    expect(safeProviderToolData({ amount: 123, nested: { api_key: "secret", userId: "owner", error: { detail: "private" } } })).toEqual({
      amount: 123, nested: { api_key: "[REDACTED]", userId: "[REDACTED]", error: "AI_TOOL_DETAIL_REDACTED" },
    });
  });
  it("excludes incomplete and revoked pairs", () => {
    expect(selectExternalFinanceHistory([user], revision, binding)).toEqual([]);
    expect(selectExternalFinanceHistory([assistant(),user], "new", binding)).toEqual([]);
  });
});
