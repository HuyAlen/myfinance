import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WALLET_BRANDS, applyWalletBrandToName, detectWalletBrand } from "./walletBrands";

describe("wallet provider branding", () => {
  it.each([
    ["Momo Con cái", "ewallet", "momo"],
    ["Momo đi lại", "ewallet", "momo"],
    ["TP Bank Ăn uống Sinh hoạt", "bank", "tpbank"],
    ["VN Pay Giải Trí + Thuốc", "ewallet", "vnpay"],
    ["Vietcombank", "bank", "vietcombank"],
    ["BacA Tiet Kiem", "bank", "bac-a-bank"],
    ["Ngân hàng Bắc Á", "bank", "bac-a-bank"],
    ["VCB - dự phòng", "bank", "vietcombank"],
    ["Tiết kiệm MB Bank", "bank", "mb-bank"],
    ["ZaloPay", "ewallet", "zalopay"],
    ["Shopee Pay", "ewallet", "shopeepay"],
    ["Viettel Money", "ewallet", "viettel-money"],
    ["VNPT Pay", "ewallet", "vnpt-money"],
    ["TP-Bank · ăn uống", "bank", "tpbank"],
    ["MoMo mua đồ VNPAY", "ewallet", "momo"],
  ] as const)("recognizes %s", (name, type, id) => {
    expect(detectWalletBrand(name, type)?.id).toBe(id);
  });

  it.each([
    ["Tiền mặt", "cash"],
    ["MoMo", "cash"],
    ["MoMo", "bank"],
    ["Vietcombank", "ewallet"],
    ["Vietcombank", "investment"],
    ["Bamboo", "bank"],
    ["MBảo hiểm", "bank"],
    ["Zalo", "ewallet"],
    ["Mua đồ Shopee", "ewallet"],
    ["Ví Momo và VNPAY", "ewallet"],
    ["Ngân hàng chưa hỗ trợ", "bank"],
  ] as const)("leaves %s (%s) generic", (name, type) => {
    expect(detectWalletBrand(name, type)).toBeNull();
  });

  it("recognizes canonical provider labels and ships all assets locally", () => {
    expect(new Set(WALLET_BRANDS.map((brand) => brand.id)).size).toBe(WALLET_BRANDS.length);
    for (const brand of WALLET_BRANDS) {
      expect(detectWalletBrand(brand.label, brand.type)?.id).toBe(brand.id);
      expect(brand.logo).toBe("/wallet-brands/" + brand.id + ".svg");
      const svg = readFileSync(path.join(process.cwd(), "public", brand.logo), "utf8");
      expect(svg).toContain("<svg");
      expect(svg).not.toMatch(/<(?:script|foreignObject)\b|\son[a-z]+\s*=/i);
      expect(svg).not.toMatch(/(?:href|src)\s*=\s*["'](?!#|data:image\/(?:png|jpeg|webp);base64,)/i);
      expect(svg).not.toMatch(/url\(\s*['"]?(?!#)/i);
    }
  });

  it("selects a provider without losing the wallet's purpose or duplicating the brand", () => {
    const tpbank = WALLET_BRANDS.find((brand) => brand.id === "tpbank")!;
    expect(applyWalletBrandToName("", tpbank)).toBe("TPBank");
    expect(applyWalletBrandToName("Ăn uống", tpbank)).toBe("TPBank Ăn uống");
    expect(applyWalletBrandToName("TP Bank Ăn uống", tpbank)).toBe("TP Bank Ăn uống");
    expect(applyWalletBrandToName("Ngân hàng Bắc Á - Tiết kiệm", tpbank)).toBe("TPBank Tiết kiệm");
    expect(applyWalletBrandToName("MoMo · Con cái", tpbank)).toBe("TPBank Con cái");
    expect(detectWalletBrand(applyWalletBrandToName("Mua đồ Vietcombank", tpbank), "bank")?.id).toBe(tpbank.id);
  });
});
