/** UI state only. Does not verify provider availability or authorize a request. */
export type AICompanionState = "checking" | "unavailable" | "history" | "responding" | "ready" | "received" | "error" | "stopped";
type AssistantStatus = "completed" | "streaming" | "error" | "stopped";

export const AI_COMPANION_STATUS: Record<AICompanionState, { label: string; tone: "neutral" | "busy" | "error" | "stopped" }> = {
  checking: { label: "Đang kiểm tra phiên", tone: "busy" },
  unavailable: { label: "Cần đăng nhập lại", tone: "error" },
  history: { label: "Đang mở lịch sử", tone: "busy" },
  responding: { label: "Đang chờ phản hồi", tone: "busy" },
  ready: { label: "Có thể đặt câu hỏi", tone: "neutral" },
  received: { label: "Có phản hồi", tone: "neutral" },
  error: { label: "Phản hồi chưa hoàn tất", tone: "error" },
  stopped: { label: "Đã dừng phản hồi", tone: "stopped" },
};

export function getAICompanionState(input: {
  authLoading: boolean;
  hasSession: boolean;
  hydrated: boolean;
  historyLoading: boolean;
  streaming: boolean;
  latestAssistantStatus?: AssistantStatus;
}): AICompanionState {
  if (input.authLoading) return "checking";
  if (!input.hasSession) return "unavailable";
  if (!input.hydrated) return "checking";
  if (input.streaming) return "responding";
  if (input.historyLoading) return "history";
  switch (input.latestAssistantStatus) {
    case "error": return "error";
    case "streaming":
    case "stopped": return "stopped";
    case "completed": return "received";
    default: return "ready";
  }
}
