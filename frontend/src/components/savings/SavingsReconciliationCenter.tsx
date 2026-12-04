"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ShieldCheck, RefreshCcw } from "lucide-react";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { supabase } from "@/src/lib/supabase";
import { formatVND } from "@/src/services/finance/financeCalculations";
import {
  getSavingReconciliationStatus, getSavingCardReconciliationStatus, parseActualSavingBalance, savingReconciliationLabels,
  type SavingReconciliationRow,
} from "@/src/lib/savings/savingReconciliation";

type Props = { savings: readonly { id: string; balance: number }[]; onApplied: () => Promise<void> };
type Receipt = { id: string; expected_balance: number; actual_balance: number; difference: number; note: string | null; reconciled_at: string };
type Draft = { row: SavingReconciliationRow; actual: string; note: string; requestId: string };
const control = "min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50";
const date = (value: string) => new Date(value).toLocaleString("vi-VN");

export function SavingsReconciliationProvider(props: Props & { children: ReactNode }) {
  const { financeOwnerUserId, role, loading, activeWorkspace } = useHousehold();
  if (!financeOwnerUserId) return <ReconciliationContext.Provider value={null}>{props.children}</ReconciliationContext.Provider>;
  return <ScopedProvider key={financeOwnerUserId + ":" + (activeWorkspace?.householdId ?? "")}
    {...props} owner={financeOwnerUserId} canWrite={!loading && (role === "owner" || role === "member")} />;
}

type ScopedProps = Props & { owner: string; canWrite: boolean };

function ScopedProvider({ children, ...props }: ScopedProps & { children: ReactNode }) {
  const controller = useScopedReconciliation(props);
  return <ReconciliationContext.Provider value={controller}>{children}</ReconciliationContext.Provider>;
}

const ReconciliationContext = createContext<ReturnType<typeof useScopedReconciliation> | null>(null);

function useScopedReconciliation({ savings, onApplied, owner, canWrite }: ScopedProps) {
  const [rows, setRows] = useState<SavingReconciliationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const generation = useRef(0);
  const submitLock = useRef(false);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const all: SavingReconciliationRow[] = [];
      for (let offset = 0; ; offset += 200) {
        const { data, error } = await supabase.rpc("get_saving_reconciliation_coverage", { p_owner_user_id: owner })
          .order("saving_id", { ascending: true }).range(offset, offset + 199);
        if (error) throw error;
        const page = (data ?? []) as SavingReconciliationRow[];
        all.push(...page);
        if (page.length < 200) break;
      }
      if (request === generation.current) setRows(all);
    } catch {
      if (request === generation.current) {
        setRows([]);
        setError("Không thể tải đối soát tiết kiệm. Hãy thử lại hoặc kiểm tra cập nhật cơ sở dữ liệu.");
      }
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [owner]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => { window.clearTimeout(timer); generation.current++; };
  }, [refresh, savings]);
  useRealtimeTable(["savings", "saving_reconciliations"], refresh);

  const start = (row: SavingReconciliationRow) => {
    if (!canWrite || loading || error || saving || draft || submitLock.current) return;
    setDraft({ row, actual: String(row.balance), note: "", requestId: crypto.randomUUID() });
    setFormError("");
    setMessage("");
  };
  const actual = draft ? parseActualSavingBalance(draft.actual) : null;
  const difference = draft && actual !== null ? actual - draft.row.balance : null;
  const current = draft && rows.find((row) => row.saving_id === draft.row.saving_id);
  const stale = !!draft && (!current || current.balance_revision !== draft.row.balance_revision || current.balance !== draft.row.balance);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || !canWrite || loading || !!error || stale || submitLock.current || actual === null || !Number.isSafeInteger(draft.row.balance_revision)) return;
    if (difference !== 0 && !draft.note.trim()) {
      setFormError("Vui lòng nhập lý do điều chỉnh số dư.");
      return;
    }
    submitLock.current = true;
    setSaving(true);
    setFormError("");
    try {
      const { data, error } = await supabase.rpc("reconcile_saving_balance_atomic", {
        p_owner_user_id: owner, p_saving_id: draft.row.saving_id, p_request_id: draft.requestId,
        p_expected_balance: draft.row.balance, p_expected_revision: draft.row.balance_revision,
        p_actual_balance: actual, p_note: draft.note.trim() || null,
      });
      if (error) {
        if (error.code === "MSR02") {
          setFormError("Số dư đã thay đổi. Hãy đóng biểu mẫu và đối soát lại.");
          await refresh();
          return;
        }
        throw error;
      }
      if (!Array.isArray(data) || data.length !== 1) throw new Error("Missing receipt");
      setDraft(null);
      setMessage("Đã lưu biên nhận đối soát.");
      await Promise.all([refresh(), onApplied()]);
    } catch {
      setFormError("Không thể xác nhận kết quả lưu. Hãy làm mới trước khi thử lại.");
      await refresh();
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  };

  return { owner, canWrite, rows, loading, error, draft, setDraft, saving, message, formError, refresh, start, actual, difference, stale, submit };
}

