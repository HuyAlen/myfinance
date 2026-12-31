"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import { containFinanceDialogTab, isTopFinanceDialog, registerFinanceDialog } from "@/src/lib/ui/dialogInteraction";

export type AppModalSize = "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl";
type AppModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  icon?: ReactNode;
  size?: AppModalSize;
  /** Tighter header, and a bottom sheet on phones. Opt-in. */
  compact?: boolean;
  /** A fixed-height dialog whose content manages its own scrolling. Opt-in. */
  fill?: boolean;
  children: ReactNode;
};
const SIZE_CLASS: Record<AppModalSize, string> = {
  sm: "max-w-sm", md: "max-w-lg", lg: "max-w-xl", xl: "max-w-2xl", "2xl": "max-w-3xl", "3xl": "max-w-6xl", "4xl": "max-w-5xl",
};

export default function AppModal({ open, onClose, title, description, icon, size = "md", compact = false, fill = false, children }: AppModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useSuppressGlobalFabsWhileOpen(open);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const release = registerFinanceDialog(panel);
    panel?.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      if (!isTopFinanceDialog(panel)) return;
      if (containFinanceDialogTab(event, panel)) return;
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      closeRef.current();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (release() && trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <div data-finance-dialog-layer="true" data-compact={compact || undefined}
      className="fixed inset-x-0 top-0 z-100 flex h-(--app-height) items-end justify-center overflow-x-hidden overflow-y-hidden bg-slate-950/35 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center sm:p-4 sm:backdrop-blur-sm data-[compact=true]:max-sm:px-0 data-[compact=true]:max-sm:pb-0"
    >
      <div className="absolute inset-0" aria-hidden="true" onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined} tabIndex={-1}
        data-finance-premium-modal="true"
        className={["relative flex max-h-full w-full min-w-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl outline-none sm:rounded-4xl", SIZE_CLASS[size], fill ? "h-full sm:h-[min(46rem,100%)]" : "", compact ? "max-sm:rounded-b-none max-sm:border-b-0" : ""].join(" ")}
      >
        <div className={`flex shrink-0 justify-between gap-3 border-b border-slate-100 ${compact ? "items-center px-4 py-3 sm:px-6" : "items-start p-4 sm:p-6"}`}>
          <div className="flex min-w-0 items-center gap-3">
            {icon && <div className={`flex ${compact ? "size-9 rounded-xl" : "size-10 rounded-2xl"} shrink-0 items-center justify-center bg-linear-to-br from-blue-600 to-cyan-500 text-white`}>{icon}</div>}
            <div className="min-w-0">
              <h2 id={titleId} className={`break-words font-black text-slate-900 ${compact ? "text-base sm:text-lg" : "text-lg sm:text-xl"}`}>{title}</h2>
              {description && <p id={descriptionId} className="mt-1 break-words text-xs leading-5 text-slate-600 sm:text-sm">{description}</p>}
            </div>
          </div>
          <button type="button" aria-label="Đóng" onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 hover:bg-slate-200">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div data-finance-dialog-body="true" className={fill ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain"}>{children}</div>
      </div>
    </div>
  );
}
