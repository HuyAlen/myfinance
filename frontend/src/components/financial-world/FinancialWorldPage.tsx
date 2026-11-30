"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Map as MapIcon, RotateCcw } from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { loadFinancialLandscape } from "./loadFinancialLandscape";
import type { FinancialLandscape } from "./financialLandscapeModel";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { DEFAULT_FINANCIAL_WORLD_ZONE, FINANCIAL_WORLD_ZONES, getFinancialWorldZone, type FinancialWorldZoneId } from "./financialWorldZones";

type LoadState = { kind: "loading" | "error" } | { kind: "ready"; data: FinancialLandscape };

type Metric = { value: string; sub: string; warning?: boolean };

function getMetrics(data: FinancialLandscape, id: FinancialWorldZoneId): Metric {
  const { balance, flow, goals, budgets } = data;
  switch (id) {
    case "overview": return { value: formatVND(balance.netWorth), sub: "Tổng tài sản " + formatVND(balance.totalAssets), warning: balance.netWorth < 0 };
    case "wallets": return { value: formatVND(balance.liquidAssets), sub: "Ví, ngân hàng, ví điện tử" };
    case "savings": return { value: formatVND(balance.savings), sub: "Quỹ dự phòng " + formatVND(data.emergencyFund) };
    case "investments": return { value: formatVND(balance.investments + balance.forex), sub: data.forexFallbackCount > 0 ? "Forex: có tài khoản tạm tính theo vốn nạp ròng" : "Bao gồm Forex" };
    case "cashflow": return { value: formatVND(flow.operatingNetCashFlow), sub: "Thu " + formatVND(flow.income) + " · Chi " + formatVND(flow.realExpense), warning: flow.operatingNetCashFlow < 0 };
    case "budgets": return budgets === null
      ? { value: "Chọn kỳ tháng", sub: "Hạn mức tính theo tháng" }
      : budgets.count === 0
        ? { value: "Chưa lập ngân sách", sub: "Không có hạn mức trong tháng" }
        : { value: budgets.over + "/" + budgets.count + " vượt mức", sub: budgets.atLimit + " chạm mức · " + budgets.near + " gần mức", warning: budgets.over > 0 || budgets.atLimit > 0 || budgets.near > 0 };
    case "debts": return { value: formatVND(balance.totalDebt), sub: balance.totalAssets > 0 ? "Tỷ lệ nợ/tài sản " + balance.debtRatio + "%" : "Chưa xác định tỷ lệ nợ/tài sản" };
    case "goals": return goals.progress === null
      ? { value: "Chưa có mục tiêu", sub: "Thêm mục tiêu tích lũy" }
      : { value: goals.progress + "%", sub: goals.completed + "/" + goals.count + " mục tiêu hoàn thành" };
  }
}

const buttonClass = "min-h-11 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 text-xs font-bold text-[var(--finance-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]";

