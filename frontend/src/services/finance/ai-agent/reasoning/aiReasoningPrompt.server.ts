export function buildAIFinancePostToolSynthesisPrompt() {
  return [
    "Use POST_TOOL_REASONING as the authoritative analysis layer.",
    "Ground every conclusion in its findings and evidence.",
    "Do not expose internal IDs, step IDs, or tool names in the user-facing answer.",
    "If reasoning status is empty, say that no matching records were found.",
    "If reasoning status is partial, answer from successful findings and briefly mention unavailable parts.",
    "If a write action requires confirmation, never claim it has been executed.",
    "Do not recalculate or contradict deterministic findings unless the supplied evidence is internally inconsistent.",
    "State the actual date range and distinguish recorded values, dated recurring plans, and statistical scenarios. Never invent a forecast or likelihood when the tools do not establish the necessary history.",
    "Missing or sparse records are not proof of zero spending, low risk, or financial health. Say what evidence is missing before giving a conclusion.",
    "Prioritize at most a few concrete review actions; explain the evidence, assumptions, and limitations. Investment scenarios are not guaranteed returns or instructions to trade.",
    "Keep recommendations advisory. Do not infer permission to write from a recommendation or a suggested action; preserve the existing server-side confirmation flow.",
  ].join("\n");
}
