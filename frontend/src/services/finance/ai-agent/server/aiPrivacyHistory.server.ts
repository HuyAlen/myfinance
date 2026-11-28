import { createHmac, timingSafeEqual } from "node:crypto";
import type { ConversationMessage } from "./aiProviderRuntime.server";

export type PrivacyHistoryRow = {
  id: string;
  role: string;
  content: string;
  provider: string | null;
  status: string;
  metadata: unknown;
};

type HistoryBinding = { userId: string; conversationId: string };
type TurnSealInput = HistoryBinding & {
  consentRevision: string;
  userMessageId: string;
  question: string;
  answer: string;
};

/**
 * The owner can insert/update ai_messages under RLS. A revision marker alone
 * therefore cannot establish server provenance. Seal the actual completed
 * turn with a domain-separated key derived from the existing server-only key.
 * Missing key or legacy unsigned history => no automatic external replay.
 */
export function sealExternalFinanceTurn(input: TurnSealInput): string | null {
  const master = process.env.AI_SETTINGS_ENCRYPTION_KEY?.trim() ?? "";
  if (!/^[a-fA-F0-9]{64}$/.test(master)) return null;
  const key = createHmac("sha256", Buffer.from(master, "hex"))
    .update("myfinance/ai-history-seal/v1").digest();
  return createHmac("sha256", key).update(JSON.stringify([
    input.userId, input.conversationId, input.consentRevision,
    input.userMessageId, input.question, input.answer,
  ])).digest("hex");
}

function verifyTurnSeal(signature: unknown, input: TurnSealInput) {
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = sealExternalFinanceTurn(input);
  return expected !== null && timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"));
}

function metadataOf(row: PrivacyHistoryRow) {
  return row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown> : {};
}

/**
 * Only replay complete, paired, previously successful OpenAI turns with the
 * same persisted settings revision. Never replay old/unknown, local, fallback,
 * incomplete, interleaved or pre-revocation history. Input is newest first.
 */
export function selectExternalFinanceHistory(
  newestFirst: readonly PrivacyHistoryRow[],
  consentRevision: string,
  binding: HistoryBinding,
): ConversationMessage[] {
  if (!consentRevision || !binding.userId || !binding.conversationId) return [];
  const pairs: ConversationMessage[][] = [];
  for (let i = 0; i + 1 < Math.min(newestFirst.length, 10); i += 2) {
    const assistant = newestFirst[i];
    const user = newestFirst[i + 1];
    const am = metadataOf(assistant);
    const um = metadataOf(user);
    if (assistant.role !== "assistant" || user.role !== "user" ||
        assistant.provider !== "openai" ||
        assistant.status !== "completed" || user.status !== "completed" ||
        am.privacyHistoryRevision !== consentRevision ||
        um.privacyHistoryRevision !== consentRevision ||
        am.privacyUserMessageId !== user.id ||
        !verifyTurnSeal(am.privacyHistorySeal, {
          ...binding, consentRevision, userMessageId: user.id,
          question: user.content, answer: assistant.content,
        })) break;
    pairs.unshift([
      { role: "user", content: user.content.slice(0, 3000) },
      { role: "assistant", content: assistant.content.slice(0, 3000) },
    ]);
  }
  return pairs.flat();
}
