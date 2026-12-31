"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Archive, ArchiveRestore, Baby, BookImage, HeartPulse, Pencil, Sprout, Syringe } from "lucide-react";
import { useToast } from "@/src/components/ui/ToastProvider";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { CHILD_COLORS, fullDate, shortDate, splitWords, type Child, type ChildColor } from "@/src/lib/family-care/familyCare";
import { milestoneDate, recentAchieved, type DevEntry } from "@/src/lib/family-care/development";
import { AgeLines, type DevSection } from "./DevelopmentViews";
import { byNewest, formatNumber, latestMetric, logTitle, METRICS, ofKind, type HealthEntry } from "@/src/lib/family-care/healthLog";
import { dateOf } from "@/src/lib/family-care/stamp";
import { VACCINE_STATUSES, vaccinesOf, vaccineStatus, type VaccineStatus } from "@/src/lib/family-care/vaccination";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { Avatar, CHILD_TONES, DateField, Empty, FamilyModal, Field, FIELD, FORM, FormFooter, ICON_BUTTON, LINK, parseNumber, PhotoField, SECONDARY } from "./shared";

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

const PAIR = "grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2";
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
  return <FamilyModal size="xl" title={exists ? "Sửa hồ sơ bé" : "Thêm bé"} onClose={onClose} icon={<Baby size={18} />}>
    <form onSubmit={submit} className={FORM} data-profile-form>
      {!exists && <div className="flex flex-wrap gap-2" aria-label="Gợi ý cấu hình">
        {SUGGESTIONS.map(([nickname, color]) => <button key={nickname} type="button" className={SECONDARY} onClick={() => setDraft(prev => ({ ...prev, nickname, color }))}>
          <span className={`size-2.5 rounded-full ${CHILD_TONES[color].dot}`} aria-hidden="true" />{nickname}
        </button>)}
      </div>}
      <div className={PAIR}>
        <Field label="Tên gọi ở nhà" required><input className={FIELD} value={draft.nickname} maxLength={40} required onChange={e => update("nickname", e.target.value)} /></Field>
        <Field label="Họ tên" optional><input className={FIELD} value={draft.fullName} maxLength={80} onChange={e => update("fullName", e.target.value)} /></Field>
        <DateField id="child-birth" label="Ngày sinh" optional min="" max={formatLocalISODate()} value={draft.birthDate} onChange={value => update("birthDate", value)} onValid={setDateValid} />
        <Field label="Giới tính"><select className={FIELD + " h-11"} value={draft.gender} onChange={e => update("gender", e.target.value as Child["gender"])}><option value="">Không ghi</option><option value="female">Bé gái</option><option value="male">Bé trai</option></select></Field>
        <Field label="Màu nhận diện"><select className={FIELD} value={draft.color} onChange={e => update("color", e.target.value as ChildColor)}>{CHILD_COLORS.map(color => <option key={color} value={color}>{CHILD_TONES[color].label}</option>)}</select></Field>
        <Field label="Avatar (một biểu tượng)" optional><input className={FIELD} value={draft.avatar} maxLength={8} onChange={e => update("avatar", e.target.value)} placeholder="🐣" /></Field>
      </div>
      <PhotoField value={draft.photoId} src={data.images[draft.photoId]} addImage={data.addImage} onChange={photoId => update("photoId", photoId)} />
      <Field label="Thực phẩm dị ứng phụ huynh đã ghi nhận" optional><input className={FIELD} value={lists.allergies} onChange={e => setLists(prev => ({ ...prev, allergies: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
      <div className={PAIR}>
        <Field label="Món yêu thích" optional><input className={FIELD} value={lists.likes} onChange={e => setLists(prev => ({ ...prev, likes: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
        <Field label="Món không thích" optional><input className={FIELD} value={lists.dislikes} onChange={e => setLists(prev => ({ ...prev, dislikes: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
      </div>
      <details className="rounded-xl border border-slate-200 px-3" open={Boolean(birthSummary(child) || child.history)}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-700">Thông tin lúc sinh và tiền sử · tùy chọn</summary>
        <div className="grid min-w-0 grid-cols-2 gap-3 pb-3">
          {BIRTH_FIELDS.map(([key, label]) => <Field key={key} label={label}><input className={FIELD + " mt-auto"} inputMode="decimal" value={birth[key]} onChange={e => { setBirth(prev => ({ ...prev, [key]: e.target.value })); setProblem(null); }} /></Field>)}
          <div className="col-span-2"><Field label="Kiểu sinh"><select className={FIELD} value={draft.birthType ?? ""} onChange={e => update("birthType", e.target.value as Child["birthType"])}>{BIRTH_TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field></div>
          <div className="col-span-2"><Field label="Tiền sử do phụ huynh ghi"><textarea className={FIELD} rows={3} maxLength={2000} value={draft.history ?? ""} onChange={e => update("history", e.target.value)} /></Field></div>
        </div>
      </details>
      <Field label="Ghi chú" optional><textarea className={FIELD} rows={2} value={draft.note} maxLength={1000} onChange={e => update("note", e.target.value)} /></Field>
      <FormFooter error={problem ?? data.error} saving={data.saving} disabled={!dateValid} onClose={onClose} submitLabel="Lưu hồ sơ" />
    </form>
  </FamilyModal>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid min-w-0 grid-cols-1 content-start gap-1 border-t border-slate-100 pt-2">
    <h4 className="text-xs font-bold text-slate-800">{title}</h4>
    {children}
  </section>;
}
const line = (label: string, value: string) => value && <p className="whitespace-pre-wrap break-words text-xs text-slate-600"><span className="font-semibold">{label}:</span> {value}</p>;

/** Latest measurements, health note and vaccination counts, with a way into each tab. */
/** Latest achievements and the way into this child's timeline and album. */
function DevelopmentSummary({ child, entries, onOpen }: { child: Child; entries: DevEntry[]; onOpen: (childId: string, section: DevSection) => void }) {
  const recent = recentAchieved(entries, [child.id], 3);
  return <Group title="Phát triển">
    <p className="break-words text-xs text-slate-600">{recent.length ? recent.map(m => `${m.name} (${shortDate(milestoneDate(m))})`).join(" · ") : "Chưa ghi nhận cột mốc thành thạo"}</p>
    <div className="-ml-2 flex flex-wrap">
      <button type="button" className={LINK} onClick={() => onOpen(child.id, "timeline")}><Sprout size={15} />Dòng thời gian</button>
      <button type="button" className={LINK} onClick={() => onOpen(child.id, "album")}><BookImage size={15} />Album</button>
    </div>
  </Group>;
}

function HealthSummary({ child, entries, today, onOpen }: { child: Child; entries: HealthEntry[]; today: string; onOpen: (tab: "health" | "vaccines") => void }) {
  const measured = METRICS.flatMap(([key, label, unit]) => { const m = latestMetric(entries, child.id, key); return m ? [`${label} ${formatNumber(m.value)} ${unit}`] : []; });
  const log = byNewest(ofKind(entries, "log")).find(l => l.childId === child.id);
  const statuses = vaccinesOf(entries, [child.id]).map(v => vaccineStatus(v, today));
  const count = (status: VaccineStatus) => statuses.filter(s => s === status).length;
  const facts = [
    measured.join(" · "),
    log ? `Sức khỏe ${shortDate(dateOf(log.at))}: ${logTitle(log)}` : "",
    VACCINE_STATUSES.filter(([key]) => count(key)).map(([key, label]) => `${label}: ${count(key)}`).join(" · "),
  ].filter(Boolean);
  return <Group title="Sức khỏe và tiêm chủng">
    {(facts.length ? facts : ["Chưa có số đo, ghi nhận sức khỏe hay mũi tiêm."]).map(fact => <p key={fact} className="break-words text-xs text-slate-600">{fact}</p>)}
    <div className="-ml-2 flex flex-wrap">
      <button type="button" className={LINK} onClick={() => onOpen("health")}><HeartPulse size={15} />Sức khỏe</button>
      <button type="button" className={LINK} onClick={() => onOpen("vaccines")}><Syringe size={15} />Tiêm chủng</button>
    </div>
  </Group>;
}

export default function ChildProfiles({ data, childId, entries, today, onOpen, onEdit, development, onDevelopment, expenses }: {
  expenses?: (child: Child) => ReactNode;
  data: FamilyCareData; childId: string; entries: HealthEntry[] | null; today: string; onOpen: (tab: "health" | "vaccines") => void; onEdit: (child: Child) => void;
  development: DevEntry[] | null; onDevelopment: (childId: string, section: DevSection) => void;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const children = data.library!.children;
  const shown = children.filter(c => c.archived === showArchived && (showArchived || !childId || c.id === childId));
  const archived = children.filter(c => c.archived).length;
  const setArchived = (child: Child, value: boolean) => data.updateLibrary(library => ({
    ...library, children: library.children.map(c => c.id === child.id ? { ...c, archived: value } : c),
  }));
  return <div className="grid min-w-0 gap-3">
    {(archived > 0 || showArchived) && <button type="button" className={SECONDARY + " justify-self-end"} aria-pressed={showArchived} onClick={() => setShowArchived(v => !v)}>{showArchived ? "Xem hồ sơ đang dùng" : `Đã lưu trữ (${archived})`}</button>}
    {!shown.length ? <Empty title={showArchived ? "Không có hồ sơ lưu trữ" : "Chưa có hồ sơ bé"} />
      : <div className="grid min-w-0 items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,21rem),1fr))]">
        {shown.map(child => <article key={child.id} className="grid min-w-0 grid-cols-1 content-start overflow-hidden rounded-2xl border border-slate-200 bg-white" data-child-card={child.id}>
          <div className="grid min-w-0 grid-cols-1 gap-2 p-3 sm:p-4">
            <div className={`fc-tint ${CHILD_TONES[child.color].tone} -m-3 mb-0 flex min-w-0 items-start gap-3 bg-(--tone-soft) p-3 sm:-m-4 sm:mb-0 sm:p-4`}>
              <Avatar child={child} images={data.images} size="size-16" />
              <div className="min-w-0 flex-1">
                <h3 className="break-words text-xl font-extrabold leading-tight text-(--tone)">{child.nickname}</h3>
                <AgeLines child={child} today={today} onEditChild={onEdit} />
              </div>
              <div className="flex shrink-0">
                <button type="button" className={ICON_BUTTON} aria-label={`Sửa hồ sơ ${child.nickname}`} onClick={() => onEdit(child)}><Pencil size={16} /></button>
                <button type="button" className={ICON_BUTTON} aria-label={`${child.archived ? "Khôi phục" : "Lưu trữ"} hồ sơ ${child.nickname}`} disabled={data.saving} onClick={() => { void setArchived(child, !child.archived); }}>{child.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}</button>
              </div>
            </div>
            {(child.fullName || child.birthDate || child.gender || child.note || child.allergies.length > 0 || child.likes.length > 0 || child.dislikes.length > 0 || birthSummary(child) || child.history) && <Group title="Thông tin">
              {line("Họ tên", child.fullName)}
              {line("Ngày sinh", child.birthDate && fullDate(child.birthDate))}
              {line("Giới tính", child.gender === "female" ? "Bé gái" : child.gender === "male" ? "Bé trai" : "")}
              {line("Dị ứng đã ghi nhận", child.allergies.join(", "))}
              {line("Yêu thích", child.likes.join(", "))}
              {line("Không thích", child.dislikes.join(", "))}
              {birthSummary(child) && <p className="break-words text-xs text-slate-600">{birthSummary(child)}</p>}
              {line("Tiền sử", child.history ?? "")}
              {line("Ghi chú", child.note)}
            </Group>}
            {entries && !child.archived && <HealthSummary child={child} entries={entries} today={today} onOpen={onOpen} />}
            {development && !child.archived && <DevelopmentSummary child={child} entries={development} onOpen={onDevelopment} />}
            {!child.archived && expenses?.(child)}
          </div>
        </article>)}
      </div>}
  </div>;
}
