"use client";

import { AlertCircle, X } from "lucide-react";

/**
 * Inline error banner shown inside forms when a Supabase write fails.
 * Pass `message={null}` (or omit) to render nothing.
 */
export function SaveError({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-rose-600" />
      <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Đóng thông báo lỗi"
          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-rose-600 focus-visible:ring-2 focus-visible:ring-rose-500 hover:bg-rose-100"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
