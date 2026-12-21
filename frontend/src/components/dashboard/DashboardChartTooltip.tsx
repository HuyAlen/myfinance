"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";

export type DashboardChartTooltipRow = { label: string; value: string; color?: string };

export const DASHBOARD_PLOT_FOCUS =
  "[&_:focus]:outline-none [&:has(:focus-visible)]:outline-2 [&:has(:focus-visible)]:outline-solid [&:has(:focus-visible)]:outline-offset-2 [&:has(:focus-visible)]:outline-[var(--finance-primary)]";

const rowFocus = "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3987E8]";

/** Shared Recharts mode: mouse previews, pointer activation pins, touch never relies on hover. */
export function useDashboardRechartsTooltip() {
  const [trigger, setTrigger] = useState<"hover" | "click">("hover");
  const preview = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" || event.pointerType === "pen") setTrigger("hover");
  };
  return {
    trigger,
    pointerHandlers: {
      onPointerEnter: preview,
      onPointerMove: preview,
      onPointerDownCapture: () => setTrigger("click"),
      onKeyDownCapture: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") setTrigger("hover");
      },
    },
  };
}

/** Shared compact, theme-aware tooltip; never intercepts chart hit targets. */
export function DashboardChartTooltip({
  title, rows, note, className = "",
}: {
  title: string;
  rows: DashboardChartTooltipRow[];
  note?: string;
  className?: string;
}) {
  return (
    <div
      role="tooltip"
      data-dashboard-chart-tooltip="true"
      className={"pointer-events-none min-w-0 max-w-[220px] rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-2.5 py-2 text-left shadow-[var(--finance-shadow-card)] " + className}
    >
      <p className="break-words text-[11px] font-bold leading-4 text-[var(--finance-text)]">{title}</p>
      <div className="mt-1 space-y-0.5">
        {rows.map((row) => (
          <div key={row.label} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0 text-[11px] leading-4">
            <span className="inline-flex min-w-0 items-center gap-1 font-semibold text-[var(--finance-text-secondary)]">
              {row.color ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: row.color }} /> : null}
              {row.label}
            </span>
            <strong className="min-w-0 break-words font-extrabold tabular-nums text-[var(--finance-text)]">{row.value}</strong>
          </div>
        ))}
      </div>
      {note ? <p className="mt-1 break-words text-[10px] leading-4 text-[var(--finance-text-secondary)]">{note}</p> : null}
    </div>
  );
}

/** Hover/focus detail for chart rows that already navigate somewhere on click. */
export function DashboardChartLinkHint(props: { title: string; rows: DashboardChartTooltipRow[]; note?: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute right-0 top-1/2 z-20 hidden w-max max-w-full -translate-y-1/2 group-hover/chart-row:block group-focus-visible/chart-row:block">
      <DashboardChartTooltip {...props} />
    </div>
  );
}

type ItemState = { hover: string | null; pin: string | null };
type ItemAction =
  | { type: "preview"; key: string }
  | { type: "leave"; key: string }
  | { type: "toggle"; key: string }
  | { type: "dismiss" };

export const EMPTY_DASHBOARD_CHART_SELECTION: ItemState = { hover: null, pin: null };

export function reduceDashboardChartSelection(state: ItemState, action: ItemAction): ItemState {
  switch (action.type) {
    case "preview": return { ...state, hover: action.key };
    case "leave": return state.hover === action.key ? { ...state, hover: null } : state;
    case "toggle": return { hover: null, pin: state.pin === action.key ? null : action.key };
    case "dismiss": return EMPTY_DASHBOARD_CHART_SELECTION;
  }
}

/** One selection per plot. Pointer previews restore the pinned item on leave. */
export function useDashboardChartSelection(rootRef: RefObject<HTMLDivElement | null>) {
  const [state, setState] = useState(EMPTY_DASHBOARD_CHART_SELECTION);
  const dispatch = (action: ItemAction) => setState((current) => reduceDashboardChartSelection(current, action));
  useEffect(() => {
    if (state.pin === null) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setState(EMPTY_DASHBOARD_CHART_SELECTION);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [rootRef, state.pin]);
  return {
    activeKey: state.hover ?? state.pin,
    pinnedKey: state.pin,
    preview: (key: string, pointerType: string) => {
      if (pointerType === "mouse" || pointerType === "pen") dispatch({ type: "preview", key });
    },
    focus: (key: string) => dispatch({ type: "preview", key }),
    leave: (key: string) => dispatch({ type: "leave", key }),
    toggle: (key: string) => dispatch({ type: "toggle", key }),
    dismiss: () => dispatch({ type: "dismiss" }),
  };
}

/** Non-navigating bar/indicator: keyboard, hover and touch share the same detail. */
export function DashboardChartDatum({
  title, rows, note, children, className = "",
}: {
  title: string; rows: DashboardChartTooltipRow[]; note?: string; children: ReactNode; className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const selection = useDashboardChartSelection(rootRef);
  const label = [title, ...rows.map((row) => row.label + ": " + row.value), note].filter(Boolean).join(" · ");
  return (
    <div ref={rootRef} className="relative min-w-0">
      <div
        data-dashboard-chart-datum="true"
        role="button"
        tabIndex={0}
        aria-label={label}
        aria-pressed={selection.pinnedKey === "datum"}
        onPointerEnter={(event) => selection.preview("datum", event.pointerType)}
        onPointerLeave={() => selection.leave("datum")}
        onClick={() => selection.toggle("datum")}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selection.toggle("datum");
          } else if (event.key === "Escape") {
            event.preventDefault();
            selection.dismiss();
          }
        }}
        className={"min-w-0 cursor-pointer rounded-md transition-colors hover:bg-blue-50/35 [html[data-theme=dark]_&]:hover:bg-[#29465D] " + rowFocus + " " + className}
      >
        {children}
      </div>
      {selection.activeKey ? (
        <DashboardChartTooltip title={title} rows={rows} note={note} className="absolute right-0 top-1/2 z-20 w-max max-w-full -translate-y-1/2" />
      ) : null}
    </div>
  );
}
