"use client";

import { useState, type FormEvent } from "react";
import { Archive, ArchiveRestore, Clock, Plus, Star, Trash2, UtensilsCrossed, X } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { LIMITS, splitWords, type Food } from "@/src/lib/family-care/familyCare";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { AllergyWarning, chip, DANGER, Empty, Field, FIELD, ICON_BUTTON, PANEL, PhotoField, PRIMARY, SECONDARY, Thumb } from "./shared";

export const newFood = (name = "", category = "Khác"): Food => ({
  id: crypto.randomUUID(), name, photoId: "", category, ingredients: [], recipe: "", prepMinutes: null,
  note: "", favorite: false, allergyTags: [], archived: false,
});
export const searchFoods = (foods: readonly Food[], query: string) => {
  const q = query.trim().toLocaleLowerCase("vi");
  return foods.filter(f => !q || [f.name, ...f.ingredients].some(text => text.toLocaleLowerCase("vi").includes(q)));
};

function FoodEditor({ food, data, onClose }: { food: Food; data: FamilyCareData; onClose: () => void }) {
  const library = data.library!;
  const exists = library.foods.some(f => f.id === food.id);
  const [draft, setDraft] = useState(food);
  const [lists, setLists] = useState({ ingredients: food.ingredients.join(", "), allergyTags: food.allergyTags.join(", ") });
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const toast = useToast();
  const update = <K extends keyof Food>(key: K, value: Food[K]) => setDraft(prev => ({ ...prev, [key]: value }));
  const next: Food = { ...draft, name: draft.name.trim(), note: draft.note.trim(), recipe: draft.recipe.trim(), ingredients: splitWords(lists.ingredients), allergyTags: splitWords(lists.allergyTags) };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!next.name) return;
    const saved = await data.updateLibrary(current => ({
      ...current, foods: current.foods.some(f => f.id === next.id) ? current.foods.map(f => f.id === next.id ? next : f) : [...current.foods, next],
    }));
    if (saved) { toast.success(`Đã lưu món ${next.name}.`); onClose(); }
  }
  const remove = () => setConfirm({
    title: "Xóa món ăn?", description: `"${food.name}" sẽ bị xóa khỏi kho món. Thực đơn đã lập vẫn giữ tên món.`, confirmText: "Xóa", variant: "danger",
    onConfirm: async () => { if (await data.updateLibrary(current => ({ ...current, foods: current.foods.filter(f => f.id !== food.id) }))) onClose(); },
  });
  return <>
    <AppModal open title={exists ? "Sửa món ăn" : "Thêm món ăn"} onClose={onClose} icon={<UtensilsCrossed size={20} />}>
      <form onSubmit={submit} className="grid gap-4 p-4 sm:p-6">
        <SaveError message={data.error} />
        <Field label="Tên món"><input className={FIELD} value={draft.name} maxLength={80} required onChange={e => update("name", e.target.value)} /></Field>
        <div className="grid min-w-0 grid-cols-2 gap-3">
          <Field label="Nhóm món"><select className={FIELD} value={draft.category} onChange={e => update("category", e.target.value)}>
            {[...new Set([...library.categories, draft.category])].filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}
          </select></Field>
          <Field label="Chuẩn bị (phút)"><input className={FIELD} type="number" inputMode="numeric" min={0} max={1440} value={draft.prepMinutes ?? ""} onChange={e => update("prepMinutes", e.target.value === "" ? null : Math.min(1440, Math.max(0, Math.round(Number(e.target.value)))))} /></Field>
        </div>
        <Field label="Nguyên liệu"><textarea className={FIELD} rows={2} value={lists.ingredients} onChange={e => setLists(prev => ({ ...prev, ingredients: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
        <Field label="Thẻ dị ứng / thực phẩm cần lưu ý"><input className={FIELD} value={lists.allergyTags} onChange={e => setLists(prev => ({ ...prev, allergyTags: e.target.value }))} placeholder="Cách nhau bằng dấu phẩy" /></Field>
        <AllergyWarning food={next} kids={library.children.filter(c => !c.archived)} />
        <Field label="Cách chế biến"><textarea className={FIELD} rows={4} value={draft.recipe} maxLength={4000} onChange={e => update("recipe", e.target.value)} /></Field>
        <Field label="Ghi chú"><textarea className={FIELD} rows={2} value={draft.note} maxLength={1000} onChange={e => update("note", e.target.value)} /></Field>
        <PhotoField value={draft.photoId} src={data.images[draft.photoId]} addImage={data.addImage} onChange={photoId => update("photoId", photoId)} />
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={draft.favorite} onChange={e => update("favorite", e.target.checked)} />Món yêu thích</label>
        {exists && <button type="button" className={DANGER + " justify-self-start"} disabled={data.saving} onClick={remove}><Trash2 size={16} />Xóa món</button>}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button type="button" className={SECONDARY} onClick={onClose}>Hủy</button>
          <button type="submit" className={PRIMARY} disabled={data.saving}>{data.saving ? "Đang lưu…" : "Lưu món"}</button>
        </div>
      </form>
    </AppModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}

export default function FoodLibrary({ data }: { data: FamilyCareData }) {
  const library = data.library!;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [favorite, setFavorite] = useState(false);
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<Food | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const foods = searchFoods(library.foods, query)
    .filter(f => f.archived === archived && (!category || f.category === category) && (!favorite || f.favorite))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, "vi"));
  const patch = (id: string, change: Partial<Food>) => data.updateLibrary(current => ({ ...current, foods: current.foods.map(f => f.id === id ? { ...f, ...change } : f) }));
  async function addCategory(event: FormEvent) {
    event.preventDefault();
    const name = newCategory.trim().slice(0, 40);
    if (!name || library.categories.includes(name) || library.categories.length >= LIMITS.categories) return;
    if (await data.updateLibrary(current => ({ ...current, categories: [...current.categories, name] }))) setNewCategory("");
  }
  const unused = library.categories.filter(c => !library.foods.some(f => f.category === c));
  return <div className="grid min-w-0 gap-3">
    <div className="flex min-w-0 gap-2">
      <input type="search" className={FIELD + " flex-1 sm:max-w-md"} aria-label="Tìm món ăn" placeholder="Tìm món, nguyên liệu…" value={query} onChange={e => setQuery(e.target.value)} />
      <button type="button" className={PRIMARY + " shrink-0 whitespace-nowrap"} aria-label="Thêm món mới" disabled={library.foods.length >= LIMITS.foods} onClick={() => setEditing(newFood("", category || library.categories[0] || "Khác"))}><Plus size={16} /><span className="max-sm:hidden">Thêm món mới</span><span className="sm:hidden">Thêm</span></button>
    </div>
    <div className="flex min-w-0 gap-2 overflow-x-auto overscroll-x-contain p-0.5 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden" role="group" aria-label="Lọc món ăn">
      <button type="button" className={chip(!category)} aria-pressed={!category} onClick={() => setCategory("")}>Tất cả nhóm</button>
      {library.categories.map(c => <button key={c} type="button" className={chip(category === c)} aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}
      <button type="button" className={chip(favorite)} aria-pressed={favorite} onClick={() => setFavorite(v => !v)}><Star size={15} />Yêu thích</button>
      <button type="button" className={chip(archived)} aria-pressed={archived} onClick={() => setArchived(v => !v)}><Archive size={15} />Đã lưu trữ</button>
    </div>
    <details className="min-w-0">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 text-sm font-semibold text-blue-700">Quản lý nhóm món</summary>
      <form className="flex min-w-0 gap-2 pb-2" onSubmit={addCategory}>
        <input className={FIELD} aria-label="Tên nhóm món mới" placeholder="Nhóm mới" maxLength={40} value={newCategory} onChange={e => setNewCategory(e.target.value)} />
        <button type="submit" className={SECONDARY} disabled={data.saving || !newCategory.trim()}>Thêm nhóm</button>
      </form>
      {unused.length > 0 && <div className="flex flex-wrap gap-1.5 pb-2" aria-label="Nhóm chưa dùng">
        {unused.map(c => <button key={c} type="button" className={SECONDARY} disabled={data.saving} aria-label={`Xóa nhóm ${c}`} onClick={() => { void data.updateLibrary(current => ({ ...current, categories: current.categories.filter(x => x !== c) })); }}>{c}<X size={14} /></button>)}
      </div>}
    </details>
    {!foods.length ? <Empty title={library.foods.length ? "Không có món phù hợp" : "Kho món ăn đang trống"} />
      : <div className="grid min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
        {foods.map(food => <article key={food.id} className={PANEL + " flex min-w-0 flex-col gap-2 p-2.5!"} data-food-card={food.id}>
          <button type="button" className="grid min-w-0 gap-2 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => setEditing(food)} aria-label={`Sửa món ${food.name}`}>
            <Thumb src={data.images[food.photoId]} className="aspect-[4/3] w-full" />
            <span className="min-w-0"><span className="block break-words text-sm font-bold text-slate-900">{food.name}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">{food.category}{food.prepMinutes !== null && <span className="inline-flex items-center gap-0.5"><Clock size={12} />{food.prepMinutes}′</span>}</span></span>
            {food.ingredients.length > 0 && <span className="line-clamp-2 break-words text-xs text-slate-500">{food.ingredients.join(", ")}</span>}
          </button>
          <AllergyWarning food={food} kids={library.children.filter(c => !c.archived)} />
          <div className="mt-auto -mr-1.5 -mb-1.5 flex justify-end">
            <button type="button" className={ICON_BUTTON} aria-pressed={food.favorite} aria-label={`${food.favorite ? "Bỏ yêu thích" : "Yêu thích"} ${food.name}`} disabled={data.saving} onClick={() => { void patch(food.id, { favorite: !food.favorite }); }}><Star size={17} className={food.favorite ? "fill-amber-400 text-amber-500" : ""} /></button>
            <button type="button" className={ICON_BUTTON} aria-label={`${food.archived ? "Khôi phục" : "Lưu trữ"} ${food.name}`} disabled={data.saving} onClick={() => { void patch(food.id, { archived: !food.archived }); }}>{food.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}</button>
          </div>
        </article>)}
      </div>}
    {editing && <FoodEditor key={editing.id} food={editing} data={data} onClose={() => { setEditing(null); data.clearError(); }} />}
  </div>;
}
