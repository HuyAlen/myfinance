"use client";

/* eslint-disable @next/next/no-img-element -- private data: thumbnails, nothing for the image optimiser to fetch */
import { useState, type ChangeEvent, type ReactNode } from "react";
import { AlertTriangle, ImagePlus, UtensilsCrossed } from "lucide-react";
import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { SaveError } from "@/src/components/ui/SaveError";
import { allergyMatches, LIMITS, type Child, type ChildColor, type Food } from "@/src/lib/family-care/familyCare";

export const PANEL = "min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4";
export const BUTTON = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50";
export const PRIMARY = BUTTON + " bg-blue-600 text-white hover:bg-blue-700";
export const SECONDARY = BUTTON + " border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
export const DANGER = BUTTON + " border border-rose-200 bg-white text-rose-700 hover:bg-rose-50";
export const ICON_BUTTON = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
export const FIELD = "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base! text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
export const chip = (on: boolean) => `${BUTTON} shrink-0 whitespace-nowrap border ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;

export const CHILD_TONES: Record<ChildColor, { label: string; dot: string; badge: string }> = {
  mint: { label: "Xanh mint", dot: "bg-emerald-400", badge: "bg-emerald-50 text-emerald-700" },
  pink: { label: "Hồng pastel", dot: "bg-pink-400", badge: "bg-pink-50 text-pink-700" },
  blue: { label: "Xanh dương", dot: "bg-blue-400", badge: "bg-blue-50 text-blue-700" },
  violet: { label: "Tím", dot: "bg-violet-400", badge: "bg-violet-50 text-violet-700" },
  amber: { label: "Vàng cam", dot: "bg-amber-400", badge: "bg-amber-50 text-amber-700" },
  slate: { label: "Xám", dot: "bg-slate-400", badge: "bg-slate-100 text-slate-700" },
};

/** One-of chip row used by the record forms. */
export function Choice({ options, selected, onPick, label }: { options: readonly (readonly [string, string])[]; selected: string | readonly string[]; onPick: (key: string) => void; label: string }) {
  const on = (key: string) => typeof selected === "string" ? selected === key : selected.includes(key);
  return <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
    {options.map(([key, name]) => <button key={key} type="button" className={chip(on(key))} aria-pressed={on(key)} onClick={() => onPick(key)}>{name}</button>)}
  </div>;
}
/** Stays above the iOS keyboard while the form scrolls. */
export function FormFooter({ error, saving, onClose }: { error: string | null; saving: boolean; onClose: () => void }) {
  return <div className="sticky bottom-0 -mx-4 grid gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
    <SaveError message={error} />
    <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
      <button type="button" className={SECONDARY} onClick={onClose}>Hủy</button>
      <button type="submit" className={PRIMARY} disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</button>
    </div>
  </div>;
}
/** "" is "not recorded"; anything unreadable is rejected rather than saved as 0. */
export function parseNumber(value: string, min: number, max: number) {
  if (!value.trim()) return null;
  const n = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Nhập số từ ${min} đến ${max}.`);
  return n;
}
export const CHILD_HEX: Record<ChildColor, string> = { mint: "#10b981", pink: "#ec4899", blue: "#3b82f6", violet: "#8b5cf6", amber: "#f59e0b", slate: "#64748b" };

