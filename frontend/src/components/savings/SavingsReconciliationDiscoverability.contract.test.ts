import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");
const page = read("SavingsPage.tsx");
const center = read("SavingsReconciliationCenter.tsx");
const modal = read("SavingsReconciliationModal.tsx");

describe("Savings reconciliation discoverability", () => {
  it("puts the single center immediately after the overview and before accounts", () => {
    expect(page.indexOf("<SavingsReconciliationCenter />")).toBeGreaterThan(page.indexOf("SAVINGS V2 HERO"));
    expect(page.indexOf("<SavingsReconciliationCenter />")).toBeLessThan(page.indexOf("{/* SAVING ACCOUNTS */}"));
    expect(page.match(/<SavingsReconciliationCenter\s/g)?.length).toBe(1);
  });
  it("shows a direct action and status on each account using the shared provider", () => {
    expect(page).toContain("<SavingsReconciliationProvider savings={localSavings}");
    expect(page).toContain("<SavingReconciliationBadge savingId={item.id} balance={item.balance}");
    expect(page).toContain("<SavingReconciliationButton savingId={item.id} balance={item.balance}");
    expect(center).toContain("controller.start(row)");
    expect(center).toContain("getSavingCardReconciliationStatus(row, balance");
    expect(center).toContain("if (!controller?.canWrite) return null");
    expect(center).toContain("row.balance !== balance");
  });
  it("has one coverage source and opens the same focused form without expanding history", () => {
    expect(center.match(/rpc\("get_saving_reconciliation_coverage"/g)?.length).toBe(1);
    expect(center.match(/rpc\("reconcile_saving_balance_atomic"/g)?.length).toBe(1);
    expect(center).toContain("<SavingsReconciliationModal key={draft.requestId}");
    expect(center).not.toContain("{draft && <form");
    expect(center).not.toContain("formRef.current.scrollIntoView");
    expect(modal).toContain("dialog.showModal()");
    expect(center).toContain('useRealtimeTable(["savings", "saving_reconciliations"], refresh)');
    expect(center).toContain("Đối soát ngay");
  });
  it("opens a desktop modal and a mobile viewport-sized sheet with reachable actions", () => {
    expect(modal).toContain("h-[var(--savings-visual-viewport-height,100dvh)]");
    expect(modal).toContain("sm:max-w-lg sm:rounded-4xl sm:shadow-2xl");
    expect(modal).toContain("min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain");
    expect(modal).toContain("env(safe-area-inset-top)");
    expect(modal).toContain("env(safe-area-inset-bottom)");
    expect(modal).toContain("dialog.close()");
    expect(modal).toContain("opener.focus({ preventScroll: true })");
    expect(modal).toContain("event.preventDefault(); close();");
    expect(center).toContain("if (submitLock.current) return;");
  });
  it("formats the actual balance at open and on input, and sends only the parsed number", () => {
    expect(center).toContain("actual: formatActualSavingBalanceInput(String(row.balance))");
    expect(center).toContain("parseLocalizedSavingBalanceInput(draft.actual)");
    expect(modal).toContain('type="text" inputMode="decimal"');
    expect(modal).toContain("normalizeActualSavingBalanceInput(event.target.value)");
    expect(modal).toContain("parseLocalizedSavingBalanceInput(next) === null");
    expect(center).toContain("p_actual_balance: actual");
  });
  it("keeps validation, correction preview, and RPC authority separate", () => {
    expect(modal).toContain("actual !== null && Number.isSafeInteger(draft.row.balance_revision)");
    expect(modal).toContain("(!needsNote || !!draft.note.trim())");
    expect(modal).toContain("!saving && !loading && !error && !stale && canWrite");
    expect(modal).toContain("onSubmit={(event) => void onSubmit(event)}");
    expect(modal).not.toContain("supabase.rpc");
    expect(center).toContain("p_expected_revision: draft.row.balance_revision");
    expect(modal).toContain("không thay đổi ví và không tạo Thu/Chi");
  });

  it("matches budget panel density and keeps the three status totals in one aligned strip", () => {
    expect(center).toContain("rounded-2xl border border-[#DCE6EF] bg-white p-3.5 shadow-sm sm:rounded-4xl sm:p-5");
    expect(center).toContain('data-saving-reconciliation-summary="true"');
    expect(center).toContain("grid grid-cols-3 gap-1.5 rounded-xl");
    expect(center).toContain("min-h-7 text-[10px]");
    expect(center).toContain("text-xs font-bold leading-4 sm:text-sm");
    expect(center).toContain("{count}");
    expect(center).toContain("{never}");
    expect(center).toContain("{needsReview}");
    expect(center).toContain("onClick={() => start(next)}");
    expect(center).toContain("onClick={() => void refresh()}");
  });
});
