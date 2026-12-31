/** Family Care P5: what a parent observed, and memories. Nothing here scores, ranks or diagnoses:
 * a milestone that is not recorded means only that nobody recorded it. */
import { isValidISODate } from "@/src/lib/date/calendarDate";
import { addDays, addMonths, isId, LIMITS, type Child } from "./familyCare";

export const DEV_CATEGORIES = [
  ["gross", "Vận động thô"], ["fine", "Vận động tinh"], ["language", "Ngôn ngữ"],
  ["cognitive", "Nhận thức"], ["social", "Giao tiếp và cảm xúc"], ["selfcare", "Kỹ năng tự lập"],
] as const;
export type DevCategory = typeof DEV_CATEGORIES[number][0];
export const MILESTONE_STATUSES = [["not-yet", "Chưa ghi nhận"], ["emerging", "Đang hình thành"], ["achieved", "Đã ghi nhận thành thạo"]] as const;
export type MilestoneStatus = typeof MILESTONE_STATUSES[number][0];
export const MEMORY_CATEGORIES = ["Sinh nhật", "Chuyến đi", "Kỹ năng mới", "Ngày đầu đi học", "Khoảnh khắc gia đình"] as const;
export const DEV_LIMITS = { entries: 3000, photosPerRecord: 6, photos: 500, name: 120, category: 40, note: 1000 } as const;

export type Milestone = {
  id: string; kind: "milestone"; childId: string; name: string;
  /** One of DEV_CATEGORIES, or a name the parent typed. */
  category: string; status: MilestoneStatus; observedDate: string; achievedDate: string; note: string; photoIds: string[];
};
export type Memory = {
  id: string; kind: "memory"; childIds: string[]; title: string; date: string; category: string;
  description: string; photoIds: string[]; milestoneId: string;
};
/** A suggested observation the parent chose not to see; `id` is the template's id. */
export type HiddenTemplate = { id: string; kind: "hidden" };
export type DevEntry = Milestone | Memory | HiddenTemplate;
export type DevelopmentDoc = { version: 1; entries: DevEntry[] };
export const emptyDevelopment = (): DevelopmentDoc => ({ version: 1, entries: [] });

const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const filled = (v: unknown, max: number) => str(v, max) && Boolean((v as string).trim());
const day = (v: unknown) => v === "" || (typeof v === "string" && isValidISODate(v));
const photos = (v: unknown) => Array.isArray(v) && v.length <= DEV_LIMITS.photosPerRecord && v.every(isId) && new Set(v).size === v.length;

function validEntry(e: unknown): boolean {
  if (!object(e) || !isId(e.id)) return false;
  if (e.kind === "hidden") return true;
  if (e.kind === "milestone") {
    return isId(e.childId) && filled(e.name, DEV_LIMITS.name) && filled(e.category, DEV_LIMITS.category) &&
      MILESTONE_STATUSES.some(([key]) => key === e.status) && day(e.observedDate) && day(e.achievedDate) &&
      str(e.note, DEV_LIMITS.note) && photos(e.photoIds) &&
      (e.status !== "not-yet" || (!e.observedDate && !e.achievedDate)) &&
      (e.status !== "emerging" || (Boolean(e.observedDate) && !e.achievedDate)) &&
      (e.status !== "achieved" || Boolean(e.observedDate || e.achievedDate)) &&
      (!e.observedDate || !e.achievedDate || (e.achievedDate as string) >= (e.observedDate as string));
  }
  if (e.kind === "memory") {
    return Array.isArray(e.childIds) && e.childIds.length > 0 && e.childIds.length <= LIMITS.children && e.childIds.every(isId) &&
      filled(e.title, DEV_LIMITS.name) && typeof e.date === "string" && isValidISODate(e.date) &&
      str(e.category, DEV_LIMITS.category) && str(e.description, DEV_LIMITS.note) && photos(e.photoIds) &&
      (e.milestoneId === "" || isId(e.milestoneId));
  }
  return false;
}
export const photoIdsOf = (entries: readonly DevEntry[]) => [...new Set(entries.flatMap(e => e.kind === "hidden" ? [] : e.photoIds))];

export function validateDevelopment(raw: unknown): DevelopmentDoc {
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.entries) || raw.entries.length > DEV_LIMITS.entries ||
      !raw.entries.every(validEntry) || new Set(raw.entries.map(e => (e as DevEntry).id)).size !== raw.entries.length ||
      photoIdsOf(raw.entries as DevEntry[]).length > DEV_LIMITS.photos) {
    throw new Error("Hồ sơ phát triển không hợp lệ hoặc vượt giới hạn.");
  }
  return raw as DevelopmentDoc;
}

export const milestonesOf = (entries: readonly DevEntry[], childIds: readonly string[]) =>
  entries.filter((e): e is Milestone => e.kind === "milestone" && childIds.includes(e.childId));
