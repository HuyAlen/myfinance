/** Family Care P0/P1 domain: pure types, validation and plan operations. */
import { formatLocalISODate, isValidISODate } from "@/src/lib/date/calendarDate";

export const CHILD_COLORS = ["mint", "pink", "blue", "violet", "amber", "slate"] as const;
export type ChildColor = typeof CHILD_COLORS[number];
export const MEAL_SLOTS = [
  ["breakfast", "Bữa sáng"], ["snack_am", "Bữa phụ sáng"], ["lunch", "Bữa trưa"],
  ["snack_pm", "Bữa phụ chiều"], ["dinner", "Bữa tối"], ["other", "Bữa khác"],
] as const;
export type MealSlot = typeof MEAL_SLOTS[number][0];
export const DEFAULT_CATEGORIES = ["Cháo", "Cơm", "Súp", "Mì / Nui / Somen", "Rau củ", "Trái cây", "Bữa phụ", "Khác"];
export const LIMITS = { children: 20, foods: 500, categories: 40, templates: 30, templateItems: 300, entries: 5000, list: 40, image: 60_000 } as const;

export type Child = {
  id: string; nickname: string; fullName: string; birthDate: string; gender: "" | "male" | "female";
  color: ChildColor; avatar: string; photoId: string; note: string;
  allergies: string[]; likes: string[]; dislikes: string[]; archived: boolean;
  /* P3, all optional so earlier profiles stay valid. */
  gestationWeeks?: number | null; gestationDays?: number | null; birthWeightKg?: number | null; birthLengthCm?: number | null;
  birthType?: "" | "single" | "twin" | "multiple"; history?: string;
};
export type Food = {
  id: string; name: string; photoId: string; category: string; ingredients: string[]; recipe: string;
  prepMinutes: number | null; note: string; favorite: boolean; allergyTags: string[]; archived: boolean;
};
export type MealItem = {
  slot: MealSlot; slotName: string; foodId: string; foodName: string;
  /** Snapshot taken when planned: a child added later never joins old meals. */
  childIds: string[]; note: string; childNotes: Record<string, string>;
};
export type MealEntry = MealItem & { id: string; date: string };
export type TemplateItem = MealItem & { weekday: number };
export type MealTemplate = { id: string; name: string; items: TemplateItem[] };
export type Library = { version: 1; children: Child[]; foods: Food[]; categories: string[]; templates: MealTemplate[] };
export type MealYear = { version: 1; entries: MealEntry[] };

export const emptyLibrary = (): Library => ({ version: 1, children: [], foods: [], categories: [...DEFAULT_CATEGORIES], templates: [] });
export const emptyMeals = (): MealYear => ({ version: 1, entries: [] });

const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, required = false): v is string =>
  typeof v === "string" && v.length <= max && (!required || Boolean(v.trim()));
export const isId = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(v);
const list = (v: unknown, max: number, each: (item: unknown) => boolean) => Array.isArray(v) && v.length <= max && v.every(each);
const words = (v: unknown) => list(v, LIMITS.list, item => str(item, 80, true));
const uniqueIds = (v: unknown[]) => new Set(v.map(item => (item as { id: string }).id)).size === v.length;

const optional = (v: unknown, min: number, max: number) => v === undefined || v === null || (typeof v === "number" && v >= min && v <= max);
function validChild(c: unknown) {
  return object(c) && isId(c.id) && str(c.nickname, 40, true) && str(c.fullName, 80) &&
    str(c.birthDate, 10) && (c.birthDate === "" || isValidISODate(c.birthDate)) &&
    ["", "male", "female"].includes(c.gender as string) && CHILD_COLORS.includes(c.color as ChildColor) &&
    str(c.avatar, 8) && (c.photoId === "" || isId(c.photoId)) && str(c.note, 1000) &&
    words(c.allergies) && words(c.likes) && words(c.dislikes) && typeof c.archived === "boolean" &&
    optional(c.gestationWeeks, 20, 45) && optional(c.gestationDays, 0, 6) && optional(c.birthWeightKg, 0.2, 10) && optional(c.birthLengthCm, 20, 70) &&
    [undefined, "", "single", "twin", "multiple"].includes(c.birthType as string | undefined) && (c.history === undefined || str(c.history, 2000));
}
function validFood(f: unknown) {
  return object(f) && isId(f.id) && str(f.name, 80, true) && (f.photoId === "" || isId(f.photoId)) && str(f.category, 40) &&
    words(f.ingredients) && str(f.recipe, 4000) && str(f.note, 1000) && words(f.allergyTags) &&
    (f.prepMinutes === null || (Number.isInteger(f.prepMinutes) && (f.prepMinutes as number) >= 0 && (f.prepMinutes as number) <= 1440)) &&
    typeof f.favorite === "boolean" && typeof f.archived === "boolean";
}
function validItem(m: unknown): m is Record<string, unknown> {
  return object(m) && MEAL_SLOTS.some(([slot]) => slot === m.slot) && str(m.slotName, 40, m.slot === "other") &&
    isId(m.foodId) && str(m.foodName, 80, true) && list(m.childIds, LIMITS.children, isId) && (m.childIds as string[]).length > 0 &&
    str(m.note, 500) && object(m.childNotes) && Object.entries(m.childNotes).every(([id, note]) => isId(id) && str(note, 200));
}

