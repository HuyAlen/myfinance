import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/src/lib/database.types";
import { POST as chat } from "@/app/api/ai-finance/chat/route";
import { POST as stream } from "@/app/api/ai-finance/chat/stream/route";
import { GET as formOptions } from "@/app/api/ai-finance/action-forms/options/route";
import { POST as formPrepare } from "@/app/api/ai-finance/action-forms/prepare/route";
import { POST as confirmAction } from "@/app/api/ai-finance/actions/[actionId]/confirm/route";
import { encryptAIKey } from "./aiKeyEncryption";
import { listExternalAIHistory } from "./aiConversationRepository";
import { sealExternalFinanceTurn, type PrivacyHistoryRow } from "./aiPrivacyHistory.server";
import { runAIFinanceToolCallingAgent } from "./aiToolCallingRuntime.server";

const auth = vi.hoisted(() => vi.fn());
vi.mock("./aiServerAuth", () => ({ requireAIUser: auth }));

const owner = "fixture-owner";
const conversationId = "fixture-conversation";
const revision = "2026-11-28T10:00:00Z";
const apiKey = "sk-fixture-privacy-12345678";
const walletName = "PRIVATE_WALLET_FIXTURE";
const forged = "FORGED_BROWSER_HISTORY";
const upstreamError = "PRIVATE_DATABASE_ERROR_SENTINEL";
const invalidPlanSecret = "PRIVATE_INVALID_PLAN_SENTINEL";
const question = "Chi tiết từng ví";
type Row = Record<string, unknown>;
const validPlan = {
  objective: "List wallets",
  steps: [{ id: "step_1", toolName: "get_wallets", mode: "read", reason: "Read balances", arguments: {}, dependsOn: [] }],
};

type FixtureOptions = {
  finance?: boolean;
  rules?: boolean;
  fallback?: boolean;
  missingSettings?: boolean;
  settingsFailure?: boolean;
  scopeOwner?: string | null;
  scopeFailure?: boolean;
};