export function FinancialLandscapeView({ state, period, hidden, selected, onSelect, onToggle, onRefresh }: {
  state: LoadState;
  period: string;
  hidden: boolean;
  selected: FinancialWorldZoneId;
  onSelect: (id: FinancialWorldZoneId) => void;
  onToggle: () => void;
  onRefresh: () => void;
}) {
  const data = state.kind === "ready" ? state.data : null;
  const active = getFinancialWorldZone(selected);
  const flow = !data || hidden || data.flow.operatingNetCashFlow === 0 ? "neutral" : data.flow.operatingNetCashFlow > 0 ? "positive" : "negative";
  const visibleMetric = (id: FinancialWorldZoneId): Metric => {
    if (hidden) return { value: "••••••", sub: "Đã ẩn số liệu" };
    if (!data) return { value: "—", sub: state.kind === "error" ? "Chưa tải được" : "Đang tải dữ liệu" };
    return getMetrics(data, id);
  };
  const activeMetric = visibleMetric(active.id);

  return (
    <div data-financial-world="true" data-financial-landscape="true" className="min-w-0 space-y-4 pb-24 md:pb-0">
      <header className="flex flex-wrap items-start justify-between gap-3 rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-4 sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--finance-surface-muted)] text-[var(--finance-primary)]"><MapIcon size={22} aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--finance-primary)]">TOÀN CẢNH · 3D</p>
            <h1 className="mt-1 text-xl font-black text-[var(--finance-text)] sm:text-2xl">Bức tranh tài chính</h1>
            <p className="mt-1 text-xs leading-5 text-[var(--finance-text-secondary)]">Nhìn một bức tranh, hiểu toàn bộ tài chính của bạn.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onToggle} aria-pressed={hidden} aria-label={hidden ? "Hiện số liệu" : "Ẩn số liệu"} className={buttonClass + " inline-flex items-center gap-2"}>{hidden ? <Eye size={16} /> : <EyeOff size={16} />}{hidden ? "Hiện số liệu" : "Ẩn số liệu"}</button>
          <button type="button" onClick={onRefresh} disabled={state.kind === "loading"} className={buttonClass + " inline-flex items-center gap-2 disabled:opacity-50"}><RotateCcw size={15} aria-hidden="true" /> Làm mới</button>
        </div>
        <div className="flex w-full flex-wrap gap-x-4 gap-y-1 border-t border-[var(--finance-border)] pt-3 text-xs text-[var(--finance-text-secondary)]">
          <span><strong className="text-[var(--finance-text)]">Dòng tiền:</strong> {period}</span>
          <span><strong className="text-[var(--finance-text)]">Tài sản, nợ, mục tiêu:</strong> hiện tại</span>
        </div>
      </header>
      {state.kind !== "ready" && <p role="status" className="rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-3 text-sm text-[var(--finance-text-secondary)]">{state.kind === "error" ? "Chưa tải được bức tranh tài chính. Kiểm tra kết nối và chọn Làm mới." : "Đang tải dữ liệu tài chính…"}</p>}
      <section aria-label="Bức tranh tài chính 3D" aria-busy={state.kind === "loading"} className="relative min-w-0 rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface-soft)] p-2 sm:p-3">
        <div className="relative min-w-0">
          <FinancialLandscapeScene flow={flow} budgetWarning={Boolean(!hidden && data?.budgets && data.budgets.over > 0)} />
          <div role="group" aria-label="Chỉ số tài chính" className="mt-2 grid min-w-0 grid-cols-2 gap-2 xl:absolute xl:inset-4 xl:mt-0 xl:grid-cols-3 xl:grid-rows-3 xl:items-center xl:gap-3 xl:pointer-events-none">
            {FINANCIAL_WORLD_ZONES.map((zone) => {
              const metric = visibleMetric(zone.id);
              return (
                <button key={zone.id} type="button" data-financial-world-zone={zone.id} aria-pressed={selected === zone.id} onClick={() => onSelect(zone.id)}
                  className={zone.position + " min-h-11 min-w-0 rounded-2xl border px-2.5 py-3 text-left shadow-sm xl:pointer-events-auto xl:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)] sm:px-3 " + (selected === zone.id ? "border-[var(--finance-primary)] ring-1 ring-inset ring-[var(--finance-primary)] bg-[var(--finance-surface)]" : "border-[var(--finance-border)] bg-[var(--finance-surface)]")}>
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--finance-text-secondary)] sm:text-xs"><span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--finance-surface-muted)] text-[var(--finance-primary)]">{zone.marker}</span>{zone.label}</span>
                  <strong className={"mt-1 block break-words text-sm font-black tabular-nums leading-snug sm:text-lg " + (metric.warning ? "text-rose-600 dark:text-rose-400" : "text-[var(--finance-text)]")}>{metric.value}</strong>
                  <span className="mt-1 block break-words text-[10px] leading-4 text-[var(--finance-text-secondary)] sm:text-xs">{metric.sub}</span>
                </button>
              );
            })}
          </div>
        </div>
        <p className="px-2 pb-1 pt-3 text-[11px] leading-5 text-[var(--finance-text-secondary)]">Dòng sông đổi màu theo dòng tiền ròng (xanh: dương, cam: âm, trung tính: bằng 0 hoặc chưa có số liệu). Đèn cảnh báo hiện khi có ngân sách vượt mức. Kích thước phong cảnh chỉ mang tính minh họa.</p>
      </section>
      <section aria-label="Chi tiết vùng đang chọn" className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-4 sm:p-5">
        <div aria-live="polite" className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[var(--finance-text-secondary)]">Khu vực {active.marker} · {active.label}</p>
          <h2 className="mt-1 break-words text-lg font-black text-[var(--finance-text)]">{activeMetric.value}</h2>
          <p className="mt-1 text-xs leading-5 text-[var(--finance-text-secondary)]">{active.description}</p>
        </div>
        <Link data-financial-world-open={active.id} href={active.href} prefetch={false} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]">Mở khu vực <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
      <nav aria-label="Các chức năng tài chính" className="flex flex-wrap gap-2">
        {FINANCIAL_WORLD_ZONES.map((zone) => <Link key={zone.id} data-financial-world-list-link={zone.id} href={zone.href} prefetch={false} className={buttonClass}>{zone.label}</Link>)}
        <Link href="/recurring" prefetch={false} className={buttonClass}>Định kỳ</Link>
        <Link href="/reports" prefetch={false} className={buttonClass}>Báo cáo</Link>
      </nav>
    </div>
  );
}

