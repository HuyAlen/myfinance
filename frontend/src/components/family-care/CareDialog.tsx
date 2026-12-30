"use client";

import { useState, type FormEvent } from "react";
import { ClipboardCopy, NotebookPen, Trash2 } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { addDays, MEAL_SLOTS, type MealEntry, type MealSlot } from "@/src/lib/family-care/familyCare";
import {
  ACTIVITIES, CARE_KINDS, CARE_LIMITS, careProblem, dateOf, DIAPERS, EAT_LEVELS, lastMilk, LIKINGS, monthOf, planLog, SLEEP_TYPES,
  stamp, stampOf, timeOf, upsertCare, type CareEntry, type CareKind,
} from "@/src/lib/family-care/careLog";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { AllergyWarning, chip, DANGER, Field, FIELD, PRIMARY, SECONDARY } from "./shared";

/** `entry` edits one record; `plan` records a planned dish. */
export type CareDraft = { kind: CareKind; date: string; childIds: string[]; entry?: CareEntry; plan?: MealEntry };

type PerChild = { amount: string; unit: string; level: string; liking: string; reaction: string; milkType: string; prepared: string; consumed: string; note: string };
const EMPTY: PerChild = { amount: "", unit: "", level: "", liking: "", reaction: "", milkType: "", prepared: "", consumed: "", note: "" };
const text = (value: number | null) => value === null ? "" : String(value);
const perChild = (e: CareEntry): PerChild => ({
  ...EMPTY, note: e.note,
  ...(e.kind === "meal" ? { amount: text(e.amount), unit: e.unit, level: e.level, liking: e.liking, reaction: e.reaction } : {}),
  ...(e.kind === "milk" ? { milkType: e.milkType, prepared: text(e.preparedMl), consumed: text(e.consumedMl) } : {}),
});
/** "" is "not recorded"; anything unreadable is rejected rather than saved as 0. */
function number(value: string, max: number) {
  if (!value.trim()) return null;
  const n = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`Nhập số từ 0 đến ${max}.`);
  return n;
}