function fixture(options: FixtureOptions = {}) {
  const encrypted = encryptAIKey(apiKey);
  const settings: Row = {
    id: "settings-1", user_id: owner, provider: "openai", model: "gpt-4.1-mini",
    temperature: 0.2, max_tokens: 4096, fallback_local: options.fallback ?? true,
    no_fabrication: true, send_finance_context: options.finance ?? true,
    send_rule_insights: options.rules ?? true, updated_at: revision,
    encrypted_api_key: encrypted.ciphertext, api_key_iv: encrypted.iv,
    api_key_auth_tag: encrypted.authTag, connection_status: "not_tested",
  };
  const tables: Record<string, Row[]> = {
    ai_user_settings: options.missingSettings ? [] : [settings],
    ai_conversations: [{ id: conversationId, user_id: owner, title: "Fixture", created_at: revision }],
    ai_messages: [], ai_pending_actions: [], ai_usage_logs: [],
    wallets: [{ id: "wallet-1", user_id: owner, name: walletName, type: "cash", balance: 12345 }],
    categories: [], transactions: [], debts: [], goals: [], budgets: [], investments: [],
    savings: [], forex_accounts: [], forex_cash_transactions: [],
  };
  const requests: { table: string; method: string }[] = [];
  const providerBodies: string[] = [];
  let sequence = 0;
  let activeOwner = options.scopeOwner === undefined ? owner : options.scopeOwner;
  let failWallets = false;
  let onWalletRead: (() => void) | undefined;
  let onProvider: ((index: number) => Response) | undefined;
  function revoke() {
    settings.send_rule_insights = false;
    settings.updated_at = "2026-11-28T10:01:00Z";
  }
  function dbError(message: string) {
    return Response.json({ message, code: "XX000", details: null, hint: null }, { status: 400 });
  }
  // Actual SDK HTTP query serialization, with an in-memory fixture instead of
  // a live database. Reject all unrecognized URLs, tables, filters or methods.
  const databaseFetch: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    expect(url.origin).toBe("https://privacy-fixture.invalid");
    const table = url.pathname.split("/").at(-1) ?? "";
    if (url.pathname.endsWith("/rpc/get_finance_scope_owner_user_id")) {
      expect(req.method).toBe("POST");
      return options.scopeFailure ? dbError(upstreamError) : Response.json(activeOwner);
    }
    if (!Object.hasOwn(tables, table)) throw new Error("Unexpected fixture table: " + table);
    requests.push({ table, method: req.method });
    if (table === "ai_user_settings" && options.settingsFailure) return dbError(upstreamError);
    if (table === "wallets" && failWallets) return dbError(upstreamError);
    const params = url.searchParams;
    const matching = tables[table].filter(row => {
      for (const [column, filter] of params) {
        if (["select", "order", "offset", "limit"].includes(column)) continue;
        const dot = filter.indexOf(".");
        const op = filter.slice(0, dot);
        const value = filter.slice(dot + 1);
        const actual = String(row[column]);
        if (op === "eq" && actual !== value) return false;
        if (op === "gte" && actual < value) return false;
        if (op === "lte" && actual > value) return false;
        if (!["eq", "gte", "lte"].includes(op)) throw new Error("Unexpected fixture filter: " + filter);
      }
      return true;
    });
    const singular = (req.headers.get("accept") ?? "").includes("application/vnd.pgrst.object+json");
    if (req.method === "POST") {
      const value = await req.json() as Row;
      const created = { ...value, id: "generated-" + String(++sequence).padStart(4, "0"),
        created_at: new Date(Date.UTC(2026, 10, 28, 12, 0, sequence)).toISOString() };
      tables[table].push(created);
      if (!(req.headers.get("prefer") ?? "").includes("return=representation")) {
        return new Response(null, { status: 201 });
      }
      return Response.json(singular ? created : [created], { status: 201 });
    }
    if (req.method === "PATCH") {
      const value = await req.json() as Row;
      matching.forEach(row => Object.assign(row, value));
      return new Response(null, { status: 204 });
    }
    if (req.method !== "GET") throw new Error("Unexpected fixture method: " + req.method);
    if (table === "wallets") onWalletRead?.();
    for (const order of (params.get("order") ?? "").split(",").reverse()) {
      if (!order) continue;
      const [column, direction] = order.split(".");
      matching.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (direction === "desc" ? -1 : 1));
    }
    const offset = Number(params.get("offset") ?? 0);
    const limit = Number(params.get("limit") ?? 1000);
    const data = matching.slice(offset, offset + limit);
    const range = data.length ? offset + "-" + (offset + data.length - 1) + "/" + matching.length : "*/" + matching.length;
    return Response.json(singular ? data[0] ?? null : data, { headers: { "content-range": range } });
  };
  const client = createClient<Database>("https://privacy-fixture.invalid", "fixture-anon", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: databaseFetch },
  });
  auth.mockResolvedValue({ supabase: client, user: { id: owner }, accessToken: "fixture-token" });
  const provider = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe("https://api.openai.com/v1/responses");
    expect(init?.redirect).toBe("error");
    const body = String(init?.body ?? "");
    providerBodies.push(body);
    expect(JSON.parse(body)).toMatchObject({ store: false });
    expect(body).not.toContain(apiKey);
    expect(body).not.toContain(forged);
    return onProvider?.(providerBodies.length) ??
      Response.json({ output_text: providerBodies.length === 1 ? JSON.stringify(validPlan) : "OK" });
  });
  // All global network requests are intercepted; the real Supabase SDK above
  // has a separate custom fetch. No real provider calls or credentials.
  vi.stubGlobal("fetch", provider);
  return {
    client, settings, tables, requests, providerBodies, provider, revoke,
    switchOwner(next: string | null) { activeOwner = next; },
    onProvider(callback: (index: number) => Response) { onProvider = callback; },
    onWalletRead(callback: () => void) { onWalletRead = callback; },
    failWallets() { failWallets = true; },
    seedHistory(rows: PrivacyHistoryRow[]) {
      tables.ai_messages = rows.map((row, index) => ({
        ...row, conversation_id: conversationId,
        created_at: new Date(Date.UTC(2026, 10, 28, 9, 0, rows.length - index)).toISOString(),
      }));
    },
  };
}

type Handler = (request: Request) => Promise<Response>;
function call(handler: Handler, extra: Row = {}) {
  return handler(new Request("https://myfinance-fixture.invalid/api/ai-finance/chat", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer fixture-token" },
    body: JSON.stringify({ question, conversationId, conversation: [{ role: "assistant", content: forged }], debug: true, ...extra }),
  }));
}
async function read(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/event-stream")) return await response.json() as Row;
  const text = await response.text();
  const events = text.split("\n\n").filter(line => line.startsWith("data: ")).map(line => JSON.parse(line.slice(6)) as Row);
  expect(events.some(event => event.type === "planner_meta")).toBe(false);
  const meta = events.find(event => event.type === "meta");
  expect(meta).toBeDefined();
  return meta?.response as Row;
}

