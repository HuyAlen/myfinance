"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import {
  getCategories, getDebts, getForexCashTransactionsInRange, getGoalFundingTransactions, getGoals,
  getInvestments, getSavings, getTransactionsInRange, getWallets,
} from "@/src/services/finance/financeStorage";
import { getFinanceScopeRevision } from "@/src/services/finance/householdService";
import { invalidateFinanceReadFlights } from "@/src/lib/performance/financeReadTransport";
import type { FinanceData, FinanceDomain } from "./annualFinance";

const READERS: { [K in FinanceDomain]-?: (year: number) => Promise<NonNullable<FinanceData[K]>> } = {
  wallets: getWallets,
  savings: getSavings,
  goals: getGoals,
  goalTransactions: getGoalFundingTransactions,
  investments: getInvestments,
  debts: getDebts,
  categories: getCategories,
  transactions: year => getTransactionsInRange(`${year}-01-01`, `${year}-12-31`),
  forex: year => getForexCashTransactionsInRange(`${year}-01-01`, `${year}-12-31`),
};

/** Fresh all-or-nothing read for recording a KPI: never a cached or partial view,
 * and never rows from a workspace that changed while loading. */
export async function readFinance(domains: readonly FinanceDomain[], year: number): Promise<FinanceData> {
  invalidateFinanceReadFlights();
  const revision = getFinanceScopeRevision();
  const entries = await Promise.all(domains.map(async domain => [domain, await READERS[domain](year)] as const));
  if (revision !== getFinanceScopeRevision()) throw new Error("Không gian tài chính đã thay đổi. Vui lòng thử lại.");
  return Object.fromEntries(entries) as FinanceData;
}

type Snapshot = { key: string; data: FinanceData; errors: Partial<Record<FinanceDomain, string>>; updatedAt: Date | null };
const empty = (key: string): Snapshot => ({ key, data: {}, errors: {}, updatedAt: null });

/** Loads each needed finance domain once per workspace/year, however many KPIs
 * share it, and again only on a finance change or a manual refresh. */
export function useAnnualFinance(domains: readonly FinanceDomain[], year: number) {
  const { financeOwnerUserId: scope } = useHousehold();
  const key = `${scope}:${year}`;
  const [snapshot, setSnapshot] = useState<Snapshot>(() => empty(key));
  const [version, setVersion] = useState(0);
  const requested = useRef({ token: "", domains: new Set<FinanceDomain>() });
  const wanted = [...new Set(domains)].sort().join(",");

  useEffect(() => {
    if (!scope || !wanted) return;
    const token = `${key}:${version}`;
    if (requested.current.token !== token) requested.current = { token, domains: new Set() };
    for (const domain of wanted.split(",") as FinanceDomain[]) {
      if (requested.current.domains.has(domain)) continue;
      requested.current.domains.add(domain);
      const settle = (rows: unknown, error?: string) => {
        // Ignore a response that belongs to an older workspace, year or refresh.
        if (requested.current.token !== token) return;
        setSnapshot(previous => {
          const base = previous.key === key ? previous : empty(key);
          const errors = { ...base.errors };
          if (error) errors[domain] = error; else delete errors[domain];
          return { key, errors, data: error ? base.data : { ...base.data, [domain]: rows }, updatedAt: error ? base.updatedAt : new Date() };
        });
      };
      void READERS[domain](year).then(rows => settle(rows), (error: unknown) => settle(undefined, error instanceof Error ? error.message : "read failed"));
    }
  }, [key, scope, version, wanted, year]);

  const refresh = useCallback(() => { invalidateFinanceReadFlights(); setVersion(n => n + 1); }, []);
  // Realtime events can be missed while a phone tab is in the background.
  useEffect(() => {
    if (!wanted) return;
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [wanted, refresh]);
  useRealtimeTable(["wallets", "savings", "saving_transactions", "goals", "transactions", "categories", "investments", "debts", "forex_cash_transactions"], () => {
    if (wanted) refresh();
  });
  const current = snapshot.key === key ? snapshot : empty(key);
  return { ...current, scope, refresh };
}
export type AnnualFinance = ReturnType<typeof useAnnualFinance>;
