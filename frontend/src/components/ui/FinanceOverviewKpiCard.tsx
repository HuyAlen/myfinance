import type { ReactNode } from "react";

export default function FinanceOverviewKpiCard({
  label,
  value,
  sub,
  tone,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  tone: "blue" | "violet" | "emerald" | "rose" | "orange" | "amber" | "cyan";
  icon: ReactNode;
}) {
  const styles = {
    blue: {
      shell: "border-blue-200 bg-linear-to-br from-blue-50 to-white",
      label: "text-blue-500",
      value: "text-blue-700",
      note: "text-blue-500/80",
      icon: "bg-blue-100 text-blue-600",
    },
    violet: {
      shell: "border-violet-200 bg-linear-to-br from-violet-50 to-white",
      label: "text-violet-500",
      value: "text-violet-700",
      note: "text-violet-500/80",
      icon: "bg-violet-100 text-violet-600",
    },
    emerald: {
      shell: "border-emerald-200 bg-linear-to-br from-emerald-50 to-white",
      label: "text-emerald-500",
      value: "text-emerald-700",
      note: "text-emerald-500/80",
      icon: "bg-emerald-100 text-emerald-600",
    },
    rose: {
      shell: "border-rose-200 bg-linear-to-br from-rose-50 to-white",
      label: "text-rose-500",
      value: "text-rose-700",
      note: "text-rose-500/80",
      icon: "bg-rose-100 text-rose-600",
    },
    orange: {
      shell: "border-orange-200 bg-linear-to-br from-orange-50 to-white",
      label: "text-orange-500",
      value: "text-orange-700",
      note: "text-orange-500/80",
      icon: "bg-orange-100 text-orange-600",
    },
    amber: {
      shell: "border-amber-200 bg-linear-to-br from-amber-50 to-white",
      label: "text-amber-500",
      value: "text-amber-700",
      note: "text-amber-500/80",
      icon: "bg-amber-100 text-amber-600",
    },
    cyan: {
      shell: "border-cyan-200 bg-linear-to-br from-cyan-50 to-white",
      label: "text-cyan-500",
      value: "text-cyan-700",
      note: "text-cyan-500/80",
      icon: "bg-cyan-100 text-cyan-600",
    },
  };
  const style = styles[tone];
  // Scale longer money labels first; allow a safe wrap instead of clipping on very narrow cards.
  const mobileValueSize =
    value.length >= 20
      ? "text-[10px] tracking-[-0.055em]"
      : value.length >= 17
        ? "text-[11px] tracking-[-0.05em]"
        : value.length >= 14
          ? "text-[12px] tracking-[-0.045em]"
          : value.length >= 11
            ? "text-[14px] tracking-[-0.04em]"
            : "text-[18px] tracking-[-0.03em]";
  return (
    <div
      data-finance-overview-kpi={tone}
      className={
        "min-w-0 rounded-2xl border p-2.5 shadow-sm sm:rounded-3xl sm:p-4 " +
        style.shell
      }
    >
      <div className="flex min-w-0 items-start justify-between gap-1.5 sm:gap-3">
        <p className={
          "min-w-0 flex-1 min-h-7 break-words text-[8.5px] font-black uppercase leading-3.5 tracking-[0.09em] sm:text-[10px] sm:leading-4 sm:tracking-[0.16em] " +
          style.label
        }>
          {label}
        </p>
        <div aria-hidden="true" className={
          "flex size-6.5 shrink-0 items-center justify-center rounded-lg sm:size-9 sm:rounded-2xl " +
          style.icon
        }>
          {icon}
        </div>
      </div>
      <p
        data-finance-overview-value="true"
        className={
          "mt-1 block min-w-0 wrap-anywhere font-black leading-tight tabular-nums sm:mt-1.5 sm:text-[clamp(13px,1vw,20px)] sm:tracking-[-0.03em] " +
          mobileValueSize + " " + style.value
        }
        title={value}
      >
        {value}
      </p>
      <p className={
        "mt-0.5 min-h-4 wrap-anywhere text-[9.5px] font-semibold leading-4 sm:text-[11px] " +
        style.note
      }>
        {sub}
      </p>
    </div>
  );
}
