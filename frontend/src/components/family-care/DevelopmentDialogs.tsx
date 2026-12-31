"use client";

/* eslint-disable @next/next/no-img-element -- private data: nothing for the image optimiser to fetch */
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, ChevronLeft, ChevronRight, ImagePlus, Pencil, Sprout, Trash2, X } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { useToast } from "@/src/components/ui/ToastProvider";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { fullDate } from "@/src/lib/family-care/familyCare";
import {
  categoryLabel, DEV_CATEGORIES, DEV_LIMITS, developmentProblem, MEMORY_CATEGORIES, MILESTONE_STATUSES, milestonesOf,
  removeDevelopment, upsertDevelopment, type DevEntry, type Memory, type Milestone, type MilestoneStatus,
} from "@/src/lib/family-care/development";
import { EXAMPLE_MILESTONES } from "@/src/lib/family-care/milestoneTemplates";
import { albumPhoto } from "@/src/lib/family-care/photo";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { chip, Choice, DANGER, DateField, Field, FIELD, FormFooter, ICON_BUTTON, SECONDARY } from "./shared";

export type DevDraft =
  | { kind: "milestone"; childIds: string[]; entry?: Milestone; preset?: { name: string; category: string } }
  | { kind: "memory"; childIds: string[]; entry?: Memory; milestoneId?: string };

/** Fetches the thumbnails of whatever is on screen. */
export function useThumbs(data: FamilyCareData, ids: readonly string[]) {
  const { requestImages } = data;
  const key = ids.join(",");
  useEffect(() => { requestImages(key.split(",")); }, [requestImages, key]);
}

type Picture = { id: string; thumb?: string; full?: string };
const CUSTOM = "custom";

function PhotoPicker({ photos, data, onChange, onBusy }: { photos: Picture[]; data: FamilyCareData; onChange: (update: (current: Picture[]) => Picture[]) => void; onBusy: (busy: boolean) => void }) {
  const [state, setState] = useState({ busy: false, error: "" });
  useThumbs(data, photos.filter(p => !p.thumb).map(p => p.id));
  const room = DEV_LIMITS.photosPerRecord - photos.length;
  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].slice(0, room);
    event.target.value = "";
    if (!files.length) return;
    setState({ busy: true, error: "" }); onBusy(true);
    let error = "";
    for (const file of files) {
      try { const picture = { id: crypto.randomUUID(), ...await albumPhoto(file) }; onChange(current => [...current, picture]); }
      catch (e) { error = e instanceof Error ? e.message : "Không đọc được ảnh."; }
    }
    setState({ busy: false, error }); onBusy(false);
  }
  return <div className="grid min-w-0 gap-2" data-photo-picker>
    <p className="text-sm font-semibold text-slate-700">Ảnh (tối đa {DEV_LIMITS.photosPerRecord})</p>
    {photos.length > 0 && <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {photos.map((photo, index) => { const src = photo.thumb ?? data.images[photo.id]; return <li key={photo.id} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100">
        {src && <img src={src} alt={`Ảnh ${index + 1}`} className="size-full object-cover" />}
        <button type="button" className={ICON_BUTTON + " absolute top-0 right-0 bg-white/90"} aria-label={`Bỏ ảnh ${index + 1}`} onClick={() => onChange(current => current.filter(p => p.id !== photo.id))}><X size={16} /></button>
      </li>; })}
    </ul>}
    {room > 0 && <div className="flex flex-wrap gap-2">
      <label className={SECONDARY + " cursor-pointer"}><ImagePlus size={16} aria-hidden="true" />{state.busy ? "Đang xử lý…" : "Chọn từ thư viện"}
        <input type="file" accept="image/*" multiple className="sr-only" disabled={state.busy} onChange={pick} />
      </label>
      <label className={SECONDARY + " cursor-pointer"}><Camera size={16} aria-hidden="true" />Chụp ảnh
        <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={state.busy} onChange={pick} />
      </label>
    </div>}
    <p className="text-xs text-slate-500">Ảnh được thu nhỏ và bỏ thông tin vị trí ngay trên máy trước khi lưu. Chỉ tài khoản của bạn xem được.</p>
    {state.error && <p role="alert" className="text-xs font-medium text-rose-700">{state.error}</p>}
  </div>;
}

