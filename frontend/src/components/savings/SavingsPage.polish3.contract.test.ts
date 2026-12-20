import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * SAVINGS-POLISH-3 — action-first desktop + mobile presentation contract.
 *
 * Keep Savings Engine / ledger / Supabase semantics untouched while making the
 * page denser, moving search + filters into the account workspace, and putting
 * account actions ahead of secondary analytics in the mobile reading order.
 */
describe("SavingsPage action-first polish", () => {
  const source = readFileSync(
    path.resolve(__dirname, "SavingsPage.tsx"),
    "utf8",
  );

  const kpi = readFileSync(path.resolve(__dirname, "../ui/FinanceOverviewKpiCard.tsx"), "utf8");
  const heroStart = source.indexOf("SAVINGS-POLISH-3");
  const accountsStart = source.indexOf("{/* SAVING ACCOUNTS */}", heroStart);
  const progressStart = source.indexOf("{/* SAVINGS PROGRESS", accountsStart);
  const analyticsStart = source.indexOf("{/* SAVINGS ANALYTICS */}", progressStart);
  const timelineStart = source.indexOf(
    "{/* RECENT SAVINGS TIMELINE */}",
    analyticsStart,
  );
  const editFlowStart = source.indexOf(
    "/* SAVINGS-UX-1: create/edit metadata is intentionally separate",
    timelineStart,
  );

  const hero = source.slice(heroStart, accountsStart);
  const accounts = source.slice(accountsStart, progressStart);
  const insights = source.slice(progressStart, timelineStart);
  const timeline = source.slice(timelineStart, editFlowStart);

  it("keeps the hero quiet and compact while retaining the four primary KPIs", () => {
    expect(hero).toContain(
      "overflow-hidden rounded-2xl border border-[#DCE6EF] bg-white",
    );
    expect(hero).toContain(
      "mt-3.5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:gap-3 xl:grid-cols-4",
    );
    expect(hero).toContain("bg-linear-to-br from-white via-[#F9FCFF] to-[#F1F6FB] px-3.5 py-3.5");
    expect(kpi).toContain("min-w-0 rounded-2xl border p-2.5 shadow-sm");
    expect(hero.match(/<FinanceOverviewKpiCard\s/g)).toHaveLength(4);
  });

  it("puts the savings workspace before secondary insights in the source/mobile reading order", () => {
    expect(accountsStart).toBeGreaterThan(heroStart);
    expect(progressStart).toBeGreaterThan(accountsStart);
    expect(analyticsStart).toBeGreaterThan(progressStart);
    expect(timelineStart).toBeGreaterThan(analyticsStart);
  });

  it("merges search and filters into the savings account workspace", () => {
    expect(accounts).toContain("Tìm khoản tiết kiệm...");
    expect(accounts).toContain("snap-x snap-proximity");
    expect(accounts).toContain("overflow-x-auto");
    expect(accounts).toContain("lg:grid-cols-[minmax(240px,0.75fr)_1fr]");
    expect(source).not.toContain("{/* SEARCH + FILTERS */}");
  });

  it("uses flatter account cards with balance-first hierarchy and direct money actions", () => {
    expect(accounts).toContain(
      "group rounded-2xl border bg-white p-3.5 transition sm:p-4",
    );
    expect(accounts).toContain("Số dư hiện tại");
    expect(accounts).toContain("border-t border-[#E8EEF4] pt-3");
    expect(accounts.match(/data-dark-surface="savings-account-meta"/g)?.length).toBe(2);
    expect(accounts).toContain("mt-3 grid grid-cols-2 gap-2 @min-[330px]:grid-cols-3");
    expect(accounts).toContain('openMoneyMovementModal(item, "deposit")');
    expect(accounts).toContain('openMoneyMovementModal(item, "withdraw")');
    expect(accounts).toContain("openHistoryModal(item)");
  });

  it("keeps secondary insight surfaces consistent and low-chrome", () => {
    expect(insights).toContain(
      "rounded-2xl border border-[#DCE6EF] bg-white p-3.5 shadow-sm sm:rounded-4xl sm:p-5",
    );
    expect(insights).not.toContain("shadow-[0_6px_18px_rgba(54,83,107,0.06)]");
  });

  it("uses a flatter recent-activity list with the amount aligned as the trailing anchor", () => {
    expect(timeline).toContain("divide-y divide-[#E8EEF4]");
    expect(timeline).not.toContain(
      "overflow-hidden rounded-2xl border border-[#E5EDF4]",
    );
    expect(timeline).toContain(
      "shrink-0 text-right text-[13px] font-black tabular-nums sm:text-sm",
    );
  });

  it("does not change authoritative savings, wallet, settlement, or Supabase flows", () => {
    expect(source).toContain("createSavingAccount({");
    expect(source).toContain("createSavingMovement({");
    expect(source).toContain("deleteSavingAccount(");
    expect(source).toContain("hasUnknownWalletBalance");
    expect(source).toContain('readOnly={transactionForm.type === "settlement"}');
    // P7 moved the reads into a shared repository, not a different ledger.
    const reader = readFileSync(path.resolve(__dirname, "../../services/finance/scopedSavingsReads.ts"), "utf8");
    expect(source).toContain("readScopedSavingsAccounts(scope)");
    expect(source).toContain("readScopedSavingsMovements(scope)");
    expect(source).toContain("isFinanceReadScopeCurrent(scope)");
    const accountsRead = reader.slice(reader.indexOf("export async function readScopedSavingsAccounts"), reader.indexOf("export async function readScopedSavingsMovements"));
    const movementsRead = reader.slice(reader.indexOf("export async function readScopedSavingsMovements"));
    expect(accountsRead).toContain('.from("savings")');
    expect(movementsRead).toContain('.from("saving_transactions")');
    for (const query of [accountsRead, movementsRead]) {
      expect(query).toContain("readCompleteRows(");
      expect(query).toContain('count: "exact"');
      expect(query).toContain('.eq("user_id", scope.ownerId)');
      expect(query).toContain('.order("id"');
    }
  });
});
