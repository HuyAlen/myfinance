import { describe, expect, it } from "vitest";
import { orderBySection, sectionHeadings } from "./planNotificationOrder";

const items = [
  { id: "household-invite-1", priority: "action" }, { id: "budget", priority: "urgent" }, { id: "goal" }, { id: "goal2" },
  { id: "later", kind: "plan", plan: { now: false } }, { id: "overdue", kind: "plan", plan: { now: true } }, { id: "today", kind: "plan", plan: { now: true } },
];

describe("plan notification order", () => {
  it("keeps urgent finance first, then plan items due now, then the rest", () => {
    expect(orderBySection(items).map(i => i.id)).toEqual(["household-invite-1", "budget", "overdue", "today", "goal", "goal2", "later"]);
  });
  it("labels each change of section, and nothing when there are no reminders", () => {
    expect([...sectionHeadings(orderBySection(items))].map(([id, h]) => [id, h.section])).toEqual([["overdue", "plan-now"], ["goal", "finance"], ["later", "plan"]]);
    expect(sectionHeadings(items.slice(0, 4)).size).toBe(0);
  });
});