export function DevelopmentDialog({ draft, data, entries, onClose }: { draft: DevDraft; data: FamilyCareData; entries: DevEntry[]; onClose: () => void }) {
  const today = formatLocalISODate();
  const library = data.library!;
  const { entry } = draft;
  const milestone = draft.kind === "milestone" ? draft.entry : undefined;
  const memory = draft.kind === "memory" ? draft.entry : undefined;
  const [childIds, setChildIds] = useState(draft.childIds);
  const [name, setName] = useState(milestone?.name ?? memory?.title ?? (draft.kind === "milestone" ? draft.preset?.name ?? "" : ""));
  const startCategory = milestone?.category ?? memory?.category ?? (draft.kind === "milestone" ? draft.preset?.category ?? "gross" : "");
  const known: readonly string[] = draft.kind === "milestone" ? DEV_CATEGORIES.map(([key]) => key) : ["", ...MEMORY_CATEGORIES];
  const [category, setCategory] = useState(known.includes(startCategory) ? startCategory : CUSTOM);
  const [custom, setCustom] = useState(known.includes(startCategory) ? "" : startCategory);
  const [status, setStatus] = useState<MilestoneStatus>(milestone?.status ?? "achieved");
  const [observed, setObserved] = useState(milestone?.observedDate ?? "");
  const [achieved, setAchieved] = useState(milestone ? milestone.achievedDate : draft.kind === "milestone" ? today : "");
  const [date, setDate] = useState(memory?.date ?? today);
  const [note, setNote] = useState(milestone?.note ?? memory?.description ?? "");
  const [milestoneId, setMilestoneId] = useState(memory?.milestoneId ?? (draft.kind === "memory" ? draft.milestoneId ?? "" : ""));
  const [photos, setPhotos] = useState<Picture[]>(() => (milestone ?? memory)?.photoIds.map(id => ({ id })) ?? []);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  // Stable ids for the life of the form: saving twice replaces instead of adding.
  const [ids] = useState(() => new Map<string, string>());
  const toast = useToast();
  const idFor = (key: string) => { if (!ids.has(key)) ids.set(key, crypto.randomUUID()); return ids.get(key)!; };
  const setValid = (field: string) => (ok: boolean) => setInvalid(prev => prev[field] === !ok ? prev : { ...prev, [field]: !ok });
  const touch = <T,>(set: (value: T) => void) => (value: T) => { set(value); setProblem(null); };

  const several = draft.kind === "memory" || !entry;
  const children = library.children.filter(c => !c.archived || draft.childIds.includes(c.id));
  const linkable = draft.kind === "memory" ? milestonesOf(entries, childIds) : [];

  function records(): DevEntry[] {
    if (!childIds.length) throw new Error("Chọn ít nhất một bé.");
    const title = name.trim();
    if (!title) throw new Error(draft.kind === "milestone" ? "Nhập tên cột mốc." : "Nhập tiêu đề kỷ niệm.");
    const chosen = category === CUSTOM ? custom.trim() : category;
    const photoIds = photos.map(p => p.id);
    if (Object.values(invalid).some(Boolean)) throw new Error("Kiểm tra lại ngày.");
    if (draft.kind === "memory") {
      if (!date) throw new Error("Chọn ngày.");
      return [{ id: entry?.id ?? idFor("memory"), kind: "memory", childIds, title, date, category: chosen, description: note.trim(), photoIds, milestoneId: linkable.some(m => m.id === milestoneId) ? milestoneId : "" }];
    }
    if (!chosen) throw new Error("Nhập tên nhóm.");
    const observedDate = status === "not-yet" ? "" : observed;
    const achievedDate = status === "achieved" ? achieved : "";
    if (status === "emerging" && !observedDate) throw new Error("Chọn ngày quan sát đầu tiên.");
    if (status === "achieved" && !observedDate && !achievedDate) throw new Error("Chọn ngày quan sát hoặc ngày thành thạo.");
    if (observedDate && achievedDate && achievedDate < observedDate) throw new Error("Ngày thành thạo không thể trước ngày quan sát đầu tiên.");
    return childIds.map(childId => ({ id: entry?.id ?? idFor(childId), kind: "milestone", childId, name: title, category: chosen, status, observedDate, achievedDate, note: note.trim(), photoIds }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    let incoming: DevEntry[];
    try { incoming = records(); } catch (e) { setProblem((e as Error).message); return; }
    const early = developmentProblem(entries, incoming, library.children, today);
    if (early) { setProblem(early); return; }
    let blocked: string | null = null;
    const saved = await data.saveRecords(current => {
      blocked = developmentProblem(current, incoming, library.children, today);
      return blocked ? current : upsertDevelopment(current, incoming);
    }, photos.flatMap(p => p.full && p.thumb ? [{ id: p.id, thumb: p.thumb, full: p.full }] : []));
    if (!saved) return;
    if (blocked) { setProblem(blocked); return; }
    toast.success(draft.kind === "milestone" ? "Đã lưu cột mốc." : "Đã lưu kỷ niệm.");
    onClose();
  }
  const remove = () => setConfirm({
    title: draft.kind === "milestone" ? "Xóa cột mốc này?" : "Xóa kỷ niệm này?", confirmText: "Xóa", variant: "danger",
    description: draft.kind === "milestone" ? "Kỷ niệm đã liên kết vẫn được giữ lại." : "Ảnh không còn dùng ở nơi khác cũng bị xóa.",
    onConfirm: async () => {
      if (entry && await data.saveRecords(current => removeDevelopment(current, entry.id))) { toast.success("Đã xóa."); onClose(); }
    },
  });

  const title = `${entry ? "Sửa" : "Thêm"} ${draft.kind === "milestone" ? "cột mốc" : "kỷ niệm"}`;
  return <>
    <AppModal open onClose={onClose} title={title} icon={<Sprout size={18} />}>
      <form className="grid min-w-0 gap-3 px-4 pt-4 sm:px-6" onSubmit={submit} noValidate data-development-form={draft.kind}>
        <div className="grid min-w-0 gap-1.5"><p className="text-sm font-semibold text-slate-700">Bé</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Bé">
            {children.map(c => <button key={c.id} type="button" className={chip(childIds.includes(c.id))} aria-pressed={childIds.includes(c.id)}
              onClick={() => { setProblem(null); setChildIds(prev => !several ? [c.id] : prev.includes(c.id) ? prev.filter(id => id !== c.id) : [...prev, c.id]); }}>{c.nickname}</button>)}
          </div>
          {draft.kind === "milestone" && !entry && childIds.length > 1 && <p className="text-xs text-slate-500">Mỗi bé có một bản ghi riêng, sửa sau không ảnh hưởng bé còn lại.</p>}
        </div>
        {draft.kind === "milestone" && !entry && <Field label="Ví dụ quan sát">
          <select className={FIELD} value="" onChange={e => { const found = EXAMPLE_MILESTONES[Number(e.target.value)]; if (found) { touch(setName)(found[1]); setCategory(found[0]); } }}>
            <option value="">Chọn để điền nhanh (không bắt buộc)</option>
            {EXAMPLE_MILESTONES.map(([, label], index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </Field>}
        <Field label={draft.kind === "milestone" ? "Tên cột mốc" : "Tiêu đề"}><input className={FIELD} maxLength={DEV_LIMITS.name} value={name} onChange={e => touch(setName)(e.target.value)} /></Field>
        <Field label={draft.kind === "milestone" ? "Nhóm phát triển" : "Loại kỷ niệm"}>
          <select className={FIELD} value={category} onChange={e => touch(setCategory)(e.target.value)}>
            {draft.kind === "milestone" ? DEV_CATEGORIES.map(([key, label]) => <option key={key} value={key}>{label}</option>)
              : <><option value="">Không chọn</option>{MEMORY_CATEGORIES.map(label => <option key={label} value={label}>{label}</option>)}</>}
            <option value={CUSTOM}>Tự đặt tên…</option>
          </select>
        </Field>
        {category === CUSTOM && <Field label="Tên tự đặt"><input className={FIELD} maxLength={DEV_LIMITS.category} value={custom} onChange={e => touch(setCustom)(e.target.value)} /></Field>}

        {draft.kind === "milestone" ? <>
          <div className="grid min-w-0 gap-1.5"><p className="text-sm font-semibold text-slate-700">Ghi nhận</p>
            <Choice label="Trạng thái" options={MILESTONE_STATUSES} selected={status} onPick={key => touch(setStatus)(key as MilestoneStatus)} />
          </div>
          {status !== "not-yet" && <div className="grid min-w-0 grid-cols-1 gap-3 min-[460px]:grid-cols-2">
            <DateField id="dev-observed" label="Quan sát lần đầu" value={observed} onChange={touch(setObserved)} onValid={setValid("observed")} max={today} />
            {status === "achieved" && <DateField id="dev-achieved" label="Ngày thành thạo" value={achieved} onChange={touch(setAchieved)} onValid={setValid("achieved")} max={today} />}
          </div>}
        </> : <>
          <DateField id="dev-date" label="Ngày" value={date} onChange={touch(setDate)} onValid={setValid("date")} max={today} />
          {linkable.length > 0 && <Field label="Liên kết cột mốc (không bắt buộc)">
            <select className={FIELD} value={milestoneId} onChange={e => setMilestoneId(e.target.value)}>
              <option value="">Không liên kết</option>
              {linkable.map(m => <option key={m.id} value={m.id}>{library.children.find(c => c.id === m.childId)?.nickname} · {m.name}</option>)}
            </select>
          </Field>}
        </>}
        <Field label={draft.kind === "milestone" ? "Ghi chú" : "Mô tả"}><textarea className={FIELD} rows={3} maxLength={DEV_LIMITS.note} value={note} onChange={e => setNote(e.target.value)} /></Field>
        <PhotoPicker photos={photos} data={data} onChange={update => setPhotos(update)} onBusy={setBusy} />
        {entry && <button type="button" className={DANGER + " justify-self-start"} disabled={data.saving} onClick={remove}><Trash2 size={16} />{draft.kind === "milestone" ? "Xóa cột mốc" : "Xóa kỷ niệm"}</button>}
        <FormFooter error={problem ?? data.error} saving={data.saving || busy} onClose={onClose} />
      </form>
    </AppModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}

export type ViewerItem = { title: string; date: string; text: string; category: string; photoIds: string[]; linked?: string; onEdit: () => void };

/** One record's pictures; swipe or use the arrows. Full pictures load one at a time. */
export function PhotoViewer({ item, data, onClose }: { item: ViewerItem; data: FamilyCareData; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState("");
  const [retry, setRetry] = useState(0);
  const touchX = useRef<number | null>(null);
  const id = item.photoIds[Math.min(index, item.photoIds.length - 1)];
  const { readPhoto } = data;
  useThumbs(data, item.photoIds);
  useEffect(() => {
    if (!id || full[id]) return;
    let live = true;
    readPhoto(id).then(src => { if (!live) return; if (src) setFull(prev => ({ ...prev, [id]: src })); else setFailed(id); })
      .catch(() => { if (live) setFailed(id); });
    return () => { live = false; };
  }, [id, full, readPhoto, retry]);
  const move = (step: number) => setIndex(i => (i + step + item.photoIds.length) % item.photoIds.length);
  return <AppModal open onClose={onClose} title={item.title} description={[fullDate(item.date), categoryLabel(item.category)].filter(Boolean).join(" · ")} size="xl">
    <div className="grid min-w-0 gap-3 p-3 sm:p-4" data-photo-viewer>
      {id && <div className="relative flex h-[55dvh] touch-pan-y items-center justify-center overflow-hidden rounded-2xl bg-slate-950"
        onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={e => { const delta = e.changedTouches[0].clientX - (touchX.current ?? e.changedTouches[0].clientX); touchX.current = null; if (Math.abs(delta) > 50) move(delta < 0 ? 1 : -1); }}>
        {(full[id] ?? data.images[id]) && <img src={full[id] ?? data.images[id]} alt={item.title} className={`max-h-full max-w-full object-contain ${full[id] ? "" : "w-full blur-sm"}`} data-viewer-image={full[id] ? "full" : "thumb"} />}
        {item.photoIds.length > 1 && <>
          <button type="button" className={ICON_BUTTON + " absolute top-1/2 left-1 -translate-y-1/2 bg-white/80"} aria-label="Ảnh trước" onClick={() => move(-1)}><ChevronLeft size={20} /></button>
          <button type="button" className={ICON_BUTTON + " absolute top-1/2 right-1 -translate-y-1/2 bg-white/80"} aria-label="Ảnh sau" onClick={() => move(1)}><ChevronRight size={20} /></button>
          <p className="absolute bottom-1 rounded-md bg-slate-950/70 px-2 py-0.5 text-xs text-white">{index + 1}/{item.photoIds.length}</p>
        </>}
      </div>}
      {id && failed === id && !full[id] && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-rose-700">Không tải được ảnh đầy đủ.
        <button type="button" className={SECONDARY} onClick={() => { setFailed(""); setRetry(n => n + 1); }}>Thử lại</button></p>}
      {item.linked && <p className="break-words text-sm font-semibold text-slate-700" data-linked-milestone>Cột mốc liên kết: {item.linked}</p>}
      {item.text && <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{item.text}</p>}
      <button type="button" className={SECONDARY + " justify-self-start"} onClick={item.onEdit}><Pencil size={16} />Sửa</button>
    </div>
  </AppModal>;
}
