import type { WalletType } from "@/src/types/finance";

export type WalletBrandType = Extract<WalletType, "bank" | "ewallet">;

export interface WalletBrand {
  readonly id: string;
  readonly label: string;
  readonly type: WalletBrandType;
  readonly aliases: readonly string[];
  readonly logo: string;
}

// Local, pinned assets. See walletBrands.sources.md for provenance.
export const WALLET_BRANDS: readonly WalletBrand[] = [
  { id: "vietcombank", label: "Vietcombank", type: "bank", aliases: ["vietcombank","viet com bank","vcb","ngân hàng ngoại thương"], logo: "/wallet-brands/vietcombank.svg" },
  { id: "tpbank", label: "TPBank", type: "bank", aliases: ["tpbank","tp bank","tpb","tiên phong bank","ngân hàng tiên phong"], logo: "/wallet-brands/tpbank.svg" },
  { id: "bac-a-bank", label: "BAC A BANK", type: "bank", aliases: ["bac a bank","baca bank","bacabank","baca","bac a","bab","ngân hàng bắc á"], logo: "/wallet-brands/bac-a-bank.svg" },
  { id: "mb-bank", label: "MB Bank", type: "bank", aliases: ["mbbank","mb bank","mbb","mb","ngân hàng quân đội"], logo: "/wallet-brands/mb-bank.svg" },
  { id: "techcombank", label: "Techcombank", type: "bank", aliases: ["techcombank","techcom bank","tcb"], logo: "/wallet-brands/techcombank.svg" },
  { id: "vpbank", label: "VPBank", type: "bank", aliases: ["vpbank","vp bank","vpb"], logo: "/wallet-brands/vpbank.svg" },
  { id: "acb", label: "ACB", type: "bank", aliases: ["acb","acb one","ngân hàng á châu"], logo: "/wallet-brands/acb.svg" },
  { id: "bidv", label: "BIDV", type: "bank", aliases: ["bidv"], logo: "/wallet-brands/bidv.svg" },
  { id: "vietinbank", label: "VietinBank", type: "bank", aliases: ["vietinbank","vietin bank","ctg"], logo: "/wallet-brands/vietinbank.svg" },
  { id: "agribank", label: "Agribank", type: "bank", aliases: ["agribank","agri bank","vba"], logo: "/wallet-brands/agribank.svg" },
  { id: "vib", label: "VIB", type: "bank", aliases: ["vib"], logo: "/wallet-brands/vib.svg" },
  { id: "sacombank", label: "Sacombank", type: "bank", aliases: ["sacombank","sacom bank","stb"], logo: "/wallet-brands/sacombank.svg" },
  { id: "hdbank", label: "HDBank", type: "bank", aliases: ["hdbank","hd bank","hdb"], logo: "/wallet-brands/hdbank.svg" },
  { id: "ocb", label: "OCB", type: "bank", aliases: ["ocb"], logo: "/wallet-brands/ocb.svg" },
  { id: "msb", label: "MSB", type: "bank", aliases: ["msb","maritime bank"], logo: "/wallet-brands/msb.svg" },
  { id: "shb", label: "SHB", type: "bank", aliases: ["shb"], logo: "/wallet-brands/shb.svg" },
  { id: "eximbank", label: "Eximbank", type: "bank", aliases: ["eximbank","exim bank","eib"], logo: "/wallet-brands/eximbank.svg" },
  { id: "lpbank", label: "LPBank", type: "bank", aliases: ["lpbank","lp bank","lpb","lienvietpostbank"], logo: "/wallet-brands/lpbank.svg" },
  { id: "momo", label: "MoMo", type: "ewallet", aliases: ["momo","mo mo"], logo: "/wallet-brands/momo.svg" },
  { id: "vnpay", label: "VNPAY", type: "ewallet", aliases: ["vnpay","vn pay","ví vnpay"], logo: "/wallet-brands/vnpay.svg" },
  { id: "zalopay", label: "ZaloPay", type: "ewallet", aliases: ["zalopay","zalo pay"], logo: "/wallet-brands/zalopay.svg" },
  { id: "shopeepay", label: "ShopeePay", type: "ewallet", aliases: ["shopeepay","shopee pay","airpay","air pay"], logo: "/wallet-brands/shopeepay.svg" },
  { id: "viettel-money", label: "Viettel Money", type: "ewallet", aliases: ["viettel money","viettelmoney","viettelpay","viettel pay"], logo: "/wallet-brands/viettel-money.svg" },
  { id: "vnpt-money", label: "VNPT Money", type: "ewallet", aliases: ["vnpt money","vnptmoney","vnpt pay","vnptpay"], logo: "/wallet-brands/vnpt-money.svg" },
];

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function findBrandPrefix(name: string, brands: readonly WalletBrand[]) {
  const normalized = normalizeName(name);
  let match: { brand: WalletBrand; alias: string } | null = null;
  for (const brand of brands) {
    for (const alias of brand.aliases.map(normalizeName)) {
      if (
        (normalized === alias || normalized.startsWith(alias + " ")) &&
        (!match || alias.length > match.alias.length)
      ) {
        match = { brand, alias };
      }
    }
  }
  return match;
}

/** Only match providers compatible with the wallet type, on word boundaries. */
export function detectWalletBrand(name: string, type: WalletType): WalletBrand | null {
  if (type !== "bank" && type !== "ewallet") return null;
  const compatible = WALLET_BRANDS.filter((brand) => brand.type === type);
  const prefix = findBrandPrefix(name, compatible);
  if (prefix) return prefix.brand;

  const normalized = " " + normalizeName(name) + " ";
  const matches = compatible.filter((brand) =>
    brand.aliases.some((alias) => normalized.includes(" " + normalizeName(alias) + " ")),
  );
  // A name mentioning multiple providers without a clear prefix is ambiguous.
  return matches.length === 1 ? matches[0] : null;
}

/** Use the existing name field; no provider column or migration required. */
export function applyWalletBrandToName(name: string, brand: WalletBrand): string {
  const trimmed = name.trim();
  if (detectWalletBrand(trimmed, brand.type)?.id === brand.id) return trimmed;

  const prefix = findBrandPrefix(trimmed, WALLET_BRANDS);
  let suffix = trimmed;
  if (prefix) {
    // Slice the original (accented/cased) text, not the normalized form.
    const tokens = Array.from(trimmed.matchAll(/[\p{L}\p{M}\p{N}]+/gu));
    const last = tokens[prefix.alias.split(" ").length - 1];
    if (last?.index !== undefined) {
      suffix = trimmed.slice(last.index + last[0].length).replace(/^[\s\-–—:·_/]+/u, "");
    }
  }
  return suffix ? brand.label + " " + suffix : brand.label;
}
