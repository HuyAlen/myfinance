"use client";

import { useMemo, type ReactNode } from "react";
import type { CashFlowChartPoint } from "./CashFlowChart";
import DashboardCashFlowExplorer from "./DashboardCashFlowExplorer";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  ChartPie,
  Wallet as WalletIcon,
} from "lucide-react";
import {
  buildBudgetsHref,
  buildTransactionsHref,
  buildWalletsHref,
} from "@/src/lib/navigation/financeNavigation";
import {
  getDashboardBudgetBand,
  getDashboardBudgetScale,
  getDashboardObservedCashFlowTotals,
  getDashboardWalletDistribution,
} from "./DashboardVisualMetrics";
import type { Category, Transaction, Wallet } from "@/src/types/finance";
import {
  buildCategorySpendingData,
  getTotalIncome,
  formatVND,
  type BudgetSpending,
} from "@/src/services/finance/financeCalculations";

// Same category order across balanced desktop rows and 100% bars. Colors
// identify groups; bar lengths encode actual shares, never budget usage.
const EXPENSE_COLORS = ["#3987E8", "#E99B69", "#43A996", "#8D91CA", "#94A9C6"];

// The colour is a category identity, not an over/under-budget signal.
// Light gradients add depth without reducing label readability on small tiles.
const EXPENSE_TILE_TONES = [
  { surface: "bg-linear-to-br from-[#E7F1FF] to-[#D9E9FF]", ink: "text-[#235482]" },
  { surface: "bg-linear-to-br from-[#FFF0E6] to-[#FBE2D3]", ink: "text-[#8B4E2D]" },
  { surface: "bg-linear-to-br from-[#E4F7F0] to-[#D3F0E6]", ink: "text-[#286F65]" },
  { surface: "bg-linear-to-br from-[#EDF0FF] to-[#E0E5FA]", ink: "text-[#505D91]" },
  { surface: "bg-linear-to-br from-[#EAF2FA] to-[#DCE9F5]", ink: "text-[#365E7D]" },
] as const;
const WALLET_COLORS = ["#327DE3", "#16A39B", "#E3A044", "#8B79D6", "#E27A91", "#8193A8"];

type ExpenseSlice = { name: string; value: number; aggregateCount?: number };

type Props = {
  cashFlowChart: ReactNode;
  cashFlowData?: CashFlowChartPoint[];
  cashFlowReady: boolean;
  spendingReady: boolean;
  budgetReady: boolean;
  walletsReady: boolean;
  monthMode: boolean;
  year: number;
  month: number;
  categories: Category[];
  transactions: Transaction[];
  budgetSpending: BudgetSpending[];
  wallets: Wallet[];
};

/** Summarize only observed expense amounts; the remainder is never dropped. */
export function groupDashboardExpenseSlices(
  items: ExpenseSlice[],
  maxCategories = 4,
): ExpenseSlice[] {
  const positive = items.filter(
    (item) => Number.isFinite(item.value) && item.value > 0,
  );
  const head = positive.slice(0, maxCategories);
  const remainder = positive
    .slice(maxCategories)
    .reduce((sum, item) => sum + item.value, 0);
  return remainder > 0
    ? [...head, { name: "Danh mục khác", value: remainder, aggregateCount: positive.length - maxCategories }]
    : head;
}

/**
 * Ratios are presentation only. All spend/limit numbers come from the
 * canonical budget spending collection in DashboardPage.
 */
export function getDashboardBudgetVisualRows(
  rows: BudgetSpending[],
  categories: Category[],
) {
  const names = new Map(categories.map((category) => [category.id, category.name]));
  return rows
    .filter((row) => Number.isFinite(row.spent) && Number.isFinite(row.limit))
    .map((row) => ({
      ...row,
      name: names.get(row.categoryId) ?? "Chưa phân loại",
      actualPercent: row.limit > 0 ? Math.max(0, (row.spent / row.limit) * 100) : null,
    }))
    .map((row) => ({ ...row, percent: row.actualPercent === null ? null : Math.round(row.actualPercent) }))
    .sort((a, b) =>
      (b.actualPercent ?? -1) - (a.actualPercent ?? -1) || b.spent - a.spent,
    );
}

export function getDashboardWalletVisualRows(wallets: Wallet[]) {
  const positive = wallets.filter((wallet) => Number.isFinite(wallet.balance) && wallet.balance > 0);
  const total = positive.reduce((sum, wallet) => sum + wallet.balance, 0);
  return positive
    .map((wallet) => ({ ...wallet, sharePercent: total > 0 ? (wallet.balance / total) * 100 : 0 }))
    .sort((a, b) => b.balance - a.balance);
}


/** Cumulative, unrounded percentage stops for a true part-to-whole donut. */
export function getDashboardWalletDonutSegments(
  rows: ReturnType<typeof getDashboardWalletDistribution>,
) {
  let cursor = 0;
  return rows.map((row, index) => {
    const startPercent = cursor;
    const endPercent = index === rows.length - 1
      ? 100
      : Math.min(100, cursor + row.sharePercent);
    cursor = endPercent;
    return {
      ...row,
      color: WALLET_COLORS[index % WALLET_COLORS.length],
      startPercent,
      endPercent,
    };
  });
}

