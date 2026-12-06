"use client";

import { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { createFabSuppressionRegistry } from "@/src/lib/ui/fabInteractionPolicy";

type SetOwnerSuppressed = (owner: symbol, suppressed: boolean) => void;
const FabSuppressionSetterContext = createContext<SetOwnerSuppressed | null>(null);

/** One lease per mounted hook invocation, rather than last writer wins. */
export function FabSuppressionProvider({
  setSuppressed,
  children,
}: {
  setSuppressed: (suppressed: boolean) => void;
  children: React.ReactNode;
}) {
  // The AppShell state setter is stable. Keep the latest callback available
  // to the registry without replacing the registry when children re-render.
  const notify = useRef(setSuppressed);
  useEffect(() => { notify.current = setSuppressed; }, [setSuppressed]);
  const registry = useRef(createFabSuppressionRegistry(value => notify.current(value)));
  const setOwnerSuppressed = useCallback<SetOwnerSuppressed>((owner, value) => {
    registry.current(owner, value);
  }, []);
  return (
    <FabSuppressionSetterContext.Provider value={setOwnerSuppressed}>
      {children}
    </FabSuppressionSetterContext.Provider>
  );
}

export function useSuppressGlobalFabsWhileOpen(isOpen: boolean) {
  const setSuppressed = useContext(FabSuppressionSetterContext);
  useEffect(() => {
    if (!setSuppressed || !isOpen) return;
    const owner = Symbol("fab-suppression");
    setSuppressed(owner, true);
    return () => setSuppressed(owner, false);
  }, [isOpen, setSuppressed]);
}