export function validateLibrary(raw: unknown): Library {
  if (!object(raw) || raw.version !== 1 ||
      !list(raw.children, LIMITS.children, validChild) || !uniqueIds(raw.children as unknown[]) ||
      !list(raw.foods, LIMITS.foods, validFood) || !uniqueIds(raw.foods as unknown[]) ||
      !list(raw.categories, LIMITS.categories, c => str(c, 40, true)) ||
      !list(raw.templates, LIMITS.templates, t => object(t) && isId(t.id) && str(t.name, 60, true) &&
        list(t.items, LIMITS.templateItems, m => validItem(m) && Number.isInteger(m.weekday) && (m.weekday as number) >= 0 && (m.weekday as number) <= 6))) {
    throw new Error("Dữ liệu gia đình không hợp lệ.");
  }
  return raw as Library;
}
export function validateMeals(raw: unknown, year: number): MealYear {
  if (!object(raw) || raw.version !== 1 ||
      !list(raw.entries, LIMITS.entries, m => validItem(m) && isId(m.id) && typeof m.date === "string" && isValidISODate(m.date) && m.date.startsWith(year + "-")) ||
      !uniqueIds(raw.entries as unknown[])) {
    throw new Error("Thực đơn không hợp lệ hoặc vượt giới hạn.");
  }
  return raw as MealYear;
}

/* ---------- calendar ---------- */
const noon = (date: string) => new Date(date + "T12:00:00");
export const yearOf = (date: string) => Number(date.slice(0, 4));
export function addDays(date: string, days: number) {
  const d = noon(date);
  d.setDate(d.getDate() + days);
  return formatLocalISODate(d);
}
/** 0 is Monday. */
export const weekdayOf = (date: string) => (noon(date).getDay() + 6) % 7;
export const weekStart = (date: string) => addDays(date, -weekdayOf(date));
export const weekDates = (date: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i));
export function addMonths(date: string, months: number) {
  const d = noon(date.slice(0, 8) + "01");
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(Number(date.slice(8)), last));
  return formatLocalISODate(d);
}
/** Whole weeks covering the month of `date`. */
export function monthDates(date: string) {
  const first = date.slice(0, 8) + "01";
  const lastDay = addDays(addMonths(first, 1), -1);
  const dates: string[] = [];
  for (let day = weekStart(first); day <= lastDay || weekdayOf(day) !== 0; day = addDays(day, 1)) dates.push(day);
  return dates;
}
export const shortDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;
export const fullDate = (date: string) => `${shortDate(date)}/${date.slice(0, 4)}`;
export const WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
export const WEEKDAY_LONG = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];

/* ---------- meals ---------- */
export const slotOrder = (slot: MealSlot) => MEAL_SLOTS.findIndex(([key]) => key === slot);
export const slotLabel = (item: { slot: MealSlot; slotName: string }) =>
  item.slot === "other" ? item.slotName : MEAL_SLOTS[slotOrder(item.slot)][1];
const slotKey = (item: { slot: MealSlot; slotName: string }) =>
  item.slot === "other" ? "other:" + item.slotName.trim().toLocaleLowerCase("vi") : item.slot;

