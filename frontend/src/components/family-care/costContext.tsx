"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { HealthEntry } from "@/src/lib/family-care/healthLog";

/** Lets health records show what they cost without knowing about finance data. */
export type RecordCost = {
  badge: (entry: HealthEntry) => ReactNode;
  panel: (entry: HealthEntry, onClose: () => void) => ReactNode;
};
const RecordCostContext = createContext<RecordCost | null>(null);
export const RecordCostProvider = RecordCostContext.Provider;
export const useRecordCost = () => useContext(RecordCostContext);
export function CostBadge({ entry }: { entry: HealthEntry }) {
  return <>{useRecordCost()?.badge(entry)}</>;
}
