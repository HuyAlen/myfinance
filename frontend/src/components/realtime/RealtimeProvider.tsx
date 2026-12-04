"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { supabase } from "@/src/lib/supabase";
import { markInstant, measureAndReport } from "@/src/lib/performance/performanceMarks";
import { createEventBatch } from "@/src/lib/performance/refreshCoalescing";
import { invalidateFinanceReadFlights } from "@/src/lib/performance/financeReadTransport";

// ─── Types ────────────────────────────────────────────────────────────────────

type RealtimeTable =
  | "wallets"
  | "wallet_reconciliations"
  | "categories"
  | "transactions"
  | "transaction_rules"
  | "transaction_review_acknowledgements"
  | "budgets"
  | "goals"
  | "debts"
  | "investments"
  | "forex_accounts"
  | "forex_cash_transactions"
  | "savings"
  | "saving_transactions"
  | "saving_reconciliations"
  | "net_worth_snapshots";

type ReloadCallback = () => void | Promise<void>;

type RealtimeContextType = {
  /** Current Supabase channel subscription state */
  status: REALTIME_SUBSCRIBE_STATES | "INITIAL";
  /** ISO timestamp of the last received realtime event, or null if none yet */
  lastSync: Date | null;
  /** Internal: register a callback for one or more tables */
  _register: (tables: RealtimeTable[], cb: ReloadCallback) => () => void;
};

// ─── Context ──────────────────────────────────────────────────────────────────

const RealtimeContext = createContext<RealtimeContextType>({
  status: "INITIAL",
  lastSync: null,
  _register: () => () => {},
});

// Listener registration is stable; do not subscribe every finance page to
// connection status/lastSync updates just because it registers a callback.
const RealtimeRegistrationContext = createContext<RealtimeContextType["_register"]>(() => () => {});

// ─── Provider ─────────────────────────────────────────────────────────────────

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { financeOwnerUserId } = useHousehold();
  const [status, setStatus] = useState<REALTIME_SUBSCRIBE_STATES | "INITIAL">(
    "INITIAL",
  );
  const [lastSync, setLastSync] = useState<Date | null>(null);

  // Map from table name → Set of callbacks registered by pages
  const listenersRef = useRef<Map<RealtimeTable, Set<ReloadCallback>>>(
    new Map(),
  );

  // Register a page's reload callback for specific tables
  const register = useCallback(
    (tables: RealtimeTable[], cb: ReloadCallback) => {
      for (const table of tables) {
        if (!listenersRef.current.has(table)) {
          listenersRef.current.set(table, new Set());
        }
        listenersRef.current.get(table)!.add(cb);
      }
      return () => {
        for (const table of tables) {
          listenersRef.current.get(table)?.delete(cb);
        }
      };
    },
    [],
  );

  const hasReportedRealtimeReadyRef = useRef(false);

  useEffect(() => {
    if (!user?.id || !financeOwnerUserId) return;

    markInstant("realtime:subscribe:start");

    const tables: RealtimeTable[] = [
      "wallets",      "wallet_reconciliations",

      "categories",
      "transactions",
      "transaction_rules",
      "transaction_review_acknowledgements",
      "budgets",
      "goals",
      "debts",
      "investments",
      "forex_accounts",
      "forex_cash_transactions",
      "savings",
      "saving_transactions",
      "saving_reconciliations",
      "net_worth_snapshots",
    ];

    const channel = supabase.channel(`myfinance-global-${financeOwnerUserId}`);
    let closed = false;
    // One bounded window for a multi-table atomic mutation; notify each mounted
    // consumer once, even when it subscribes to several affected tables.
    const batch = createEventBatch<RealtimeTable>((changedTables) => {
      if (closed) return;
      setLastSync(new Date());
      const callbacks = new Set<ReloadCallback>();
      for (const table of changedTables) {
        listenersRef.current.get(table)?.forEach((cb) => callbacks.add(cb));
      }
      for (const cb of callbacks) {
        try {
          void Promise.resolve(cb()).catch((error: unknown) => {
            console.error("[RealtimeProvider] refresh failed", error);
          });
        } catch (error) {
          console.error("[RealtimeProvider] refresh failed", error);
        }
      }
    });

    for (const table of tables) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `user_id=eq.${financeOwnerUserId}`,
        },
        () => {
          if (!closed) {
            // Invalidate immediately, not after the batching window: a new read
            // must never join a request started before this mutation event.
            invalidateFinanceReadFlights();
            batch.add(table);
          }
        },
      );
    }

    channel.subscribe((state) => {
      if (closed) return;
      setStatus(state);
      if (state === "SUBSCRIBED" && !hasReportedRealtimeReadyRef.current) {
        hasReportedRealtimeReadyRef.current = true;
        measureAndReport(
          "realtime_ready",
          "realtime:subscribe:start",
          "realtime:subscribed",
          { status: "success" },
        );
      }
    });

    return () => {
      closed = true;
      batch.dispose();
      void supabase.removeChannel(channel);
    };
  }, [financeOwnerUserId, user?.id]);

  const effectiveStatus = user?.id && financeOwnerUserId ? status : "INITIAL";
  const effectiveLastSync = user?.id && financeOwnerUserId ? lastSync : null;

  return (
    <RealtimeRegistrationContext.Provider value={register}>
      <RealtimeContext.Provider
        value={{
          status: effectiveStatus,
          lastSync: effectiveLastSync,
          _register: register,
        }}
      >
        {children}
      </RealtimeContext.Provider>
    </RealtimeRegistrationContext.Provider>
  );
}

// ─── Hooks ────────────────────────────────────────────────────────────────────

/** Access connection status and last sync time */
export function useRealtime() {
  const { status, lastSync } = useContext(RealtimeContext);
  return { status, lastSync };
}

/**
 * Register a reload callback that fires whenever any of the given tables
 * receive a Supabase Realtime event.
 */
export function useRealtimeTable(tables: RealtimeTable[], cb: ReloadCallback) {
  const _register = useContext(RealtimeRegistrationContext);
  const cbRef = useRef(cb);

  useEffect(() => {
    cbRef.current = cb;
  });

  useEffect(() => {
    const stableCb: ReloadCallback = () => cbRef.current();
    const unregister = _register(tables, stableCb);
    return unregister;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_register, tables.join(",")]);
}
