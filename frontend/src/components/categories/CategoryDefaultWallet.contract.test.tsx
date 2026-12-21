import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Wallet } from "@/src/types/finance";
import { CategoryDefaultWallet } from "./CategoryDefaultWallet";

const wallets: Wallet[] = [
  { id: "m", name: "MoMo Con cái", type: "ewallet", balance: 0 },
  { id: "t", name: "TP Bank Ăn uống Sinh hoạt", type: "bank", balance: 0 },
  { id: "c", name: "Tiền mặt", type: "cash", balance: 0 },
];

describe("category default-wallet identity", () => {
  it.each([
    ["m", "momo", wallets[0].name],
    ["t", "tpbank", wallets[1].name],
  ])("renders the brand of the wallet linked by ID %s", (id, brand, name) => {
    const html = renderToStaticMarkup(
      <CategoryDefaultWallet category={{ isRecurring: true, defaultWalletId: id }} wallets={wallets} />,
    );
    expect(html).toContain("Ví mặc định");
    expect(html).toContain(name);
    expect(html).toContain('data-wallet-brand="' + brand + '"');
    expect(html).toContain("/wallet-brands/" + brand + ".svg");
    expect(html.match(/data-wallet-brand=/g)).toHaveLength(1);
    expect(html).toContain("size-6");
  });

  it("shows a generic icon for an actual cash wallet", () => {
    const html = renderToStaticMarkup(
      <CategoryDefaultWallet category={{ isRecurring: true, defaultWalletId: "c" }} wallets={wallets} />,
    );
    expect(html).toContain("Tiền mặt");
    expect(html).toContain('data-wallet-brand="generic"');
    expect(html).not.toContain("/wallet-brands/");
  });

  it("never substitutes another brand for a missing wallet reference", () => {
    const html = renderToStaticMarkup(
      <CategoryDefaultWallet category={{ isRecurring: true, defaultWalletId: "missing" }} wallets={wallets} />,
    );
    expect(html).toContain("Ví chưa xác định");
    expect(html).not.toContain("data-wallet-brand");
  });

  it("does not display an unrelated or inactive recurring wallet", () => {
    expect(renderToStaticMarkup(
      <CategoryDefaultWallet category={{ isRecurring: false, defaultWalletId: "m" }} wallets={wallets} />,
    )).toBe("");
    expect(renderToStaticMarkup(
      <CategoryDefaultWallet category={{ isRecurring: true }} wallets={wallets} />,
    )).toBe("");
  });

  it("wires the identity into the rendered category cards and keeps the edit preview", () => {
    const source = readFileSync(path.resolve(__dirname, "CategoriesPage.tsx"), "utf8");
    const card = source.slice(source.indexOf("{filteredCategories.map((category) => {"), source.indexOf("{/* FINANCE-DATA-1B"));
    expect(card).toContain("<CategoryDefaultWallet category={category} wallets={wallets} />");
    expect(source).toContain("<WalletSelectPreview wallet={wallets.find((wallet) => wallet.id === form.defaultWalletId)}>");
  });
});
