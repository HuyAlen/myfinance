/** Family Care P3 domain: growth and health records as the parent entered them.
 * Nothing here judges, diagnoses, ranks or suggests a dose. */
import { formatLocalISODate, isValidISODate } from "@/src/lib/date/calendarDate";
import { addMonths, isId } from "./familyCare";
import { dateOf, instant, isStamp } from "./stamp";

export const SYMPTOMS = [
  ["fever", "Sốt"], ["cough", "Ho"], ["runny", "Sổ mũi"], ["vomit", "Nôn"],
  ["digest", "Rối loạn tiêu hóa"], ["rash", "Phát ban"], ["other", "Khác"],
] as const;
export const CONDITIONS = [["watch", "Đang theo dõi"], ["better", "Đỡ hơn"], ["same", "Không đổi"], ["worse", "Nặng hơn"], ["recovered", "Đã khỏi"]] as const;
export const METRICS = [["weightKg", "Cân nặng", "kg"], ["heightCm", "Chiều cao", "cm"], ["headCm", "Vòng đầu", "cm"]] as const;
export type Metric = typeof METRICS[number][0];
export const RANGES = [[3, "3 tháng"], [6, "6 tháng"], [12, "12 tháng"], [0, "Toàn bộ"]] as const;
/** Sanity bounds that catch a slipped decimal or wrong unit; they are not health thresholds. */
export const HEALTH_LIMITS = { entries: 6000, weightKg: [0.2, 200], heightCm: [20, 230], headCm: [15, 80], temperature: [30, 45] } as const;

type Base = { id: string; childId: string; at: string; note: string };
/** Cost noted by hand, in dong. It is never counted as a financial expense. */
type Cost = { cost?: number };
export type GrowthRecord = Base & { kind: "growth"; weightKg: number | null; heightCm: number | null; headCm: number | null };
export type HealthEpisode = Base & { kind: "episode"; title: string; closed: boolean };
export type MedicationRecord = Base & Cost & { kind: "medication"; name: string; instructions: string; startDate: string; endDate: string; prescriber: string };
export type HealthLog = Base & {
  kind: "log"; symptoms: string[]; other: string; temperature: number | null;
  condition: "" | typeof CONDITIONS[number][0]; episodeId: string;
};
export type MedicalVisit = Base & Cost & {
  kind: "visit"; place: string; doctor: string; reason: string; conclusion: string; advice: string; followUp: string; episodeId: string;
};
/** One dose actually given. `name` is kept so deleting a prescription never rewrites history. */
export type MedicationIntake = Base & { kind: "intake"; medicationId: string; name: string; amount: string };
/** A vaccination the parent planned (`dueDate`) and/or recorded as given (`doneDate`). */
export type VaccineRecord = Base & Cost & { kind: "vaccine"; name: string; dose: string; place: string; dueDate: string; time: string; doneDate: string; consult?: boolean };
export type HealthEntry = GrowthRecord | HealthEpisode | MedicationRecord | HealthLog | MedicalVisit | MedicationIntake | VaccineRecord;
export type HealthKind = HealthEntry["kind"];
export type HealthDoc = { version: 1; entries: HealthEntry[] };
export const emptyHealth = (): HealthDoc => ({ version: 1, entries: [] });

/** Document an entry lives in: `health-<key>`. */
export const healthKey = (e: HealthEntry) =>
  e.kind === "growth" ? "growth" : e.kind === "vaccine" ? "vaccines" : e.kind === "episode" || e.kind === "medication" ? "plans" : e.at.slice(0, 4);
export const isHealthKey = (key: string) => /^(growth|plans|vaccines|\d{4})$/.test(key);

/* ---------- validation ---------- */
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const filled = (v: unknown, max: number) => str(v, max) && Boolean((v as string).trim());
const within = (v: unknown, [min, max]: readonly [number, number]) => v === null || (typeof v === "number" && v >= min && v <= max);
const day = (v: unknown) => v === "" || (typeof v === "string" && v.length === 10 && isValidISODate(v));
const link = (v: unknown) => v === "" || isId(v);
const oneOf = (v: unknown, options: readonly (readonly [string, string])[]) => options.some(([key]) => key === v);