export const memoriesOf = (entries: readonly DevEntry[], childIds: readonly string[]) =>
  entries.filter((e): e is Memory => e.kind === "memory" && e.childIds.some(id => childIds.includes(id)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
export const hiddenTemplates = (entries: readonly DevEntry[]) => new Set(entries.filter(e => e.kind === "hidden").map(e => e.id));

/** The day a milestone sits on in the timeline; empty while nothing has been observed. */
export const milestoneDate = (m: Pick<Milestone, "achievedDate" | "observedDate">) => m.achievedDate || m.observedDate;
export const categoryLabel = (category: string) => DEV_CATEGORIES.find(([key]) => key === category)?.[1] ?? category;
export const statusName = (status: MilestoneStatus) => MILESTONE_STATUSES.find(([key]) => key === status)![1];

export const recentAchieved = (entries: readonly DevEntry[], childIds: readonly string[], limit: number) =>
  milestonesOf(entries, childIds).filter(m => m.status === "achieved")
    .sort((a, b) => milestoneDate(b).localeCompare(milestoneDate(a)) || a.name.localeCompare(b.name, "vi")).slice(0, limit);

export type TimelineFilter = { year?: string; month?: string; category?: string; status?: MilestoneStatus | ""; oldestFirst?: boolean };
/** Dated milestones only, grouped by month. */
export function timeline(entries: readonly DevEntry[], childIds: readonly string[], filter: TimelineFilter = {}) {
  const direction = filter.oldestFirst ? 1 : -1;
  const rows = milestonesOf(entries, childIds).filter(m => {
    const date = milestoneDate(m);
    return date && (!filter.year || date.slice(0, 4) === filter.year) && (!filter.month || date.slice(5, 7) === filter.month) &&
      (!filter.category || m.category === filter.category) && (!filter.status || m.status === filter.status);
  }).sort((a, b) => direction * milestoneDate(a).localeCompare(milestoneDate(b)) || a.name.localeCompare(b.name, "vi"));
  const groups: { month: string; items: Milestone[] }[] = [];
  for (const item of rows) {
    const month = milestoneDate(item).slice(0, 7);
    if (groups.at(-1)?.month === month) groups.at(-1)!.items.push(item);
    else groups.push({ month, items: [item] });
  }
  return groups;
}

/* ---------- changes ---------- */
export function upsertDevelopment(entries: readonly DevEntry[], incoming: readonly DevEntry[]): DevEntry[] {
  const byId = new Map(incoming.map(e => [e.id, e]));
  return [...entries.map(e => byId.get(e.id) ?? e), ...incoming.filter(e => !entries.some(x => x.id === e.id))];
}
/** Removing a milestone also unlinks the memories that pointed at it. */
export const removeDevelopment = (entries: readonly DevEntry[], id: string): DevEntry[] =>
  entries.filter(e => e.id !== id).map(e => e.kind === "memory" && e.milestoneId === id ? { ...e, milestoneId: "" } : e);

/** Photos of `removed` that no remaining record still shows. */
export function orphanedPhotos(before: readonly DevEntry[], after: readonly DevEntry[], elsewhere: readonly string[] = []) {
  const kept = new Set([...photoIdsOf(after), ...elsewhere]);
  return photoIdsOf(before).filter(id => !kept.has(id));
}

export function developmentProblem(current: readonly DevEntry[], incoming: readonly DevEntry[], children: readonly Child[], today: string): string | null {
  for (const entry of incoming) {
    if (entry.kind === "hidden") continue;
    const dates = entry.kind === "memory" ? [entry.date] : [entry.observedDate, entry.achievedDate].filter(Boolean);
    if (dates.some(date => date > today)) return "Không ghi nhận được ngày trong tương lai.";
    const ids = entry.kind === "memory" ? entry.childIds : [entry.childId];
    const early = children.find(c => ids.includes(c.id) && c.birthDate && dates.some(date => date < c.birthDate));
    if (early) return `Ngày không thể trước ngày sinh của ${early.nickname}.`;
    if (entry.kind === "milestone" && current.some(e => e.id !== entry.id && e.kind === "milestone" && e.childId === entry.childId &&
        e.name.trim().toLocaleLowerCase("vi") === entry.name.trim().toLocaleLowerCase("vi"))) {
      return "Bé đã có cột mốc này. Hãy sửa cột mốc đã có.";
    }
  }
  return null;
}

/* ---------- age ---------- */
/** WHO: preterm is born before 37 completed weeks. */
export const PRETERM_WEEKS = 37;
/** AAP (HealthyChildren.org): counted back from 40 weeks… */
export const TERM_WEEKS = 40;
/** …and used during the first 2 years. */
export const CORRECTED_UNTIL_MONTHS = 24;

export type CorrectedAge =
  /** Born at term, or 2 years old or more: only the chronological age applies. */
  | { kind: "none" }
  | { kind: "missing"; need: ("birthDate" | "gestation")[] }
  /** The due date has not arrived yet. */
  | { kind: "before-due"; dueDate: string; weeksLeft: number }
  /** `from` is the date the corrected age counts from. */
  | { kind: "corrected"; from: string; weeksEarly: number; daysEarly: number };

export function correctedAge(child: Pick<Child, "birthDate" | "gestationWeeks" | "gestationDays">, today: string): CorrectedAge {
  const { birthDate, gestationWeeks } = child;
  if (birthDate && (birthDate > today || today >= addMonths(birthDate, CORRECTED_UNTIL_MONTHS))) return { kind: "none" };
  if (gestationWeeks && gestationWeeks >= PRETERM_WEEKS) return { kind: "none" };
  const need: ("birthDate" | "gestation")[] = [...(birthDate ? [] : ["birthDate" as const]), ...(gestationWeeks ? [] : ["gestation" as const])];
  if (need.length) return { kind: "missing", need };
  const early = TERM_WEEKS * 7 - (gestationWeeks! * 7 + (child.gestationDays ?? 0));
  const from = addDays(birthDate, early);
  if (from > today) return { kind: "before-due", dueDate: from, weeksLeft: Math.ceil((Date.parse(from) - Date.parse(today)) / (7 * 86_400_000)) };
  return { kind: "corrected", from, weeksEarly: Math.floor(early / 7), daysEarly: early % 7 };
}
