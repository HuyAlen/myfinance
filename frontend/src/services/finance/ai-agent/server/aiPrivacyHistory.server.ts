import type { ConversationMessage } from "./aiProviderRuntime.server";

export type PrivacyHistoryRow = {
  id: string;
  role: string;
  content: string;
  provider: string | null;
  status: string;
  metadata: unknown;
};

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
): ConversationMessage[] {
  if (!consentRevision) return [];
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
        am.privacyUserMessageId !== user.id) break;
    pairs.unshift([
      { role: "user", content: user.content.slice(0, 3000) },
      { role: "assistant", content: assistant.content.slice(0, 3000) },
    ]);
  }
  return pairs.flat();
}
