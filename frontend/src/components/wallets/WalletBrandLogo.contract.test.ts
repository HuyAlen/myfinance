import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(path.join(process.cwd(), "src/components/wallets", file), "utf8");
const page = read("WalletsPage.tsx");
const logo = read("WalletBrandLogo.tsx");

describe("wallet logos UI", () => {
  it("shares actual provider artwork on wallet cards, transfer controls and the form", () => {
    expect(page).toContain('<WalletBrandLogo wallet={wallet} size="card" />');
    expect(page).toContain('<WalletBrandLogo wallet={selectedWallet} size="md" />');
    expect(page).toContain('<WalletBrandLogo wallet={{ name: form.name, type: form.type }} size="md" />');
    expect(logo).toContain("detectWalletBrand(wallet?.name");
    expect(logo).toContain("src={brand.logo}");
    expect(logo).toContain("object-contain");
    expect(logo).toContain('data-wallet-brand="generic"');
    expect(logo).toContain("onError={() => setFailedId(brand.id)}");
  });
  it("keeps generic types for type options and chooses a name-compatible provider only", () => {
    expect(page).toContain("<WalletIcon type={o.value} />");
    expect(page).toContain('form.type !== "cash"');
    expect(page).toContain('id="wallet-brand-select"');
    expect(page).toContain("item.id === event.target.value && item.type === form.type");
    expect(page).toContain("name: applyWalletBrandToName(p.name, brand)");
  });
});
