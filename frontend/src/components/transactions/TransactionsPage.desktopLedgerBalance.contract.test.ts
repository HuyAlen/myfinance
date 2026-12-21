import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(path.resolve(__dirname, "TransactionsPage.tsx"), "utf8");
const walletSource = readFileSync(path.resolve(__dirname, "../wallets/WalletBrandLogo.tsx"), "utf8");
const header = source.slice(source.indexOf("{/* Desktop column header */}"), source.indexOf("{visibleGroups.map"));
const row = source.slice(source.indexOf('data-transaction-ledger-row="true"'), source.indexOf("{/* Mobile ledger amount:"));
const categoryAndWallet = row.slice(row.indexOf("{/* Category (desktop)"), row.indexOf("{/* Time badge (desktop)"));

describe("balanced desktop transaction ledger", () => {
  it("uses the same responsive seven-column grid and horizontal padding for header and rows", () => {
    expect(header).toContain("TRANSACTION_LEDGER_DESKTOP_GRID");
    expect(row).toContain("TRANSACTION_LEDGER_DESKTOP_GRID");
    expect(source).toContain("lg:grid-cols-[24px_minmax(0,1.3fr)_minmax(0,0.95fr)_minmax(0,1.15fr)_64px_minmax(128px,0.55fr)_76px]");
    expect(source.split("lg:grid-cols-[24px_minmax(0,1.3fr)_minmax(0,0.95fr)_minmax(0,1.15fr)_64px_minmax(128px,0.55fr)_76px]")).toHaveLength(2);
    expect(source).not.toContain("36px_1.25fr_128px_170px_96px_142px_72px");
    expect(header).toContain("lg:border-l-4 lg:border-l-transparent");
    expect(row).toContain("sm:border-l-4");
    expect(source).toContain("lg:gap-x-2 xl:gap-x-3 2xl:gap-x-4 lg:px-4 xl:px-5 2xl:px-6");
  });

  it("keeps money right aligned and time/action columns centered with readable compact rows", () => {
    expect(header).toContain('<div className="text-center">Thời gian</div>');
    expect(header).toContain('<div className="text-right">Số tiền</div>');
    expect(header).toContain('<div className="text-center">Thao tác</div>');
    expect(row).toContain("hidden text-center lg:block");
    expect(row).toContain("whitespace-nowrap text-right text-sm font-black tabular-nums");
    expect(row).toContain("justify-center gap-1.5 lg:flex");
    expect(row).toContain("lg:min-h-14 lg:py-2.5");
    expect(row).toContain('aria-label="Sửa giao dịch"');
    expect(row).toContain('aria-label="Xóa giao dịch"');
  });

  it("displays full category names and authentic wallet identities with no artificial short-width caps", () => {
    expect(row).toContain("title={getTransactionDisplayNote(t)}");
    expect(row).toContain("lg:line-clamp-2 lg:whitespace-normal");
    expect(categoryAndWallet).toContain('<CategoryIcon category={cat} size="inline" />');
    expect(categoryAndWallet).toContain('{cat?.name ?? "—"}');
    expect(categoryAndWallet).toContain('<WalletIdentity wallet={wal} label={wal?.name ?? "—"} size="xs" wrap />');
    expect(categoryAndWallet).not.toContain("categoryLabel.primary");
    expect(categoryAndWallet).not.toMatch(/max-w-(?:16|21\.5|32)\b/);
    expect(walletSource).toContain('wrap ? "min-w-0 line-clamp-2 wrap-break-word" : "min-w-0 truncate"');
  });

  it("uses a compact two-line transfer route retaining the canonical wallet endpoint resolution", () => {
    expect(categoryAndWallet).toContain('data-transaction-transfer-wallets="true"');
    expect(categoryAndWallet).toContain("flex min-w-0 flex-col gap-0.5");
    expect(categoryAndWallet).toContain("title={transferLabel.title}");
    expect(categoryAndWallet).toContain("wallet={walletEndpoints.from} label={transferLabel.from}");
    expect(categoryAndWallet).toContain("wallet={walletEndpoints.to} label={transferLabel.to}");
    expect(source).toContain("const transferLabel = isTransfer ? getTransferWalletLabel(t, wal?.name, dstWal?.name) : null");
  });
});
