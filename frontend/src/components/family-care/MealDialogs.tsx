"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Copy, LayoutTemplate, Trash2, UtensilsCrossed } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import {
  addDays, applyTemplate, copyDay, copyWeek, findDuplicate, fullDate, LIMITS, MEAL_SLOTS, pickNotes, placeEntry,
  planCopy, removeEntry, shiftEntry, shortDate, slotLabel, templateFromWeek, upsertEntry, WEEKDAY_SHORT, weekDates, weekdayOf, yearOf,
  type DuplicatePolicy, type Incoming, type MealEntry, type MealSlot, type MealTemplate,
} from "@/src/lib/family-care/familyCare";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { newFood, searchFoods } from "./FoodLibrary";
import { AllergyWarning, chip, DANGER, Field, FIELD, PRIMARY, SECONDARY, Thumb } from "./shared";

const DATE_PROPS = { format: DEFAULT_DATE_DISPLAY_FORMAT, min: "2000-01-01", max: "2100-12-31" } as const;

export type EntryDraft = { entry: MealEntry; isNew: boolean };
export const newEntry = (date: string, slot: MealSlot, childIds: string[], slotName = ""): EntryDraft => ({
  isNew: true,
  entry: { id: crypto.randomUUID(), date, slot, slotName, foodId: "", foodName: "", childIds, note: "", childNotes: {} },
});