function validEntry(e: unknown): boolean {
  if (!object(e) || !isId(e.id) || !isId(e.childId) || !isStamp(e.at) || !str(e.note, 2000)) return false;
  if (e.cost !== undefined && !(Number.isInteger(e.cost) && (e.cost as number) > 0 && (e.cost as number) <= 1e12)) return false;
  switch (e.kind) {
    case "growth": return METRICS.some(([key]) => e[key] !== null) && METRICS.every(([key]) => within(e[key], HEALTH_LIMITS[key]));
    case "episode": return filled(e.title, 80) && typeof e.closed === "boolean";
    case "medication": return filled(e.name, 80) && str(e.instructions, 1000) && day(e.startDate) && day(e.endDate) &&
      (!e.startDate || !e.endDate || (e.startDate as string) <= (e.endDate as string)) && str(e.prescriber, 80);
    case "log": return Array.isArray(e.symptoms) && e.symptoms.length <= SYMPTOMS.length && e.symptoms.every(s => oneOf(s, SYMPTOMS)) &&
      str(e.other, 200) && within(e.temperature, HEALTH_LIMITS.temperature) && (e.condition === "" || oneOf(e.condition, CONDITIONS)) && link(e.episodeId);
    case "visit": return str(e.place, 120) && str(e.doctor, 80) && str(e.reason, 500) && str(e.conclusion, 1000) && str(e.advice, 1000) &&
      day(e.followUp) && link(e.episodeId);
    case "vaccine": return filled(e.name, 80) && str(e.dose, 40) && str(e.place, 120) && day(e.dueDate) && day(e.doneDate) && Boolean(e.dueDate || e.doneDate) &&
      (e.time === "" || (typeof e.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time))) &&
      (e.consult === undefined || typeof e.consult === "boolean");
    case "intake": return link(e.medicationId) && filled(e.name, 80) && str(e.amount, 60);
    default: return false;
  }
}
export function validateHealth(raw: unknown, key: string): HealthDoc {
  if (!isHealthKey(key) || !object(raw) || raw.version !== 1 || !Array.isArray(raw.entries) || raw.entries.length > HEALTH_LIMITS.entries ||
      !raw.entries.every(e => validEntry(e) && healthKey(e as HealthEntry) === key) ||
      new Set(raw.entries.map(e => (e as HealthEntry).id)).size !== raw.entries.length) {
    throw new Error("Hồ sơ sức khỏe không hợp lệ hoặc vượt giới hạn.");
  }
  return raw as HealthDoc;
}

/* ---------- changes ---------- */
/** Replaces by id and appends the rest, so saving the same form twice adds nothing. */
export function upsertHealth(entries: readonly HealthEntry[], incoming: readonly HealthEntry[]): HealthEntry[] {
  const byId = new Map(incoming.map(e => [e.id, e]));
  const kept = entries.map(e => byId.get(e.id) ?? e);
  return [...kept, ...incoming.filter(e => !entries.some(x => x.id === e.id))];
}
/** How typed names are compared: spacing, case and accent encoding do not make a new vaccine. */
export const sameText = (text: string) => text.trim().replace(/\s+/g, " ").normalize("NFC").toLocaleLowerCase("vi");
/** Why these entries cannot be saved over `current`, or null. */
export function healthProblem(current: readonly HealthEntry[], incoming: readonly HealthEntry[], now: number): string | null {
  const latest = now + 5 * 60_000;
  for (const entry of incoming) {
    if ((entry.kind === "growth" || entry.kind === "log" || entry.kind === "visit" || entry.kind === "intake") && instant(entry.at) > latest) {
      return "Không ghi nhận được thời điểm trong tương lai.";
    }
    const same = (kind: HealthKind) => current.some(e => e.id !== entry.id && e.kind === kind && e.childId === entry.childId && e.at === entry.at);
    if (entry.kind === "vaccine") {
      if (entry.doneDate > formatLocalISODate(new Date(latest))) return "Ngày đã tiêm không thể ở tương lai.";
      const shot = (v: VaccineRecord) => [v.childId, sameText(v.name), sameText(v.dose)].join("|");
      const before = current.find((e): e is VaccineRecord => e.id === entry.id && e.kind === "vaccine");
      // A numbered dose is given once. Records already saved twice can still be edited and marked.
      const once = Boolean(entry.dose.trim()) && (!before || shot(before) !== shot(entry));
      if (current.some(e => e.id !== entry.id && e.kind === "vaccine" && shot(e) === shot(entry) && (once || (e.doneDate || e.dueDate) === (entry.doneDate || entry.dueDate)))) {
        return "Bé đã có vắc xin và mũi này trong danh sách. Hãy sửa bản ghi cũ hoặc ghi rõ mũi khác.";
      }
    }
    if (entry.kind === "growth" && same("growth")) return "Bé đã có lần đo vào đúng thời điểm này. Hãy sửa bản ghi đó.";
    if (entry.kind === "intake" && current.some(e => e.id !== entry.id && e.kind === "intake" && e.childId === entry.childId && e.at === entry.at && e.name === entry.name)) {
      return "Lần dùng thuốc này đã được ghi nhận.";
    }
    if ((entry.kind === "log" || entry.kind === "visit") && entry.episodeId &&
        current.some(e => e.id === entry.episodeId && e.childId !== entry.childId)) return "Đợt bệnh thuộc về bé khác.";
  }
  return null;
}