export function SavingReconciliationBadge({ savingId, balance }: { savingId: string; balance: number }) {
  const controller = useContext(ReconciliationContext);
  const row = controller?.rows.find((entry) => entry.saving_id === savingId);
  const status = getSavingCardReconciliationStatus(row, balance, !controller || controller.loading || !!controller.error);
  const classes = {
    never: "bg-amber-50 text-amber-800",
    needs_review: "bg-orange-50 text-orange-800",
    reconciled: "bg-emerald-50 text-emerald-700",
    unknown: "bg-slate-100 text-slate-600",
  };
  return <span data-saving-reconciliation-status={status} className={"mt-1.5 ml-1 inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black " + classes[status]}>
    <ShieldCheck size={11} aria-hidden="true" /> {status === "unknown" ? "Đối soát chưa xác định" : savingReconciliationLabels[status]}
  </span>;
}

export function SavingReconciliationButton({ savingId, balance }: { savingId: string; balance: number }) {
  const controller = useContext(ReconciliationContext);
  const row = controller?.rows.find((entry) => entry.saving_id === savingId);
  if (!controller?.canWrite) return null;
  return <button type="button" data-saving-reconciliation-action aria-label="Đối soát khoản tiết kiệm"
    disabled={!row || row.balance !== balance || controller.loading || !!controller.error || controller.saving || !!controller.draft}
    onClick={() => { if (row) controller.start(row); }}
    className="col-span-2 @min-[480px]:col-span-1 inline-flex min-h-10 items-center justify-center gap-1 rounded-xl bg-[#EAF3FC] px-2 text-[11px] font-black text-[#2F80ED] transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 sm:text-xs">
    <ShieldCheck size={14} aria-hidden="true" /> Đối soát
  </button>;
}

export default function SavingsReconciliationCenter() {
  const controller = useContext(ReconciliationContext);
  return controller ? <ReconciliationCenter controller={controller} /> : null;
}