function formatWalletShare(percent: number) {
  if (percent > 0 && percent < 0.1) return "<0,1%";
  return percent.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%";
}

function LoadingChart({ height = "h-48" }: { height?: string }) {
  return <div aria-label="Đang tải biểu đồ" className={height + " motion-safe:animate-pulse rounded-2xl bg-[#F0F6FC]"} />;
}

function EmptyChart({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-36 items-center justify-center rounded-2xl border border-dashed border-[#DCE8F3] bg-[#F8FBFE] px-4 text-center text-[13px] font-semibold text-[#4F687F]">
      {children}
    </div>
  );
}

function ChartCard({
  title,
  hint,
  subtitle,
  icon,
  children,
  className = "",
  insight,
}: {
  title: string;
  hint?: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  insight?: "cash-flow" | "expenses";
}) {
  return (
    <section
      data-dashboard-polish-panel="true"
      data-dashboard-insight-card={insight}
      className={
        (insight
          ? "min-w-0 overflow-hidden rounded-[24px] border border-[#D9E6F2] bg-white p-3.5 shadow-[0_12px_30px_-18px_rgba(37,84,124,0.28)] transition-shadow duration-200 hover:shadow-[0_18px_38px_-22px_rgba(37,84,124,0.30)] sm:p-5 "
          : "min-w-0 overflow-hidden rounded-[22px] border border-[#CFDEEA] bg-white p-3.5 shadow-[0_10px_28px_-20px_rgba(28,75,120,0.30)] transition-shadow duration-200 hover:shadow-[0_16px_36px_-24px_rgba(28,75,120,0.32)] sm:p-5 ") +
        className
      }
    >
      <div
        data-dashboard-insight-header={insight ? "true" : undefined}
        className={"flex min-w-0 flex-wrap items-start justify-between gap-2.5 border-b pb-3 " + (insight ? "border-[#EEF3F8] sm:pb-3.5" : "border-[#EFF3F8]")}
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {icon ? (
            <span aria-hidden="true" className={insight
              ? "flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#EDF4FF] text-[#357DDF]"
              : "flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF2FF] text-[#357DDF]"
            }>
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <h3 className="whitespace-nowrap text-[clamp(12px,3.5vw,15px)] font-extrabold leading-6 tracking-tight text-[#294A66] sm:text-[16px]">{title}</h3>
            {subtitle ? (
              <p className="mt-0.5 text-[11px] font-semibold leading-4 text-[#607A91] sm:text-[12px]">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {hint ? (
          <span data-dashboard-polish-hint="true" className={"inline-flex min-h-8 max-w-full w-full sm:w-auto shrink-0 items-center border border-[#E0EAF3] bg-[#F8FBFE] px-2.5 text-[11px] font-bold text-[#54708A] sm:text-[12px] " + (insight ? "rounded-xl" : "rounded-lg")}>
            {hint}
          </span>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/**
 * One horizontal stacked bar chart on a shared, uncapped percentage axis.
 * The 100% reference line is identical across rows; only real usage beyond
 * that line is red. Keep exact amounts in accessible link descriptions.
 */
function BudgetUsageChart({
  rows,
  overBudgetCount,
}: {
  rows: ReturnType<typeof getDashboardBudgetVisualRows>;
  overBudgetCount: number;
}) {
  const chartRows = rows.filter((row) => row.actualPercent !== null);
  const unavailableRows = rows.filter((row) => row.actualPercent === null);
  const scale = getDashboardBudgetScale(chartRows);
  const limitPosition = 100 / scale * 100;
  const columns = "grid grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_3rem] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_3.75rem] sm:gap-x-3";

  const hrefFor = (item: (typeof rows)[number]) =>
    buildTransactionsHref({ categoryId: item.categoryId, month: item.month, type: "expense" });
  const descriptionFor = (item: (typeof rows)[number]) => {
    const details = item.limit <= 0
      ? "Chưa đặt hạn mức"
      : item.spent > item.limit
        ? "Vượt " + formatVND(item.overAmount)
        : item.spent === item.limit
          ? "Đã dùng hết hạn mức"
          : "Còn " + formatVND(Math.max(0, item.remaining));
    return [
      "Xem giao dịch danh mục " + item.name + " tháng " + item.month.slice(5, 7) + "/" + item.month.slice(0, 4),
      "Đã chi " + formatVND(item.spent),
      item.limit > 0 ? "Hạn mức " + formatVND(item.limit) : null,
      item.percent !== null ? item.percent + "% đã dùng" : null,
      details,
    ].filter(Boolean).join(" · ");
  };

  return (
    <div data-dashboard-visual-chart="budgets" className="mt-3 min-w-0">
      <div data-dashboard-budget-caption="true" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] font-semibold leading-5 text-[#48647B] [html[data-theme=dark]_&]:text-[#C4D7E7]">
        <span>{rows.length} danh mục</span>
        <span className={overBudgetCount > 0 ? "font-bold text-[#B83E57] [html[data-theme=dark]_&]:text-[#FF93A3]" : "text-[#37688A] [html[data-theme=dark]_&]:text-[#B7D8F4]"}>{overBudgetCount}/{rows.length} danh mục vượt mức</span>
      </div>

      {chartRows.length > 0 ? (
        <div data-dashboard-budget-chart="horizontal" data-dashboard-budget-scale={scale} className="mt-3 min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-semibold text-[#587189] [html[data-theme=dark]_&]:text-[#BDCFDF]">
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-[#3987E8]" />Trong hạn</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm bg-[#DB526B]" />Phần vượt</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-3 border-l-2 border-dashed border-[#8397AE]" />Hạn mức 100%</span>
          </div>
          <div className={columns + " text-[10px] font-semibold tabular-nums text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD] sm:text-[11px]"}>
            <span>Danh mục</span>
            <div data-dashboard-budget-axis="true" className="flex justify-between gap-1 border-b border-[#DCE7F0] [html[data-theme=dark]_&]:border-[#344E62] pb-1" aria-label={"Trục sử dụng ngân sách từ 0 đến " + scale + "%"}>
              <span>0%</span>
              <span>{scale / 2}%</span>
              <span>{scale}%</span>
            </div>
            <span className="text-right">Đã dùng</span>
          </div>
          {chartRows.map((item) => {
            const band = getDashboardBudgetBand(item, scale);
            const isOver = item.spent > item.limit;
            const isAtLimit = item.spent === item.limit;
            const description = descriptionFor(item);

            return (
              <Link
                key={item.budgetId}
                data-dashboard-budget-row="true"
                data-dashboard-budget-drilldown="transactions"
                href={hrefFor(item)}
                title={description}
                aria-label={description}
                className={columns + " group min-h-10 rounded-md text-left transition-colors hover:bg-blue-50/60 [html[data-theme=dark]_&]:hover:bg-[#29465D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3987E8]"}
              >
                <span data-dashboard-budget-name="true" className="min-w-0 break-words py-1.5 text-[12px] font-bold leading-4 text-[#294A66] [html[data-theme=dark]_&]:text-[#E0EEF9] group-hover:text-[#2874BC] sm:text-[13px]">{item.name}</span>
                <div aria-hidden="true" data-dashboard-budget-plot="true" className="relative flex h-full min-h-10 items-center border-x border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62]">
                  <span className="absolute inset-y-0 left-1/2 border-l border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62]" />
                  <div className="relative flex h-4 w-full items-stretch sm:h-5">
                    <span data-dashboard-budget-bar="within" className={band.excessPercent > 0 ? "rounded-l-sm bg-[#3987E8]" : "rounded-r-sm bg-[#3987E8]"} style={{ width: band.basePercent + "%" }} />
                    {band.excessPercent > 0 ? (
                      <span data-dashboard-budget-bar="excess" className="rounded-r-sm bg-[#DB526B]" style={{ width: band.excessPercent + "%" }} />
                    ) : null}
                  </div>
                  <span data-dashboard-budget-reference="true" className="pointer-events-none absolute inset-y-0 border-l-2 border-dashed border-[#8397AE]" style={{ left: limitPosition + "%" }} />
                </div>
                <span data-dashboard-budget-percent="true" className={"text-right text-[12px] font-extrabold tabular-nums " + (isOver ? "text-[#B83E57] [html[data-theme=dark]_&]:text-[#FF93A3]" : isAtLimit ? "text-[#9F671E] [html[data-theme=dark]_&]:text-[#FFD18A]" : "text-[#2F719E] [html[data-theme=dark]_&]:text-[#A5D7FF]")}>{item.percent}%</span>
              </Link>
            );
          })}
        </div>
      ) : null}
      {unavailableRows.length > 0 ? (
        <div className="mt-3 space-y-1 border-t border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62] pt-2 text-[12px]">
          <p className="font-semibold text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Chưa đặt hạn mức</p>
          {unavailableRows.map((item) => (
            <Link key={item.budgetId} data-dashboard-budget-drilldown="transactions" href={hrefFor(item)} aria-label={descriptionFor(item)} title={descriptionFor(item)} className="flex min-h-9 items-center justify-between gap-2 rounded-md font-semibold text-[#294A66] [html[data-theme=dark]_&]:text-[#E0EEF9] hover:text-[#2874BC] focus-visible:ring-2 focus-visible:ring-blue-400">
              <span className="min-w-0 break-words">{item.name}</span>
              <span className="shrink-0 tabular-nums">{formatVND(item.spent)}</span>
            </Link>
          ))}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62] pt-2">
        <span className="text-[11px] font-semibold text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Chạm danh mục để xem giao dịch</span>
        <Link href={buildBudgetsHref()} className="inline-flex min-h-9 items-center gap-1 text-[12px] font-bold text-[#336C9C] [html[data-theme=dark]_&]:text-[#A5D7FF] hover:text-[#2874BC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
          Xem ngân sách <ArrowUpRight size={13} />
        </Link>
      </div>
    </div>
  );
}

/** Actual proportional donut with a matching, compact, actionable legend. */
function WalletBalanceDonut({
  rows,
  total,
  negativeWalletCount,
}: {
  rows: ReturnType<typeof getDashboardWalletDistribution>;
  total: number;
  negativeWalletCount: number;
}) {
  const segments = getDashboardWalletDonutSegments(rows);
  const gradient = "conic-gradient(" + segments.map((segment) =>
    segment.color + " " + segment.startPercent + "% " + segment.endPercent + "%",
  ).join(", ") + ")";

  return (
    <div data-dashboard-visual-chart="wallets" className="mt-3 flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex min-w-0 justify-center py-2">
        <div
          role="img"
          data-dashboard-wallet-donut="true"
          aria-label={"Phân bổ tổng số dư dương " + formatVND(total) + ": " + segments.map((wallet) => wallet.name + " " + formatWalletShare(wallet.sharePercent)).join(", ")}
          className="relative aspect-square w-full max-w-[248px] shrink-0 rounded-full sm:max-w-[260px]"
          style={{ backgroundImage: gradient }}
        >
          <div className="absolute inset-[20%] flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full bg-white px-2 text-center [html[data-theme=dark]_&]:bg-[#172734]">
            <p className="text-[10px] font-semibold leading-4 text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD] sm:text-[11px]">Tổng số dư dương</p>
            <p data-dashboard-polish-amount="true" className="max-w-full break-words text-[clamp(16px,4.4vw,22px)] font-extrabold leading-tight tracking-tight tabular-nums text-[#183C5A] [html[data-theme=dark]_&]:text-[#E9F3FC]">{formatVND(total)}</p>
          </div>
        </div>
      </div>
      <div data-dashboard-wallet-legend="true" className="min-w-0">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_3rem] items-center gap-x-2 border-b border-[#E0EAF3] px-1 pb-1.5 text-[11px] font-semibold text-[#607A91] [html[data-theme=dark]_&]:border-[#344E62] [html[data-theme=dark]_&]:text-[#B6CBDD]">
          <span>Ví</span>
          <span className="text-right">Số dư</span>
          <span className="text-right">Tỷ trọng</span>
        </div>
        {segments.map((wallet) => (
          <Link
            key={wallet.id}
            data-dashboard-wallet-row="true"
            href={wallet.id === "dashboard-wallet-other" ? buildWalletsHref() : buildWalletsHref({ walletId: wallet.id })}
            aria-label={"Xem ví " + wallet.name + ": " + formatVND(wallet.balance) + ", " + formatWalletShare(wallet.sharePercent)}
            title={wallet.name + ": " + formatVND(wallet.balance)}
            className="group grid min-h-10 min-w-0 grid-cols-[minmax(0,1fr)_auto_3rem] items-center gap-x-2 rounded-md px-1 py-1.5 transition-colors hover:bg-blue-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3987E8] [html[data-theme=dark]_&]:hover:bg-[#29465D]"
          >
            <div className="flex min-w-0 items-start gap-2">
              <span aria-hidden="true" data-dashboard-wallet-swatch="true" className="mt-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: wallet.color }} />
              <span data-dashboard-wallet-name="true" className="min-w-0 break-words text-[13px] font-bold leading-4 text-[#324F67] [html[data-theme=dark]_&]:text-[#E0EEF9]">{wallet.name}</span>
            </div>
            <strong data-dashboard-wallet-amount="true" className="text-right text-[13px] font-extrabold leading-5 tabular-nums text-[#173E5B] [html[data-theme=dark]_&]:text-[#E9F3FC]">{formatVND(wallet.balance)}</strong>
            <span data-dashboard-wallet-percent="true" className="text-right text-[12px] font-bold leading-4 tabular-nums text-[#587791] [html[data-theme=dark]_&]:text-[#B6CBDD]">{formatWalletShare(wallet.sharePercent)}</span>
          </Link>
        ))}
      </div>
      {negativeWalletCount > 0 ? (
        <p className="text-[12px] font-semibold leading-5 text-amber-700 [html[data-theme=dark]_&]:text-[#FFD18A]">{negativeWalletCount} ví số dư âm không nằm trong tổng số dư dương</p>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#E0EAF3] pt-2 [html[data-theme=dark]_&]:border-[#344E62]">
        <span className="text-[11px] font-semibold text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Chạm tên ví để xem chi tiết</span>
        <Link href={buildWalletsHref()} className="inline-flex min-h-9 items-center gap-1 text-[12px] font-bold text-[#336C9C] hover:text-[#2874BC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 [html[data-theme=dark]_&]:text-[#A5D7FF]">
          Xem tất cả ví <ArrowUpRight size={13} />
        </Link>
      </div>
    </div>
  );
}

/** Chart-first summary. All inputs are loaded/readied by DashboardPage. */
export default function DashboardVisualOverview({
  cashFlowChart,
  cashFlowData,
  cashFlowReady,
  spendingReady,
  budgetReady,
  walletsReady,
  monthMode,
  year,
  month,
  categories,
  transactions,
  budgetSpending,
  wallets,
}: Props) {
  const categorySpending = useMemo(
    () => buildCategorySpendingData(transactions, categories),
    [transactions, categories],
  );
  const expenses = useMemo(
    () => groupDashboardExpenseSlices(categorySpending.map((item) => ({ name: item.name, value: item.value }))),
    [categorySpending],
  );
  const fixedExpense = categorySpending.reduce((sum, item) => sum + (item.planningGroup === "fixed" ? item.value : 0), 0);
  const variableExpense = categorySpending.reduce((sum, item) => sum + (item.planningGroup === "variable" ? item.value : 0), 0);
  const totalExpense = expenses.reduce((sum, item) => sum + item.value, 0);
  const totalIncome = getTotalIncome(transactions);
  const incomeShare = (amount: number) => totalIncome > 0 ? Math.round(amount / totalIncome * 100) + "% thu nhập" : "—";
  const otherExpenseCount = expenses.find((item) => item.aggregateCount)?.aggregateCount ?? 0;
  const dominantExpenseIndex = expenses.reduce(
    (largest, item, index) => item.value > (expenses[largest]?.value ?? -1) ? index : largest,
    0,
  );
  const dominantExpense = expenses[dominantExpenseIndex];
  const dominantExpenseShare = dominantExpense && totalExpense > 0
    ? Math.round((dominantExpense.value / totalExpense) * 100)
    : 0;
  const cashFlowTotals = useMemo(
    () => getDashboardObservedCashFlowTotals(cashFlowData ?? []),
    [cashFlowData],
  );
  const budgetRows = useMemo(
    () => getDashboardBudgetVisualRows(budgetSpending, categories),
    [budgetSpending, categories],
  );
  const walletRows = useMemo(() => getDashboardWalletVisualRows(wallets), [wallets]);
  const displayedWallets = getDashboardWalletDistribution(walletRows);
  const overBudgetCount = budgetRows.filter((item) => item.limit > 0 && item.spent > item.limit).length;
  const positiveWalletTotal = walletRows.reduce((sum, item) => sum + item.balance, 0);
  
  const negativeWalletCount = wallets.filter(
    (wallet) => Number.isFinite(wallet.balance) && wallet.balance < 0,
  ).length;

  return (
    <div
      data-dashboard-chart-first-grid="true"
      className="grid min-w-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-12 lg:gap-4"
    >
      <ChartCard
        title="Mức dùng ngân sách"
        subtitle="Tỷ lệ đã chi so với hạn mức"
        hint={monthMode ? "Tháng " + month + "/" + year : "Theo tháng"}
        icon={<BarChart3 size={18} />}
        className="flex flex-col lg:col-span-7"
      >
        {!monthMode ? (
          <div className="mt-4"><EmptyChart>Chọn bộ lọc Tháng để xem ngân sách</EmptyChart></div>
        ) : !budgetReady ? (
          <div className="mt-4"><LoadingChart /></div>
        ) : budgetRows.length === 0 ? (
          <div className="mt-4"><EmptyChart>Tháng này chưa có ngân sách</EmptyChart></div>
        ) : (
          <BudgetUsageChart rows={budgetRows} overBudgetCount={overBudgetCount} />
        )}
      </ChartCard>

      <ChartCard
        title="Số dư theo ví"
        hint="Số dư hiện tại"
        icon={<WalletIcon size={18} />}
        className="flex flex-col lg:col-span-5"
      >
        {!walletsReady ? (
          <div className="mt-4"><LoadingChart /></div>
        ) : walletRows.length === 0 ? (
          <div className="mt-4"><EmptyChart>Chưa có ví với số dư dương</EmptyChart>{negativeWalletCount > 0 ? <p className="mt-2 text-[12px] font-semibold text-amber-700 [html[data-theme=dark]_&]:text-[#FFD18A]">{negativeWalletCount} ví số dư âm không nằm trong tổng số dư dương</p> : null}</div>
        ) : (
          <WalletBalanceDonut
            rows={displayedWallets}
            total={positiveWalletTotal}
            negativeWalletCount={negativeWalletCount}
          />
        )}
      </ChartCard>

      <ChartCard
        title="Dòng tiền hoạt động"
        subtitle={"Thu – chi năm " + year}
        hint={"Năm " + year}
        icon={<BarChart3 size={18} />}
        insight="cash-flow"
        className="flex min-w-0 flex-col lg:col-span-7"
      >
        {cashFlowReady && cashFlowChart ? (
          <div data-dashboard-visual-chart="cash-flow" className="flex min-w-0 flex-1 flex-col">
            {cashFlowTotals ? (
              <div data-dashboard-cashflow-summary="true" className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
                {([
                  { key: "in", label: "Thu vào", amount: cashFlowTotals.cashIn, tone: "border-[#D9EEE5] bg-[#F2FBF7] text-[#158364]" },
                  { key: "out", label: "Chi ra", amount: cashFlowTotals.cashOut, tone: "border-[#F3E0E4] bg-[#FFF5F7] text-[#C8536A]" },
                  { key: "net", label: "Dòng tiền ròng", amount: cashFlowTotals.netCashMovement, tone: "border-[#DCEAF9] bg-[#F2F7FF] text-[#2874BF]" },
                ] as const).map((metric) => (
                  <div
                    data-dashboard-cashflow-metric={metric.key}
                    key={metric.key}
                    className={"min-w-0 rounded-xl border px-3 py-2.5 last:col-span-2 sm:last:col-span-1 " + metric.tone}
                  >
                    <p className="text-[11px] font-bold leading-4">{metric.label}</p>
                    <strong data-dashboard-cashflow-amount={metric.key} className="mt-1 block min-w-0 break-words text-[13px] font-extrabold leading-5 tracking-tight tabular-nums sm:text-[14px]">
                      {metric.amount === null ? "—" : formatVND(metric.amount)}
                    </strong>
                  </div>
                ))}
              </div>
            ) : null}
            <div data-dashboard-insight-surface="cash-flow" className="mt-3 flex min-w-0 flex-1 flex-col rounded-[18px] border border-[#EDF3F8] bg-[#FBFDFF] p-2.5 sm:p-3">
              <DashboardCashFlowExplorer key={year} year={year} data={cashFlowData ?? []}>
                {cashFlowChart}
              </DashboardCashFlowExplorer>
            </div>
          </div>
        ) : (
          <div className="mt-4"><LoadingChart height="h-64" /></div>
        )}
      </ChartCard>

      <ChartCard title="Chi tiêu theo danh mục" subtitle="Chi tiêu so với thu nhập · cơ cấu danh mục theo tổng chi" hint={monthMode ? "Tháng " + month + "/" + year : "Năm " + year} icon={<ChartPie size={18} />} insight="expenses" className="flex min-w-0 flex-col lg:col-span-5">
        {!spendingReady ? (
          <div className="mt-4"><LoadingChart /></div>
        ) : totalExpense <= 0 ? (
          <div className="mt-4"><EmptyChart>Chưa có khoản chi thực tế trong kỳ</EmptyChart></div>
        ) : (
          <div data-dashboard-visual-chart="expenses" className="mt-3 flex min-h-[260px] min-w-0 flex-1 flex-col gap-3">
            <div
              data-dashboard-expense-summary="true"
              className="flex min-w-0 flex-col items-start gap-3 sm:flex-row sm:justify-between rounded-2xl border border-[#DEEAF5] bg-linear-to-br from-[#F4F9FF] via-white to-[#F6FAFE] p-3.5 shadow-[0_8px_22px_-19px_rgba(32,82,130,0.35)] sm:p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[.09em] text-[#607B91]">Tổng chi thực tế</p>
                <p
                  data-dashboard-expense-total="true"
                  className="mt-1 whitespace-nowrap text-[clamp(19px,6vw,28px)] font-extrabold leading-tight tracking-tight tabular-nums text-[#183C5A]"
                >
                  {formatVND(totalExpense)}
                </p>
                <p data-dashboard-expense-income-share="true" className="mt-1 text-[12px] font-bold text-[#37688A]">{incomeShare(totalExpense)}</p>
                {dominantExpense ? (
                  <p data-dashboard-expense-primary="true" className="mt-2 flex min-w-0 items-start gap-1.5 text-[11px] font-medium leading-4 text-[#5A7289]">
                    <span
                      aria-hidden="true"
                      className="mt-1 size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: EXPENSE_COLORS[dominantExpenseIndex % EXPENSE_COLORS.length] }}
                    />
                    <span className="min-w-0 break-words">
                      Chi nhiều nhất: <strong className="font-extrabold text-[#315979]">{dominantExpense.name}</strong> · {dominantExpenseShare}% tổng chi
                    </span>
                  </p>
                ) : null}
              </div>
              <span data-dashboard-expense-group-count="true" className="inline-flex shrink-0 items-center rounded-full border border-[#DCE8F4] bg-white px-3 py-1.5 text-[11px] font-bold text-[#486782] shadow-sm">
                {otherExpenseCount > 0 ? (expenses.length - 1) + " nhóm chính + Khác" : expenses.length + " nhóm chi tiêu"}
              </span>
            </div>

            <div data-dashboard-expense-planning-summary="true" className="grid min-w-0 grid-cols-2 gap-2">
              <div className="min-w-0 rounded-2xl border border-[#D8E6F7] bg-[#F1F7FF] p-3">
                <p className="text-[11px] font-bold text-[#456B91]">Chi tiêu cố định</p>
                <p data-dashboard-expense-fixed="true" className="mt-1 whitespace-nowrap text-[clamp(11px,3.1vw,15px)] font-extrabold tabular-nums text-[#24537D] sm:text-[17px]">{formatVND(fixedExpense)}</p>
                <p className="mt-1 text-[11px] font-semibold text-[#5D7992]">{incomeShare(fixedExpense)}</p>
              </div>
              <div className="min-w-0 rounded-2xl border border-[#F1E1D6] bg-[#FFF7F1] p-3">
                <p className="text-[11px] font-bold text-[#98633E]">Chi tiêu biến đổi</p>
                <p data-dashboard-expense-variable="true" className="mt-1 whitespace-nowrap text-[clamp(11px,3.1vw,15px)] font-extrabold tabular-nums text-[#87532F] sm:text-[17px]">{formatVND(variableExpense)}</p>
                <p className="mt-1 text-[11px] font-semibold text-[#9A765C]">{incomeShare(variableExpense)}</p>
              </div>
              {totalExpense > fixedExpense + variableExpense ? (
                <p data-dashboard-expense-unclassified="true" className="col-span-2 text-[11px] font-medium text-[#657C90]">
                  Chi tiêu chưa thuộc nhóm cố định/biến đổi: {formatVND(totalExpense - fixedExpense - variableExpense)}
                </p>
              ) : null}
            </div>

            {/* Desktop: one exact 100% composition rail explains the colours
                before the proportional mosaic without implying budget use. */}
            <div data-dashboard-expense-desktop-guide="true" className="hidden min-w-0 rounded-2xl border border-[#E4EDF6] bg-[#FCFEFF] px-3.5 py-3 sm:block">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#536F87]">
                <span>Cơ cấu tổng chi</span>
                <span className="shrink-0 tabular-nums text-[#315E84]">100% tổng chi</span>
              </div>
              <div
                data-dashboard-expense-desktop-composition="100"
                role="img"
                aria-label={"Cơ cấu 100% tổng chi: " + expenses.map((item) => item.name + " " + Math.round(item.value / totalExpense * 100) + "%").join(", ")}
                className="mt-2 flex h-3 w-full min-w-0 gap-[2px] overflow-hidden rounded-full bg-[#E6EFF7]"
              >
                {expenses.map((item, index) => (
                  <span
                    data-dashboard-expense-desktop-segment="true"
                    key={item.name + index}
                    aria-hidden="true"
                    className="h-full min-w-0 rounded-[3px]"
                    title={item.name + ": " + formatVND(item.value)}
                    style={{
                      width: (item.value / totalExpense) * 100 + "%",
                      backgroundColor: EXPENSE_COLORS[index % EXPENSE_COLORS.length],
                    }}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-[10px] font-medium leading-4 text-[#71869A]">
                Mỗi màu là một nhóm chi, tỷ lệ được tính trên tổng chi thực tế.
              </p>
            </div>

            {/* iPhone: a single 100% composition bar makes it clear that
                category colors are identifiers, not budget health statuses.
                Compact rows show the exact money and their share of ALL spending. */}
            <div
              data-dashboard-expense-mobile-breakdown="true"
              className="flex min-w-0 flex-col gap-2.5 sm:hidden"
            >
              <div
                data-dashboard-expense-share-guide="true"
                className="rounded-xl border border-[#DFE9F4] bg-[#F4F8FD] px-3 py-2.5"
              >
                <p className="text-[12px] font-extrabold leading-5 text-[#2B5C85]">
                  Cơ cấu tổng chi <span className="font-bold text-[#58758E]">· 100%</span>
                </p>
                <p className="mt-0.5 text-[11px] font-medium leading-4 text-[#5A7289]">
                  Mỗi màu là một nhóm chi. % là phần của tổng tiền đã chi, không phải mức dùng ngân sách.
                </p>
                <div
                  data-dashboard-expense-composition="100"
                  role="img"
                  aria-label={"Cơ cấu 100% tổng chi: " + expenses.map((item) => item.name + " " + Math.round(item.value / totalExpense * 100) + "%").join(", ")}
                  className="mt-2.5 flex h-3.5 w-full overflow-hidden rounded-full bg-[#E1EAF4]"
                >
                  {expenses.map((item, index) => (
                    <span
                      data-dashboard-expense-composition-segment="true"
                      key={item.name + index}
                      aria-hidden="true"
                      className="h-full min-w-0"
                      style={{
                        width: (item.value / totalExpense) * 100 + "%",
                        backgroundColor: EXPENSE_COLORS[index % EXPENSE_COLORS.length],
                      }}
                    />
                  ))}
                </div>
              </div>
              <div data-dashboard-mobile-expense-list="true" role="list" aria-label="Chi tiêu theo danh mục" className="grid min-w-0 gap-2">
                {expenses.map((item, index) => {
                  const share = (item.value / totalExpense) * 100;
                  return (
                    <div
                      data-dashboard-expense-share-row="true"
                      role="listitem"
                      aria-label={item.name + ": " + formatVND(item.value) + ", " + Math.round(share) + "% tổng chi"}
                      key={item.name + index}
                      className="min-w-0 rounded-2xl border border-[#E1EBF5] bg-white px-3 py-3 shadow-[0_8px_18px_-16px_rgba(35,80,125,0.35)]"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 size-3 shrink-0 rounded-[4px]"
                          style={{ backgroundColor: EXPENSE_COLORS[index % EXPENSE_COLORS.length] }}
                        />
                        <div className="min-w-0 flex-1">
                          <span
                            data-dashboard-mobile-expense-name="true"
                            className="block min-w-0 whitespace-normal break-words text-[13px] font-bold leading-[1.4] text-[#294A66]"
                          >
                            {item.name}
                          </span>
                          {item.aggregateCount ? (
                            <p data-dashboard-expense-aggregate="true" className="mt-0.5 text-[11px] font-medium leading-4 text-[#607990]">
                              Gộp {item.aggregateCount} danh mục còn lại
                            </p>
                          ) : null}
                          <p data-dashboard-mobile-expense-amount="true" className="mt-1 min-w-0 whitespace-nowrap text-[clamp(10px,3vw,13px)] font-semibold leading-5 tabular-nums text-[#44647D]">
                            {formatVND(item.value)}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <strong data-dashboard-mobile-expense-percent="true" title={share.toFixed(1) + "% tổng chi"} className="whitespace-nowrap text-[15px] font-extrabold leading-5 tabular-nums text-[#285D8B]">
                            {Math.round(share)}%
                          </strong>
                          <span className="text-[10px] font-semibold leading-4 text-[#678097]">tổng chi</span>
                        </div>
                      </div>
                      <div data-dashboard-expense-mobile-meter="true" aria-hidden="true" className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#EAF1F8]">
                        <span
                          className="block h-full rounded-full"
                          style={{ width: share + "%", backgroundColor: EXPENSE_COLORS[index % EXPENSE_COLORS.length] }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="px-0.5 text-[11px] font-medium leading-4 text-[#6A8297]">
                Tỷ lệ hiển thị được làm tròn đến số nguyên.
              </p>
            </div>
            {/* Balanced category rows: each label has equal reading space.
                The exact ratio lives in the 100% rail and each row meter;
                area is intentionally NOT encoded by tile size. */}
            <div
              data-dashboard-expense-mosaic="balanced"
              data-dashboard-expense-layout="equal-height-rows"
              role="list"
              aria-label="Chi tiêu theo danh mục, tỷ trọng của từng nhóm"
              className="hidden min-w-0 flex-1 flex-col gap-2 rounded-[20px] border border-[#E6EEF7] bg-[#F8FBFE] p-2.5 sm:flex sm:min-h-[330px]"
            >
              {expenses.map((item, index) => {
                const share = (item.value / totalExpense) * 100;
                const isLargest = index === dominantExpenseIndex;
                return (
                  <div
                    key={item.name + index}
                    data-dashboard-expense-tile="true"
                    data-dashboard-expense-dominant={isLargest ? "true" : undefined}
                    data-dashboard-expense-balanced-row="true"
                    role="listitem"
                    aria-label={item.name + ": " + formatVND(item.value) + ", " + Math.round(share) + "% tổng chi"}
                    className={"group flex min-h-[64px] min-w-0 flex-1 flex-col justify-center gap-2 rounded-[15px] border border-white/90 px-3 py-2.5 shadow-[0_6px_18px_-15px_rgba(35,80,125,0.30)] transition-colors duration-200 hover:brightness-[0.985] " + EXPENSE_TILE_TONES[index % EXPENSE_TILE_TONES.length].surface}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2.5">
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 size-2.5 shrink-0 rounded-[4px]"
                          style={{ backgroundColor: EXPENSE_COLORS[index % EXPENSE_COLORS.length] }}
                        />
                        <div className="min-w-0">
                          <span
                            data-dashboard-expense-name="true"
                            title={item.name}
                            className={"block min-w-0 whitespace-normal break-words text-[12px] font-extrabold leading-[1.3] sm:text-[13px] " + EXPENSE_TILE_TONES[index % EXPENSE_TILE_TONES.length].ink}
                          >
                            {item.name}
                          </span>
                          {item.aggregateCount ? (
                            <span className="mt-0.5 block text-[10px] font-medium leading-3 text-[#607990]">
                              Gộp {item.aggregateCount} danh mục
                            </span>
                          ) : null}
                          {isLargest && share >= 35 ? (
                            <span className="mt-0.5 block text-[10px] font-bold leading-3 text-[#356FAD]">
                              Nhóm chi lớn nhất
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex min-w-0 shrink-0 flex-col items-end text-right">
                        <strong className="text-[17px] font-extrabold leading-5 tabular-nums text-[#254B6B] sm:text-[19px]">
                          {Math.round(share)}%
                        </strong>
                        <span
                          data-dashboard-expense-amount="true"
                          className="block max-w-full whitespace-normal break-words text-[11px] font-bold leading-4 tabular-nums text-[#355976] sm:text-[12px]"
                        >
                          {formatVND(item.value)}
                        </span>
                      </div>
                    </div>
                    <div
                      data-dashboard-expense-category-meter="true"
                      role="progressbar"
                      aria-label={item.name + ": tỷ trọng tổng chi"}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={share}
                      aria-valuetext={share.toFixed(1) + "% tổng chi"}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-white/70"
                    >
                      <span
                        aria-hidden="true"
                        className="block h-full rounded-full"
                        style={{
                          width: share + "%",
                          backgroundColor: EXPENSE_COLORS[index % EXPENSE_COLORS.length],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </ChartCard>
    </div>
  );
}
