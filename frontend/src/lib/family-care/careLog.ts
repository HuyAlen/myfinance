/** Family Care P2 domain: what a parent recorded. No targets, advice or judgement. */
import { isValidISODate } from "@/src/lib/date/calendarDate";
import { addDays, isId, MEAL_SLOTS, slotLabel, type MealSlot } from "./familyCare";

export const CARE_KINDS = [
  ["meal", "Ăn uống"], ["milk", "Sữa"], ["sleep", "Giấc ngủ"], ["diaper", "Thay tã"], ["activity", "Sinh hoạt"],
] as const;
export type CareKind = typeof CARE_KINDS[number][0];
export const EAT_LEVELS = [["all", "Hết"], ["partial", "Một phần"], ["none", "Không ăn"]] as const;
export const LIKINGS = [["like", "Thích"], ["ok", "Bình thường"], ["dislike", "Không thích"]] as const;
export const DIAPERS = [["wet", "Tã ướt"], ["dirty", "Tã bẩn"], ["both", "Cả hai"]] as const;
export const ACTIVITIES = [
  ["bath", "Tắm"], ["teeth", "Vệ sinh răng miệng"], ["play", "Vui chơi"], ["read", "Đọc sách"], ["walk", "Đi dạo"], ["other", "Hoạt động khác"],
] as const;
export const SLEEP_TYPES = [["day", "Ngủ ngày"], ["night", "Ngủ đêm"]] as const;
export const CARE_LIMITS = { entries: 6000, sleepMinutes: 24 * 60, ml: 2000, amount: 100_000, duration: 1440 } as const;

type Key<T extends readonly (readonly [string, string])[]> = T[number][0];
/** `at` is local wall time with its UTC offset, e.g. 2027-01-04T21:00+07:00. */
type Base = { id: string; childId: string; at: string; note: string };
export type MealLog = Base & {
  kind: "meal"; slot: MealSlot; slotName: string; foodId: string; foodName: string; planId: string;
  amount: number | null; unit: string; level: "" | Key<typeof EAT_LEVELS>; liking: "" | Key<typeof LIKINGS>; reaction: string;
};
export type MilkLog = Base & { kind: "milk"; milkType: string; preparedMl: number | null; consumedMl: number | null };
/** An empty `end` means the child is still asleep. */
export type SleepLog = Base & { kind: "sleep"; sleepType: Key<typeof SLEEP_TYPES>; end: string };
export type DiaperLog = Base & { kind: "diaper"; diaper: Key<typeof DIAPERS> };
export type ActivityLog = Base & { kind: "activity"; activity: Key<typeof ACTIVITIES>; minutes: number | null };
export type CareEntry = MealLog | MilkLog | SleepLog | DiaperLog | ActivityLog;
export type CareMonth = { version: 1; entries: CareEntry[] };
export const emptyCare = (): CareMonth => ({ version: 1, entries: [] });

