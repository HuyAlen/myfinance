import { afterEach, describe, expect, it, vi } from "vitest";
import { accountSettingsKey } from "@/src/lib/date/dateFormatPreference";
import { notificationCloudSettingsFromMetadata, NOTIFICATION_CLOUD_METADATA_KEY, toNotificationCloudSettings } from "./notificationCloudSync";
import { DEFAULT_PLANNER_REMINDERS, readPlannerReminderSettings, savePlannerReminderSettings } from "./plannerReminderSettings";

vi.mock("@/src/components/auth/AuthProvider", () => ({ useAuth: () => ({ user: null }) }));
afterEach(() => vi.unstubAllGlobals());

describe("planner reminder settings", () => {
  it("saves per account without touching other settings", () => {
    const store = new Map([[accountSettingsKey("alice"), JSON.stringify({ version: 1, notifBudget: false, profileName: "A" })]]);
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }, dispatchEvent: () => true });
    savePlannerReminderSettings("alice", { ...DEFAULT_PLANNER_REMINDERS, habit: false, leadDays: 3 });
    expect(readPlannerReminderSettings("alice")).toMatchObject({ habit: false, leadDays: 3 });
    expect(readPlannerReminderSettings("bob")).toEqual(DEFAULT_PLANNER_REMINDERS);
    expect(JSON.parse(store.get(accountSettingsKey("alice"))!)).toMatchObject({ notifBudget: false, profileName: "A" });
  });
  it("travels with the account's notification metadata and stays optional", () => {
    const base = [{ notifBudget: true, notifGoal: true, notifDebt: true }, { budgetAlert: 80, debtAlert: 40 }] as const;
    const withPlanner = toNotificationCloudSettings(...base, { ...DEFAULT_PLANNER_REMINDERS, kpi: false });
    expect(notificationCloudSettingsFromMetadata({ [NOTIFICATION_CLOUD_METADATA_KEY]: withPlanner })?.plannerReminders?.kpi).toBe(false);
    expect(toNotificationCloudSettings(...base)).not.toHaveProperty("plannerReminders");
  });
});
