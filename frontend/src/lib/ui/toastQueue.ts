export type ToastVariant = "success" | "error" | "info" | "destructive" | "warning";
export type ToastPayload = string | {
  title?: string;
  message?: string;
  description?: string;
  variant?: ToastVariant;
};
export type ToastNotice = { id: number; message: string; title: string; variant: Exclude<ToastVariant, "destructive"> };
export const TOAST_LIMIT = 3;
export const TOAST_TIMEOUT_MS = 6000;

const TITLES: Record<ToastNotice["variant"], string> = {
  success: "Thành công", error: "Có lỗi xảy ra", warning: "Lưu ý", info: "Thông báo",
};

export function normalizeToast(payload: ToastPayload, id: number): ToastNotice {
  const input: Exclude<ToastPayload, string> = typeof payload === "string" ? { message: payload } : payload;
  const variant = input.variant === "destructive" ? "error" : input.variant ?? "info";
  const message = input.message || input.description || input.title || "Thông báo";
  return { id, variant, title: input.title && input.title !== message ? input.title : TITLES[variant], message };
}

export function appendToastNotice<T extends ToastNotice>(notices: readonly T[], next: T): T[] {
  // Keep duplicate feedback from accumulating during rapid/repeated clicks.
  const distinct = notices.filter(notice => notice.variant !== next.variant ||
    notice.message !== next.message || notice.title !== next.title);
  return [...distinct, next].slice(-TOAST_LIMIT);
}

export function shouldAutoDismissToast(variant: ToastNotice["variant"]): boolean {
  return variant === "success" || variant === "info";
}
