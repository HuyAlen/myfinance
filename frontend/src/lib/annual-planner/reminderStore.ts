/** One in-memory copy of the current and previous year plans, shared by the
 * bell and Today Focus. Refreshed on focus when stale; never polled. */
import type { StoredAnnualPlan } from "./annualPlannerStorage";

export const REMINDER_STALE_MS = 5 * 60_000;
type Entry = { plans: ReadonlyMap<number, StoredAnnualPlan>; loadedAt: number; loading: boolean };
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const EMPTY: Entry = { plans: new Map(), loadedAt: 0, loading: false };
const read = (userId: string) => entries.get(userId) ?? EMPTY;
function write(userId: string, entry: Entry) {
  entries.set(userId, entry);
  listeners.forEach(listener => listener());
}
export const reminderEntry = read;
export function subscribeReminderPlans(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** A plan the app just loaded or saved. An older revision never replaces a newer one. */
export function publishAnnualPlan(userId: string, year: number, row: StoredAnnualPlan) {
  const entry = read(userId);
  if ((entry.plans.get(year)?.revision ?? 0) > (row.revision ?? 0)) return;
  write(userId, { ...entry, plans: new Map(entry.plans).set(year, row) });
}
export async function loadReminderPlans(userId: string, years: readonly number[], load: (userId: string, year: number) => Promise<StoredAnnualPlan>, now = Date.now()) {
  const entry = read(userId);
  if (entry.loading || (now - entry.loadedAt < REMINDER_STALE_MS && years.every(y => entry.plans.has(y)))) return;
  write(userId, { ...entry, loading: true });
  // A failed year keeps its last known copy; reminders are never invented.
  const rows = await Promise.all(years.map(year => load(userId, year).then(row => [year, row] as const, () => null)));
  write(userId, { ...read(userId), loading: false, loadedAt: now });
  for (const row of rows) if (row) publishAnnualPlan(userId, row[0], row[1]);
}
