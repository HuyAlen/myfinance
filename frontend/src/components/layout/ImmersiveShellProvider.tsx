"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Opt-in presentation capability. No global storage, route or data mutation. */
export type ImmersiveShellControls = {
  active: boolean;
  available: boolean;
  enter: () => void;
  exit: () => void;
};

const ImmersiveShellContext = createContext<ImmersiveShellControls | null>(null);

export function ImmersiveShellProvider({ value, children }: { value: ImmersiveShellControls; children: ReactNode }) {
  return <ImmersiveShellContext.Provider value={value}>{children}</ImmersiveShellContext.Provider>;
}

export function useImmersiveShell() {
  return useContext(ImmersiveShellContext);
}
