import { assertFinanceEgress, type FinanceEgressContext } from "./aiPrivacyPolicy.server";

export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";

/**
 * The sole external AI HTTP transport. No raw provider error body is logged,
 * persisted or returned. Disallow provider-side conversation state; callers
 * must explicitly supply the current authorized input on each request.
 */
function modelIdentifier(model: unknown): string {
  if (typeof model !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(model)) {
    throw new Error("AI_MODEL_INVALID");
  }
  return model;
}

function redactKnownCredentials(value: string, apiKey: string) {
  const withoutKey = apiKey.length >= 8 ? value.split(apiKey).join("[REDACTED]") : value;
  return withoutKey
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[REDACTED_API_KEY]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[REDACTED_TOKEN]");
}

function sensitiveKey(key: string) {
  const canonical = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return /^(authorization|apikey|accesstoken|refreshtoken|encryptedapikey|apikeyiv|apikeyauthtag|password|secret|token|userid)$/.test(canonical);
}

function serializeBody(body: Record<string, unknown>, apiKey: string) {
  return JSON.stringify({ ...body, model: modelIdentifier(body.model), store: false }, (key, value: unknown) => {
    if (sensitiveKey(key)) {
      return "[REDACTED]";
    }
    return typeof value === "string" ? redactKnownCredentials(value, apiKey) : value;
  });
}

async function postOpenAI(apiKey: string, body: Record<string, unknown>, signal?: AbortSignal) {
  try {
    return await fetch(OPENAI_RESPONSES_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: serializeBody(body, apiKey),
      cache: "no-store",
      redirect: "error",
      signal,
    });
  } catch {
    throw new Error("AI_PROVIDER_REQUEST_FAILED");
  }
}

export async function postFinanceOpenAI(input: {
  privacy: FinanceEgressContext;
  apiKey: string;
  body: Record<string, unknown>;
  signal?: AbortSignal;
}): Promise<Response> {
  if ("previous_response_id" in input.body || "conversation" in input.body) {
    throw new Error("AI_PROVIDER_STATE_NOT_ALLOWED");
  }
  // Re-read authenticated settings immediately before every external request,
  // including retries, synthesis, and each tool-output round.
  await assertFinanceEgress(input.privacy);
  const response = await postOpenAI(input.apiKey, input.body, input.signal);
  if (!response.ok) throw new Error(`AI_PROVIDER_HTTP_${response.status}`);
  return response;
}

/** Separate data-free connection test. Never accept a user question/body here. */
export async function probeOpenAIConnection(apiKey: string, model: string): Promise<Response> {
  return postOpenAI(apiKey, { model, input: "Reply with OK only.", max_output_tokens: 8 });
}

/** Remove provider/database errors from tool outputs before external synthesis. */
export function safeProviderToolData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(safeProviderToolData);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    sensitiveKey(key)
      ? "[REDACTED]"
      : /^(error|errorMessage|error_message|errorDetails|error_details|message|stack|stacktrace|cause|hint)$/i.test(key) && item != null
        ? "AI_TOOL_DETAIL_REDACTED"
        : safeProviderToolData(item),
  ]));
}
