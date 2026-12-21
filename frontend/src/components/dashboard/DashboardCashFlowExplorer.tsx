"use client";

import { useMemo, useRef, useState, type ReactNode, type PointerEvent, type KeyboardEvent } from "react";
import { DashboardChartTooltip, useDashboardChartSelection } from "./DashboardChartTooltip";
import type { CashFlowChartPoint } from "./CashFlowChart";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { buildOperatingFlowModel, getOperatingFlowMonthOptions, getOperatingFlowPeriod, type OperatingFlowModel } from "./DashboardOperatingFlowModel";

type Metric = "in" | "out" | "net";
const control = "min-h-11 min-w-0 rounded-lg border border-[var(--finance-border)] px-3 py-2 text-xs font-bold text-[var(--finance-text)] outline-none focus:outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]";
const selectedStyle = " bg-[var(--finance-surface-muted)] ring-1 ring-inset ring-[var(--finance-primary)]";

/** Static proportional ribbons: comparison of totals, never a transaction trace. */
function OperatingFlowDiagram({ model, metric }: { model: Extract<OperatingFlowModel, { state: "ready" }>; metric: Metric }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const selection = useDashboardChartSelection(rootRef);
  const parts = {
    matched: { title: "Phần thu – chi tương ứng", value: Math.min(model.cashIn, model.cashOut) },
    gap: { title: model.direction === "shortfall" ? "Phần chi vượt thu" : "Thặng dư thu – chi", value: Math.abs(model.netCashMovement) },
    income: { title: "Thu vào", value: model.cashIn },
    expense: { title: "Chi ra", value: model.cashOut },
  };
  const active = selection.activeKey ? parts[selection.activeKey as keyof typeof parts] : null;
  function partProps(key: keyof typeof parts) {
    const part = parts[key];
    return {
      "data-dashboard-flow-part": key,
      role: "button" as const,
      tabIndex: 0,
      "aria-label": part.title + ": " + formatVND(part.value),
      "aria-pressed": selection.pinnedKey === key,
      onPointerEnter: (event: PointerEvent<SVGElement>) => selection.preview(key, event.pointerType),
      onPointerLeave: () => selection.leave(key),
      onClick: () => selection.toggle(key),
      onKeyDown: (event: KeyboardEvent<SVGElement>) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selection.toggle(key); }
        else if (event.key === "Escape") { event.preventDefault(); selection.dismiss(); }
      },
      className: "cursor-pointer outline-none focus:outline-none focus-visible:outline-none focus-visible:stroke-[#3987E8] focus-visible:stroke-2 " + (selection.activeKey === key ? "brightness-110" : ""),
    };
  }
  const top = 8;
  const height = 72;
  const match = height * model.matchedShare;
  const gap = height * model.gapShare;
  const split = top + match;
  const end = split + gap;
  const incomeHeight = model.direction === "shortfall" ? match : match + gap;
  const expenseHeight = model.direction === "surplus" ? match : match + gap;
  const ribbon = (y: number, h: number, offset: number) =>
    `M 18 ${y} C 102 ${y}, 198 ${y + offset}, 282 ${y + offset} L 282 ${y + offset + h} C 198 ${y + offset + h}, 102 ${y + h}, 18 ${y + h} Z`;
  return (
    <div ref={rootRef} className="min-w-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-3">
      <div className="flex justify-between gap-2 text-xs font-bold text-[var(--finance-text-secondary)]">
        <span>Thu vào</span><span className="text-right">Chi ra / chênh lệch</span>
      </div>
      <div className="relative min-w-0">
      <svg viewBox="0 0 300 100" className="block h-auto w-full" role="group" aria-label="Biểu đồ luồng tiền">
        {match > 0 && <path {...partProps("matched")} d={ribbon(top, match, 0)} fill="#5B9BD5" opacity={metric === "net" ? 0.34 : 0.82} /> }
        {gap > 0 && model.direction === "surplus" && (
          <path {...partProps("gap")} d={ribbon(split, gap, 8)} fill="#37A887" opacity={metric === "net" ? 0.92 : 0.56} />
        )}
        {gap > 0 && model.direction === "shortfall" && (
          <path {...partProps("gap")} d={ribbon(split, gap, 0)} fill="#D69A45" fillOpacity={metric === "net" ? 0.35 : 0.18} stroke="#C28228" strokeWidth="1" strokeDasharray="4 3" />
        )}
        {incomeHeight > 0 && <rect {...partProps("income")} x="10" y={top} width="8" height={incomeHeight} rx="2" fill="#279B79" /> }
        {expenseHeight > 0 && <rect {...partProps("expense")} x="282" y={top} width="8" height={expenseHeight} rx="2" fill="#CF6578" /> }
        {gap > 0 && model.direction === "surplus" && <rect x="282" y={split + 8} width="8" height={gap} rx="2" fill="#37A887" /> }
        {gap > 0 && model.direction === "shortfall" && <rect x="10" y={split} width="8" height={end - split} rx="2" fill="none" stroke="#C28228" strokeDasharray="3 2" /> }
      </svg>
      {active && <DashboardChartTooltip title={active.title} rows={[{ label: "Số tiền", value: formatVND(active.value) }]} className="absolute right-0 top-0 z-20 w-max max-w-full" />}
      </div>
      <p className="text-[11px] leading-relaxed text-[var(--finance-text-secondary)]">
        Độ dày dải biểu thị tỷ lệ thu và chi trên cùng một thang đo. Không truy vết tiền từ từng giao dịch.
        {model.direction === "shortfall" && " Dải nét đứt là phần chi vượt thu, không phải một nguồn tiền thực tế."}
      </p>
    </div>
  );
}