/** Keeps the stored order inside a slot; `childId` empty means every child. */
export function entriesOn(entries: readonly MealEntry[], date: string, childId = "") {
  return entries.filter(e => e.date === date && (!childId || e.childIds.includes(childId)))
    .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot) || slotKey(a).localeCompare(slotKey(b), "vi"));
}
export function groupBySlot(entries: readonly MealEntry[]) {
  const groups = new Map<string, { key: string; slot: MealSlot; slotName: string; entries: MealEntry[] }>();
  for (const entry of entries) {
    const key = slotKey(entry);
    const group = groups.get(key) ?? { key, slot: entry.slot, slotName: entry.slotName, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()];
}
/** Same dish in the same meal for at least one of the same children. */
export function findDuplicate(entries: readonly MealEntry[], item: MealItem & { date: string }, ignoreId = "") {
  return entries.find(e => e.id !== ignoreId && e.date === item.date && e.foodId === item.foodId &&
    slotKey(e) === slotKey(item) && e.childIds.some(id => item.childIds.includes(id)));
}
export function upsertEntry(entries: readonly MealEntry[], entry: MealEntry): MealEntry[] {
  return entries.some(e => e.id === entry.id) ? entries.map(e => e.id === entry.id ? entry : e) : [...entries, entry];
}
export const removeEntry = (entries: readonly MealEntry[], id: string) => entries.filter(e => e.id !== id);

/** Put an entry in a meal, before `beforeId` or at the end of that meal. */
export function placeEntry(entries: readonly MealEntry[], entry: MealEntry, beforeId = ""): MealEntry[] {
  if (beforeId === entry.id) return upsertEntry(entries, entry);
  const rest = removeEntry(entries, entry.id);
  const at = beforeId ? rest.findIndex(e => e.id === beforeId) : -1;
  if (at < 0) return [...rest, entry];
  return [...rest.slice(0, at), entry, ...rest.slice(at)];
}
/** Swap with the neighbour in the same day and meal; the accessible alternative to dragging. */
export function shiftEntry(entries: readonly MealEntry[], id: string, step: -1 | 1): MealEntry[] {
  const current = entries.find(e => e.id === id);
  if (!current) return [...entries];
  const peers = entries.filter(e => e.date === current.date && slotKey(e) === slotKey(current));
  const other = peers[peers.indexOf(current) + step];
  if (!other) return [...entries];
  return entries.map(e => e.id === current.id ? other : e.id === other.id ? current : e);
}

/* ---------- copy and templates ---------- */
export type Incoming = MealItem & { date: string };
const toItem = (e: MealItem): MealItem => ({
  slot: e.slot, slotName: e.slotName, foodId: e.foodId, foodName: e.foodName,
  childIds: [...e.childIds], note: e.note, childNotes: { ...e.childNotes },
});
export const copyDay = (entries: readonly MealEntry[], from: string, to: string): Incoming[] =>
  entries.filter(e => e.date === from).map(e => ({ ...toItem(e), date: to }));
export const copyWeek = (entries: readonly MealEntry[], from: string, to: string): Incoming[] =>
  weekDates(from).flatMap((day, i) => copyDay(entries, day, addDays(weekStart(to), i)));
export const templateFromWeek = (entries: readonly MealEntry[], date: string): TemplateItem[] =>
  weekDates(date).flatMap((day, weekday) => entries.filter(e => e.date === day).map(e => ({ ...toItem(e), weekday })));
export const applyTemplate = (template: MealTemplate, date: string): Incoming[] =>
  template.items.map(item => ({ ...toItem(item), date: addDays(weekStart(date), item.weekday) }));

export type DuplicatePolicy = "skip" | "replace";
export type CopyPlan = {
  entries: MealEntry[]; added: Incoming[]; duplicates: number; replaced: number; dropped: number;
};
/** Never overwrites unless "replace" is chosen, and never adds the same dish
 * twice for one child. Archived children are left out of new plans. */
export function planCopy(existing: readonly MealEntry[], incoming: readonly Incoming[], activeChildIds: ReadonlySet<string>,
  policy: DuplicatePolicy, newId: () => string): CopyPlan {
  let entries = [...existing];
  const added: Incoming[] = [];
  let duplicates = 0, replaced = 0, dropped = 0;
  for (const item of incoming) {
    let childIds = item.childIds.filter(id => activeChildIds.has(id));
    if (!childIds.length) { dropped++; continue; }
    let found = false;
    for (let match = findDuplicate(entries, { ...item, childIds }); match; match = findDuplicate(entries, { ...item, childIds })) {
      found = true;
      const current: MealEntry = match;
      if (policy === "skip") { childIds = childIds.filter(id => !current.childIds.includes(id)); continue; }
      const kept = current.childIds.filter(id => !childIds.includes(id));
      entries = kept.length ? upsertEntry(entries, { ...current, childIds: kept, childNotes: pickNotes(current.childNotes, kept) }) : removeEntry(entries, current.id);
      replaced++;
    }
    if (found) duplicates++;
    if (!childIds.length) continue;
    const entry: MealEntry = { ...item, childIds, childNotes: pickNotes(item.childNotes, childIds), id: newId() };
    entries.push(entry);
    added.push(entry);
  }
  return { entries, added, duplicates, replaced, dropped };
}
export const pickNotes = (notes: Record<string, string>, ids: readonly string[]) =>
  Object.fromEntries(Object.entries(notes).filter(([id, note]) => ids.includes(id) && note.trim()));

/* ---------- allergy notes ---------- */
const fold = (v: string) => v.normalize("NFC").toLocaleLowerCase("vi").trim();
function mentions(text: string, term: string) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(text);
}
/** Keyword match against what the parent typed. It cannot show a dish is safe. */
export function allergyMatches(food: Pick<Food, "name" | "ingredients" | "allergyTags">, children: readonly Child[]) {
  const texts = [food.name, ...food.ingredients, ...food.allergyTags].map(fold);
  return children.flatMap(child => {
    const terms = child.allergies.filter(term => fold(term) && texts.some(text => mentions(text, fold(term))));
    return terms.length ? [{ child, terms }] : [];
  });
}

export const splitWords = (text: string) =>
  [...new Set(text.split(/[,;\n]/).map(part => part.trim().slice(0, 80)).filter(Boolean))].slice(0, LIMITS.list);
