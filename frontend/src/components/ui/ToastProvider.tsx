"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { appendToastNotice, normalizeToast, shouldAutoDismissToast, TOAST_TIMEOUT_MS, type ToastNotice, type ToastPayload } from "@/src/lib/ui/toastQueue";

type ToastApi = {
  toast: (payload: ToastPayload) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
};
const noop = () => undefined;
const ToastContext = createContext<ToastApi>({ toast: noop, success: noop, error: noop, info: noop });
type ScopedNotice = ToastNotice & { scope: symbol };

const STYLES = {
  success: { icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
  error: { icon: AlertCircle, tone: "bg-rose-50 text-rose-700" },
  warning: { icon: AlertTriangle, tone: "bg-amber-50 text-amber-700" },
  info: { icon: Info, tone: "bg-blue-50 text-blue-700" },
};

export function ToastFeedbackCard({ notice, onDismiss }: { notice: ToastNotice; onDismiss: (id: number) => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!shouldAutoDismissToast(notice.variant) || hovered || focused) return;
    const timer = window.setTimeout(() => onDismiss(notice.id), TOAST_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [notice.id, notice.variant, onDismiss, hovered, focused]);
  const style = STYLES[notice.variant];
  const Icon = style.icon;
  return (
    <div data-finance-toast={notice.variant} className="pointer-events-auto flex min-w-0 items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <div className={"flex size-9 shrink-0 items-center justify-center rounded-xl " + style.tone}><Icon size={19} aria-hidden="true" /></div>
      <div role={notice.variant === "error" || notice.variant === "warning" ? "alert" : "status"} aria-atomic="true" className="min-w-0 flex-1">
        <p className="text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">{notice.title}</p>
        <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">{notice.message}</p>
      </div>
      <button type="button" aria-label="Đóng thông báo" onClick={() => onDismiss(notice.id)}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500"><X size={18} aria-hidden="true" /></button>
    </div>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { financeOwnerUserId, context } = useHousehold();
  const scopeKey = JSON.stringify([user?.id, financeOwnerUserId, context?.activeHouseholdId]);
  const scope = useMemo(() => Symbol(scopeKey), [scopeKey]);
  const activeScopeRef = useRef<symbol | null>(scope);
  const sequence = useRef(0);
  const [notices, setNotices] = useState<ScopedNotice[]>([]);

  // Old async callbacks cannot publish private feedback after a workspace or
  // account switch (including switching back to the same owner later).
  useLayoutEffect(() => {
    activeScopeRef.current = scope;
    return () => { if (activeScopeRef.current === scope) activeScopeRef.current = null; };
  }, [scope]);
  const toast = useCallback((payload: ToastPayload) => {
    if (activeScopeRef.current !== scope) return;
    const notice: ScopedNotice = { ...normalizeToast(payload, ++sequence.current), scope };
    setNotices(previous => appendToastNotice(previous.filter(item => item.scope === scope), notice));
  }, [scope]);
  const dismiss = useCallback((id: number) => {
    setNotices(previous => previous.filter(item => item.id !== id));
  }, []);
  const api = useMemo<ToastApi>(() => ({
    toast,
    success: message => toast({ message, variant: "success" }),
    error: message => toast({ message, variant: "error" }),
    info: message => toast({ message, variant: "info" }),
  }), [toast]);
  const visible = notices.filter(notice => notice.scope === scope);

  return <ToastContext.Provider value={api}>
    {children}
    <div aria-label="Thông báo thao tác" data-finance-toast-region="true"
      className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-120 max-h-[min(55dvh,22rem)] space-y-2 overflow-y-auto overscroll-contain sm:left-auto sm:right-4 sm:w-96">
      {visible.map(notice => <ToastFeedbackCard key={notice.id} notice={notice} onDismiss={dismiss} />)}
    </div>
  </ToastContext.Provider>;
}
