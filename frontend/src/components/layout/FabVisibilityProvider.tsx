"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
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
  // AppShell supplies a stable state setter. Re-renders preserve the registry
  // and each subscriber's lease, without reading mutable refs in render.
  const setOwnerSuppressed = useMemo(() => createFabSuppressionRegistry(setSuppressed), [setSuppressed]);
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
