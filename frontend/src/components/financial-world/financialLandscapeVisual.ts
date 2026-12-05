import type { FinancialLandscape } from "./financialLandscapeModel";
import type { TwinCityLevel } from "./financialWorldCity";

export type AssetShare = number | null;
export type LandscapeVisual = {
  liquidShare: AssetShare;
  savingShare: AssetShare;
  investmentShare: AssetShare;
  goalProgress: number | null;
  flow: "positive" | "negative" | "neutral";
  budgetWarning: boolean;
  /** Simulation-only geometry token; absent for live/history/masked views. */
  cityLevel?: TwinCityLevel;
};

/** The exact percentages and the artwork use the same denominator.
 * Never encode percentages for a negative/invalid balance sheet. Legacy
 * non-liquid wallet assets can occupy the remainder, so the 3 shares
 * need not add up to 100%. Null is unknown, not 0%.
 */
export function getLandscapeVisual(data: FinancialLandscape | null, hidden: boolean): LandscapeVisual {
  const neutral: LandscapeVisual = {
    liquidShare: null, savingShare: null, investmentShare: null, goalProgress: null,
    flow: "neutral", budgetWarning: false,
  };
  if (!data || hidden) return neutral;
  const { balance, flow, goals, budgets } = data;
  const amounts = [balance.liquidAssets, balance.savings, balance.investments + balance.forex];
  const total = balance.totalAssets;
  const canShare = Number.isFinite(total) && total > 0 &&
    amounts.every((amount) => Number.isFinite(amount) && amount >= 0 && amount <= total) &&
    Number.isFinite(balance.cashAndWallets - balance.liquidAssets) &&
    balance.cashAndWallets >= balance.liquidAssets &&
    Math.abs(amounts.reduce((sum, amount) => sum + amount, 0) +
      balance.cashAndWallets - balance.liquidAssets - total) <= Math.max(0.01, total * 1e-10);
  const share = (amount: number): AssetShare => canShare ? amount / total : null;
  return {
    liquidShare: share(amounts[0]), savingShare: share(amounts[1]), investmentShare: share(amounts[2]),
    goalProgress: goals.progress !== null && Number.isFinite(goals.progress) ? Math.min(100, Math.max(0, goals.progress)) / 100 : null,
    flow: Number.isFinite(flow.operatingNetCashFlow) ? flow.operatingNetCashFlow > 0 ? "positive" : flow.operatingNetCashFlow < 0 ? "negative" : "neutral" : "neutral",
    budgetWarning: Boolean(budgets && budgets.over > 0),
  };
}

export function formatAssetShare(share: AssetShare): string | null {
  if (share === null) return null;
  const percent = share * 100;
  if (percent > 0 && percent < 0.1) return "<0,1%";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(percent) + "%";
}

/** Ten illustrative slots, rounded to the closest 10 percentage points. */
export function filledLandscapeSlots(share: AssetShare): number | null {
  return share === null ? null : Math.round(Math.min(1, Math.max(0, share)) * 10);
}

/** Compare rendered presentation fields, not object identity or raw money. */
export function sameLandscapeVisual(a: LandscapeVisual, b: LandscapeVisual): boolean {
  return a.liquidShare===b.liquidShare && a.savingShare===b.savingShare &&
    a.investmentShare===b.investmentShare && a.goalProgress===b.goalProgress &&
    a.flow===b.flow && a.budgetWarning===b.budgetWarning && a.cityLevel===b.cityLevel;
}
