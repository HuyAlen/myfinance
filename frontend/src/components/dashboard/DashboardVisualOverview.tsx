"use client";

import { CategoryIcon, CategoryLabel } from "@/src/components/categories/CategoryIcon";
import { useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import type { CashFlowChartPoint } from "./CashFlowChart";
import DashboardCashFlowExplorer from "./DashboardCashFlowExplorer";
import { DashboardChartDatum, DashboardChartLinkHint, DashboardChartTooltip } from "./DashboardChartTooltip";
import Link from "next/link";
import { WalletBrandLogo } from "@/src/components/wallets/WalletBrandLogo";
import {
  ArrowUpRight,
  BarChart3,
  ChartPie,
  Wallet as WalletIcon,
  X,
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

// Category identities for the shared expense plot; these are not budget status colors.
const EXPENSE_COLORS = ["#3987E8", "#E99B69", "#43A996", "#8D91CA", "#94A9C6"];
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

/** A zero-based, rounded currency domain shared by every expense bar. */
export function getDashboardExpenseBarScale(items: ExpenseSlice[]) {
  const peak = items.reduce((max, item) => Number.isFinite(item.value) && item.value > max ? item.value : max, 0);
  if (peak === 0) return 0;
  const rawStep = Math.max(1, peak / 4);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = magnitude * (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10);
  return Math.ceil(peak / step) * step;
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

/**
 * Hit area for a donut slice in a 100 × 100 viewBox. The two radii
 * match the painted ring (outer 50%, inner 30% of the diameter).
 * Full circles need two arcs so a single 100% wallet remains tappable.
 */
export function getDashboardWalletDonutSlicePath(startPercent: number, endPercent: number) {
  if (!Number.isFinite(startPercent) || !Number.isFinite(endPercent) ||
      startPercent < 0 || endPercent > 100 || endPercent <= startPercent) return "";
  if (startPercent === 0 && endPercent === 100) {
    return "M 50 0 A 50 50 0 1 1 50 100 A 50 50 0 1 1 50 0 Z M 50 20 A 30 30 0 1 0 50 80 A 30 30 0 1 0 50 20 Z";
  }
  const point = (radius: number, percent: number) => {
    const angle = percent / 100 * 2 * Math.PI;
    return Number((50 + radius * Math.sin(angle)).toFixed(6)) + " " +
      Number((50 - radius * Math.cos(angle)).toFixed(6));
  };
  const largeArc = endPercent - startPercent > 50 ? 1 : 0;
  return "M " + point(50, startPercent) +
    " A 50 50 0 " + largeArc + " 1 " + point(50, endPercent) +
    " L " + point(30, endPercent) +
    " A 30 30 0 " + largeArc + " 0 " + point(30, startPercent) + " Z";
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
  const compactExpense = insight === "expenses";

  return (
    <section
      data-dashboard-polish-panel="true"
      data-dashboard-insight-card={insight}
      className={
        (compactExpense
          ? "min-w-0 overflow-hidden rounded-2xl border border-[#D9E6F2] bg-white p-3.5 shadow-[0_8px_24px_-18px_rgba(37,84,124,0.28)] sm:p-4 "
          : insight
          ? "min-w-0 overflow-hidden rounded-[24px] border border-[#D9E6F2] bg-white p-3.5 shadow-[0_12px_30px_-18px_rgba(37,84,124,0.28)] transition-shadow duration-200 hover:shadow-[0_18px_38px_-22px_rgba(37,84,124,0.30)] sm:p-5 "
          : "min-w-0 overflow-hidden rounded-[22px] border border-[#CFDEEA] bg-white p-3.5 shadow-[0_10px_28px_-20px_rgba(28,75,120,0.30)] transition-shadow duration-200 hover:shadow-[0_16px_36px_-24px_rgba(28,75,120,0.32)] sm:p-5 ") +
        className
      }
    >
      <div
        data-dashboard-insight-header={insight ? "true" : undefined}
        className={compactExpense
          ? "flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[#EEF3F8] pb-2 [html[data-theme=dark]_&]:border-[#344E62]"
          : "flex min-w-0 flex-wrap items-start justify-between gap-2.5 border-b pb-3 " + (insight ? "border-[#EEF3F8] sm:pb-3.5" : "border-[#EFF3F8]")}
      >
        <div className={compactExpense ? "flex min-w-0 flex-[1_1_10rem] items-center gap-2" : "flex min-w-0 flex-1 items-start gap-2.5"}>
          {icon ? (
            <span aria-hidden="true" className={compactExpense
              ? "flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#EDF4FF] text-[#357DDF] [html[data-theme=dark]_&]:bg-[#233E57] [html[data-theme=dark]_&]:text-[#A5D7FF]"
              : insight
              ? "flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[#EDF4FF] text-[#357DDF]"
              : "flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF2FF] text-[#357DDF]"
            }>
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <h3 className={compactExpense
              ? "whitespace-normal break-words text-[14px] font-extrabold leading-5 tracking-tight text-[#294A66] sm:text-[16px]"
              : "whitespace-nowrap text-[clamp(12px,3.5vw,15px)] font-extrabold leading-6 tracking-tight text-[#294A66] sm:text-[16px]"}>{title}</h3>
            {subtitle ? (
              <p className="mt-0.5 text-[11px] font-semibold leading-4 text-[#607A91] sm:text-[12px]">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {hint ? (
          <span data-dashboard-polish-hint="true" className={compactExpense
            ? "inline-flex min-h-6 w-auto max-w-full shrink-0 items-center rounded-md border border-[#E0EAF3] bg-[#F8FBFE] px-2 text-[11px] font-semibold leading-4 text-[#54708A]"
            : "inline-flex min-h-8 max-w-full w-full sm:w-auto shrink-0 items-center border border-[#E0EAF3] bg-[#F8FBFE] px-2.5 text-[11px] font-bold text-[#54708A] sm:text-[12px] " + (insight ? "rounded-xl" : "rounded-lg")}>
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
  const statusFor = (item: (typeof rows)[number]) => item.limit <= 0
    ? "Chưa đặt hạn mức"
    : item.spent > item.limit
      ? "Vượt " + formatVND(item.overAmount)
      : item.spent === item.limit
        ? "Đã dùng hết hạn mức"
        : "Còn " + formatVND(Math.max(0, item.remaining));
  const hintRowsFor = (item: (typeof rows)[number]) => [
    { label: "Đã chi", value: formatVND(item.spent), color: "#3987E8" },
    ...(item.limit > 0 ? [{ label: "Hạn mức", value: formatVND(item.limit) }] : []),
    ...(item.percent !== null ? [{ label: "Đã dùng", value: item.percent + "%" }] : []),
  ];
  const descriptionFor = (item: (typeof rows)[number]) => {
    return [
      "Xem giao dịch danh mục " + item.name + " tháng " + item.month.slice(5, 7) + "/" + item.month.slice(0, 4),
      "Đã chi " + formatVND(item.spent),
      item.limit > 0 ? "Hạn mức " + formatVND(item.limit) : null,
      item.percent !== null ? item.percent + "% đã dùng" : null,
      statusFor(item),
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
            const statusTone = isOver ? "text-[#B83E57] [html[data-theme=dark]_&]:text-[#FF93A3]" : isAtLimit ? "text-[#9F671E] [html[data-theme=dark]_&]:text-[#FFD18A]" : "text-[#2F719E] [html[data-theme=dark]_&]:text-[#A5D7FF]";
            const description = descriptionFor(item);

            return (
              <Link
                key={item.budgetId}
                data-dashboard-budget-row="true"
                data-dashboard-budget-drilldown="transactions"
                href={hrefFor(item)}
                aria-label={description}
                className={columns + " group group/chart-row relative min-h-10 rounded-md text-left transition-colors hover:bg-blue-50/60 [html[data-theme=dark]_&]:hover:bg-[#29465D] outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3987E8]"}
              >
                <span data-dashboard-budget-name="true" className="min-w-0 break-words py-1.5 text-[12px] font-bold leading-4 text-[#294A66] [html[data-theme=dark]_&]:text-[#E0EEF9] group-hover:text-[#2874BC] sm:text-[13px]"><CategoryLabel category={{ name: item.name, type: "expense" }} wrap /></span>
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
                <span data-dashboard-budget-percent="true" className={"text-right text-[12px] font-extrabold tabular-nums " + statusTone}>{item.percent}%</span>
                <DashboardChartLinkHint title={item.name} titleIcon={<CategoryIcon category={{ name: item.name, type: "expense" }} size="inline" />} rows={hintRowsFor(item)} note={statusFor(item)} noteClassName={"font-semibold " + statusTone} />
              </Link>
            );
          })}
        </div>
      ) : null}
      {unavailableRows.length > 0 ? (
        <div className="mt-3 space-y-1 border-t border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62] pt-2 text-[12px]">
          <p className="font-semibold text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Chưa đặt hạn mức</p>
          {unavailableRows.map((item) => (
            <Link key={item.budgetId} data-dashboard-budget-drilldown="transactions" href={hrefFor(item)} aria-label={descriptionFor(item)} className="group/chart-row relative flex min-h-9 items-center justify-between gap-2 rounded-md font-semibold text-[#294A66] [html[data-theme=dark]_&]:text-[#E0EEF9] hover:text-[#2874BC] outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
              <span className="min-w-0 break-words"><CategoryLabel category={{ name: item.name, type: "expense" }} wrap /></span>
              <span className="shrink-0 tabular-nums">{formatVND(item.spent)}</span>
              <DashboardChartLinkHint title={item.name} titleIcon={<CategoryIcon category={{ name: item.name, type: "expense" }} size="inline" />} rows={hintRowsFor(item)} note={statusFor(item)} />
            </Link>
          ))}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62] pt-2">
        <span className="text-[11px] font-semibold text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Di chuột để xem số liệu · Chạm danh mục để xem giao dịch</span>
        <Link href={buildBudgetsHref()} className="inline-flex min-h-9 items-center gap-1 text-[12px] font-bold text-[#336C9C] [html[data-theme=dark]_&]:text-[#A5D7FF] hover:text-[#2874BC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
          Xem ngân sách <ArrowUpRight size={13} />
        </Link>
      </div>
    </div>
  );
}

type WalletDonutInteractionState = {
  hoveredWalletId: string | null;
  selectedWalletId: string | null;
};

type WalletDonutInteractionAction =
  | { type: "hover"; walletId: string }
  | { type: "leave"; walletId: string }
  | { type: "toggle"; walletId: string }
  | { type: "dismiss" };

export const INITIAL_WALLET_DONUT_INTERACTION: WalletDonutInteractionState = {
  hoveredWalletId: null,
  selectedWalletId: null,
};

/** A transient hover never overwrites a pinned selection. */
export function reduceWalletDonutInteraction(
  state: WalletDonutInteractionState,
  action: WalletDonutInteractionAction,
): WalletDonutInteractionState {
  switch (action.type) {
    case "hover":
      return { ...state, hoveredWalletId: action.walletId };
    case "leave":
      return state.hoveredWalletId === action.walletId
        ? { ...state, hoveredWalletId: null }
        : state;
    case "toggle":
      return {
        hoveredWalletId: null,
        selectedWalletId: state.selectedWalletId === action.walletId ? null : action.walletId,
      };
    case "dismiss":
      return INITIAL_WALLET_DONUT_INTERACTION;
  }
}

export function getWalletDonutTooltipId(state: WalletDonutInteractionState) {
  return state.hoveredWalletId ?? state.selectedWalletId;
}

/** An aggregate has no single institution; do not assign it a cash or bank logo. */
function WalletChartLogo({ wallet }: { wallet: { name: string; type?: Wallet["type"] } }) {
  if (wallet.type) {
    return <WalletBrandLogo wallet={{ name: wallet.name, type: wallet.type }} size="xs" />;
  }
  return (
    <span data-dashboard-wallet-group-logo="true" aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 [html[data-theme=dark]_&]:bg-[#29465D] [html[data-theme=dark]_&]:text-[#B6CBDD]">
      <WalletIcon size={12} />
    </span>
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
  const [interaction, dispatchInteraction] = useReducer(reduceWalletDonutInteraction, INITIAL_WALLET_DONUT_INTERACTION);
  const { selectedWalletId, hoveredWalletId } = interaction;
  const donutRef = useRef<HTMLDivElement>(null);
  const selectedWallet = segments.find((wallet) => wallet.id === selectedWalletId);
  const activeWallet = segments.find((wallet) => wallet.id === getWalletDonutTooltipId(interaction)) ?? selectedWallet;
  const isPinnedTooltip = activeWallet !== undefined && activeWallet.id === selectedWalletId;
  const toggleWallet = (walletId: string) => dispatchInteraction({ type: "toggle", walletId });
  const dismissTooltip = () => dispatchInteraction({ type: "dismiss" });

  useEffect(() => {
    if (selectedWalletId === null) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !donutRef.current?.contains(event.target)) {
        dispatchInteraction({ type: "dismiss" });
      }
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [selectedWalletId]);

  const gradient = "conic-gradient(" + segments.map((segment) =>
    segment.color + " " + segment.startPercent + "% " + segment.endPercent + "%",
  ).join(", ") + ")";

  return (
    <div data-dashboard-visual-chart="wallets" className="mt-3 flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex min-w-0 justify-center py-2">
        <div
          ref={donutRef}
          role="group"
          data-dashboard-wallet-donut="true"
          aria-label={"Phân bổ tổng số dư dương " + formatVND(total) + ". Di chuột hoặc chọn một phần biểu đồ để xem chi tiết."}
          onKeyDown={(event) => {
            if (event.key === "Escape" && (selectedWalletId !== null || hoveredWalletId !== null)) {
              event.preventDefault();
              dismissTooltip();
            }
          }}
          className="relative aspect-square w-full max-w-[248px] shrink-0 rounded-full sm:max-w-[260px]"
          style={{ backgroundImage: gradient }}
        >
          <div className="pointer-events-none absolute inset-[20%] flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full bg-white px-2 text-center [html[data-theme=dark]_&]:bg-[#172734]">
            {!activeWallet ? (
              <>
                <p className="text-[10px] font-semibold leading-4 text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD] sm:text-[11px]">Tổng số dư dương</p>
                <p data-dashboard-polish-amount="true" data-dashboard-wallet-total="true" className="max-w-full break-words text-[clamp(16px,4.4vw,22px)] font-extrabold leading-tight tracking-tight tabular-nums text-[#1D5DB5] [html[data-theme=dark]_&]:text-[#93C5FD]">{formatVND(total)}</p>
              </>
            ) : null}
          </div>
          <svg viewBox="0 0 100 100" role="group" aria-label="Chọn ví trên biểu đồ" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            {segments.map((wallet) => {
              const selected = selectedWallet?.id === wallet.id;
              const active = activeWallet?.id === wallet.id;
              const description = wallet.name + ": " + formatVND(wallet.balance) + ", " + formatWalletShare(wallet.sharePercent) + " tổng số dư dương";
              return (
                <path
                  key={wallet.id}
                  data-dashboard-wallet-segment={wallet.id}
                  d={getDashboardWalletDonutSlicePath(wallet.startPercent, wallet.endPercent)}
                  fillRule="evenodd"
                  pointerEvents="fill"
                  role="button"
                  tabIndex={0}
                  aria-label={description}
                  aria-pressed={selected}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse" || event.pointerType === "pen") {
                      dispatchInteraction({ type: "hover", walletId: wallet.id });
                    }
                  }}
                  onPointerLeave={() => dispatchInteraction({ type: "leave", walletId: wallet.id })}
                  onClick={() => toggleWallet(wallet.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggleWallet(wallet.id);
                    }
                  }}
                  strokeWidth={1}
                  className={"cursor-pointer outline-none transition-[fill,stroke] focus:outline-none focus-visible:outline-none focus-visible:stroke-white focus-visible:fill-white/20 " +
                    (active ? "fill-white/20 stroke-transparent" : "fill-transparent stroke-transparent")}
                />
              );
            })}
          </svg>
          {activeWallet ? (
            <div
              data-dashboard-wallet-tooltip="true"
              data-tooltip-mode={isPinnedTooltip ? "pinned" : "hover"}
              className="pointer-events-none absolute left-1/2 top-1/2 z-10 w-max max-w-[78%] -translate-x-1/2 -translate-y-1/2"
            >
              <DashboardChartTooltip
                title={activeWallet.name}
                titleIcon={<WalletChartLogo wallet={activeWallet} />}
                rows={[
                  { label: "Số dư", value: formatVND(activeWallet.balance), color: activeWallet.color },
                  { label: "Tỷ trọng", value: formatWalletShare(activeWallet.sharePercent) },
                ]}
                note="Trong tổng số dư dương"
                className={isPinnedTooltip ? "pr-8" : ""}
              />
              {isPinnedTooltip ? (
                <button
                  type="button"
                  onClick={dismissTooltip}
                  aria-label={"Đóng chi tiết " + activeWallet.name}
                  className="pointer-events-auto absolute right-1 top-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[var(--finance-text-secondary)] hover:bg-[var(--finance-surface-muted)] outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          ) : null}
          <span role="status" className="sr-only">{selectedWallet ? selectedWallet.name + ": " + formatVND(selectedWallet.balance) + ", " + formatWalletShare(selectedWallet.sharePercent) + " tổng số dư dương" : "Tổng số dư dương " + formatVND(total)}</span>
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
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse" || event.pointerType === "pen") dispatchInteraction({ type: "hover", walletId: wallet.id });
            }}
            onPointerLeave={() => dispatchInteraction({ type: "leave", walletId: wallet.id })}
            className="group grid min-h-10 min-w-0 grid-cols-[minmax(0,1fr)_auto_3rem] items-center gap-x-2 rounded-md px-1 py-1.5 transition-colors hover:bg-blue-50/60 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3987E8] [html[data-theme=dark]_&]:hover:bg-[#29465D]"
          >
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span aria-hidden="true" data-dashboard-wallet-swatch="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: wallet.color }} />
              <WalletChartLogo wallet={wallet} />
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
        <span className="text-[11px] font-semibold text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Di chuột hoặc chạm biểu đồ để xem số dư · Chọn tên ví để xem chi tiết</span>
        <Link href={buildWalletsHref()} className="inline-flex min-h-9 items-center gap-1 text-[12px] font-bold text-[#336C9C] hover:text-[#2874BC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 [html[data-theme=dark]_&]:text-[#A5D7FF]">
          Xem tất cả ví <ArrowUpRight size={13} />
        </Link>
      </div>
    </div>
  );
}

/** One shared monetary bar plot on both mobile and desktop. */
function ExpenseCategoryBarChart({
  rows,
  total,
}: {
  rows: ExpenseSlice[];
  total: number;
}) {
  const scale = getDashboardExpenseBarScale(rows);
  if (!(scale > 0) || !(total > 0)) return null;

  const unit = scale >= 1_000_000_000 ? { divisor: 1_000_000_000, label: "tỷ đồng" }
    : scale >= 1_000_000 ? { divisor: 1_000_000, label: "triệu đồng" }
      : scale >= 1_000 ? { divisor: 1_000, label: "nghìn đồng" }
        : { divisor: 1, label: "đồng" };
  const tick = (value: number) => (value / unit.divisor).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  return (
    <figure data-dashboard-expense-chart="horizontal" data-dashboard-expense-scale={scale} aria-label="Biểu đồ chi tiêu theo danh mục" className="min-w-0">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11px] font-semibold leading-4 text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">
        <span>Tỷ trọng trong tổng chi</span>
        <span>Số tiền ({unit.label})</span>
      </figcaption>
      <div data-dashboard-expense-axis="true" className="grid w-full min-w-0 grid-cols-3 border-b border-[#DCE7F0] pb-1 text-[10px] font-semibold tabular-nums text-[#607A91] [html[data-theme=dark]_&]:border-[#344E62] [html[data-theme=dark]_&]:text-[#B6CBDD] sm:text-[11px]" aria-label={"Trục tiền từ 0 đến " + formatVND(scale)}>
        <span>0</span>
        <span className="text-center">{tick(scale / 2)}</span>
        <span className="text-right">{tick(scale)}</span>
      </div>
      <div data-dashboard-expense-plot="true" role="list" aria-label="Chi tiêu theo danh mục" className="grid gap-0.5">
        {rows.map((item, index) => {
          const share = item.value / total * 100;
          const color = EXPENSE_COLORS[index % EXPENSE_COLORS.length];
          return (
            <div
              key={item.name + index}
              data-dashboard-expense-bar-row="true"
              role="listitem"
              aria-label={item.name + ": " + formatVND(item.value) + ", " + Math.round(share) + "% tổng chi" + (item.aggregateCount ? ", gộp " + item.aggregateCount + " danh mục" : "")}
              className="grid min-h-12 min-w-0 content-start gap-1 py-1.5"
            >
              <DashboardChartDatum
                title={item.name}
                titleIcon={<CategoryIcon category={{ name: item.name, type: "expense" }} size="inline" />}
                rows={[
                  { label: "Đã chi", value: formatVND(item.value), color },
                  { label: "Tỷ trọng", value: share.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" },
                ]}
                note={item.aggregateCount ? "Gộp " + item.aggregateCount + " danh mục còn lại" : undefined}
                className="grid gap-1"
              >
              <div data-dashboard-expense-row-label="true" className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,46%)] items-start gap-x-2">
                <div className="min-w-0">
                  <span data-dashboard-expense-name="true" className="block min-w-0 whitespace-normal break-words text-[12px] font-bold leading-4 text-[#294A66] [html[data-theme=dark]_&]:text-[#E0EEF9] sm:text-[13px]"><CategoryLabel category={{ name: item.name, type: "expense" }} wrap /></span>
                  {item.aggregateCount ? <span data-dashboard-expense-aggregate="true" className="block text-[10px] font-medium leading-3 text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Gộp {item.aggregateCount} danh mục còn lại</span> : null}
                </div>
                <div className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-1.5 gap-y-0 text-right">
                  <span data-dashboard-expense-amount="true" className="block min-w-0 break-words text-[12px] font-semibold leading-4 tabular-nums text-[#476881] [html[data-theme=dark]_&]:text-[#D9E8F5] sm:text-[13px]">{formatVND(item.value)}</span>
                  <span data-dashboard-expense-percent="true" className="min-w-[4ch] shrink-0 text-[11px] font-bold leading-4 tabular-nums text-[#285D8B] [html[data-theme=dark]_&]:text-[#A5D7FF]">{Math.round(share)}%</span>
                </div>
              </div>
              <div data-dashboard-expense-bar-band="true" aria-hidden="true" className="relative flex h-5 w-full min-w-0 items-center border-x border-[#E0EAF3] [html[data-theme=dark]_&]:border-[#344E62]">
                <span className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-[#DCE7F0] [html[data-theme=dark]_&]:border-[#344E62]" />
                <span data-dashboard-expense-bar="true" className="relative h-3.5 rounded-r-sm sm:h-4" style={{ width: item.value / scale * 100 + "%", backgroundColor: color }} />
              </div>
              </DashboardChartDatum>
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-[10px] font-medium leading-4 text-[#607A91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Tỷ lệ hiển thị được làm tròn đến số nguyên.</p>
    </figure>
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
    (largest, item, index) => !item.aggregateCount && item.value > (expenses[largest]?.value ?? -1) ? index : largest,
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
        icon={<BarChart3 size={18} />}
        insight="cash-flow"
        className="flex min-w-0 flex-col lg:col-span-7"
      >
        {cashFlowReady && cashFlowChart ? (
          <div data-dashboard-visual-chart="cash-flow" className="flex min-w-0 flex-1 flex-col">
            {cashFlowTotals ? (
              <div data-dashboard-cashflow-summary="true" className="mt-2.5 min-w-0 rounded-2xl border border-[#DCEAF9] bg-[#F5F9FF] px-3 py-2.5 [html[data-theme=dark]_&]:border-[#35566C] [html[data-theme=dark]_&]:bg-[#21394C]">
                <div data-dashboard-cashflow-metric="net" className="min-w-0">
                  <p className="text-[11px] font-bold leading-4 text-[#54708B] [html[data-theme=dark]_&]:text-[#B6CBDD]">Dòng tiền ròng</p>
                  <strong data-dashboard-cashflow-amount="net" className={"mt-0.5 block min-w-0 break-words text-[clamp(19px,5.6vw,24px)] font-extrabold leading-tight tracking-tight tabular-nums " + (cashFlowTotals.netCashMovement !== null && cashFlowTotals.netCashMovement < 0 ? "text-[#C8536A] [html[data-theme=dark]_&]:text-[#FF93A3]" : "text-[#2874BF] [html[data-theme=dark]_&]:text-[#A5D7FF]")}>{cashFlowTotals.netCashMovement === null ? "—" : formatVND(cashFlowTotals.netCashMovement)}</strong>
                </div>
                <div className="mt-2 grid min-w-0 grid-cols-2 gap-2 border-t border-[#DCEAF9] pt-2 [html[data-theme=dark]_&]:border-[#35566C]">
                  {([
                    { key: "in", label: "Thu vào", amount: cashFlowTotals.cashIn, dot: "bg-[#34D399]", tone: "text-[#158364] [html[data-theme=dark]_&]:text-[#77DCC0]" },
                    { key: "out", label: "Chi ra", amount: cashFlowTotals.cashOut, dot: "bg-[#FB7185]", tone: "text-[#C8536A] [html[data-theme=dark]_&]:text-[#FF93A3]" },
                  ] as const).map((metric) => (
                    <div data-dashboard-cashflow-metric={metric.key} key={metric.key} className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold leading-4 text-[#54708B] [html[data-theme=dark]_&]:text-[#B6CBDD]"><span aria-hidden="true" className={"size-2 shrink-0 rounded-full " + metric.dot} />{metric.label}</p>
                      <strong data-dashboard-cashflow-amount={metric.key} className={"mt-0.5 block min-w-0 break-words text-[13px] font-extrabold leading-5 tracking-tight tabular-nums sm:text-[14px] " + metric.tone}>{metric.amount === null ? "—" : formatVND(metric.amount)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <div data-dashboard-insight-surface="cash-flow" className="mt-2.5 flex min-w-0 flex-1 flex-col rounded-[14px] bg-transparent">
              <DashboardCashFlowExplorer key={year} year={year} data={cashFlowData ?? []}>
                {cashFlowChart}
              </DashboardCashFlowExplorer>
            </div>
          </div>
        ) : (
          <div className="mt-4"><LoadingChart height="h-64" /></div>
        )}
      </ChartCard>

      <ChartCard title="Chi tiêu theo danh mục" hint={monthMode ? "Tháng " + month + "/" + year : "Năm " + year} icon={<ChartPie size={18} />} insight="expenses" className="flex min-w-0 flex-col lg:col-span-5">
        {!spendingReady ? (
          <div className="mt-4"><LoadingChart /></div>
        ) : totalExpense <= 0 ? (
          <div className="mt-4"><EmptyChart>Chưa có khoản chi thực tế trong kỳ</EmptyChart></div>
        ) : (
          <div data-dashboard-visual-chart="expenses" className="mt-2.5 flex min-w-0 flex-1 flex-col gap-3">
            <div
              data-dashboard-expense-summary="true"
              className="min-w-0 rounded-xl border border-[#DEEAF5] bg-[#F5F9FF] px-3 py-2.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p className="text-[11px] font-semibold leading-4 text-[#607B91] [html[data-theme=dark]_&]:text-[#B6CBDD]">Tổng chi thực tế</p>
                <span data-dashboard-expense-group-count="true" className="text-[10px] font-medium leading-4 text-[#607B91] [html[data-theme=dark]_&]:text-[#B6CBDD]">
                  {otherExpenseCount > 0 ? (expenses.length - 1) + " nhóm chính + Khác" : expenses.length + " nhóm chi tiêu"}
                </span>
              </div>
              <div data-dashboard-expense-total-line="true" className="mt-0.5 flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p
                  data-dashboard-expense-total="true"
                  className="min-w-0 break-words text-[clamp(19px,5.6vw,24px)] font-extrabold leading-tight tracking-tight tabular-nums text-[#183C5A]"
                >
                  {formatVND(totalExpense)}
                </p>
                <p data-dashboard-expense-income-share="true" className="text-[11px] font-bold leading-4 text-[#37688A] [html[data-theme=dark]_&]:text-[#A5D7FF]">{incomeShare(totalExpense)}</p>
              </div>
              {dominantExpense ? (
                <p data-dashboard-expense-primary="true" className="mt-1 flex min-w-0 items-start gap-1.5 text-[11px] font-medium leading-4 text-[#5A7289]">
                  <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full" style={{ backgroundColor: EXPENSE_COLORS[dominantExpenseIndex % EXPENSE_COLORS.length] }} />
                  <span className="min-w-0 break-words">
                    Chi nhiều nhất: <strong className="font-extrabold text-[#315979]">{dominantExpense.name}</strong> · {dominantExpenseShare}% tổng chi
                  </span>
                </p>
              ) : null}
              <div data-dashboard-expense-planning-summary="true" className="mt-2 grid min-w-0 grid-cols-2 gap-x-2 border-t border-[#DCEAF9] pt-2 [html[data-theme=dark]_&]:border-[#35566C]">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold leading-4 text-[#456B91] [html[data-theme=dark]_&]:text-[#A5D7FF]">Chi tiêu cố định</p>
                  <p data-dashboard-expense-fixed="true" className="mt-0.5 min-w-0 break-words text-[13px] font-extrabold leading-5 tracking-tight tabular-nums text-[#24537D] [html[data-theme=dark]_&]:text-[#CCE6FF] sm:text-[14px]">{formatVND(fixedExpense)}</p>
                  <p className="text-[11px] leading-4 font-medium text-[#5D7992] [html[data-theme=dark]_&]:text-[#B6CBDD]">{incomeShare(fixedExpense)}</p>
                </div>
                <div className="min-w-0 border-l border-[#DCEAF9] pl-2 [html[data-theme=dark]_&]:border-[#35566C]">
                  <p className="text-[11px] font-bold leading-4 text-[#98633E] [html[data-theme=dark]_&]:text-[#FFD2A8]">Chi tiêu biến đổi</p>
                  <p data-dashboard-expense-variable="true" className="mt-0.5 min-w-0 break-words text-[13px] font-extrabold leading-5 tracking-tight tabular-nums text-[#87532F] [html[data-theme=dark]_&]:text-[#FFD2A8] sm:text-[14px]">{formatVND(variableExpense)}</p>
                  <p className="text-[11px] leading-4 font-medium text-[#8A6952] [html[data-theme=dark]_&]:text-[#D9C0AA]">{incomeShare(variableExpense)}</p>
                </div>
                {totalExpense > fixedExpense + variableExpense ? (
                  <p data-dashboard-expense-unclassified="true" className="col-span-2 mt-1.5 text-[11px] font-medium leading-4 text-[#657C90] [html[data-theme=dark]_&]:text-[#B6CBDD]">
                    Chi tiêu chưa thuộc nhóm cố định/biến đổi: {formatVND(totalExpense - fixedExpense - variableExpense)}
                  </p>
                ) : null}
              </div>
            </div>

            <ExpenseCategoryBarChart rows={expenses} total={totalExpense} />
          </div>
        )}
      </ChartCard>
    </div>
  );
}