/* ---------- time ---------- */
const STAMP = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d[+-](0\d|1[0-4]):[0-5]\d$/;
export const isStamp = (v: unknown): v is string => typeof v === "string" && STAMP.test(v) && isValidISODate(v.slice(0, 10));
export const dateOf = (at: string) => at.slice(0, 10);
export const timeOf = (at: string) => at.slice(11, 16);
export const monthOf = (at: string) => at.slice(0, 7);
export const instant = (at: string) => Date.parse(at);
export const minutesBetween = (from: string, to: string) => Math.round((instant(to) - instant(from)) / 60_000);
export function stamp(date: string, time: string) {
  const offset = -new Date(`${date}T${time}:00`).getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${date}T${time}${offset < 0 ? "-" : "+"}${pad(Math.abs(offset) / 60)}:${pad(Math.abs(offset) % 60)}`;
}
export const stampOf = (when: Date) => stamp(
  `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}-${String(when.getDate()).padStart(2, "0")}`,
  `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`,
);
export const currentStamp = () => stampOf(new Date());
export const daysEnding = (date: string, count: number) => Array.from({ length: count }, (_, i) => addDays(date, i - count + 1));
export const monthsBetween = (from: string, to: string) => {
  const months = new Set<string>();
  for (let day = from; day < to; day = addDays(day, 27)) months.add(monthOf(day));
  return [...months.add(monthOf(to))];
};
export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return hours ? `${hours} giờ${rest ? ` ${rest} phút` : ""}` : `${rest} phút`;
}

/* ---------- validation ---------- */
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const amount = (v: unknown, max: number) => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max);
const oneOf = (v: unknown, options: readonly (readonly [string, string])[]) => options.some(([key]) => key === v);

function validEntry(e: unknown): boolean {
  if (!object(e) || !isId(e.id) || !isId(e.childId) || !isStamp(e.at) || !str(e.note, 500)) return false;
  if (e.kind === "meal") {
    return oneOf(e.slot, MEAL_SLOTS) && str(e.slotName, 40) && (e.slot !== "other" || Boolean((e.slotName as string).trim())) &&
      (e.foodId === "" || isId(e.foodId)) && str(e.foodName, 80) && Boolean((e.foodName as string).trim()) && (e.planId === "" || isId(e.planId)) &&
      amount(e.amount, CARE_LIMITS.amount) && str(e.unit, 20) && (e.level === "" || oneOf(e.level, EAT_LEVELS)) &&
      (e.liking === "" || oneOf(e.liking, LIKINGS)) && str(e.reaction, 500);
  }
  if (e.kind === "milk") return str(e.milkType, 60) && amount(e.preparedMl, CARE_LIMITS.ml) && amount(e.consumedMl, CARE_LIMITS.ml);
  if (e.kind === "sleep") {
    if (!oneOf(e.sleepType, SLEEP_TYPES)) return false;
    if (e.end === "") return true;
    if (!isStamp(e.end)) return false;
    const length = minutesBetween(e.at as string, e.end);
    return length > 0 && length <= CARE_LIMITS.sleepMinutes;
  }
  if (e.kind === "diaper") return oneOf(e.diaper, DIAPERS);
  return e.kind === "activity" && oneOf(e.activity, ACTIVITIES) && amount(e.minutes, CARE_LIMITS.duration);
}
export function validateCare(raw: unknown, month: string): CareMonth {
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.entries) || raw.entries.length > CARE_LIMITS.entries ||
      !raw.entries.every(e => validEntry(e) && monthOf((e as CareEntry).at) === month) ||
      new Set(raw.entries.map(e => (e as CareEntry).id)).size !== raw.entries.length) {
    throw new Error("Nhật ký không hợp lệ hoặc vượt giới hạn.");
  }
  return raw as CareMonth;
}

/* ---------- sleep ---------- */
const isSleep = (e: CareEntry): e is SleepLog => e.kind === "sleep";
export const runningSleeps = (entries: readonly CareEntry[]) => entries.filter(isSleep).filter(e => !e.end);
const endInstant = (e: SleepLog) => e.end ? instant(e.end) : Number.POSITIVE_INFINITY;
export const overlappingSleep = (entries: readonly CareEntry[], sleep: SleepLog) => entries.filter(isSleep).find(other =>
  other.id !== sleep.id && other.childId === sleep.childId && instant(sleep.at) < endInstant(other) && instant(other.at) < endInstant(sleep));

/** The part of a sleep that falls on `date`; a running one counts up to `now`. */
export function sleepMinutesOn(sleep: SleepLog, date: string, now: number) {
  const start = Date.parse(`${date}T00:00${sleep.at.slice(16)}`);
  const end = sleep.end ? instant(sleep.end) : now;
  return Math.max(0, Math.round((Math.min(end, start + 86_400_000) - Math.max(instant(sleep.at), start)) / 60_000));
}

/** Why these entries cannot be saved over `current`, or null. */
export function careProblem(current: readonly CareEntry[], incoming: readonly CareEntry[], now: number): string | null {
  const latest = now + 5 * 60_000;
  let entries = [...current];
  for (const entry of incoming) {
    if (entry.kind === "meal" && entry.planId && entries.some(e => e.id !== entry.id && e.kind === "meal" && e.planId === entry.planId && e.childId === entry.childId)) {
      return "Món này đã được ghi nhận cho bé. Hãy sửa bản ghi đang có.";
    }
    if (instant(entry.at) > latest || (entry.kind === "sleep" && entry.end && instant(entry.end) > latest)) return "Không ghi nhận được thời điểm trong tương lai.";
    if (entry.kind === "sleep") {
      if (entry.end && instant(entry.end) <= instant(entry.at)) return "Giờ kết thúc phải sau giờ bắt đầu.";
      if (entry.end && minutesBetween(entry.at, entry.end) > CARE_LIMITS.sleepMinutes) return "Một giấc ngủ không thể dài hơn 24 giờ. Hãy kiểm tra ngày giờ.";
      if (!entry.end && now - instant(entry.at) > CARE_LIMITS.sleepMinutes * 60_000) return "Giấc ngủ đã bắt đầu hơn 24 giờ trước, hãy nhập giờ thức dậy.";
      if (!entry.end && runningSleeps(entries).some(e => e.childId === entry.childId && e.id !== entry.id)) return "Bé đang có một giấc ngủ chưa kết thúc.";
      if (overlappingSleep(entries, entry)) return "Trùng thời gian với một giấc ngủ đã ghi nhận.";
    }
    entries = upsertCare(entries, [entry]);
  }
  return null;
}
/** Matching ids are replaced, so saving the same form twice adds nothing. */
export function upsertCare<T extends { id: string }>(entries: readonly T[], incoming: readonly T[]): T[] {
  const byId = new Map(incoming.map(e => [e.id, e]));
  const kept = entries.map(e => byId.get(e.id) ?? e);
  return [...kept, ...incoming.filter(e => !entries.some(x => x.id === e.id))];
}

/* ---------- summaries ---------- */
/** `null` means nothing was recorded, which is not the same as zero. */
export function daySummary(entries: readonly CareEntry[], childId: string, date: string, now: number) {
  const mine = entries.filter(e => e.childId === childId);
  const today = mine.filter(e => dateOf(e.at) === date);
  const meals = today.filter((e): e is MealLog => e.kind === "meal");
  const milk = today.filter((e): e is MilkLog => e.kind === "milk");
  const measured = milk.filter(e => e.consumedMl !== null);
  const sleeps = mine.filter(isSleep).map(e => ({ type: e.sleepType, minutes: sleepMinutesOn(e, date, now) })).filter(s => s.minutes > 0);
  const slept = (type?: string) => {
    const matching = sleeps.filter(s => !type || s.type === type);
    return matching.length ? matching.reduce((sum, s) => sum + s.minutes, 0) : null;
  };
  const diapers = today.filter(e => e.kind === "diaper").length;
  return {
    meals: meals.length ? new Set(meals.map(m => m.slot === "other" ? "other:" + m.slotName : m.slot)).size : null,
    feeds: milk.length,
    milkMl: measured.length ? measured.reduce((sum, e) => sum + e.consumedMl!, 0) : null,
    sleepMinutes: slept(), daySleep: slept("day"), nightSleep: slept("night"),
    diapers: diapers || null,
  };
}
export const lastMilk = (entries: readonly CareEntry[], childId: string) => entries
  .filter((e): e is MilkLog => e.kind === "milk" && e.childId === childId).sort((a, b) => instant(b.at) - instant(a.at))[0];
export const planLog = (entries: readonly CareEntry[], planId: string, childId: string) =>
  entries.find((e): e is MealLog => e.kind === "meal" && e.planId === planId && e.childId === childId);

/* ---------- timeline ---------- */
const label = (options: readonly (readonly [string, string])[], key: string) => options.find(([k]) => k === key)?.[1] ?? "";
export function describe(entry: CareEntry, event: "" | "end" = ""): { title: string; detail: string } {
  const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(" · ");
  if (entry.kind === "meal") {
    return {
      title: `${slotLabel(entry)}: ${entry.foodName}`,
      detail: join(label(EAT_LEVELS, entry.level), entry.amount !== null && `${entry.amount} ${entry.unit}`.trim(),
        label(LIKINGS, entry.liking), Boolean(entry.reaction) && "Phản ứng: " + entry.reaction, entry.note),
    };
  }
  if (entry.kind === "milk") {
    return {
      title: "Uống sữa",
      detail: join(entry.consumedMl === null ? "Chưa ghi nhận lượng uống" : `Đã uống ${entry.consumedMl} ml`,
        entry.preparedMl !== null && `pha ${entry.preparedMl} ml`, entry.milkType, entry.note),
    };
  }
  if (entry.kind === "sleep") {
    if (event === "end") return { title: "Kết thúc giấc ngủ", detail: join(label(SLEEP_TYPES, entry.sleepType), formatDuration(minutesBetween(entry.at, entry.end))) };
    return { title: "Bắt đầu ngủ", detail: join(label(SLEEP_TYPES, entry.sleepType), !entry.end && "đang ngủ", entry.note) };
  }
  if (entry.kind === "diaper") return { title: "Thay tã", detail: join(label(DIAPERS, entry.diaper), entry.note) };
  return { title: label(ACTIVITIES, entry.activity), detail: join(entry.minutes !== null && formatDuration(entry.minutes), entry.note) };
}
export type CareEvent = { at: string; time: string; event: "" | "end"; entry: CareEntry };
/** A sleep appears when it starts and, separately, when it ends, possibly on the next day. */
export function eventsOn(entries: readonly CareEntry[], date: string, childId = "", kind: CareKind | "" = ""): CareEvent[] {
  return entries.filter(e => (!childId || e.childId === childId) && (!kind || e.kind === kind))
    .flatMap(entry => [
      { at: entry.at, event: "" as const, entry },
      ...(entry.kind === "sleep" && entry.end ? [{ at: entry.end, event: "end" as const, entry }] : []),
    ])
    .filter(e => dateOf(e.at) === date)
    .map(e => ({ ...e, time: timeOf(e.at) }))
    .sort((a, b) => instant(a.at) - instant(b.at) || a.entry.childId.localeCompare(b.entry.childId));
}
/** Same moment and title for several children shows as one row; values stay per child. */
export function groupEvents(events: readonly CareEvent[]) {
  const groups = new Map<string, { key: string; time: string; kind: CareKind; title: string; events: CareEvent[] }>();
  for (const event of events) {
    const { title } = describe(event.entry, event.event);
    const key = `${event.time}|${event.entry.kind}|${title}`;
    const group = groups.get(key) ?? { key, time: event.time, kind: event.entry.kind, title, events: [] };
    group.events.push(event);
    groups.set(key, group);
  }
  return [...groups.values()];
}
