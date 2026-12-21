"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { Banknote, Landmark, Wallet } from "lucide-react";
import type { Wallet as FinanceWallet } from "@/src/types/finance";
import { detectWalletBrand } from "@/src/lib/walletBrands";

type Size = "inline" | "xs" | "sm" | "md" | "card";
export type WalletLogoIdentity = Pick<FinanceWallet, "name" | "type">;

/** Brand artwork has a consistent light tile, including in dark mode. */
export function WalletBrandLogo({
  wallet,
  size = "sm",
}: {
  wallet?: WalletLogoIdentity | null;
  size?: Size;
}) {
  const type = wallet?.type ?? "cash";
  const brand = detectWalletBrand(wallet?.name ?? "", type);
  const [failedId, setFailedId] = useState<string | null>(null);
  const dimension = size === "inline" ? "size-4 rounded-sm" : size === "xs"
    ? "size-6 rounded-lg"
    : size === "card" ? "size-10 rounded-2xl sm:size-12"
      : size === "md" ? "size-10 rounded-2xl" : "size-8 rounded-xl";
  const base = "flex shrink-0 items-center justify-center shadow-sm " + dimension;

  if (brand && failedId !== brand.id) {
    return (
      <span
        data-wallet-brand={brand.id}
        title={brand.label}
        className={base + " overflow-hidden border border-slate-200/80 bg-white " + (size === "inline" ? "p-0" : "p-0.5")}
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
      <Icon size={size === "inline" ? 10 : size === "xs" ? 12 : size === "sm" ? 15 : 18} />
    </span>
  );
}

/** Render real wallet identity in compact text rows; an unresolved reference has no misleading logo. */
export function WalletIdentity({
  wallet, label, size = "inline", className = "", wrap = false,
}: {
  wallet?: WalletLogoIdentity | null;
  label?: ReactNode;
  size?: Size;
  className?: string;
  wrap?: boolean;
}) {
  return (
    <span className={"inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle " + className}>
      {wallet ? <WalletBrandLogo wallet={wallet} size={size} /> : null}
      <span className={wrap ? "min-w-0 line-clamp-2 wrap-break-word" : "min-w-0 truncate"}>{label ?? wallet?.name ?? "Ví"}</span>
    </span>
  );
}

/** Keep the browser's native select; display the currently selected wallet beside it. */
export function WalletSelectPreview({
  wallet, children,
}: {
  wallet?: WalletLogoIdentity | null;
  children: ReactNode;
}) {
  return (
    <span data-wallet-select-preview="true" className="flex w-full min-w-0 items-center gap-2 [&>select]:min-w-0 [&>select]:flex-1">
      {wallet ? <WalletBrandLogo wallet={wallet} size="xs" /> : null}
      {children}
    </span>
  );
}
