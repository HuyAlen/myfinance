import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WalletIdentity, WalletSelectPreview } from "./WalletBrandLogo";

const momo = { name: "Momo Con cái", type: "ewallet" as const };
const tpbank = { name: "TP Bank Ăn uống Sinh hoạt", type: "bank" as const };

describe("shared wallet presentation across MyFinance", () => {
  it("renders local provider artwork at small sizes, with intact visible names", () => {
    const html = renderToStaticMarkup(<><WalletIdentity wallet={momo} /><WalletIdentity wallet={tpbank} size="xs" /></>);
    expect(html).toContain('data-wallet-brand="momo"');
    expect(html).toContain("/wallet-brands/momo.svg");
    expect(html).toContain('data-wallet-brand="tpbank"');
    expect(html).toContain("/wallet-brands/tpbank.svg");
    expect(html).toContain(momo.name);
    expect(html).toContain(tpbank.name);
    expect(html).toContain("size-4");
    expect(html).toContain("size-6");
  });

  it("allows opt-in two-line identity names without changing the default compact identity", () => {
    const wrapped = renderToStaticMarkup(<WalletIdentity wallet={tpbank} wrap />);
    expect(wrapped).toContain("line-clamp-2 wrap-break-word");
    expect(wrapped).toContain(tpbank.name);
    expect(wrapped).toContain('data-wallet-brand="tpbank"');
    expect(renderToStaticMarkup(<WalletIdentity wallet={tpbank} />)).toContain("min-w-0 truncate");
  });

  it("keeps a generic icon for real unknown or cash wallets, but no invented logo for deleted references", () => {
    const html = renderToStaticMarkup(<><WalletIdentity wallet={{ name: "Tiền mặt", type: "cash" }} /><WalletIdentity wallet={{ name: "MoMo", type: "bank" }} /></>);
    expect((html.match(/data-wallet-brand="generic"/g) ?? [])).toHaveLength(2);
    expect(html).not.toContain("/wallet-brands/");
    const unresolved = renderToStaticMarkup(<WalletIdentity label="Ví đã xóa" />);
    expect(unresolved).toContain("Ví đã xóa");
    expect(unresolved).not.toContain("data-wallet-brand");
  });

  it("keeps native selection and option values while previewing only the selected wallet", () => {
    const select = <select defaultValue="m"><option value="">Chọn ví</option><option value="m">{momo.name}</option><option value="t">{tpbank.name}</option></select>;
    const html = renderToStaticMarkup(<WalletSelectPreview wallet={momo}>{select}</WalletSelectPreview>);
    expect(html).toContain('data-wallet-select-preview="true"');
    expect(html).toContain("/wallet-brands/momo.svg");
    expect(html).not.toContain("/wallet-brands/tpbank.svg");
    expect(html).toContain("<select");
    expect(html).toContain('<option value="m" selected="">');
    expect(html).toContain('<option value="t">');
    const empty = renderToStaticMarkup(<WalletSelectPreview>{select}</WalletSelectPreview>);
    expect(empty).not.toContain("data-wallet-brand");
    expect(empty).toContain('data-wallet-select-preview="true"');
    expect(empty).toContain("<select");
  });

  it("wires the reusable presentation into every identified wallet surface", () => {
    const source = (file: string) => readFileSync(path.resolve(__dirname, "..", file), "utf8");
    const integrations: [string, string[]][] = [
      ["dashboard/DashboardVisualOverview.tsx", ["<WalletBrandLogo wallet=", "titleIcon={<WalletChartLogo"]],
      ["dashboard/DashboardPage.tsx", ["<WalletIdentity wallet={transaction.wallet}"]],
      ["wallets/WalletsPage.tsx", ['<WalletBrandLogo wallet={wallet} size="card"', "<WalletIdentity wallet={reconcileTarget}"]],
      ["wallets/WalletReconciliationCenter.tsx", ["<WalletIdentity wallet={wallet}"]],
      ["transactions/TransactionsPage.tsx", ["<TransactionWalletLogos transaction={t}", "<WalletSelectPreview wallet={walletById.get(walletFilter)}", "wallet={selectedWallet}", "wallet={destinationWallet}"]],
      ["transactions/TransactionRulesManager.tsx", ["<WalletSelectPreview", "<WalletIdentity"]],
      ["transactions/BudgetSpendingEvidence.tsx", ["<WalletIdentity wallet={walletsById?.get(row.walletId)}"]],
      ["savings/SavingsPage.tsx", ["<WalletSelectPreview wallet={selectedInitialWallet}", "<WalletSelectPreview wallet={selectedWallet}", "label={walletLabel}"]],
      ["investments/InvestmentsPage.tsx", ["<WalletIdentity wallet={movementWallet}", "<WalletSelectPreview wallet={wallet}"]],
      ["recurring/RecurringMoneyPage.tsx", ["<WalletSelectPreview", "<WalletIdentity wallet={wallet}"]],
      ["reports/ReportsPage.tsx", ["<WalletIdentity wallet={w}"]],
      ["categories/CategoriesPage.tsx", ["<WalletSelectPreview wallet={wallets.find"]],
      ["layout/Header.tsx", ["<WalletBrandLogo wallet={r.wallet}"]],
      ["activity/ActivityPage.tsx", ["<WalletBrandLogo wallet={auditWallet}"]],
    ];
    for (const [file, markers] of integrations) for (const marker of markers) expect(source(file), file).toContain(marker);
    const transactions = source("transactions/TransactionsPage.tsx");
    expect(transactions).toContain('if (savingKind === "deposit") return { from: sourceWallet, to: undefined };');
    expect(transactions).toContain('return { from: undefined, to: sourceWallet ?? destinationWallet }');
  });
});
