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

// The reconciliation form keeps a Vietnamese display string. Convert to the
// canonical decimal string before validation; never strip the fractional part
// or use a rounded currency label as a financial input.
export function formatActualSavingBalanceInput(raw: string): string {
  const match = /^(\d+)(?:\.(\d{0,6}))?$/.exec(raw);
  if (!match) return raw;
  const integer = match[1].replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return match[2] === undefined ? integer : integer + "," + match[2];
}

export function parseLocalizedSavingBalanceInput(display: string): number | null {
  const value = display.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,6})?$/.test(value)) return null;
  return parseActualSavingBalance(value.replace(/\./g, "").replace(",", "."));
}

// A normal keystroke can temporarily break a grouping (e.g. appending a
// digit to 1.000). Regroup the integer without numeric conversion, preserving
// an optional comma and fractional digits, including a trailing comma.
export function normalizeActualSavingBalanceInput(display: string): string {
  if (!/^[\d.]+(?:,\d{0,6})?$/.test(display)) return display;
  return formatActualSavingBalanceInput(display.replace(/\./g, "").replace(",", "."));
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
