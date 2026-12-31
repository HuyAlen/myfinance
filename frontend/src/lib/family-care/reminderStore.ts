"use client";

/** One in-memory copy of the records that can raise a reminder, shared by the bell and the
 * planner calendar. The family page publishes what it saves; nothing is stored twice. */
import { useEffect, useSyncExternalStore } from "react";
import { runWhenIdle } from "@/src/lib/performance/runWhenIdle";
import type { Child } from "./familyCare";
import type { HealthEntry } from "./healthLog";

export const FAMILY_STALE_MS = 5 * 60_000;
export type FamilySnapshot = { children: Child[]; entries: HealthEntry[]; loadedAt: number; loading: boolean };
const EMPTY: FamilySnapshot = { children: [], entries: [], loadedAt: 0, loading: false };
const snapshots = new Map<string, FamilySnapshot>();
const listeners = new Set<() => void>();
const read = (userId: string) => snapshots.get(userId) ?? EMPTY;
function write(userId: string, next: FamilySnapshot) {
  snapshots.set(userId, next);
  listeners.forEach(listener => listener());
}
export const familySnapshot = read;
export function subscribeFamily(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function publishFamily(userId: string, children: Child[], entries: HealthEntry[], now = Date.now()) {
  write(userId, { children, entries, loadedAt: now, loading: false });
}
export async function loadFamily(userId: string, load: () => Promise<{ children: Child[]; entries: HealthEntry[] }>, now = Date.now()) {
  const current = read(userId);
  if (current.loading || now - current.loadedAt < FAMILY_STALE_MS) return;
  write(userId, { ...current, loading: true });
  try {
    const { children, entries } = await load();
    publishFamily(userId, children, entries, now);
  } catch {
    // Keep the last known copy; reminders are never invented.
    write(userId, { ...read(userId), loading: false, loadedAt: now });
  }
}

export function useFamilySnapshot(userId: string | null | undefined, today: string) {
  const snapshot = useSyncExternalStore(subscribeFamily, () => read(userId ?? ""), () => EMPTY);
  useEffect(() => {
    if (!userId) return;
    const refresh = () => runWhenIdle(() => {
      void import("./familyCareStorage").then(({ loadReminderSources }) => loadFamily(userId, () => loadReminderSources(userId, Number(today.slice(0, 4)))));
    });
    refresh();
    const onWake = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", onWake);
    return () => window.removeEventListener("focus", onWake);
  }, [userId, today]);
  return userId ? snapshot : EMPTY;
}
