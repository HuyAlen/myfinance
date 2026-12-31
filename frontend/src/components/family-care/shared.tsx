"use client";

/* eslint-disable @next/next/no-img-element -- private data: thumbnails, nothing for the image optimiser to fetch */
import { useState, type ChangeEvent, type ReactNode } from "react";
import { AlertTriangle, Check, ImagePlus, UtensilsCrossed } from "lucide-react";
import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import AppModal, { type AppModalSize } from "@/src/components/ui/AppModal";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { SaveError } from "@/src/components/ui/SaveError";
import { thumbnail } from "@/src/lib/family-care/photo";
import { allergyMatches, type Child, type ChildColor, type Food } from "@/src/lib/family-care/familyCare";

export const PANEL = "min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4";
export const BUTTON = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50";
export const PRIMARY = BUTTON + " bg-blue-600 text-white hover:bg-blue-700";
export const SECONDARY = BUTTON + " border border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
export const DANGER = BUTTON + " border border-rose-200 bg-white text-rose-700 hover:bg-rose-50";
export const LINK = BUTTON + " px-2 text-blue-700 hover:bg-blue-50";
export const ICON_BUTTON = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
export const FIELD = "min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-base! text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
export const chip = (on: boolean) => `${BUTTON} shrink-0 whitespace-nowrap border ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;

export const CHILD_TONES: Record<ChildColor, { label: string; dot: string; badge: string; ring: string; accent: string; tone: string }> = {
  mint: { label: "Xanh mint", dot: "bg-emerald-400", badge: "bg-emerald-50 text-emerald-700", ring: "border-emerald-500", accent: "border-t-emerald-400!", tone: "fc-tone-mint" },
  pink: { label: "Hồng pastel", dot: "bg-pink-400", badge: "bg-pink-50 text-pink-700", ring: "border-pink-500", accent: "border-t-pink-400!", tone: "fc-tone-pink" },
  blue: { label: "Xanh dương", dot: "bg-blue-400", badge: "bg-blue-50 text-blue-700", ring: "border-blue-500", accent: "border-t-blue-400!", tone: "fc-tone-blue" },
  violet: { label: "Tím", dot: "bg-violet-400", badge: "bg-violet-50 text-violet-700", ring: "border-violet-500", accent: "border-t-violet-400!", tone: "fc-tone-violet" },
  amber: { label: "Vàng cam", dot: "bg-amber-400", badge: "bg-amber-50 text-amber-700", ring: "border-amber-500", accent: "border-t-amber-400!", tone: "fc-tone-amber" },
  slate: { label: "Xám", dot: "bg-slate-400", badge: "bg-slate-100 text-slate-700", ring: "border-slate-500", accent: "border-t-slate-400!", tone: "fc-tone-slate" },
};

/** One-of chip row used by the record forms. */
export function Choice({ options, selected, onPick, label }: { options: readonly (readonly [string, string])[]; selected: string | readonly string[]; onPick: (key: string) => void; label: string }) {
  const on = (key: string) => typeof selected === "string" ? selected === key : selected.includes(key);
  return <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
    {options.map(([key, name]) => <button key={key} type="button" className={chip(on(key))} aria-pressed={on(key)} onClick={() => onPick(key)}>{name}</button>)}
  </div>;
}
export const FORM = "grid grid-cols-1 gap-4 px-4 pt-4 sm:px-6 [&_input]:scroll-mb-28 [&_textarea]:scroll-mb-28";
export const LABEL = "text-sm font-semibold text-slate-700";

/** Family Care dialogs: compact header, and a bottom sheet on phones. */
export function FamilyModal({ size = "lg", ...props }: { title: string; description?: string; onClose: () => void; icon?: ReactNode; size?: AppModalSize; children: ReactNode }) {
  return <AppModal open compact size={size} {...props} />;
}

/** Stays above the iOS keyboard while the form scrolls. Must be the form's last child. */
export function FormFooter({ error, saving, onClose, submitLabel = "Lưu", disabled = false, secondary }: {
  error: string | null; saving: boolean; onClose: () => void; submitLabel?: string; disabled?: boolean; secondary?: ReactNode;
}) {
  return <div className="sticky bottom-0 z-10 -mx-4 grid gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 sm:pb-3">
    <SaveError message={error} />
    <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
      {secondary ?? <button type="button" className={SECONDARY} onClick={onClose}>Hủy</button>}
      <button type="submit" className={PRIMARY + " sm:min-w-32"} disabled={saving || disabled}>{saving ? "Đang lưu…" : submitLabel}</button>
    </div>
  </div>;
}

const Mark = ({ required, optional }: { required?: boolean; optional?: boolean }) => <>
  {required && <span className="text-rose-600" aria-hidden="true"> *</span>}
  {optional && <span className="font-normal text-slate-500"> · tùy chọn</span>}
</>;

/** Which child a record is for. Selected state is a tick plus the child's colour. */
export function ChildPicker({ kids, selected, onToggle, label = "Bé", groupLabel = label, leading, hint }: {
  kids: readonly Child[]; selected: readonly string[]; onToggle: (id: string) => void; label?: string; groupLabel?: string; leading?: ReactNode; hint?: ReactNode;
}) {
  return <div className="grid min-w-0 gap-1.5">
    <p className={LABEL}>{label}<Mark required /></p>
    <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={groupLabel}>
      {leading}
      {kids.map(child => { const on = selected.includes(child.id), tone = CHILD_TONES[child.color]; return <button key={child.id} type="button" aria-pressed={on} onClick={() => onToggle(child.id)}
        className={`${BUTTON} border ${on ? `${tone.ring} ${tone.badge}` : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
        {on ? <Check size={16} className="shrink-0" aria-hidden="true" /> : <span className={`size-2.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />}
        <span className="min-w-0 break-words">{child.nickname}</span>
      </button>; })}
    </div>
    {hint}
  </div>;
}

/** A number with its unit inside the box. */
export function UnitInput({ unit, label, value, onChange }: { unit: string; label: string; value: string; onChange: (v: string) => void }) {
  return <span className="relative block min-w-0">
    <input className={FIELD + " h-11 pr-10"} inputMode="decimal" enterKeyHint="next" autoComplete="off" aria-label={`${label} (${unit})`} value={value} onChange={e => onChange(e.target.value)} />
    <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-bold text-slate-500" aria-hidden="true">{unit}</span>
  </span>;
}

/** Heading of a dashboard card: icon, title and its way onwards. */
export function CardTitle({ icon: Icon, title, children, tone = "text-blue-600" }: { icon: LucideIcon; title: string; children?: ReactNode; tone?: string }) {
  return <div className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-2">
    <h2 className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-900"><Icon size={16} className={`shrink-0 ${tone}`} aria-hidden="true" />{title}</h2>
    <div className="flex flex-wrap items-center">{children}</div>
  </div>;
}

/** "" is "not recorded"; anything unreadable is rejected rather than saved as 0. */
export function parseNumber(value: string, min: number, max: number) {
  if (!value.trim()) return null;
  const n = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Nhập số từ ${min} đến ${max}.`);
  return n;
}
export const CHILD_HEX: Record<ChildColor, string> = { mint: "#059669", pink: "#db2777", blue: "#3b82f6", violet: "#8b5cf6", amber: "#f59e0b", slate: "#64748b" };

/** Icon + label tabs that scroll sideways on narrow screens instead of stretching. */
export function TabBar<K extends string>({ tabs, value, onChange, label, tones = {} }: { tabs: readonly (readonly [K, string, LucideIcon])[]; value: K; onChange: (key: K) => void; label: string; tones?: Partial<Record<K, string>> }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scrolls only this row, never the page.
    const row = list.current, on = row?.querySelector<HTMLElement>("[aria-selected=true]");
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [value]);
  return <div ref={list} role="tablist" aria-label={label} className="relative flex w-full min-w-0 gap-1 overflow-x-auto overscroll-x-contain border-t border-slate-100 px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {tabs.map(([key, name, Icon]) => <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset ${value === key ? tones[key] ?? "fc-tone-blue bg-(--tone-soft) text-(--tone)" : "text-slate-600 hover:bg-slate-50"}`}>
      <Icon size={16} className="shrink-0" aria-hidden="true" />{name}
    </button>)}
  </div>;
}

