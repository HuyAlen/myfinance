import type { Category, Wallet } from "@/src/types/finance";
import { WalletIdentity } from "@/src/components/wallets/WalletBrandLogo";

/** Only show a wallet when the category has an active recurring-wallet association. */
export function CategoryDefaultWallet({
  category,
  wallets,
}: {
  category: Pick<Category, "isRecurring" | "defaultWalletId">;
  wallets: readonly Wallet[];
}) {
  if (!category.isRecurring || !category.defaultWalletId) return null;

  const wallet = wallets.find((item) => item.id === category.defaultWalletId);
  return (
    <div
      data-category-default-wallet="true"
      className="mt-2 flex min-w-0 items-center gap-2 text-[11px] font-semibold text-slate-500 sm:text-xs"
      title={wallet?.name}
    >
      <span className="shrink-0">Ví mặc định</span>
      <WalletIdentity
        wallet={wallet}
        label={wallet?.name ?? "Ví chưa xác định"}
        size="xs"
        className="min-w-0 text-slate-700"
      />
    </div>
  );
}
