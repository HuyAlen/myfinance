import { supabase } from "@/src/lib/supabase";
import { readCompleteRows } from "@/src/lib/finance/readCompleteRows";
import { getFinanceOwnerUserId, getFinanceScopeRevision } from "./householdService";

const LOCAL_UI_MODE = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";
export type FinanceReadScope = { ownerId: string; revision: number };

/** Capture the resolved workspace once. RLS is still the authority; the owner
 * predicate additionally prevents mixing visible household rows in aggregates.
 */
export async function captureFinanceReadScope(): Promise<FinanceReadScope> {
  const ownerId = await getFinanceOwnerUserId();
  if (!ownerId) throw new Error("Không xác định được phạm vi dữ liệu tài chính.");
  return { ownerId, revision: getFinanceScopeRevision() };
}
export function isFinanceReadScopeCurrent(scope: FinanceReadScope): boolean {
  return getFinanceScopeRevision() === scope.revision;
}
function ensureScope(scope: FinanceReadScope) {
  if (!isFinanceReadScopeCurrent(scope)) throw new Error("Không gian tài chính đã thay đổi.");
}

/** Retain optional legacy principal fields required by reports. */
export async function readScopedSavingsAccounts(scope: FinanceReadScope) {
  ensureScope(scope);
  if (LOCAL_UI_MODE) return { data: [], error: null };
  const result = await readCompleteRows(supabase.from("savings")
    .select("*", { count: "exact" })
    .eq("user_id", scope.ownerId)
    .order("created_at", { ascending: false }).order("id", { ascending: true }));
  ensureScope(scope);
  return result;
}
export async function readScopedSavingsMovements(scope: FinanceReadScope) {
  ensureScope(scope);
  if (LOCAL_UI_MODE) return { data: [], error: null };
  const result = await readCompleteRows(supabase.from("saving_transactions")
    .select("id,saving_id,user_id,type,amount,wallet_id,transaction_date,note,created_at", { count: "exact" })
    .eq("user_id", scope.ownerId)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false }).order("id", { ascending: false }));
  ensureScope(scope);
  return result;
}
