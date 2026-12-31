"use client";

import { useState, type FormEvent } from "react";
import { Archive, ArchiveRestore, Baby, Pencil, Plus } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { CHILD_COLORS, fullDate, LIMITS, splitWords, type Child, type ChildColor } from "@/src/lib/family-care/familyCare";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { Avatar, CHILD_TONES, Empty, Field, FIELD, ICON_BUTTON, PANEL, parseNumber, PhotoField, PRIMARY, SECONDARY } from "./shared";

const BIRTH_TYPES = [["", "Không ghi"], ["single", "Sinh đơn"], ["twin", "Sinh đôi"], ["multiple", "Sinh ba trở lên"]] as const;
const BIRTH_FIELDS = [
  ["gestationWeeks", "Tuổi thai lúc sinh (tuần)", 20, 45], ["gestationDays", "Thêm số ngày", 0, 6],
  ["birthWeightKg", "Cân nặng lúc sinh (kg)", 0.2, 10], ["birthLengthCm", "Chiều dài lúc sinh (cm)", 20, 70],
] as const;
const birthSummary = (child: Child) => [
  child.gestationWeeks ? `Tuổi thai ${child.gestationWeeks} tuần${child.gestationDays ? ` ${child.gestationDays} ngày` : ""}` : "",
  child.birthWeightKg ? `Lúc sinh ${child.birthWeightKg.toLocaleString("vi-VN")} kg` : "",
  child.birthLengthCm ? `dài ${child.birthLengthCm.toLocaleString("vi-VN")} cm` : "",
  child.birthType ? BIRTH_TYPES.find(([key]) => key === child.birthType)![1] : "",
].filter(Boolean).join(" · ");

const SUGGESTIONS: [string, ChildColor][] = [["Matcha", "mint"], ["Mochi", "pink"]];
export const newChild = (): Child => ({
  id: crypto.randomUUID(), nickname: "", fullName: "", birthDate: "", gender: "", color: "blue", avatar: "",
  photoId: "", note: "", allergies: [], likes: [], dislikes: [], archived: false,
});

