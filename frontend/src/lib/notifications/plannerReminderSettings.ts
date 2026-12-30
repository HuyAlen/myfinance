"use client";

/** Annual Planner reminder choices, kept in the same per-account Settings
 * snapshot as the other notification preferences. */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { accountSettingsKey, SETTINGS_DATE_FORMAT_VERSION } from "@/src/lib/date/dateFormatPreference";
import { NOTIFICATION_PREFERENCES_CHANGED, notifyNotificationPreferencesSaved } from "./notificationPreferences";

export const PLANNER_REMINDER_GROUPS = [
  { key: "overdue", label: "Công việc quá hạn", desc: "Chưa hoàn thành và đã qua deadline" },
  { key: "today", label: "Công việc hôm nay", desc: "Đến hạn trong ngày" },
  { key: "upcoming", label: "Công việc sắp đến hạn", desc: "Trong số ngày báo trước đã chọn" },
  { key: "habit", label: "Thói quen", desc: "Kỳ hiện tại chưa đủ mục tiêu" },
  { key: "kpi", label: "KPI tài chính", desc: "Đến kỳ ghi nhận hoặc chốt tháng" },
  { key: "review", label: "Tổng kết định kỳ", desc: "Tháng, quý, năm đã kết thúc nhưng chưa tổng kết" },
] as const;
export type PlannerReminderGroup = typeof PLANNER_REMINDER_GROUPS[number]["key"];
export const PLANNER_LEAD_DAYS = [3, 7] as const;
export type PlannerReminderSettings = Record<PlannerReminderGroup, boolean> & { leadDays: typeof PLANNER_LEAD_DAYS[number] };
export const DEFAULT_PLANNER_REMINDERS: Readonly<PlannerReminderSettings> = Object.freeze({
  overdue: true, today: true, upcoming: true, habit: true, kpi: true, review: true, leadDays: 7,
});

/** Missing or malformed fields fall back one by one. */
export function parsePlannerReminderSettings(value: unknown): PlannerReminderSettings {
  const source = value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
  const result = { ...DEFAULT_PLANNER_REMINDERS };
  for (const { key } of PLANNER_REMINDER_GROUPS) if (typeof source[key] === "boolean") result[key] = source[key] as boolean;
  if (source.leadDays === 3 || source.leadDays === 7) result.leadDays = source.leadDays;
  return result;
}

function readSnapshot(accountId: string): Record<string, unknown> | null {
  const raw = window.localStorage.getItem(accountSettingsKey(accountId));
  if (!raw) return {};
  const value: unknown = JSON.parse(raw);
  return value !== null && typeof value === "object" && (value as { version?: unknown }).version === SETTINGS_DATE_FORMAT_VERSION
    ? value as Record<string, unknown> : null;
}
export function readPlannerReminderSettings(accountId: string | null | undefined): PlannerReminderSettings {
  if (!accountId || typeof window === "undefined") return { ...DEFAULT_PLANNER_REMINDERS };
  try { return parsePlannerReminderSettings(readSnapshot(accountId)?.plannerReminders); }
  catch { return { ...DEFAULT_PLANNER_REMINDERS }; }
}
export function savePlannerReminderSettings(accountId: string | null | undefined, settings: PlannerReminderSettings): void {
  if (!accountId || typeof window === "undefined") throw new Error("Không có tài khoản để lưu nhắc nhở.");
  const previous = readSnapshot(accountId);
  if (!previous) throw new Error("Cấu hình hiện tại không hợp lệ; chưa ghi đè dữ liệu cũ.");
  window.localStorage.setItem(accountSettingsKey(accountId), JSON.stringify({
    ...previous, version: SETTINGS_DATE_FORMAT_VERSION, plannerReminders: parsePlannerReminderSettings(settings),
  }));
  notifyNotificationPreferencesSaved();
}

export function usePlannerReminderSettings(accountId: string | null | undefined): PlannerReminderSettings {
  const subscribe = useCallback((listener: () => void) => {
    if (typeof window === "undefined") return () => undefined;
    window.addEventListener(NOTIFICATION_PREFERENCES_CHANGED, listener);
    window.addEventListener("storage", listener);
    return () => {
      window.removeEventListener(NOTIFICATION_PREFERENCES_CHANGED, listener);
      window.removeEventListener("storage", listener);
    };
  }, []);
  const snapshot = useSyncExternalStore(subscribe,
    () => JSON.stringify(readPlannerReminderSettings(accountId)),
    () => JSON.stringify(DEFAULT_PLANNER_REMINDERS));
  return useMemo(() => parsePlannerReminderSettings(JSON.parse(snapshot)), [snapshot]);
}
