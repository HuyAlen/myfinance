import type { Database } from "@/src/lib/database.types";
import type { AIFinanceToolContext } from "../tools/aiToolTypes";
import { getAISettings } from "./aiSettingsRepository";
import { AI_WORKSPACE_BLOCKED, assertAIPersonalFinanceWorkspace } from "./aiWorkspacePolicy.server";

/**
 * MYFINANCE-P0.2: mixed finance prompts contain both financial context and
 * derived rule insights. Require BOTH persisted grants for external finance
 * processing. Missing, malformed, stale and unreadable grants deny by default.
 * Local computation does not require permission to send data externally.
 */
type PrivacyRow = Pick<Database["public"]["Tables"]["ai_user_settings"]["Row"],
  "provider" | "send_finance_context" | "send_rule_insights" | "updated_at">;
export const AI_PRIVACY_BLOCKED = "AI_PRIVACY_BLOCKED";
export const AI_PRIVACY_LOCAL_REASON =
  "Đã dùng AI cục bộ vì chưa bật cả hai quyền gửi dữ liệu tài chính và phân tích theo quy tắc. Không gửi dữ liệu sang OpenAI trong lần xử lý cục bộ này.";

export class AIPrivacyBlockedError extends Error {
  constructor() {
    super(AI_PRIVACY_BLOCKED);
    this.name = "AIPrivacyBlockedError";
  }
}

export function financeConsentRevision(row: Partial<PrivacyRow> | null | undefined): string | null {
  if (row?.provider !== "openai" ||
      row.send_finance_context !== true ||
      row.send_rule_insights !== true ||
      typeof row.updated_at !== "string" ||
      !Number.isFinite(Date.parse(row.updated_at))) return null;
  return row.updated_at;
}

export type FinanceEgressContext = AIFinanceToolContext & { consentRevision: string };

export async function assertFinanceEgress(context: FinanceEgressContext): Promise<void> {
  if (!context?.userId || !context?.supabase || !context.consentRevision) {
    throw new AIPrivacyBlockedError();
  }
  await assertAIPersonalFinanceWorkspace(context);
  try {
    const { row } = await getAISettings(context.supabase, context.userId);
    const revision = financeConsentRevision(row);
    if (!revision || revision !== context.consentRevision) throw new AIPrivacyBlockedError();
  } catch {
    // Do not disclose database/provider error bodies, keys, notes or prompt data.
    throw new AIPrivacyBlockedError();
  }
}

export function isAIPrivacyBlocked(error: unknown): boolean {
  return error instanceof AIPrivacyBlockedError ||
    (error instanceof Error && error.message === AI_PRIVACY_BLOCKED);
}

/** Only allow explicitly enumerated application errors to cross an API/log boundary. */
export function publicAIError(error: unknown, fallback = "AI_REQUEST_FAILED"): string {
  if (isAIPrivacyBlocked(error)) return AI_PRIVACY_BLOCKED;
  const message = error instanceof Error ? error.message : "";
  if (["UNAUTHORIZED", "CONVERSATION_NOT_FOUND", "SUPABASE_SERVER_CONFIG_MISSING", "AI_API_KEY_MISSING", AI_WORKSPACE_BLOCKED].includes(message)) {
    return message;
  }
  return fallback;
}
