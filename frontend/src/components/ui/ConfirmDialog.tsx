"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import { containFinanceDialogTab, isTopFinanceDialog, registerFinanceDialog } from "@/src/lib/ui/dialogInteraction";

export type PendingConfirm = {
  title?: string;
  message?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
  onConfirm: () => void | Promise<void>;
};

type ConfirmDialogProps = {
  action?: PendingConfirm | null;
  onCancel: () => void;
};

export default function ConfirmDialog({
  action,
  onCancel,
}: ConfirmDialogProps) {
  // TXN-FLOW-1: every caller (delete, bulk-delete, and any other confirm
  // flow across the app) shares this one dialog, so the re-entry guard
  // belongs here rather than duplicated per caller. `isConfirming` is
  // reset by the same click handler that set it — right after
  // action.onConfirm() settles and onCancel() closes the dialog — so no
  // effect is needed to keep it in sync with `action` changing.
  const [isConfirming, setIsConfirming] = useState(false);
  const isConfirmingRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  useSuppressGlobalFabsWhileOpen(Boolean(action));
  const panelRef = useRef<HTMLDivElement>(null);

  // Always call the latest onCancel without needing it in the Escape
  // effect's dependency array (avoids reinstalling that listener on every
  // render just because the parent passed a fresh inline callback). The
  // ref is updated in its own effect, not during render, per
  // react-hooks/refs.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  // TXN-UX-1: installed only while a confirmation is pending, cleaned up
  // when it closes — no permanent global listener. Escape while idle
  // behaves exactly like clicking Cancel; Escape while `isConfirming` is
  // ignored, matching the already-disabled Cancel button (a mutation is
  // in flight — the same interaction contract for mouse and keyboard).
  useEffect(() => {
    if (!action) return;
    const panel = panelRef.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const release = registerFinanceDialog(panel);
    panelRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (!isTopFinanceDialog(panel)) return;
      if (containFinanceDialogTab(event, panel)) return;
      if (event.key !== "Escape") return;
      event.stopImmediatePropagation();
      if (isConfirmingRef.current) return;
      onCancelRef.current();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (release() && trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [action]);

  if (!action) return null;

  async function handleConfirm() {
    if (isConfirmingRef.current) return;
    isConfirmingRef.current = true;
    setIsConfirming(true);
    try {
      await action!.onConfirm();
    } finally {
      isConfirmingRef.current = false;
      setIsConfirming(false);
      onCancel();
    }
  }

  return (
    <div data-finance-dialog-layer="true" className="fixed inset-x-0 top-0 z-110 flex h-(--app-height) items-center justify-center overflow-x-hidden overflow-y-hidden bg-slate-950/40 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={isConfirming}
        tabIndex={-1}
        className="max-h-full w-full min-w-0 max-w-md touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain rounded-3xl bg-white p-4 shadow-2xl outline-none sm:p-6"
      >
        <h3 id={titleId} className="text-lg font-bold text-slate-900">
          {action.title || "Xác nhận"}
        </h3>

        <p id={descriptionId} className="mt-3 break-words text-sm leading-6 text-slate-600">
          {action.description || action.message || "Bạn có chắc muốn tiếp tục?"}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:flex sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={isConfirming}
            className="min-h-11 min-w-0 break-words rounded-2xl border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-600 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 sm:px-5"
          >
            {action.cancelText || "Hủy"}
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={isConfirming}
            className={"min-h-11 min-w-0 break-words rounded-2xl px-3 py-3 text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 sm:px-5 " + (action.variant === "info" ? "bg-blue-600" : action.variant === "warning" ? "bg-amber-800" : "bg-rose-600")}
          >
            {isConfirming ? "Đang xử lý..." : action.confirmText || "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
  );
}
