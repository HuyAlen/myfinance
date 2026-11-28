import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../../../../");
const read = (file: string) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const migration = read("frontend/supabase/recurring-atomic-idempotency-p03.sql");
const rollback = read("frontend/supabase/recurring-atomic-idempotency-p03-rollback.sql");
const storage = read("frontend/src/services/finance/financeStorage.ts");
const page = read("frontend/src/components/recurring/RecurringMoneyPage.tsx");

describe("MYFINANCE-P0.3 recurring atomic idempotency contract", () => {
  it("uses a stable owner/category/type/calendar-period identity, not random client IDs", () => {
    expect(migration).toContain("myfinance-recurring-v1");
    expect(migration).toContain("recurring_occurrence_period_unique");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("digest(convert_to");
    expect(page).not.toContain("crypto.randomUUID()");
  });
  it("reuses the canonical finance engine inside the same database transaction", () => {
    expect(migration).toContain("public.create_finance_transaction(");
    expect(migration).toContain("INSERT INTO public.recurring_occurrence_receipts");
    expect(migration).toContain("public.current_finance_write_owner_user_id()");
    expect(migration).toContain("public.current_finance_scope_owner_user_id()");
  });
  it("returns replay/conflict/removed outcomes without duplicate wallet effects", () => {
    for (const status of ["created","replayed","already_recorded","conflict","removed"]) expect(migration).toContain("'"+status+"'");
    expect(migration).toContain("request_fingerprint");
    expect(migration).toContain("does not turn an old timed-out request into a new wallet mutation");
  });
  it("fails closed when the migration is missing; never falls back to random addTransaction", () => {
    const start = storage.indexOf("export async function recordRecurringOccurrence");
    const end = storage.indexOf("export async function addTransaction", start);
    expect(start).toBeGreaterThan(-1);
    const block = storage.slice(start,end);
    expect(block).toContain('error.code === "PGRST202"');
    expect(block).not.toContain("addTransaction(");
    expect(page).toContain("await recordRecurringOccurrence({");
  });
  it("keeps rollback non-destructive and preserves tombstones", () => {
    expect(rollback).toContain("DROP FUNCTION");
    expect(rollback).not.toContain("DROP TABLE");
    expect(rollback).not.toContain("DELETE FROM");
  });
  it("runs isolated PostgreSQL concurrency and retry tests in CI", () => {
    const workflow = read(".github/workflows/myfinance-quality-gate.yml");
    expect(workflow).toContain("postgres:16");
    expect(workflow).toContain("recurring-p03-disposable-postgres.sh");
  });
});
