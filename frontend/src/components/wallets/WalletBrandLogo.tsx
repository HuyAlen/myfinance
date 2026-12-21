"use client";

import { useState } from "react";
import Image from "next/image";
import { Banknote, Landmark, Wallet } from "lucide-react";
import type { Wallet as FinanceWallet } from "@/src/types/finance";
import { detectWalletBrand } from "@/src/lib/walletBrands";

type Size = "xs" | "sm" | "md" | "card";

/** Brand artwork has a consistent light tile, including in dark mode. */
export function WalletBrandLogo({
  wallet,
  size = "sm",
}: {
  wallet?: Pick<FinanceWallet, "name" | "type"> | null;
  size?: Size;
}) {
  const type = wallet?.type ?? "cash";
  const brand = detectWalletBrand(wallet?.name ?? "", type);
  const [failedId, setFailedId] = useState<string | null>(null);
  const dimension = size === "xs"
    ? "size-6 rounded-lg"
    : size === "card" ? "size-10 rounded-2xl sm:size-12"
      : size === "md" ? "size-10 rounded-2xl" : "size-8 rounded-xl";
  const base = "flex shrink-0 items-center justify-center shadow-sm " + dimension;

  if (brand && failedId !== brand.id) {
    return (
      <span
        data-wallet-brand={brand.id}
        title={brand.label}
        className={base + " overflow-hidden border border-slate-200/80 bg-white p-0.5"}
      >
        <Image
          src={brand.logo}
          alt=""
          width={48}
          height={48}
          unoptimized
          className="h-full w-full object-contain"
          onError={() => setFailedId(brand.id)}
        />
      </span>
    );
  }

  const Icon = type === "bank" ? Landmark : type === "ewallet" ? Wallet : Banknote;
  const tone = size === "card"
    ? (type === "bank"
        ? "bg-linear-to-br from-blue-600 to-cyan-500 text-white"
        : type === "ewallet"
          ? "bg-linear-to-br from-violet-500 to-indigo-500 text-white"
          : "bg-linear-to-br from-amber-400 to-orange-500 text-white")
    : (type === "bank"
        ? "bg-blue-50 text-blue-600"
        : type === "ewallet"
          ? "bg-violet-50 text-violet-600"
          : "bg-amber-50 text-amber-600");

  return (
    <span data-wallet-brand="generic" aria-hidden="true" className={base + " " + tone}>
      <Icon size={size === "xs" ? 12 : size === "sm" ? 15 : 18} />
    </span>
  );
}
