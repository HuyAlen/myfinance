"use client";

import { useEffect, useId, useRef, type FormEvent } from "react";
import { Banknote, MessageSquareText, ShieldCheck, X } from "lucide-react";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { normalizeActualSavingBalanceInput, parseLocalizedSavingBalanceInput, type SavingReconciliationRow } from "@/src/lib/savings/savingReconciliation";

type Props = {
  draft: { row: SavingReconciliationRow; actual: string; note: string };
  actual: number | null;
  difference: number | null;
  saving: boolean;
  loading: boolean;
  error: string;
  stale: boolean;
  canWrite: boolean;
  formError: string;
  onChangeActual: (value: string) => void;
  onChangeNote: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
};

/** Same visual viewport, desktop card and fixed mobile actions as Nạp/Rút.
 * Native modal semantics keep the background inert and contain keyboard focus.
 * The controller owns the draft, permission checks and the sole RPC write.
 */
export default function SavingsReconciliationModal({
  draft, actual, difference, saving, loading, error, stale, canWrite, formError,
  onChangeActual, onChangeNote, onClose, onSubmit,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    // Opening the popup must not immediately trigger the mobile keyboard.
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const needsNote = difference !== null && difference !== 0;
  const canSubmit = !saving && !loading && !error && !stale && canWrite &&
    actual !== null && Number.isSafeInteger(draft.row.balance_revision) &&
    (!needsNote || !!draft.note.trim());
  const close = () => { if (!saving) onClose(); };

  return (
    <dialog ref={dialogRef} data-savings-reconciliation-modal aria-modal="true" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); close(); }}
      className="fixed inset-x-0 top-0 z-140 m-0 h-[var(--savings-visual-viewport-height,100dvh)] w-full max-h-none max-w-none overflow-hidden border-0 bg-white p-0 open:flex sm:inset-0 sm:h-full sm:items-center sm:justify-center sm:bg-transparent sm:p-4 backdrop:bg-slate-950/45 backdrop:backdrop-blur-[2px]">
      <button type="button" tabIndex={-1} aria-label="Đóng popup đối soát"
        disabled={saving} onClick={close} className="absolute inset-0 hidden cursor-default sm:block" />

      <form onSubmit={(event) => void onSubmit(event)}
        className="relative z-10 flex h-full min-h-0 w-full flex-col overflow-hidden bg-white sm:h-auto sm:max-h-[calc(var(--savings-visual-viewport-height,100dvh)-2rem)] sm:max-w-lg sm:rounded-4xl sm:shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-white px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="hidden text-[11px] font-black uppercase tracking-[0.18em] text-[#2F80ED] sm:block">Đối soát số dư</p>
            <h2 id={titleId} className="truncate text-lg font-black tracking-tight text-slate-950 sm:mt-1 sm:text-xl">Đối soát tiết kiệm</h2>
            <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-500 sm:mt-1 sm:text-sm">
              <span className="break-words">{draft.row.saving_name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-black tabular-nums text-blue-700">{formatVND(draft.row.balance)}</span>
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={close} disabled={saving} aria-label="Đóng"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition hover:bg-slate-200 disabled:opacity-50">
            <X size={17} aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain bg-[#F8FBFF] px-3 py-3 [-webkit-overflow-scrolling:touch] sm:bg-white sm:px-6 sm:py-4">
          <div className="mx-auto flex w-full max-w-md flex-col gap-3.5 sm:max-w-none">
            <section className="rounded-2xl border border-[#E3EBF3] bg-white p-3.5 shadow-sm sm:rounded-3xl sm:p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8196AA]">Thông tin đối soát</p>
              <p className="mt-2 text-xs font-semibold text-slate-500">Số dư hệ thống</p>
              <p className="mt-0.5 break-words text-xl font-black tabular-nums text-[#2F80ED]">{formatVND(draft.row.balance)}</p>

              <label className="mt-3 block min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#64748B] sm:text-xs">Số dư thực tế (VND)</span>
                <div className="mt-1.5 flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-[#FBFDFF] px-3 transition focus-within:border-blue-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-100 sm:rounded-2xl sm:px-4">
                  <Banknote size={17} className="shrink-0 text-blue-500" aria-hidden="true" />
                  <input type="text" inputMode="decimal" required value={draft.actual} disabled={saving}
                    onChange={(event) => onChangeActual(normalizeActualSavingBalanceInput(event.target.value))}
                    onPaste={(event) => {
                      // A pasted amount is not an intermediate keystroke.
                      // Reject ambiguous foreign/malformed grouping rather than
                      // silently changing its value (e.g. "1.25" into 125).
                      const text = event.clipboardData.getData("text").trim();
                      const input = event.currentTarget;
                      const next = input.value.slice(0, input.selectionStart ?? 0) +
                        text + input.value.slice(input.selectionEnd ?? input.value.length);
                      if (parseLocalizedSavingBalanceInput(next) === null) {
                        event.preventDefault();
                        onChangeActual(next);
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent text-base font-semibold text-[#4A6783] outline-none disabled:opacity-50" placeholder="10.000.000" />
                </div>
                {actual === null && <p className="mt-1 text-xs font-semibold text-rose-600">Nhập số tiền hợp lệ, không âm (ví dụ: 10.000.000 hoặc 1.000,25).</p>}
              </label>

              <label className="mt-3 block min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#64748B] sm:text-xs">{needsNote ? "Lý do điều chỉnh (bắt buộc)" : "Ghi chú (tùy chọn)"}</span>
                <div className="mt-1.5 flex items-start gap-2 rounded-xl border border-slate-200 bg-[#FBFDFF] px-3 py-2.5 transition focus-within:border-blue-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-100 sm:rounded-2xl sm:px-4">
                  <MessageSquareText size={17} className="mt-0.5 shrink-0 text-blue-500" aria-hidden="true" />
                  <textarea rows={2} maxLength={500} required={needsNote} value={draft.note} disabled={saving} onChange={(event) => onChangeNote(event.target.value)}
                    placeholder={needsNote ? "Nhập lý do chênh lệch" : "Tùy chọn"} className="min-w-0 flex-1 resize-y bg-transparent text-base font-semibold text-[#4A6783] outline-none sm:text-sm" />
                </div>
              </label>
            </section>

            <section className="rounded-2xl border border-[#E3EBF3] bg-white p-3.5 shadow-sm sm:rounded-3xl sm:p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8196AA]">Sau khi đối soát</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="min-w-0 rounded-xl border border-[#EDF3F8] bg-[#F8FBFF] px-3 py-3 sm:rounded-2xl">
                  <p className="text-[10px] font-bold uppercase text-[#8196AA]">Số dư mới</p>
                  <p className="mt-1 wrap-break-word text-[15px] font-black tabular-nums text-[#2F80ED] sm:text-base">{actual === null ? "—" : formatVND(actual)}</p>
                </div>
                <div className="min-w-0 rounded-xl border border-[#EDF3F8] bg-[#F8FBFF] px-3 py-3 sm:rounded-2xl">
                  <p className="text-[10px] font-bold uppercase text-[#8196AA]">Chênh lệch</p>
                  <p className={"mt-1 wrap-break-word text-[15px] font-black tabular-nums sm:text-base " + (difference === null ? "text-slate-500" : difference < 0 ? "text-rose-600" : "text-emerald-700")}>
                    {difference === null ? "—" : (difference > 0 ? "+" : "") + formatVND(difference)}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs font-semibold leading-5 text-slate-500">Số dư khớp chỉ lưu biên nhận. Nếu lệch, chỉ điều chỉnh số dư tiết kiệm; không nạp/rút tiền, không thay đổi ví và không tạo Thu/Chi.</p>
            </section>
            {stale && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">Số dư đã thay đổi. Hãy đóng và mở lại đối soát.</p>}
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">{error}</p>}
            {!canWrite && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">Bạn không có quyền đối soát khoản này.</p>}
            {formError && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">{formError}</p>}
          </div>
        </div>

        <footer className="relative z-20 grid shrink-0 grid-cols-2 gap-2 border-t border-slate-100 bg-white px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 sm:gap-3 sm:px-6 sm:pb-4 sm:pt-3">
          <button type="button" disabled={saving} onClick={close}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 sm:min-h-12 sm:rounded-2xl sm:px-4">Hủy</button>
          <button type="submit" disabled={!canSubmit}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#2F80ED] px-2.5 text-[13px] font-black text-white shadow-lg shadow-blue-100 transition hover:bg-[#2676DE] disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-12 sm:rounded-2xl sm:px-4 sm:text-sm">
            <ShieldCheck size={16} aria-hidden="true" className="hidden sm:block" />
            {saving ? "Đang lưu..." : loading ? "Đang cập nhật..." : "Xác nhận đối soát"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