export function ChildEditor({ child, data, onClose }: { child: Child; data: FamilyCareData; onClose: () => void }) {
  const exists = data.library!.children.some(c => c.id === child.id);
  const [draft, setDraft] = useState(child);
  const [lists, setLists] = useState({ allergies: child.allergies.join(", "), likes: child.likes.join(", "), dislikes: child.dislikes.join(", ") });
  const [dateValid, setDateValid] = useState(true);
  const [birth, setBirth] = useState(() => Object.fromEntries(BIRTH_FIELDS.map(([key]) => [key, child[key]?.toString() ?? ""])));
  const [problem, setProblem] = useState<string | null>(null);
  const toast = useToast();
  const update = <K extends keyof Child>(key: K, value: Child[K]) => setDraft(prev => ({ ...prev, [key]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!dateValid || !draft.nickname.trim()) return;
    let measured: Partial<Child>;
    try {
      measured = Object.fromEntries(BIRTH_FIELDS.map(([key, label, min, max]) => {
        const value = parseNumber(birth[key], min, max);
        if (value !== null && key.startsWith("gestation") && !Number.isInteger(value)) throw new Error(`${label}: nhập số nguyên.`);
        return [key, value];
      }));
    } catch (e) { return setProblem(e instanceof Error ? e.message : "Thông tin lúc sinh chưa hợp lệ."); }
    setProblem(null);
    const next: Child = {
      ...measured, history: draft.history?.trim() ?? "",
      ...draft, nickname: draft.nickname.trim(), fullName: draft.fullName.trim(), note: draft.note.trim(), avatar: draft.avatar.trim(),
      allergies: splitWords(lists.allergies), likes: splitWords(lists.likes), dislikes: splitWords(lists.dislikes),
    };
    const saved = await data.updateLibrary(library => ({
      ...library,
      children: library.children.some(c => c.id === next.id) ? library.children.map(c => c.id === next.id ? next : c) : [...library.children, next],
    }));
    if (saved) { toast.success(`Đã lưu hồ sơ ${next.nickname}.`); onClose(); }
  }
  return <AppModal open title={exists ? "Sửa hồ sơ bé" : "Thêm bé"} onClose={onClose} icon={<Baby size={20} />}>
    <form onSubmit={submit} className="grid gap-4 p-4 sm:p-6">
      <SaveError message={problem ?? data.error} />
      {!exists && <div className="flex flex-wrap gap-2" aria-label="Gợi ý cấu hình">
        {SUGGESTIONS.map(([nickname, color]) => <button key={nickname} type="button" className={SECONDARY} onClick={() => setDraft(prev => ({ ...prev, nickname, color }))}>
          <span className={`size-2.5 rounded-full ${CHILD_TONES[color].dot}`} aria-hidden="true" />{nickname}
        </button>)}
      </div>}
      <Field label="Tên gọi ở nhà"><input className={FIELD} value={draft.nickname} maxLength={40} required onChange={e => update("nickname", e.target.value)} /></Field>
      <Field label="Họ tên (không bắt buộc)"><input className={FIELD} value={draft.fullName} maxLength={80} onChange={e => update("fullName", e.target.value)} /></Field>
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="child-birth" className="text-sm font-semibold text-slate-700">Ngày sinh (không bắt buộc)</label>
        <FormattedDateInput id="child-birth" format={DEFAULT_DATE_DISPLAY_FORMAT} max={formatLocalISODate()} value={draft.birthDate} onChange={value => update("birthDate", value)} onValidityChange={setDateValid} />
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Field label="Giới tính"><select className={FIELD} value={draft.gender} onChange={e => update("gender", e.target.value as Child["gender"])}><option value="">Không ghi</option><option value="female">Bé gái</option><option value="male">Bé trai</option></select></Field>
        <Field label="Màu nhận diện"><select className={FIELD} value={draft.color} onChange={e => update("color", e.target.value as ChildColor)}>{CHILD_COLORS.map(color => <option key={color} value={color}>{CHILD_TONES[color].label}</option>)}</select></Field>
      </div>
      <Field label="Avatar (một biểu tượng, không bắt buộc)"><input className={FIELD} value={draft.avatar} maxLength={8} onChange={e => update("avatar", e.target.value)} placeholder="🐣" /></Field>
      <PhotoField value={draft.photoId} src={data.images[draft.photoId]} addImage={data.addImage} onChange={photoId => update("photoId", photoId)} />
      <Field label="Thực phẩm dị ứng phụ huynh đã ghi nhận"><input className={FIELD} value={lists.allergies} onChange={e => setLists(prev => ({ ...prev, allergies: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
      <Field label="Món yêu thích"><input className={FIELD} value={lists.likes} onChange={e => setLists(prev => ({ ...prev, likes: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
      <Field label="Món không thích"><input className={FIELD} value={lists.dislikes} onChange={e => setLists(prev => ({ ...prev, dislikes: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
      <details className="rounded-xl border border-slate-200 px-3" open={Boolean(birthSummary(child) || child.history)}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-700">Thông tin lúc sinh và tiền sử (không bắt buộc)</summary>
        <div className="grid min-w-0 grid-cols-2 gap-3 pb-3">
          {BIRTH_FIELDS.map(([key, label]) => <Field key={key} label={label}><input className={FIELD} inputMode="decimal" value={birth[key]} onChange={e => { setBirth(prev => ({ ...prev, [key]: e.target.value })); setProblem(null); }} /></Field>)}
          <div className="col-span-2"><Field label="Kiểu sinh"><select className={FIELD} value={draft.birthType ?? ""} onChange={e => update("birthType", e.target.value as Child["birthType"])}>{BIRTH_TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field></div>
          <div className="col-span-2"><Field label="Tiền sử do phụ huynh ghi"><textarea className={FIELD} rows={3} maxLength={2000} value={draft.history ?? ""} onChange={e => update("history", e.target.value)} /></Field></div>
        </div>
      </details>
      <Field label="Ghi chú"><textarea className={FIELD} rows={3} value={draft.note} maxLength={1000} onChange={e => update("note", e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
        <button type="button" className={SECONDARY} onClick={onClose}>Hủy</button>
        <button type="submit" className={PRIMARY} disabled={data.saving || !dateValid}>{data.saving ? "Đang lưu…" : "Lưu hồ sơ"}</button>
      </div>
    </form>
  </AppModal>;
}

export default function ChildProfiles({ data, onEdit }: { data: FamilyCareData; onEdit: (child: Child) => void }) {
  const [showArchived, setShowArchived] = useState(false);
  const children = data.library!.children;
  const shown = children.filter(c => c.archived === showArchived);
  const archived = children.filter(c => c.archived).length;
  const setArchived = (child: Child, value: boolean) => data.updateLibrary(library => ({
    ...library, children: library.children.map(c => c.id === child.id ? { ...c, archived: value } : c),
  }));
  return <div className="grid min-w-0 gap-3">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <button type="button" className={PRIMARY} disabled={children.length >= LIMITS.children} onClick={() => onEdit(newChild())}><Plus size={16} />Thêm bé</button>
      {(archived > 0 || showArchived) && <button type="button" className={SECONDARY} aria-pressed={showArchived} onClick={() => setShowArchived(v => !v)}>{showArchived ? "Xem hồ sơ đang dùng" : `Đã lưu trữ (${archived})`}</button>}
    </div>
    {!shown.length ? <Empty title={showArchived ? "Không có hồ sơ lưu trữ" : "Chưa có hồ sơ bé"} />
      : <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {shown.map(child => <article key={child.id} className={PANEL + " grid content-start gap-2"} data-child-card={child.id}>
          <div className="flex min-w-0 items-center gap-2">
            <Avatar child={child} images={data.images} size="size-12" />
            <div className="min-w-0 flex-1">
              <h3 className="break-words text-base font-bold text-slate-900">{child.nickname}</h3>
              <p className="break-words text-xs text-slate-500">{[child.fullName, child.birthDate && "Sinh " + fullDate(child.birthDate), child.gender === "female" ? "Bé gái" : child.gender === "male" ? "Bé trai" : ""].filter(Boolean).join(" · ") || "Chưa nhập thêm thông tin"}</p>
            </div>
            <button type="button" className={ICON_BUTTON} aria-label={`Sửa hồ sơ ${child.nickname}`} onClick={() => onEdit(child)}><Pencil size={16} /></button>
            <button type="button" className={ICON_BUTTON} aria-label={`${child.archived ? "Khôi phục" : "Lưu trữ"} hồ sơ ${child.nickname}`} disabled={data.saving} onClick={() => { void setArchived(child, !child.archived); }}>{child.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}</button>
          </div>
          {[["Dị ứng đã ghi nhận", child.allergies], ["Yêu thích", child.likes], ["Không thích", child.dislikes]].map(([label, values]) => (values as string[]).length > 0 && <p key={label as string} className="break-words text-xs text-slate-600"><span className="font-semibold text-slate-800">{label as string}:</span> {(values as string[]).join(", ")}</p>)}
          {birthSummary(child) && <p className="break-words text-xs text-slate-600">{birthSummary(child)}</p>}
          {child.history && <p className="whitespace-pre-wrap break-words text-xs text-slate-600"><span className="font-semibold text-slate-800">Tiền sử:</span> {child.history}</p>}
          {child.note && <p className="whitespace-pre-wrap break-words text-xs text-slate-600">{child.note}</p>}
        </article>)}
      </div>}
  </div>;
}
