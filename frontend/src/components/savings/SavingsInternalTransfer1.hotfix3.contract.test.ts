import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const hotfix2 = readFileSync(
  path.resolve(__dirname, "SavingsInternalTransfer1.hotfix2.contract.test.ts"),
  "utf8",
).replace(/\r\n/g, "\n");

describe("SAVINGS-INTERNAL-TRANSFER-1 hotfix v3", () => {
  it("scopes the stale-grid guard to the account-action assertion and preserves the responsive reconciliation layout", () => {
    expect(hotfix2).toContain(
      'expect(accounts).toContain("mt-3 grid grid-cols-2 gap-2 @min-[330px]:grid-cols-3");',
    );
    expect(hotfix2).toContain(
      'expect(accounts).toContain("mt-3 grid grid-cols-3 gap-2");',
    );
    expect(hotfix2).toContain("mt-3 grid grid-cols-2 gap-2 @min-[330px]:grid-cols-3 @min-[480px]:grid-cols-5");
    expect(hotfix2).toContain("<SavingReconciliationButton savingId={item.id} balance={item.balance} />");
    expect(hotfix2).not.toContain(
      'expect(mobileTest).not.toContain("grid-cols-3 gap-2");',
    );
    expect(hotfix2).not.toContain(
      'expect(polishTest).not.toContain("grid-cols-3 gap-2");',
    );
  });
});
