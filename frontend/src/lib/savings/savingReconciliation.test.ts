import { describe, expect, it } from "vitest";
import { getSavingReconciliationStatus, getSavingCardReconciliationStatus, parseActualSavingBalance, type SavingReconciliationRow } from "./savingReconciliation";
import { readFileSync } from "node:fs";
import path from "node:path";

const row: SavingReconciliationRow = {
  saving_id: "saving", saving_name: "Quỹ", balance: 100, balance_revision: 2,
  receipt_id: "receipt", receipt_revision: 2, reconciled_at: "2026-12-04", actual_balance: 100, difference: 0, note: null,
};

describe("Savings reconciliation", () => {
  it("distinguishes absent, current and stale receipts, including ABA balance changes", () => {
    expect(getSavingReconciliationStatus({ ...row, receipt_id: null })).toBe("never");
    expect(getSavingReconciliationStatus(row)).toBe("reconciled");
    expect(getSavingReconciliationStatus({ ...row, balance_revision: 4 })).toBe("needs_review");
    expect(getSavingReconciliationStatus({ ...row, receipt_revision: null })).toBe("needs_review");
    expect(getSavingReconciliationStatus({ ...row, balance: 101 })).toBe("needs_review");
  });
  it("shares coverage status with cards without interpreting unavailable or mismatched data as never", () => {
    expect(getSavingCardReconciliationStatus(row, 100, false)).toBe("reconciled");
    expect(getSavingCardReconciliationStatus(row, 100, true)).toBe("unknown");
    expect(getSavingCardReconciliationStatus(undefined, 100, false)).toBe("unknown");
    expect(getSavingCardReconciliationStatus(row, 110, false)).toBe("unknown");
    expect(getSavingCardReconciliationStatus({ ...row, balance_revision: 3 }, 100, false)).toBe("needs_review");
    expect(getSavingCardReconciliationStatus({ ...row, receipt_id: null }, 100, false)).toBe("never");
  });
  it("accepts real zero and rejects blank, negative and unsafe amounts", () => {
    expect(parseActualSavingBalance("0")).toBe(0);
    expect(parseActualSavingBalance("100.25")).toBe(100.25);
    for (const input of ["", "-1", "NaN", "Infinity", "1e4", "9007199254740992"]) {
      expect(parseActualSavingBalance(input)).toBeNull();
    }
  });
  it("keeps reconciliation atomic and separate from cash flows", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../../supabase/savings-reconciliation-1.sql"), "utf8");
    expect(sql).toContain("current_finance_write_owner_user_id()");
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("v_saving.balance_revision IS DISTINCT FROM p_expected_revision");
    expect(sql).toContain("IF p_actual_balance IS DISTINCT FROM p_expected_balance THEN");
    expect(sql).toContain("RETURN NEXT v_receipt");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).not.toMatch(/(?:UPDATE|INSERT INTO) public\.(?:wallets|transactions|saving_transactions)\b/i);
    const page = readFileSync(path.resolve(__dirname, "../../components/savings/SavingsPage.tsx"), "utf8");
    expect(page).toContain("<SavingsReconciliationCenter");
    const payload = page.slice(page.indexOf("const payload = {", page.indexOf("const handleSubmitSaving")), page.indexOf("if (editingSavingId) {", page.indexOf("const handleSubmitSaving")));
    expect(payload).not.toMatch(/\bbalance\s*[,\n]/);
  });
});
