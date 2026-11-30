import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  path.resolve(__dirname, "RecurringMoneyPage.tsx"),
  "utf8",
).replace(/\r\n/g, "\n");

describe("RECURRING-DUE-ACTION-1 page wiring", () => {
  it("builds due reminders from the same canonical schedules and transactions", () => {
    expect(source).toContain("viewMonth.isCurrentMonth");
    expect(source).toContain("buildRecurringDueActions");
    expect(source).toContain("referenceDate: todayKey");
    expect(source).toContain("upcomingDays: 3");
  });

  it("offers explicit record action only for due-today items", () => {
    expect(source).toContain('dueAction?.status === "due-today"');
    expect(source).toContain("Ghi giao dịch");
    expect(source).toContain("requestRecordDueTransaction");
  });

  it("uses the atomic recurring occurrence boundary and does not persist recurrence metadata on the realized transaction", () => {
    expect(source).toContain("await recordRecurringOccurrence({");
    expect(source).toContain("actualDate: draft.date");
    expect(source).not.toContain("isRecurring: true");
  });

  it("keeps the persisted schedule anchor immutable when recording and lets the canonical read model advance after reload", () => {
    const start = source.indexOf("function requestRecordDueTransaction(");
    expect(start).toBeGreaterThan(-1);
    const end = source.indexOf("function requestClear(", start);
    expect(end).toBeGreaterThan(start);
    const block = source.slice(start, end);

    expect(block).toContain("await recordRecurringOccurrence({");
    expect(block).toContain("await reloadData()");
    expect(block).not.toContain("updateCategoryRecurringSchedule");
    expect(block).not.toContain("updateTransactionRecurringSchedule");
  });
});
