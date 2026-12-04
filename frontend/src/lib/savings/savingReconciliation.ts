export type SavingReconciliationRow = {
  saving_id: string;
  saving_name: string;
  balance: number;
  balance_revision: number;
  receipt_id: string | null;
  receipt_revision: number | null;
  reconciled_at: string | null;
  actual_balance: number | null;
  difference: number | null;
  note: string | null;
};

export type SavingReconciliationStatus = "never" | "needs_review" | "reconciled";

export function getSavingReconciliationStatus(row: SavingReconciliationRow): SavingReconciliationStatus {
  if (!row.receipt_id) return "never";
  return Number.isSafeInteger(row.balance_revision) &&
    Number.isSafeInteger(row.receipt_revision) &&
    row.balance_revision === row.receipt_revision &&
    row.balance === row.actual_balance
    ? "reconciled" : "needs_review";
}

export const savingReconciliationLabels: Record<SavingReconciliationStatus, string> = {
  never: "Chưa đối soát",
  needs_review: "Cần kiểm tra lại",
  reconciled: "Đã đối soát",
};

export function parseActualSavingBalance(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= Number.MAX_SAFE_INTEGER
    ? amount : null;
}

// Use the same authoritative coverage for card and center. A missing or
// mismatching snapshot is not proof that a saving has never been reconciled.
export function getSavingCardReconciliationStatus(
  row: SavingReconciliationRow | undefined,
  displayedBalance: number,
  unavailable: boolean,
): SavingReconciliationStatus | "unknown" {
  if (unavailable || !row || row.balance !== displayedBalance) return "unknown";
  return getSavingReconciliationStatus(row);
}