/** Compact icon + label tabs that scroll sideways on narrow screens instead of stretching. */
export function TabBar<K extends string>({ tabs, value, onChange, label }: { tabs: readonly (readonly [K, string, LucideIcon])[]; value: K; onChange: (key: K) => void; label: string }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scrolls only this row, never the page.
    const row = list.current, on = row?.querySelector<HTMLElement>("[aria-selected=true]");
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [value]);
  return <div ref={list} role="tablist" aria-label={label} className="relative flex w-full min-w-0 gap-1 overflow-x-auto overscroll-x-contain rounded-2xl border border-slate-200 bg-white p-1 [scrollbar-width:none] sm:w-fit sm:max-w-full [&::-webkit-scrollbar]:hidden">
    {tabs.map(([key, name, Icon]) => <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset ${value === key ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
      <Icon size={16} className="shrink-0" aria-hidden="true" />{name}
    </button>)}
  </div>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-slate-700">{label}{children}</label>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed border-slate-300 p-5 text-center">
    <p className="text-sm font-semibold text-slate-700">{title}</p>{children}
  </div>;
}
export function Avatar({ child, images, size = "size-10" }: { child: Child; images: Record<string, string>; size?: string }) {
  const photo = images[child.photoId];
  return <span className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full text-base font-bold ${CHILD_TONES[child.color].badge}`} aria-hidden="true">
    {photo ? <img src={photo} alt="" className="size-full object-cover" /> : child.avatar || child.nickname.trim().charAt(0).toUpperCase()}
  </span>;
}
export function ChildTags({ ids, kids }: { ids: readonly string[]; kids: readonly Child[] }) {
  const applied = kids.filter(c => ids.includes(c.id));
  return <span className="flex min-w-0 flex-wrap items-center gap-1">
    {applied.map(c => <span key={c.id} className={`inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${CHILD_TONES[c.color].badge}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${CHILD_TONES[c.color].dot}`} aria-hidden="true" /><span className="truncate">{c.nickname}</span>
    </span>)}
  </span>;
}
export function Thumb({ src, className = "size-11" }: { src?: string; className?: string }) {
  return src ? <img src={src} alt="" draggable={false} className={`${className} shrink-0 rounded-lg object-cover`} />
    : <span className={`${className} flex shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600`} aria-hidden="true"><UtensilsCrossed size={18} /></span>;
}
export function AllergyWarning({ food, kids }: { food: Pick<Food, "name" | "ingredients" | "allergyTags"> | undefined; kids: readonly Child[] }) {
  const matches = food ? allergyMatches(food, kids) : [];
  if (!matches.length) return null;
  return <div role="alert" className="flex min-w-0 items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800" data-allergy-warning>
    <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
    <div className="min-w-0 break-words">
      {matches.map(({ child, terms }) => <p key={child.id} className="font-semibold">{child.nickname} được ghi nhận dị ứng: {terms.join(", ")}</p>)}
      <p>Chỉ so khớp từ khóa đã nhập, không khẳng định món ăn an toàn.</p>
    </div>
  </div>;
}

/** Shrinks to a small JPEG in the browser; the original file is never uploaded. */
async function thumbnail(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Không đọc được ảnh. Hãy chọn tệp ảnh khác."); });
  for (const [edge, quality] of [[320, 0.8], [240, 0.75], [160, 0.7]] as const) {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) break;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= LIMITS.image) return data;
  }
  throw new Error("Không nén được ảnh đủ nhỏ.");
}
export function PhotoField({ value, src, onChange, addImage }: {
  value: string; src?: string; onChange: (photoId: string) => void; addImage: (data: string) => Promise<string>;
}) {
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setState({ busy: true, error: "" });
    try { onChange(await addImage(await thumbnail(file))); setState({ busy: false, error: "" }); }
    catch (e) { setState({ busy: false, error: e instanceof Error ? e.message : "Không đọc được ảnh." }); }
  }
  return <div className="grid gap-1.5">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Thumb src={src} className="size-14" />
      <label className={SECONDARY + " cursor-pointer"}><ImagePlus size={16} aria-hidden="true" />{state.busy ? "Đang xử lý…" : "Chọn ảnh"}
        <input type="file" accept="image/*" className="sr-only" disabled={state.busy} onChange={pick} />
      </label>
      {value && <button type="button" className={SECONDARY} onClick={() => onChange("")}>Bỏ ảnh</button>}
    </div>
    {state.error && <p role="alert" className="text-xs font-medium text-rose-700">{state.error}</p>}
  </div>;
}