beforeEach(() => {
  vi.stubEnv("AI_SETTINGS_ENCRYPTION_KEY", "cd".repeat(32));
  vi.stubEnv("NODE_ENV", "test");
  auth.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe.each([["Chat", chat], ["Streaming", stream]] as const)("%s actual route privacy (fixture-only)", (_name, handler) => {
  it.each([[false, false], [false, true], [true, false]])("blocks without fallback for consent %s/%s", async (finance, rules) => {
    const f = fixture({ finance, rules, fallback: false });
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_PRIVACY_BLOCKED" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(f.provider).not.toHaveBeenCalled();
    expect(f.tables.ai_messages).toHaveLength(0);
    expect(f.requests.every(r => r.table === "ai_user_settings")).toBe(true);
  });
  it.each([{scopeOwner:"another-owner"}, {scopeOwner:null}, {scopeFailure:true}])("rejects an unverified or non-personal workspace before finance access: %j", async (options) => {
    const f = fixture(options);
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_WORKSPACE_BLOCKED" });
    expect(f.requests).toHaveLength(0);
    expect(f.provider).not.toHaveBeenCalled();
  });
  it("stops before further provider processing when workspace switches during planning", async () => {
    const f = fixture();
    f.onProvider(() => { f.switchOwner("another-owner"); return Response.json({ output_text: JSON.stringify(validPlan) }); });
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_WORKSPACE_BLOCKED" });
    expect(f.providerBodies).toHaveLength(1);
    expect(f.tables.ai_messages.filter(m => m.role === "assistant")).toHaveLength(0);
  });
  it("uses local fallback without any outbound request when one grant is off", async () => {
    const f = fixture({ finance: true, rules: false });
    const response = await call(handler);
    expect(response.status).toBe(200);
    const result = await read(response);
    expect(result).toMatchObject({ source: "fallback", fallbackUsed: true });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(f.provider).not.toHaveBeenCalled();
    expect(f.tables.ai_messages.at(-1)).toMatchObject({ provider: "fallback" });
  }, 15000);
  it("missing settings default to local; unreadable settings fail closed", async () => {
    const missing = fixture({ missingSettings: true });
    expect(await read(await call(handler))).toMatchObject({ source: "local" });
    expect(missing.provider).not.toHaveBeenCalled();
    const failed = fixture({ settingsFailure: true });
    const response = await call(handler);
    expect(response.status).toBe(500);
    expect(await read(response)).toEqual({ error: "AI_REQUEST_FAILED" });
    expect(failed.provider).not.toHaveBeenCalled();
  }, 15000);
  it("does not access another conversation or provider", async () => {
    const f = fixture();
    f.tables.ai_conversations[0].user_id = "other-owner";
    const response = await call(handler);
    expect(response.status).toBe(404);
    expect(await read(response)).toEqual({ error: "CONVERSATION_NOT_FOUND" });
    expect(f.provider).not.toHaveBeenCalled();
    expect(f.tables.ai_messages).toHaveLength(0);
  });
  it("runs the real planner/tools/transport and signs only the authorized completed turn", async () => {
    const f = fixture();
    const response = await call(handler);
    expect(response.status).toBe(200);
    expect(await read(response)).toMatchObject({ source: "openai", answer: "OK" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(f.providerBodies).toHaveLength(2);
    expect(f.providerBodies[0]).toContain(walletName);
    expect(f.providerBodies[1]).toContain("12345");
    expect(f.providerBodies[1]).toContain(walletName);
    expect(f.tables.ai_messages).toHaveLength(2);
    const assistant = f.tables.ai_messages[1];
    expect(assistant).toMatchObject({ provider: "openai", metadata: { privacyHistoryRevision: revision, privacyHistorySeal: expect.stringMatching(/^[a-f0-9]{64}$/) } });
    const stored = JSON.stringify(assistant.metadata);
    expect(stored).not.toContain(walletName);
    expect(stored).not.toContain("normalizedResults");
    expect(stored).not.toContain("plannerDebug");
    expect(await listExternalAIHistory(f.client, owner, conversationId, revision)).toEqual([{ role: "user", content: question }, { role: "assistant", content: "OK" }]);
    assistant.content = "TAMPERED_STORED_ANSWER";
    expect(await listExternalAIHistory(f.client, owner, conversationId, revision)).toEqual([]);
  });
  it("ignores unsigned history and rejects forged content despite matching revision", async () => {
    const f = fixture();
    f.seedHistory([
      { id: "old-a", role: "assistant", content: "UNSIGNED_PRIVATE_HISTORY", provider: "openai", status: "completed", metadata: { privacyHistoryRevision: revision, privacyUserMessageId: "old-u" } },
      { id: "old-u", role: "user", content: "UNSIGNED_PRIVATE_QUESTION", provider: null, status: "completed", metadata: { privacyHistoryRevision: revision } },
    ]);
    expect(await read(await call(handler))).toMatchObject({ source: "openai" });
    expect(f.providerBodies.join(" ")).not.toContain("UNSIGNED_PRIVATE");
  });
  it("replays only a server-sealed history pair with the current revision", async () => {
    const f = fixture();
    const oldQuestion = "AUTHORIZED_PREVIOUS_QUESTION";
    const oldAnswer = "AUTHORIZED_PREVIOUS_ANSWER";
    const signature = sealExternalFinanceTurn({ userId: owner, conversationId, consentRevision: revision, userMessageId: "old-u", question: oldQuestion, answer: oldAnswer });
    f.seedHistory([
      { id: "old-a", role: "assistant", content: oldAnswer, provider: "openai", status: "completed", metadata: { privacyHistoryRevision: revision, privacyUserMessageId: "old-u", privacyHistorySeal: signature } },
      { id: "old-u", role: "user", content: oldQuestion, provider: null, status: "completed", metadata: { privacyHistoryRevision: revision } },
    ]);
    expect(await read(await call(handler))).toMatchObject({ source: "openai" });
    expect(f.providerBodies[0]).toContain(oldAnswer);
  });
  it("stops planner retry when consent is revoked after an invalid plan", async () => {
    const f = fixture({ fallback: false });
    f.onProvider(() => { f.revoke(); return Response.json({ output_text: invalidPlanSecret }); });
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_PRIVACY_BLOCKED" });
    expect(f.providerBodies).toHaveLength(1);
    expect(JSON.stringify(f.tables.ai_usage_logs)).not.toContain(invalidPlanSecret);
    expect(f.tables.ai_messages).toHaveLength(1);
  });
  it("retries an invalid plan without echoing its private validation details", async () => {
    const f = fixture();
    f.onProvider(index => Response.json({
      output_text: index === 1 ? JSON.stringify({ objective: "Invalid", steps: [{ ...validPlan.steps[0], toolName: invalidPlanSecret }] }) :
        index === 2 ? JSON.stringify(validPlan) : "OK",
    }));
    expect(await read(await call(handler))).toMatchObject({ source: "openai" });
    expect(f.providerBodies).toHaveLength(3);
    expect(f.providerBodies[1]).toContain("AI_PLAN_VALIDATION_FAILED");
    expect(f.providerBodies.slice(1).join(" ")).not.toContain(invalidPlanSecret);
  });
  it("stops before tool execution if consent is revoked after planning", async () => {
    const f = fixture({ fallback: false });
    let walletReadsAfterPlan = 0;
    f.onWalletRead(() => { if (f.providerBodies.length) walletReadsAfterPlan++; });
    f.onProvider(() => { f.revoke(); return Response.json({ output_text: JSON.stringify(validPlan) }); });
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_PRIVACY_BLOCKED" });
    expect(f.providerBodies).toHaveLength(1);
    expect(walletReadsAfterPlan).toBe(0);
  });
  it("stops synthesis if consent changes while a tool reads data", async () => {
    const f = fixture({ fallback: false });
    let toolReads = 0;
    f.onWalletRead(() => { if (f.providerBodies.length === 1) { toolReads++; f.revoke(); } });
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_PRIVACY_BLOCKED" });
    expect(toolReads).toBeGreaterThan(0);
    expect(f.providerBodies).toHaveLength(1);
  });
  it("does not persist or sign a provider answer after mid-synthesis revocation", async () => {
    const f = fixture({ fallback: false });
    f.onProvider(index => {
      if (index === 1) return Response.json({ output_text: JSON.stringify(validPlan) });
      f.revoke();
      return Response.json({ output_text: "REVOKED_ANSWER_SENTINEL" });
    });
    const response = await call(handler);
    expect(response.status).toBe(403);
    expect(await read(response)).toEqual({ error: "AI_PRIVACY_BLOCKED" });
    expect(f.providerBodies).toHaveLength(2);
    expect(JSON.stringify(f.tables.ai_messages)).not.toContain("REVOKED_ANSWER_SENTINEL");
    expect(f.tables.ai_messages).toHaveLength(1);
  });
  it("redacts database tool errors from synthesis, local metadata and usage logs", async () => {
    const f = fixture();
    f.onProvider(index => {
      if (index === 1) { f.failWallets(); return Response.json({ output_text: JSON.stringify(validPlan) }); }
      return Response.json({ output_text: "OK" });
    });
    const result = await read(await call(handler));
    expect(result).toMatchObject({ source: "openai" });
    expect(f.providerBodies).toHaveLength(2);
    expect(f.providerBodies[1]).toContain("AI_TOOL_DETAIL_REDACTED");
    expect(f.providerBodies[1]).not.toContain(upstreamError);
    expect(JSON.stringify(result)).not.toContain(upstreamError);
    expect(JSON.stringify(f.tables.ai_messages)).not.toContain(upstreamError);
    expect(JSON.stringify(f.tables.ai_usage_logs)).not.toContain(upstreamError);
  });
  it("keeps existing pending action arguments local even with both grants enabled", async () => {
    const f = fixture();
    f.tables.ai_pending_actions.push({
      id: "pending-1", user_id: owner, conversation_id: conversationId,
      status: "pending", tool_name: "create_budget", expires_at: "2099-01-01T00:00:00Z",
      arguments: { note: "PRIVATE_OLD_PENDING_ACTION" }, preview: { note: "local review" },
    });
    const result = await read(await call(handler));
    expect(result).toMatchObject({ source: "local", pendingActions: [{ id: "pending-1" }] });
    expect(f.provider).not.toHaveBeenCalled();
  }, 15000);
});

describe("AI workspace boundary on explicit actions", () => {
  it("blocks form options, preparation and confirmation in another workspace before any finance reads or writes", async () => {
    const f = fixture({scopeOwner: "another-owner"});
    const headers = { authorization: "Bearer fixture-token", "content-type": "application/json" };
    const result = await Promise.all([
      formOptions(new Request("https://myfinance-fixture.invalid/api/ai-finance/action-forms/options?toolName=create_goal", { headers })),
      formPrepare(new Request("https://myfinance-fixture.invalid/api/ai-finance/action-forms/prepare", { method: "POST", headers, body: JSON.stringify({toolName:"create_goal", values:{name:"Goal",targetAmount:100,currentAmount:0}}) })),
      confirmAction(new Request("https://myfinance-fixture.invalid/api/ai-finance/actions/pending-1/confirm", { method: "POST", headers }), { params: Promise.resolve({actionId:"pending-1"}) }),
    ]);
    for (const response of result) {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ error: "AI_WORKSPACE_BLOCKED" });
    }
    expect(f.requests).toHaveLength(0);
    expect(f.provider).not.toHaveBeenCalled();
  });
});

describe("actual stateless Tool Calling runtime", () => {
  function run(f: ReturnType<typeof fixture>) {
    return runAIFinanceToolCallingAgent({ apiKey, model: "gpt-4.1-mini", question, systemPrompt: "Fixture only",
      context: { userId: owner, supabase: f.client }, consentRevision: revision, conversationId });
  }
  const toolCall = { type: "function_call", id: "fc_1", call_id: "call_1", name: "get_wallets", arguments: "{}" };
  it("denies tool calling before any request when consent is absent", async () => {
    const f = fixture({ rules: false });
    await expect(run(f)).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(f.provider).not.toHaveBeenCalled();
  });
  it("sends stateless tool outputs but never raw database errors", async () => {
    const f = fixture();
    f.onProvider(index => {
      if (index === 1) { f.failWallets(); return Response.json({ output: [toolCall] }); }
      return Response.json({ output_text: "OK" });
    });
    expect(await run(f)).toMatchObject({ answer: "OK", steps: 2 });
    expect(f.providerBodies).toHaveLength(2);
    expect(f.providerBodies[1]).toContain("function_call_output");
    expect(f.providerBodies[1]).toContain("AI_TOOL_DETAIL_REDACTED");
    expect(f.providerBodies[1]).not.toContain(upstreamError);
    expect(f.providerBodies[1]).not.toContain("previous_response_id");
  });
  it("blocks the next tool-output request if consent is revoked during a tool read", async () => {
    const f = fixture();
    f.onProvider(() => Response.json({ output: [toolCall] }));
    f.onWalletRead(() => f.revoke());
    await expect(run(f)).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(f.providerBodies).toHaveLength(1);
  });
  it("rejects a final provider answer if consent changes before returning", async () => {
    const f = fixture();
    f.onProvider(() => { f.revoke(); return Response.json({ output_text: "PRIVATE_FINAL_ANSWER" }); });
    await expect(run(f)).rejects.toThrow("AI_PRIVACY_BLOCKED");
    expect(f.providerBodies).toHaveLength(1);
  });
});