function LandscapeLoad({ userId, ownerId, start, end, budgetMonth, period, hidden, onToggle }: {
  userId: string; ownerId: string; start: string; end: string; budgetMonth: string | null;
  period: string; hidden: boolean; onToggle: () => void;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [selected, setSelected] = useState<FinancialWorldZoneId>(DEFAULT_FINANCIAL_WORLD_ZONE);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled) {
        cancelled = true;
        setState({ kind: "error" });
      }
    }, 20000);
    void loadFinancialLandscape({ userId, ownerId, start, end, budgetMonth }).then(
      (data) => { if (!cancelled) setState({ kind: "ready", data }); },
      () => { if (!cancelled) setState({ kind: "error" }); },
    ).finally(() => window.clearTimeout(timeout));
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [userId, ownerId, start, end, budgetMonth, generation]);
  function refresh() {
    setState({ kind: "loading" });
    setGeneration((value) => value + 1);
  }
  useRealtimeTable(["wallets", "savings", "saving_transactions", "transactions", "categories", "investments", "forex_accounts", "forex_cash_transactions", "debts", "goals", "budgets"], refresh);
  return <FinancialLandscapeView state={state} period={period} hidden={hidden} selected={selected} onSelect={setSelected} onToggle={onToggle} onRefresh={refresh} />;
}

export default function FinancialWorldPage() {
  const { user } = useAuth();
  const { financeOwnerUserId, activeWorkspace, loading, error } = useHousehold();
  const { dateRange, filterMode, selectedMonth, filterLabel } = useDateFilter();
  const [hidden, setHidden] = useState(false);
  const toggle = () => setHidden((value) => !value);
  if (loading || error || !user?.id || !financeOwnerUserId) {
    return <FinancialLandscapeView state={{ kind: error ? "error" : "loading" }} period={filterLabel} hidden={hidden} selected="overview" onSelect={() => {}} onToggle={toggle} onRefresh={() => {}} />;
  }
  // Remount on scope or period changes so a previous household or date range
  // can never be painted with the new scope's labels, even for one render.
  return <LandscapeLoad key={JSON.stringify([user.id, financeOwnerUserId, activeWorkspace?.householdId, dateRange.startDate, dateRange.endDate, filterMode])}
    userId={user.id} ownerId={financeOwnerUserId} start={dateRange.startDate} end={dateRange.endDate}
    budgetMonth={filterMode === "month" ? selectedMonth : null} period={filterLabel} hidden={hidden} onToggle={toggle} />;
}