/** The one look for sub-navigation and view switches. */
export function Segmented<K extends string>({ options, value, onChange, label }: { options: readonly (readonly [K, string])[]; value: K; onChange: (key: K) => void; label: string }) {
  return <div role="group" aria-label={label} className="flex w-fit min-w-0 max-w-full flex-wrap gap-0.5 rounded-xl bg-slate-100 p-0.5 max-sm:w-full">
    {options.map(([key, name]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}
      className={`min-h-11 shrink-0 whitespace-nowrap rounded-[10px] max-sm:flex-1 px-2.5 text-sm sm:px-3 font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset ${value === key ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{name}</button>)}
  </div>;
}

/** Measurements as plain columns; a dash stands in for anything not recorded. */
export function Metrics({ items, className = "", large = false }: { items: { key: string; label: string; value: string; unit?: string; note?: string }[]; className?: string; large?: boolean }) {
  return <dl className={`grid min-w-0 grid-flow-col auto-cols-fr divide-x divide-slate-100 ${className}`}>
    {items.map(item => <div key={item.key} className="min-w-0 px-2.5 first:pl-0 last:pr-0" data-metric={item.key}>
      <dt className="break-words text-xs font-semibold text-slate-500">{item.label}</dt>
      <dd className={`break-words font-extrabold tabular-nums text-slate-900 ${large && item.value ? "text-2xl leading-8" : "text-lg leading-8"}`}>{item.value || <span className="text-slate-400">—</span>}{item.value && item.unit && <span className="text-xs font-bold text-slate-500"> {item.unit}</span>}</dd>
      {item.note && <dd className="break-words text-[11px] text-slate-500">{item.note}</dd>}
    </div>)}
  </dl>;
}

/** The shared date input, dressed like the other fields so a row of them lines up. */
export function DateField({ id, label, value, onChange, onValid, max, min = "2000-01-01", required, optional }: {
  id: string; label: string; value: string; onChange: (v: string) => void; onValid: (ok: boolean) => void; max?: string; min?: string; required?: boolean; optional?: boolean;
}) {
  return <div className="grid min-w-0 content-start gap-1.5 [&_input[type=text]]:h-11 [&_input[type=text]]:rounded-xl [&_input[type=text]]:text-base [&_p[id$=-format]]:sr-only">
    <label htmlFor={id} className={LABEL}>{label}<Mark required={required} optional={optional} /></label>
    <FormattedDateInput id={id} format={DEFAULT_DATE_DISPLAY_FORMAT} min={min} max={max ?? "2100-12-31"} value={value} onChange={onChange} onValidityChange={onValid} />
  </div>;
}

export function Field({ label, children, required, optional }: { label: string; children: ReactNode; required?: boolean; optional?: boolean }) {
  return <label className={"grid min-w-0 content-start gap-1.5 " + LABEL}><span>{label}<Mark required={required} optional={optional} /></span>{children}</label>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed border-slate-300 p-5 text-center">
    <p className="text-sm font-semibold text-slate-700">{title}</p>{children}
  </div>;
}
export function Avatar({ child, images, size = "size-10" }: { child: Child; images: Record<string, string>; size?: string }) {
  const photo = images[child.photoId];
  return <span data-avatar className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full text-base font-bold ${CHILD_TONES[child.color].badge}`} aria-hidden="true">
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
