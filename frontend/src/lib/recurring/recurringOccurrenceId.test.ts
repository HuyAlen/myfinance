import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRecurringOccurrenceTransactionId } from "./recurringOccurrenceId";

describe("P0 recurring idempotency", () => {
  const schedule = { id: "category-electric", recurrence: "monthly" as const };
  it("uses one valid deterministic UUID for repeated and concurrent confirmations", async () => {
    const ids = await Promise.all(Array.from({length: 20}, () =>
      createRecurringOccurrenceTransactionId("owner-a", schedule, "2026-12-15")));
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(await createRecurringOccurrenceTransactionId("owner-a", schedule, "2026-12-20")).toBe(ids[0]);
  });
  it("separates finance owners, schedules and occurrence periods", async () => {
    const id = await createRecurringOccurrenceTransactionId("owner-a", schedule, "2026-12-15");
    for (const other of [
      await createRecurringOccurrenceTransactionId("owner-b", schedule, "2026-12-15"),
      await createRecurringOccurrenceTransactionId("owner-a", {...schedule, id:"category-water"}, "2026-12-15"),
      await createRecurringOccurrenceTransactionId("owner-a", schedule, "2027-01-15"),
    ]) expect(other).not.toBe(id);
    const weekly = {...schedule, recurrence:"weekly" as const};
    expect(await createRecurringOccurrenceTransactionId("owner-a", weekly, "2026-12-15")).not.toBe(
      await createRecurringOccurrenceTransactionId("owner-a", weekly, "2026-12-22"));
  });
  it("rejects missing scope, invalid dates and invalid schedule identity", async () => {
    await expect(createRecurringOccurrenceTransactionId("", schedule, "2026-12-15")).rejects.toThrow();
    await expect(createRecurringOccurrenceTransactionId("owner-a", schedule, "2026-02-30")).rejects.toThrow();
    await expect(createRecurringOccurrenceTransactionId("owner-a", {...schedule, id:""}, "2026-12-15")).rejects.toThrow();
  });
  it("wires the key into the existing atomic RPC with live scope and read-back checks", () => {
    const root = path.resolve(__dirname, "../../..");
    const page = readFileSync(path.join(root,"src/components/recurring/RecurringMoneyPage.tsx"),"utf8");
    expect(page).toContain("createRecurringOccurrenceTransactionId(draft.ownerId, latestSchedule, draft.dueDate)");
    expect(page).toContain("id: occurrenceId");
    expect(page).toContain("await assertRecurringFinanceScope(draft)");
    expect(page).toContain("await addTransaction(transaction)");
    expect(page).toContain("item.id === occurrenceId");
    const storage = readFileSync(path.join(root,"src/services/finance/financeStorage.ts"),"utf8");
    expect(storage).toContain('supabase.rpc("create_finance_transaction"');
    expect(storage).toContain("p_id: row.id");
    const schema = readFileSync(path.resolve(root,"../supabase/schema.sql"),"utf8");
    const rpc = schema.slice(schema.indexOf("CREATE OR REPLACE FUNCTION public.create_finance_transaction("));
    expect(rpc.indexOf("INSERT INTO transactions (")).toBeGreaterThan(0);
    expect(rpc.indexOf("UPDATE wallets SET balance")).toBeGreaterThan(rpc.indexOf("INSERT INTO transactions ("));
  });
});
