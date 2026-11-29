import { AlertCircle, CircleStop, Clock3, History, Sparkles } from "lucide-react";
import { AI_COMPANION_STATUS, type AICompanionState } from "./aiCompanionState";

const SIZES = {
  sm: { container: "size-8", icon: 15 },
  md: { container: "size-10", icon: 19 },
  lg: { container: "size-14", icon: 26 },
} as const;

export function AICompanionOrb({ state = "ready", size = "md", className = "" }: {
  state?: AICompanionState;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const spec = SIZES[size];
  const Icon = state === "error" || state === "unavailable" ? AlertCircle
    : state === "stopped" ? CircleStop
    : state === "history" ? History
    : state === "checking" || state === "responding" ? Clock3
    : Sparkles;
  return (
    <span data-ai-companion-orb={state} data-ai-companion-tone={AI_COMPANION_STATUS[state].tone} aria-hidden="true" className={`relative flex shrink-0 items-center justify-center rounded-full text-white ${spec.container} ${className}`}>
      <Icon size={spec.icon} strokeWidth={2} className="relative" />
    </span>
  );
}

export function AICompanionStatus({ state }: { state: AICompanionState }) {
  const status = AI_COMPANION_STATUS[state];
  return (
    <div data-ai-companion-status={state} data-ai-companion-tone={status.tone} role="status" className="mt-1 flex min-w-0 items-start gap-1.5 text-[10px] font-semibold leading-tight sm:text-[11px]">
      <span data-ai-companion-status-dot="true" aria-hidden="true" className="mt-0.5 size-1.5 shrink-0 rounded-full" />
      <span className="break-words">{status.label}</span>
    </div>
  );
}
