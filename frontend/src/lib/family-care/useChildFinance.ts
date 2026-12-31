"use client";

import { useCallback, useEffect, useState } from "react";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { invalidateFinanceReadFlights } from "@/src/lib/performance/financeReadTransport";
import { getBudgets, getCategories, getGoals, getSavings, getTransactions, getWallets } from "@/src/services/finance/financeStorage";
import { getFinanceScopeRevision } from "@/src/services/finance/householdService";
import type { Budget, Category, Goal, SavingAccount, Transaction, Wallet } from "@/src/types/finance";

export type ChildFinanceData = {
  transactions: Transaction[]; categories: Category[]; wallets: Wallet[];
  budgets: Budget[]; goals: Goal[]; savings: SavingAccount[];
};

/** All-or-nothing read through the finance services, so RLS decides what is
 * visible. Never writes. Rows from a workspace that changed mid-read are dropped. */
async function read(): Promise<ChildFinanceData> {
  const revision = getFinanceScopeRevision();
  const [transactions, categories, wallets, budgets, goals, savings] = await Promise.all(
    [getTransactions(), getCategories(), getWallets(), getBudgets(), getGoals(), getSavings()] as const);
  if (revision !== getFinanceScopeRevision()) throw new Error("Không gian tài chính đã thay đổi. Vui lòng thử lại.");
  return { transactions, categories, wallets, budgets, goals, savings };
}

export function useChildFinance(enabled: boolean) {
  const { financeOwnerUserId: scope } = useHousehold();
  const [state, setState] = useState<{ scope: string; data: ChildFinanceData | null; error: boolean } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled || !scope) return;
    let active = true;
    read().then(data => { if (active) setState({ scope, data, error: false }); })
      // Keep the last good rows of the same workspace and offer a retry.
      .catch(() => { if (active) setState(prev => ({ scope, data: prev?.scope === scope ? prev.data : null, error: true })); });
    return () => { active = false; };
  }, [enabled, scope, version]);

  const refresh = useCallback(() => { invalidateFinanceReadFlights(); setVersion(n => n + 1); }, []);
  useEffect(() => {
    if (!enabled) return;
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, refresh]);
  useRealtimeTable(["transactions", "categories", "wallets", "budgets", "goals", "savings", "saving_transactions"], () => { if (enabled) refresh(); });

  const current = state && state.scope === scope ? state : null;
  return { scope, data: current?.data ?? null, error: current?.error ?? false, refresh };
}
export type ChildFinance = ReturnType<typeof useChildFinance>;
