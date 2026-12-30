"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePlannerReminderSettings } from "@/src/lib/notifications/plannerReminderSettings";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { runWhenIdle } from "@/src/lib/performance/runWhenIdle";
import { buildReminders, reminderYears } from "./annualReminders";
import { loadReminderPlans, reminderEntry, subscribeReminderPlans } from "./reminderStore";

export function useAnnualReminders(userId: string | null | undefined, scope: string | null) {
  const [today, setToday] = useState(() => formatLocalISODate());
  const [wake, setWake] = useState(0);
  const settings = usePlannerReminderSettings(userId);
  const entry = useSyncExternalStore(subscribeReminderPlans, () => reminderEntry(userId ?? ""), () => reminderEntry(""));

  useEffect(() => {
    // Picks up midnight and, when stale, changes made on another device.
    const onWake = () => { if (document.visibilityState === "visible") { setToday(formatLocalISODate()); setWake(n => n + 1); } };
    const timer = window.setInterval(() => setToday(formatLocalISODate()), 60_000);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onWake); document.removeEventListener("visibilitychange", onWake); };
  }, []);
  useEffect(() => {
    if (!userId) return;
    runWhenIdle(() => {
      void import("./annualPlannerStorage").then(({ loadAnnualPlan }) => loadReminderPlans(userId, reminderYears(today, settings.leadDays), loadAnnualPlan));
    });
  }, [userId, today, wake, settings.leadDays]);

  const reminders = useMemo(() => {
    // A plan that was never saved is only the default template.
    const plans = [...entry.plans].filter(([, row]) => row.revision !== null).map(([year, row]) => ({ year, plan: row.document }));
    return userId ? buildReminders(plans, { today, owner: userId, scope, settings }) : [];
  }, [entry, userId, today, scope, settings]);
  // Not ready until both years have been read once, so "nothing to do" is never guessed.
  return { reminders, ready: entry.loadedAt > 0, today };
}