function ReconciliationCenter({ controller }: { controller: ReturnType<typeof useScopedReconciliation> }) {
  const { owner, canWrite, rows, loading, error, draft, setDraft, saving, message, formError, refresh, start, actual, difference, stale, submit } = controller;
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [history, setHistory] = useState<Receipt[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyHasNext, setHistoryHasNext] = useState(false);
  useEffect(() => {
    if (!historyId) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setHistoryLoading(true);
      setHistoryError("");
      setHistory([]);
      try {
        const { data, error } = await supabase.from("saving_reconciliations")
          .select("id,expected_balance,actual_balance,difference,note,reconciled_at")
          .eq("user_id", owner).eq("saving_id", historyId)
          .order("reconciled_at", { ascending: false }).order("id", { ascending: false })
          .range(historyPage * 20, historyPage * 20 + 20);
        if (error) throw error;
        if (active) {
          const page = (data ?? []) as Receipt[];
          setHistory(page.slice(0, 20));
          setHistoryHasNext(page.length > 20);
        }
      } catch {
        if (active) setHistoryError("Không thể tải lịch sử đối soát.");
      } finally {
        if (active) setHistoryLoading(false);
      }
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [owner, historyId, historyPage, rows]);

  const formRef = useRef<HTMLFormElement>(null);
  const draftRequestId = draft?.requestId;
  useEffect(() => {
    if (!draftRequestId || !formRef.current) return;
    formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    formRef.current.querySelector("input")?.focus({ preventScroll: true });
  }, [draftRequestId]);

  const count = rows.filter((row) => getSavingReconciliationStatus(row) === "reconciled").length;
  const never = rows.filter((row) => getSavingReconciliationStatus(row) === "never").length;
  const needsReview = rows.length - count - never;
  const next = rows.find((row) => getSavingReconciliationStatus(row) === "never")
    ?? rows.find((row) => getSavingReconciliationStatus(row) === "needs_review")
    ?? rows[0];
  return (
    <section data-saving-reconciliation-center className="rounded-3xl border border-[#DCE6EF] bg-white p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck size={20} className="text-[#2F80ED]" />
          <div>
            <h2 className="text-lg font-black text-[#36536B]">Đối soát tiết kiệm</h2>
            <p className="text-xs font-semibold text-[#61788F]">{loading ? "Đang tải..." : error ? "Chưa xác định được trạng thái" : count + "/" + rows.length + " khoản đã đối soát"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite && !loading && !error && next && (
            <button type="button" disabled={saving || !!draft} onClick={() => start(next)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#2F80ED] px-3 text-sm font-black text-white disabled:opacity-50">
              <ShieldCheck size={15} aria-hidden="true" /> {never || needsReview ? "Đối soát ngay" : "Kiểm tra lại"}
            </button>
          )}
          <button type="button" disabled={loading || saving} onClick={() => void refresh()} className={control}>
            <RefreshCcw size={14} className="mr-1 inline" /> Làm mới
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
      {!loading && !error && <div className="mt-3 grid grid-cols-3 gap-2 text-xs font-bold">
        <div className="rounded-xl bg-emerald-50 p-2 text-emerald-800"><span className="block text-lg tabular-nums">{count}</span>Đã đối soát</div>
        <div className="rounded-xl bg-amber-50 p-2 text-amber-800"><span className="block text-lg tabular-nums">{never}</span>Chưa đối soát</div>
        <div className="rounded-xl bg-orange-50 p-2 text-orange-800"><span className="block text-lg tabular-nums">{needsReview}</span>Cần kiểm tra lại</div>
      </div>}
      {draft && <form ref={formRef} onSubmit={(event) => void submit(event)} className="mt-4 scroll-mt-28 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-3">
        <h3 className="font-black text-[#36536B]">Đối soát: {draft.row.saving_name}</h3>
        <p className="text-sm">Số dư hệ thống: <strong>{formatVND(draft.row.balance)}</strong></p>
        <label className="block text-sm font-bold">Số dư thực tế (VND)
          <input className={control + " mt-1 block w-full"} inputMode="decimal" required value={draft.actual} disabled={saving}
            onChange={(e) => setDraft({ ...draft, actual: e.target.value })} />
        </label>
        {difference !== null && <p className="text-sm">Chênh lệch: <strong>{formatVND(difference)}</strong></p>}
        <label className="block text-sm font-bold">{difference !== 0 && difference !== null ? "Lý do điều chỉnh (bắt buộc)" : "Ghi chú (tùy chọn)"}
          <textarea className={control + " mt-1 block w-full"} maxLength={500} value={draft.note} disabled={saving}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        </label>
        <p className="text-xs text-slate-600">Số dư khớp chỉ lưu biên nhận. Nếu lệch, chỉ điều chỉnh số dư tiết kiệm; không nạp/rút tiền, không thay đổi ví và không tạo Thu/Chi.</p>
        {stale && <p role="alert" className="text-sm text-rose-700">Số dư đã thay đổi. Hãy đóng và mở lại đối soát.</p>}
        {formError && <p role="alert" className="text-sm text-rose-700">{formError}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={saving} className={control} onClick={() => setDraft(null)}>Hủy</button>
          <button type="submit" disabled={saving || loading || !!error || stale || !canWrite || actual === null || (difference !== 0 && !draft.note.trim())}
            className="min-h-11 rounded-xl bg-[#2F80ED] px-3 text-sm font-bold text-white disabled:opacity-50">
            {saving ? "Đang lưu..." : "Xác nhận đối soát"}
          </button>
        </div>
      </form>}
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-bold text-[#2F80ED]">Trạng thái từng khoản và lịch sử</summary>
        {!loading && !error && !rows.length && <p className="mt-3 text-sm text-slate-500">Chưa có khoản tiết kiệm.</p>}
        {!error && !loading && rows.map((row) => (
          <div key={row.saving_id} className="mt-3 rounded-2xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-black text-[#36536B]">{row.saving_name}</p>
                <p className="text-sm font-bold tabular-nums">{formatVND(row.balance)}</p>
                <p className="text-xs font-semibold text-slate-600">{savingReconciliationLabels[getSavingReconciliationStatus(row)]}</p>
                {row.reconciled_at && <p className="text-xs text-slate-500">Gần nhất: {date(row.reconciled_at)} · {formatVND(row.actual_balance ?? 0)}</p>}
              </div>
              <div className="flex flex-wrap gap-1">
                {canWrite && <button type="button" className={control} disabled={saving || !!draft} onClick={() => start(row)}>Đối soát</button>}
                <button type="button" className={control} onClick={() => {
                  setHistoryId(historyId === row.saving_id ? null : row.saving_id);
                  setHistoryPage(0); setHistory([]); setHistoryError(""); setHistoryHasNext(false); setHistoryLoading(true);
                }}>Lịch sử</button>
              </div>
            </div>
            {historyId === row.saving_id && <div className="mt-3 border-t border-slate-100 pt-2 text-xs">
              {historyLoading ? <p>Đang tải lịch sử...</p> : historyError ? <p role="alert">{historyError}</p> : !history.length ? <p>Chưa có biên nhận.</p> : history.map((item) => (
                <div key={item.id} className="border-b border-slate-100 py-2">
                  <p className="font-bold">{date(item.reconciled_at)} · {formatVND(item.expected_balance)} → {formatVND(item.actual_balance)}</p>
                  <p>Chênh lệch: {formatVND(item.difference)}{item.note ? " · " + item.note : ""}</p>
                </div>
              ))}
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={historyLoading || historyPage === 0} className={control} onClick={() => setHistoryPage((p) => p - 1)}>Trước</button>
                <button type="button" disabled={historyLoading || !historyHasNext} className={control} onClick={() => setHistoryPage((p) => p + 1)}>Sau</button>
              </div>
            </div>}
          </div>
        ))}
      </details>
    </section>
  );
}