export function EntryDialog({ draft, data, entries, onClose, onRecord }: { draft: EntryDraft; data: FamilyCareData; entries: MealEntry[]; onClose: () => void; onRecord?: () => void }) {
  const library = data.library!;
  const [entry, setEntry] = useState(draft.entry);
  const [query, setQuery] = useState("");
  const [dateValid, setDateValid] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const toast = useToast();
  const update = (change: Partial<MealEntry>) => { setEntry(prev => ({ ...prev, ...change })); setProblem(null); };
  // Archived children stay listed only on meals that already include them.
  const children = library.children.filter(c => !c.archived || draft.entry.childIds.includes(c.id));
  const food = library.foods.find(f => f.id === entry.foodId);
  const options = searchFoods(library.foods.filter(f => !f.archived), query)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, "vi")).slice(0, 30);
  const name = query.trim();
  const canCreate = name.length > 0 && !library.foods.some(f => !f.archived && f.name.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"));

  async function createFood() {
    const created = newFood(name.slice(0, 80));
    if (await data.updateLibrary(current => ({ ...current, foods: [...current.foods, created] }))) {
      update({ foodId: created.id, foodName: created.name }); setQuery("");
    }
  }
  async function save(addAnother: boolean) {
    if (!dateValid || !entry.date) return setProblem("Chọn ngày hợp lệ.");
    if (!entry.foodId) return setProblem("Chọn một món ăn.");
    if (!entry.childIds.length) return setProblem("Chọn ít nhất một bé.");
    if (entry.slot === "other" && !entry.slotName.trim()) return setProblem("Đặt tên cho bữa.");
    const next: MealEntry = { ...entry, slotName: entry.slot === "other" ? entry.slotName.trim() : "", note: entry.note.trim(), childNotes: pickNotes(entry.childNotes, entry.childIds) };
    const moved = draft.isNew || next.date !== draft.entry.date || next.slot !== draft.entry.slot || next.slotName !== draft.entry.slotName;
    const years = [yearOf(next.date), yearOf(draft.entry.date)];
    let duplicate = false;
    const saved = await data.updateEntries(years, current => {
      if (findDuplicate(current, next, next.id)) { duplicate = true; return current; }
      return moved ? placeEntry(current, next) : upsertEntry(current, next);
    });
    if (duplicate) return setProblem("Món này đã có trong bữa đó cho ít nhất một bé đã chọn. Hãy sửa mục đang có.");
    if (!saved) return;
    toast.success(`Đã lưu ${next.foodName}.`);
    if (addAnother) { setEntry({ ...next, id: crypto.randomUUID(), foodId: "", foodName: "", note: "", childNotes: {} }); setQuery(""); }
    else onClose();
  }
  const shift = (step: -1 | 1) => data.updateEntries([yearOf(draft.entry.date)], current => shiftEntry(current, entry.id, step));
  const remove = () => setConfirm({
    title: "Xóa món khỏi thực đơn?", description: `${entry.foodName} · ${slotLabel(draft.entry)} ${fullDate(draft.entry.date)}`, confirmText: "Xóa", variant: "danger",
    onConfirm: async () => { if (await data.updateEntries([yearOf(draft.entry.date)], current => removeEntry(current, entry.id))) onClose(); },
  });
  const all = library.children.filter(c => !c.archived).map(c => c.id);
  const everyone = all.length > 0 && all.every(id => entry.childIds.includes(id));
  const peers = entries.filter(e => e.date === draft.entry.date && slotLabel(e) === slotLabel(draft.entry));

  return <>
    <AppModal open title={draft.isNew ? "Thêm món vào thực đơn" : "Sửa món trong thực đơn"} onClose={onClose} icon={<UtensilsCrossed size={20} />}>
      <form className="grid gap-4 p-4 sm:p-6" onSubmit={(event: FormEvent) => { event.preventDefault(); void save(false); }}>
        <SaveError message={problem ?? data.error} />
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="meal-date" className="text-sm font-semibold text-slate-700">Ngày</label>
            <FormattedDateInput id="meal-date" {...DATE_PROPS} value={entry.date} onChange={date => update({ date })} onValidityChange={setDateValid} />
          </div>
          <Field label="Bữa"><select className={FIELD} value={entry.slot} onChange={e => update({ slot: e.target.value as MealSlot })}>{MEAL_SLOTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        </div>
        {entry.slot === "other" && <Field label="Tên bữa"><input className={FIELD} value={entry.slotName} maxLength={40} onChange={e => update({ slotName: e.target.value })} /></Field>}

        <div className="grid min-w-0 gap-1.5">
          <p className="text-sm font-semibold text-slate-700">Món ăn{entry.foodName && <span className="ml-1 font-bold text-blue-700" data-selected-food>: {entry.foodName}</span>}</p>
          <input type="search" className={FIELD} aria-label="Tìm món để thêm" placeholder="Tìm hoặc nhập tên món mới…" value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
          <div className="grid max-h-48 gap-1 overflow-y-auto overscroll-contain" role="listbox" aria-label="Chọn món">
            {options.map(option => <button key={option.id} type="button" role="option" aria-selected={entry.foodId === option.id}
              className={`flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-2 py-1 text-left text-sm ${entry.foodId === option.id ? "border-blue-500! bg-blue-50 font-bold text-blue-800" : "border-slate-200 text-slate-800"}`}
              onClick={() => update({ foodId: option.id, foodName: option.name })}><Thumb src={data.images[option.photoId]} className="size-9" /><span className="min-w-0 break-words">{option.name}</span></button>)}
          </div>
          {canCreate && <button type="button" className={SECONDARY + " justify-self-start"} disabled={data.saving} onClick={() => { void createFood(); }}>Tạo món “{name.slice(0, 40)}”</button>}
        </div>

        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold text-slate-700">Áp dụng cho</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={chip(everyone)} aria-pressed={everyone} onClick={() => update({ childIds: [...new Set([...entry.childIds, ...all])] })}>Tất cả các bé</button>
            {children.map(child => { const on = entry.childIds.includes(child.id); return <button key={child.id} type="button" className={chip(on)} aria-pressed={on}
              onClick={() => update({ childIds: on ? entry.childIds.filter(id => id !== child.id) : [...entry.childIds, child.id] })}>{child.nickname}</button>; })}
          </div>
        </fieldset>
        <AllergyWarning food={food} kids={children.filter(c => entry.childIds.includes(c.id))} />
        <Field label="Ghi chú chung"><input className={FIELD} value={entry.note} maxLength={500} onChange={e => update({ note: e.target.value })} /></Field>
        {children.filter(c => entry.childIds.includes(c.id)).map(child => <Field key={child.id} label={`Khẩu phần / ghi chú riêng cho ${child.nickname}`}>
          <input className={FIELD} value={entry.childNotes[child.id] ?? ""} maxLength={200} onChange={e => update({ childNotes: { ...entry.childNotes, [child.id]: e.target.value } })} />
        </Field>)}

        {!draft.isNew && <div className="flex flex-wrap gap-2">
          {onRecord && <button type="button" className={SECONDARY} onClick={onRecord}>Ghi nhận ăn</button>}
          {peers.length > 1 && <>
            <button type="button" className={SECONDARY} disabled={data.saving || peers[0]?.id === entry.id} onClick={() => { void shift(-1); }}><ArrowUp size={16} />Lên trên</button>
            <button type="button" className={SECONDARY} disabled={data.saving || peers.at(-1)?.id === entry.id} onClick={() => { void shift(1); }}><ArrowDown size={16} />Xuống dưới</button>
          </>}
          <button type="button" className={DANGER} disabled={data.saving} onClick={remove}><Trash2 size={16} />Xóa khỏi thực đơn</button>
        </div>}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          {draft.isNew ? <button type="button" className={SECONDARY} disabled={data.saving} onClick={() => { void save(true); }}>Lưu & thêm món</button>
            : <button type="button" className={SECONDARY} onClick={onClose}>Hủy</button>}
          <button type="submit" className={PRIMARY} disabled={data.saving}>{data.saving ? "Đang lưu…" : "Lưu"}</button>
        </div>
      </form>
    </AppModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}

/** Preview of a copy, then the save. Nothing is overwritten unless "replace" is chosen. */
function CopyPreview({ data, incoming, sourceYears, onDone }: { data: FamilyCareData; incoming: Incoming[]; sourceYears: number[]; onDone: () => void }) {
  const [policy, setPolicy] = useState<DuplicatePolicy>("skip");
  const toast = useToast();
  const { readYear } = data;
  const years = [...new Set([...incoming.map(i => yearOf(i.date)), ...sourceYears])];
  const yearKey = years.join(",");
  useEffect(() => { for (const year of yearKey.split(",")) if (year) void readYear(Number(year)).catch(() => undefined); }, [yearKey, readYear]);
  const ready = years.every(year => data.meals[year]);
  const active = new Set(data.library!.children.filter(c => !c.archived).map(c => c.id));
  const existing = years.flatMap(year => data.meals[year]?.document.entries ?? []);
  let preview = 0;
  const plan = planCopy(existing, incoming, active, policy, () => `preview-${preview++}`);
  async function apply() {
    const saved = await data.updateEntries(years, current => planCopy(current, incoming, active, policy, () => crypto.randomUUID()).entries);
    if (saved) { toast.success(`Đã thêm ${plan.added.length} món vào thực đơn.`); onDone(); }
  }
  if (!incoming.length) return <p className="text-sm text-slate-500">Nguồn chưa có món nào để sao chép.</p>;
  return <div className="grid min-w-0 gap-3" data-copy-preview>
    <Field label="Khi trùng món trong cùng bữa"><select className={FIELD} value={policy} onChange={e => setPolicy(e.target.value as DuplicatePolicy)}>
      <option value="skip">Bỏ qua, giữ mục đang có</option><option value="replace">Thay thế mục đang có</option>
    </select></Field>
    <p role="status" className="text-sm font-semibold text-slate-800">Thêm {plan.added.length} mục · trùng {plan.duplicates} · thay thế {plan.replaced}{plan.dropped ? ` · bỏ ${plan.dropped} mục của bé đã lưu trữ` : ""}</p>
    <ul className="grid max-h-40 gap-1 overflow-y-auto overscroll-contain text-xs text-slate-600">
      {plan.added.map((item, i) => <li key={i} className="break-words">{WEEKDAY_SHORT[weekdayOf(item.date)]} {shortDate(item.date)} · {slotLabel(item)} · {item.foodName}</li>)}
    </ul>
    <SaveError message={data.error} />
    <button type="button" className={PRIMARY} disabled={!ready || data.saving || (!plan.added.length && !plan.replaced)} onClick={() => { void apply(); }}>{data.saving ? "Đang lưu…" : ready ? "Áp dụng" : "Đang tải…"}</button>
  </div>;
}

export function CopyDialog({ data, date, onClose }: { data: FamilyCareData; date: string; onClose: () => void }) {
  const [scope, setScope] = useState<"day" | "week">("day");
  const [target, setTarget] = useState(addDays(date, 1));
  const [valid, setValid] = useState(true);
  const source = [...new Set(weekDates(date).map(yearOf))].flatMap(year => data.meals[year]?.document.entries ?? []);
  const same = scope === "day" ? target === date : weekDates(target)[0] === weekDates(date)[0];
  const incoming = !valid || !target || same ? [] : scope === "day" ? copyDay(source, date, target) : copyWeek(source, date, target);
  return <AppModal open title="Sao chép thực đơn" onClose={onClose} icon={<Copy size={20} />}>
    <div className="grid gap-4 p-4 sm:p-6">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Phạm vi sao chép">
        {(["day", "week"] as const).map(value => <button key={value} type="button" className={chip(scope === value)} aria-pressed={scope === value}
          onClick={() => { setScope(value); setTarget(addDays(date, value === "day" ? 1 : 7)); }}>{value === "day" ? `Ngày ${shortDate(date)}` : `Tuần ${shortDate(weekDates(date)[0])}–${shortDate(weekDates(date)[6])}`}</button>)}
      </div>
      <div className="grid min-w-0 gap-1.5">
        <label htmlFor="copy-target" className="text-sm font-semibold text-slate-700">{scope === "day" ? "Đến ngày" : "Đến tuần chứa ngày"}</label>
        <FormattedDateInput id="copy-target" {...DATE_PROPS} value={target} onChange={setTarget} onValidityChange={setValid} />
      </div>
      {same ? <p className="text-sm text-slate-500">Chọn đích khác nguồn.</p>
        : <CopyPreview data={data} incoming={incoming} sourceYears={[]} onDone={onClose} />}
    </div>
  </AppModal>;
}

export function TemplateDialog({ data, date, onClose }: { data: FamilyCareData; date: string; onClose: () => void }) {
  const library = data.library!;
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<MealTemplate | null>(null);
  const [target, setTarget] = useState(date);
  const [valid, setValid] = useState(true);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const toast = useToast();
  const source = [...new Set(weekDates(date).map(yearOf))].flatMap(year => data.meals[year]?.document.entries ?? []);
  const items = templateFromWeek(source, date);
  async function create(event: FormEvent) {
    event.preventDefault();
    const template = { id: crypto.randomUUID(), name: name.trim().slice(0, 60), items };
    if (!template.name || !items.length) return;
    if (await data.updateLibrary(current => ({ ...current, templates: [...current.templates, template] }))) { toast.success(`Đã lưu mẫu ${template.name}.`); setName(""); }
  }
  return <>
    <AppModal open title="Mẫu thực đơn" onClose={onClose} icon={<LayoutTemplate size={20} />}>
      <div className="grid gap-4 p-4 sm:p-6">
        <SaveError message={data.error} />
        <form className="grid min-w-0 gap-2" onSubmit={create}>
          <Field label={`Lưu tuần ${shortDate(weekDates(date)[0])}–${shortDate(weekDates(date)[6])} thành mẫu (${items.length} mục)`}>
            <input className={FIELD} value={name} maxLength={60} placeholder="Tên mẫu" onChange={e => setName(e.target.value)} />
          </Field>
          <button type="submit" className={SECONDARY + " justify-self-start"} disabled={data.saving || !name.trim() || !items.length || library.templates.length >= LIMITS.templates}>Lưu mẫu</button>
        </form>
        {!library.templates.length && <p className="text-sm text-slate-500">Chưa có mẫu nào.</p>}
        <ul className="grid gap-2">{library.templates.map(template => <li key={template.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2">
          <span className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-800">{template.name} <span className="font-normal text-slate-500">· {template.items.length} mục</span></span>
          <button type="button" className={chip(selected?.id === template.id)} aria-pressed={selected?.id === template.id} onClick={() => setSelected(template)}>Áp dụng</button>
          <button type="button" className={DANGER} aria-label={`Xóa mẫu ${template.name}`} onClick={() => setConfirm({ title: "Xóa mẫu thực đơn?", description: template.name, confirmText: "Xóa", variant: "danger", onConfirm: async () => { await data.updateLibrary(current => ({ ...current, templates: current.templates.filter(t => t.id !== template.id) })); setSelected(null); } })}><Trash2 size={16} /></button>
        </li>)}</ul>
        {selected && <>
          <div className="grid min-w-0 gap-1.5">
            <label htmlFor="template-target" className="text-sm font-semibold text-slate-700">Áp dụng vào tuần chứa ngày</label>
            <FormattedDateInput id="template-target" {...DATE_PROPS} value={target} onChange={setTarget} onValidityChange={setValid} />
          </div>
          {valid && target && <CopyPreview data={data} incoming={applyTemplate(selected, target)} sourceYears={[]} onDone={onClose} />}
        </>}
      </div>
    </AppModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}
