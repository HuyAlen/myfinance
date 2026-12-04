import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");
const page = read("SavingsPage.tsx");
const center = read("SavingsReconciliationCenter.tsx");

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
    expect(center).toContain('formRef.current.scrollIntoView({ behavior: "smooth", block: "start" })');
    expect(center.indexOf("{draft && <form")).toBeLessThan(center.indexOf('<details className="mt-3">'));
    expect(center).toContain('useRealtimeTable(["savings", "saving_reconciliations"], refresh)');
    expect(center).toContain("Đối soát ngay");
  });
});
