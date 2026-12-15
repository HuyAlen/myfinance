import type { AIFinanceToolContext } from "../tools/aiToolTypes";

/**
 * The existing AI tools, history and pending writes are actor-owned. Until
 * household-aware consent and workspace-bound actions are implemented, only
 * process finance requests when the server resolves the same finance owner.
 * Never trust a browser-provided owner ID; missing RPC/permission fails closed.
 */
export const AI_WORKSPACE_BLOCKED = "AI_WORKSPACE_BLOCKED";

export function isAIWorkspaceBlocked(error: unknown) {
  return error instanceof Error && error.message === AI_WORKSPACE_BLOCKED;
}

export async function assertAIPersonalFinanceWorkspace(context: AIFinanceToolContext): Promise<void> {
  try {
    const { data, error } = await context.supabase.rpc("get_finance_scope_owner_user_id");
    if (context.userId && !error && typeof data === "string" && data === context.userId) return;
  } catch {
    // Do not disclose raw database errors or fall back to the actor ID.
  }
  throw new Error(AI_WORKSPACE_BLOCKED);
}