export default function DashboardCashFlowExplorer({ year, data, children }: { year: number; data: CashFlowChartPoint[]; children: ReactNode }) {
  const [view, setView] = useState<"trend" | "flow">("trend");
  const [period, setPeriod] = useState("year");
  const [metric, setMetric] = useState<Metric>("net");
  // The optional flow view does no aggregation while the default chart is visible.
  const options = useMemo(() => view === "flow" ? getOperatingFlowMonthOptions(data) : [], [data, view]);
  const model = useMemo(() => view === "flow" ? buildOperatingFlowModel(getOperatingFlowPeriod(data, period)) : null, [data, period, view]);
  const periodLabel = period === "year" ? `Năm ${year} (đến tháng có dữ liệu)` : `${options.find((item) => item.value === period)?.label ?? "Tháng không còn dữ liệu"} / ${year}`;
  const missingPeriod = period !== "year" && !options.some((item) => item.value === period);
  return (
    <div data-dashboard-operating-flow="true" className="flex min-w-0 flex-1 flex-col gap-2">
      <div data-dashboard-cash-flow-tabs="true" role="group" aria-label="Chế độ hiển thị dòng tiền" className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface-muted)] p-1">
        {([
          { key: "trend", label: "Biểu đồ" },
          { key: "flow", label: "Luồng tiền" },
        ] as const).map((item) => (
          <button key={item.key} type="button" aria-pressed={view === item.key} onClick={() => setView(item.key)} className={"min-h-9 min-w-0 rounded-lg px-2 transition-colors outline-none focus:outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--finance-primary)] " + (view === item.key ? "bg-[var(--finance-surface)] text-[var(--finance-primary)] shadow-sm" : "text-[var(--finance-text-secondary)]")}>
            <span className="text-[13px] font-bold">{item.label}</span>
          </button>
        ))}
      </div>
      {view === "trend" ? children : (
        <div data-dashboard-operating-flow-view="true" className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[var(--finance-text)]">Đối chiếu thu – chi hoạt động</p>
            <select aria-label="Kỳ đối chiếu dòng tiền" value={period} onChange={(event) => setPeriod(event.target.value)} className={control + " max-w-full bg-[var(--finance-surface)]"}>
              <option value="year">Cả năm đã ghi nhận</option>
              {missingPeriod && <option value={period} disabled>Tháng không còn dữ liệu</option>}
              {options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <p className="text-[11px] font-semibold text-[var(--finance-text-secondary)]">{periodLabel} · Không gồm chuyển vốn tiết kiệm/Forex.</p>
          {model?.state !== "ready" ? (
            <p role="status" className="rounded-xl border border-[var(--finance-border)] p-3 text-xs leading-relaxed text-[var(--finance-text)]">
              {model?.state === "inconsistent" ? "Dữ liệu thu – chi chưa đầy đủ hoặc chưa khớp. Không thể hiển thị luồng tiền chính xác." : "Chưa có dữ liệu dòng tiền cho kỳ này."}
            </p>
          ) : (
            <>
              {model.cashIn > 0 || model.cashOut > 0 ? <OperatingFlowDiagram model={model} metric={metric} /> : (
                <p className="rounded-xl border border-[var(--finance-border)] p-3 text-xs text-[var(--finance-text-secondary)]">Kỳ này chưa phát sinh thu hoặc chi hoạt động.</p>
              )}
              <div role="group" aria-label="Chi tiết dòng tiền" className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
                {([
                  { key: "in", label: "Thu vào", amount: model.cashIn, tone: "#279B79" },
                  { key: "out", label: "Chi ra", amount: model.cashOut, tone: "#CF6578" },
                  { key: "net", label: "Dòng tiền ròng", amount: model.netCashMovement, tone: model.direction === "shortfall" ? "#C28228" : "#5B9BD5" },
                ] as const).map((item) => (
                  <button key={item.key} type="button" aria-pressed={metric === item.key} onClick={() => setMetric(item.key)} className={control + " text-left" + (metric === item.key ? selectedStyle : "")}>
                    <span className="flex items-center gap-1.5 text-[11px] text-[var(--finance-text-secondary)]"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.tone }} />{item.label}</span>
                    <strong className="mt-1 block break-words text-[13px] tabular-nums">{formatVND(item.amount)}</strong>
                  </button>
                ))}
              </div>
              <p aria-live="polite" className="rounded-lg bg-[var(--finance-surface-muted)] p-3 text-xs leading-relaxed text-[var(--finance-text)]">
                {metric === "in" ? "Tổng thu hoạt động đã ghi nhận trong kỳ." : metric === "out" ? "Tổng chi hoạt động đã ghi nhận trong kỳ." : model.direction === "surplus" ? "Thặng dư thu – chi hoạt động; không đồng nghĩa số dư ví hoặc tiền đã tiết kiệm." : model.direction === "shortfall" ? "Chi hoạt động vượt thu trong kỳ. Biểu đồ không xác định nguồn bù thiếu hụt." : "Thu và chi hoạt động cân bằng trong kỳ."}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