export default function CareDialog({ draft, data, entries, onClose }: { draft: CareDraft; data: FamilyCareData; entries: CareEntry[]; onClose: () => void }) {
  const library = data.library!;
  const { entry, plan } = draft;
  const kind = draft.kind;
  const now = new Date();
  const nowStamp = stampOf(now);
  const [date, setDate] = useState(entry ? dateOf(entry.at) : draft.date);
  const [time, setTime] = useState(entry ? timeOf(entry.at) : draft.date === dateOf(nowStamp) ? timeOf(nowStamp) : "");
  const [dateValid, setDateValid] = useState(true);
  const [childIds, setChildIds] = useState(draft.childIds);
  const [values, setValues] = useState<Record<string, PerChild>>(() => entry ? { [entry.childId]: perChild(entry) } : {});
  const meal = entry?.kind === "meal" ? entry : undefined;
  const [slot, setSlot] = useState<MealSlot>(meal?.slot ?? plan?.slot ?? "lunch");
  const [slotName, setSlotName] = useState(meal?.slotName ?? plan?.slotName ?? "");
  const [foodName, setFoodName] = useState(meal?.foodName ?? plan?.foodName ?? "");
  // Until the parent picks one, the type follows the start time.
  const [pickedSleepType, setSleepType] = useState<"day" | "night" | "">(entry?.kind === "sleep" ? entry.sleepType : "");
  const startHour = time ? Number(time.slice(0, 2)) : now.getHours();
  const sleepType = pickedSleepType || (startHour >= 18 || startHour < 6 ? "night" : "day");
  const [endDate, setEndDate] = useState(entry?.kind === "sleep" && entry.end ? dateOf(entry.end) : entry ? dateOf(entry.at) : draft.date);
  const [endTime, setEndTime] = useState(entry?.kind === "sleep" && entry.end ? timeOf(entry.end) : "");
  const [endValid, setEndValid] = useState(true);
  const [diaper, setDiaper] = useState(entry?.kind === "diaper" ? entry.diaper : "");
  const [activity, setActivity] = useState(entry?.kind === "activity" ? entry.activity : "bath");
  const [minutes, setMinutes] = useState(entry?.kind === "activity" ? text(entry.minutes) : "");
  const [note, setNote] = useState(entry?.note ?? "");
  // One id per child for the life of the form, so a repeated save cannot add a second record.
  const [ids] = useState(() => new Map<string, string>());
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const toast = useToast();

  const separate = kind === "meal" || kind === "milk";
  // A planned dish is recorded once per child; existing records are edited, never overwritten from here.
  const children = library.children.filter(c => (!c.archived || draft.childIds.includes(c.id)) && !(plan && planLog(entries, plan.id, c.id)));
  const chosen = children.filter(c => childIds.includes(c.id));
  const food = library.foods.find(f => f.id === (meal?.foodId ?? plan?.foodId)) ?? library.foods.find(f => !f.archived && f.name === foodName.trim());
  const units = [...new Set(["g", "ml", "bát", "thìa", "miếng", ...entries.flatMap(e => e.kind === "meal" && e.unit ? [e.unit] : [])])];
  const milkTypes = [...new Set(entries.flatMap(e => e.kind === "milk" && e.milkType ? [e.milkType] : []))];
  const value = (id: string) => values[id] ?? EMPTY;
  const set = (id: string, change: Partial<PerChild>) => { setValues(prev => ({ ...prev, [id]: { ...(prev[id] ?? EMPTY), ...change } })); setProblem(null); };
  const toggle = (id: string) => { setProblem(null); setChildIds(prev => entry ? [id] : prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]); };
  const idFor = (childId: string) => {
    if (entry) return entry.id;
    if (!ids.has(childId)) ids.set(childId, crypto.randomUUID());
    return ids.get(childId)!;
  };

  function build(): CareEntry[] {
    if (!childIds.length) throw new Error("Chọn ít nhất một bé.");
    if (!dateValid || !date || !time) throw new Error("Nhập ngày và giờ.");
    const at = stamp(date, time);
    if (kind === "meal") {
      if (!foodName.trim()) throw new Error("Nhập tên món ăn.");
      if (slot === "other" && !slotName.trim()) throw new Error("Đặt tên cho bữa.");
    }
    if (kind === "diaper" && !diaper) throw new Error("Chọn loại tã.");
    let end = "";
    if (kind === "sleep" && endTime) {
      if (!endValid || !endDate) throw new Error("Nhập ngày thức dậy.");
      end = stamp(endDate, endTime);
    }
    return childIds.map(childId => {
      const v = value(childId);
      const base = { id: idFor(childId), childId, at, note: (separate ? v.note : note).trim() };
      if (kind === "meal") return {
        ...base, kind, slot, slotName: slot === "other" ? slotName.trim() : "", foodId: food?.id ?? "", foodName: foodName.trim().slice(0, 80),
        planId: meal?.planId ?? plan?.id ?? "", amount: number(v.amount, CARE_LIMITS.amount), unit: v.unit.trim().slice(0, 20),
        level: v.level as "", liking: v.liking as "", reaction: v.reaction.trim(),
      };
      if (kind === "milk") {
        const prepared = number(v.prepared, CARE_LIMITS.ml), consumed = number(v.consumed, CARE_LIMITS.ml);
        if (prepared === null && consumed === null) throw new Error("Nhập lượng đã uống hoặc lượng đã pha.");
        return { ...base, kind, milkType: v.milkType.trim().slice(0, 60), preparedMl: prepared, consumedMl: consumed };
      }
      if (kind === "sleep") return { ...base, kind, sleepType, end };
      if (kind === "diaper") return { ...base, kind, diaper: diaper as "wet" };
      return { ...base, kind, activity: activity as "bath", minutes: number(minutes, CARE_LIMITS.duration) };
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    let incoming: CareEntry[];
    try { incoming = build(); } catch (e) { return setProblem(e instanceof Error ? e.message : "Dữ liệu chưa hợp lệ."); }
    const early = careProblem(entries, incoming, Date.now());
    if (early) return setProblem(early);
    // The month before is included so a sleep running over the 1st is checked too.
    const months = incoming.flatMap(e => [monthOf(e.at), monthOf(addDays(dateOf(e.at), -1))]).concat(entry ? monthOf(entry.at) : []);
    let blocked: string | null = null;
    const saved = await data.updateCare(months, current => {
      blocked = careProblem(current, incoming, Date.now());
      return blocked ? current : upsertCare(current, incoming);
    });
    if (blocked) return setProblem(blocked);
    if (saved) { toast.success("Đã lưu nhật ký."); onClose(); }
  }
  const remove = () => setConfirm({
    title: "Xóa bản ghi?", description: "Bản ghi này sẽ bị xóa khỏi nhật ký.", confirmText: "Xóa", variant: "danger",
    onConfirm: async () => { if (await data.updateCare([monthOf(entry!.at)], current => current.filter(e => e.id !== entry!.id))) onClose(); },
  });
  const choice = (options: readonly (readonly [string, string])[], selected: string, pick: (key: string) => void, label: string) =>
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map(([key, name]) => <button key={key} type="button" className={chip(selected === key)} aria-pressed={selected === key} onClick={() => { setProblem(null); pick(key); }}>{name}</button>)}
    </div>;
  const title = `${entry ? "Sửa" : "Ghi nhận"}: ${CARE_KINDS.find(([k]) => k === kind)![1]}`;

  return <>
    <AppModal open title={title} onClose={onClose} icon={<NotebookPen size={20} />}>
      <form className="grid grid-cols-1 gap-4 p-4 sm:p-6 [&_input]:scroll-mb-28" onSubmit={submit} noValidate>
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold text-slate-700">Bé</legend>
          <div className="flex flex-wrap gap-2">{children.map(child => <button key={child.id} type="button" className={chip(childIds.includes(child.id))} aria-pressed={childIds.includes(child.id)} onClick={() => toggle(child.id)}>{child.nickname}</button>)}</div>
        </fieldset>
        <div className="grid min-w-0 grid-cols-1 gap-3 min-[380px]:grid-cols-[minmax(0,1fr)_9rem]">
          <div className="grid min-w-0 content-start gap-1.5">
            <label htmlFor="care-date" className="text-sm font-semibold text-slate-700">{kind === "sleep" ? "Ngày bắt đầu" : "Ngày"}</label>
            <FormattedDateInput id="care-date" format={DEFAULT_DATE_DISPLAY_FORMAT} min="2000-01-01" max={dateOf(nowStamp)} value={date} onChange={v => { setDate(v); setProblem(null); if (kind === "sleep" && !endTime) setEndDate(v); }} onValidityChange={setDateValid} />
          </div>
          <Field label={kind === "sleep" ? "Giờ bắt đầu" : "Giờ"}><input type="time" className={FIELD} value={time} onChange={e => { setTime(e.target.value); setProblem(null); }} /></Field>
        </div>

        {kind === "meal" && <>
          <Field label="Bữa"><select className={FIELD} value={slot} onChange={e => setSlot(e.target.value as MealSlot)}>{MEAL_SLOTS.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></Field>
          {slot === "other" && <Field label="Tên bữa"><input className={FIELD} value={slotName} maxLength={40} onChange={e => setSlotName(e.target.value)} /></Field>}
          {plan ? <p className="break-words text-sm font-semibold text-slate-800">Món theo thực đơn: {foodName}</p>
            : <Field label="Món ăn"><input className={FIELD} list="care-foods" value={foodName} maxLength={80} placeholder="Chọn trong kho hoặc nhập tên" onChange={e => { setFoodName(e.target.value); setProblem(null); }} /></Field>}
          <datalist id="care-foods">{library.foods.filter(f => !f.archived).map(f => <option key={f.id} value={f.name} />)}</datalist>
          <datalist id="care-units">{units.map(u => <option key={u} value={u} />)}</datalist>
          <AllergyWarning food={food} kids={chosen} />
        </>}
        {kind === "sleep" && <>
          {choice(SLEEP_TYPES, sleepType, key => setSleepType(key as "day"), "Loại giấc ngủ")}
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[380px]:grid-cols-[minmax(0,1fr)_9rem]">
            <div className="grid min-w-0 content-start gap-1.5">
              <label htmlFor="care-end-date" className="text-sm font-semibold text-slate-700">Ngày thức dậy</label>
              <FormattedDateInput id="care-end-date" format={DEFAULT_DATE_DISPLAY_FORMAT} min="2000-01-01" max={dateOf(nowStamp)} value={endDate} onChange={v => { setEndDate(v); setProblem(null); }} onValidityChange={setEndValid} />
            </div>
            <Field label="Giờ thức dậy"><input type="time" className={FIELD} value={endTime} onChange={e => { setEndTime(e.target.value); setProblem(null); }} /></Field>
          </div>
          <p className="text-xs text-slate-500">Để trống giờ thức dậy nếu bé đang ngủ.</p>
          {endTime && time && endDate === date && endTime <= time && date < dateOf(nowStamp) &&
            <button type="button" className={SECONDARY + " justify-self-start"} onClick={() => setEndDate(addDays(date, 1))}>Qua đêm: thức dậy ngày hôm sau</button>}
        </>}
        {kind === "diaper" && choice(DIAPERS, diaper, key => setDiaper(key as "wet"), "Loại tã")}
        {kind === "activity" && <>
          {choice(ACTIVITIES, activity, key => setActivity(key as "bath"), "Loại hoạt động")}
          <Field label="Thời lượng (phút, không bắt buộc)"><input className={FIELD} inputMode="numeric" value={minutes} onChange={e => setMinutes(e.target.value)} /></Field>
        </>}

        {separate && <datalist id="care-milk-types">{milkTypes.map(t => <option key={t} value={t} />)}</datalist>}
        {separate && chosen.map(child => { const v = value(child.id); const previous = kind === "milk" && !entry ? lastMilk(entries, child.id) : undefined; return <fieldset key={child.id} className="grid min-w-0 gap-3 rounded-2xl border border-slate-200 p-3" data-care-child={child.id}>
          <legend className="px-1 text-sm font-bold text-slate-900">{child.nickname}</legend>
          {kind === "milk" ? <>
            {previous && <button type="button" className={SECONDARY + " justify-self-start"} onClick={() => set(child.id, { milkType: previous.milkType, prepared: text(previous.preparedMl), consumed: text(previous.consumedMl) })}><ClipboardCopy size={15} />Chép cữ trước</button>}
            <div className="grid min-w-0 grid-cols-2 gap-3">
              <Field label="Đã uống (ml)"><input className={FIELD} inputMode="decimal" value={v.consumed} onChange={e => set(child.id, { consumed: e.target.value })} /></Field>
              <Field label="Đã pha (ml)"><input className={FIELD} inputMode="decimal" value={v.prepared} onChange={e => set(child.id, { prepared: e.target.value })} /></Field>
            </div>
            <Field label="Loại sữa"><input className={FIELD} list="care-milk-types" maxLength={60} value={v.milkType} onChange={e => set(child.id, { milkType: e.target.value })} /></Field>
          </> : <>
            {choice(EAT_LEVELS, v.level, key => set(child.id, { level: v.level === key ? "" : key }), `Mức độ ăn của ${child.nickname}`)}
            <div className="grid min-w-0 grid-cols-2 gap-3">
              <Field label="Lượng ăn"><input className={FIELD} inputMode="decimal" value={v.amount} onChange={e => set(child.id, { amount: e.target.value })} /></Field>
              <Field label="Đơn vị"><input className={FIELD} list="care-units" maxLength={20} value={v.unit} onChange={e => set(child.id, { unit: e.target.value })} /></Field>
            </div>
            {choice(LIKINGS, v.liking, key => set(child.id, { liking: v.liking === key ? "" : key }), `Mức độ yêu thích của ${child.nickname}`)}
            <Field label="Phản ứng phụ huynh quan sát"><input className={FIELD} maxLength={500} value={v.reaction} onChange={e => set(child.id, { reaction: e.target.value })} /></Field>
          </>}
          <Field label="Ghi chú"><input className={FIELD} maxLength={500} value={v.note} onChange={e => set(child.id, { note: e.target.value })} /></Field>
        </fieldset>; })}
        {!separate && <Field label="Ghi chú"><input className={FIELD} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field>}

        {entry && <button type="button" className={DANGER + " justify-self-start"} disabled={data.saving} onClick={remove}><Trash2 size={16} />Xóa bản ghi</button>}
        <div className="sticky bottom-0 -mx-4 grid gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
          <SaveError message={problem ?? data.error} />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button type="button" className={SECONDARY} onClick={onClose}>Hủy</button>
            <button type="submit" className={PRIMARY} disabled={data.saving}>{data.saving ? "Đang lưu…" : "Lưu"}</button>
          </div>
        </div>
      </form>
    </AppModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}