/* ---------- views ---------- */
export const byNewest = <T extends HealthEntry>(entries: readonly T[]) => [...entries].sort((a, b) => instant(b.at) - instant(a.at));
export const ofKind = <K extends HealthKind>(entries: readonly HealthEntry[], kind: K) =>
  entries.filter((e): e is Extract<HealthEntry, { kind: K }> => e.kind === kind);

/** Latest recorded value of one measurement and its change from the previous one of the same kind. */
export function latestMetric(entries: readonly HealthEntry[], childId: string, metric: Metric) {
  const [last, previous] = byNewest(ofKind(entries, "growth").filter(e => e.childId === childId && e[metric] !== null));
  if (!last) return null;
  return {
    value: last[metric]!, date: dateOf(last.at),
    delta: previous ? Math.round((last[metric]! - previous[metric]!) * 100) / 100 : null,
    previousDate: previous ? dateOf(previous.at) : "",
  };
}
export const formatNumber = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
export const formatDelta = (value: number) => (value > 0 ? "+" : "") + formatNumber(value);

/** Calendar age from a birth date; empty when unknown or in the future. */
export function ageText(birthDate: string, today: string) {
  if (!birthDate || birthDate > today) return "";
  let months = (Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(birthDate.slice(5, 7));
  if (addMonths(birthDate, months) > today) months--;
  const days = Math.round((Date.parse(today) - Date.parse(addMonths(birthDate, months))) / 86_400_000);
  const years = Math.floor(months / 12);
  return [years && `${years} tuổi`, months % 12 && `${months % 12} tháng`, (!years && days) && `${days} ngày`].filter(Boolean).join(" ") || (years ? "" : "0 ngày");
}

/** Measured points only, oldest first, one row per moment, one column per child. */
export function growthSeries(entries: readonly HealthEntry[], childIds: readonly string[], metric: Metric, months: number, today: string) {
  const from = months ? addMonths(today, -months) : "";
  const rows = new Map<number, { t: number } & Record<string, number>>();
  for (const e of ofKind(entries, "growth")) {
    if (!childIds.includes(e.childId) || e[metric] === null || dateOf(e.at) < from) continue;
    const t = instant(e.at);
    const row = rows.get(t) ?? { t };
    row[e.childId] = e[metric]!;
    rows.set(t, row);
  }
  return [...rows.values()].sort((a, b) => a.t - b.t);
}

export const symptomText = (log: HealthLog) =>
  log.symptoms.map(key => key === "other" && log.other ? log.other : SYMPTOMS.find(([k]) => k === key)![1]).join(", ");
export const conditionLabel = (key: string) => CONDITIONS.find(([k]) => k === key)?.[1] ?? "";
export function logTitle(log: HealthLog) {
  return [symptomText(log), log.temperature !== null && `${formatNumber(log.temperature)}°C`].filter(Boolean).join(" · ") || "Ghi chú sức khỏe";
}

export type LogFilter = { childId: string; symptom: string; from: string; to: string; query: string };
export function filterLogs(entries: readonly HealthEntry[], filter: LogFilter) {
  const episodes = new Map(ofKind(entries, "episode").map(e => [e.id, e.title]));
  const query = filter.query.trim().toLocaleLowerCase("vi");
  return byNewest(ofKind(entries, "log")).filter(log =>
    (!filter.childId || log.childId === filter.childId) && (!filter.symptom || log.symptoms.includes(filter.symptom)) &&
    (!filter.from || dateOf(log.at) >= filter.from) && (!filter.to || dateOf(log.at) <= filter.to) &&
    (!query || [symptomText(log), log.note, log.other, episodes.get(log.episodeId) ?? ""].join(" ").toLocaleLowerCase("vi").includes(query)));
}
