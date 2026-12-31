/** Family Care P4: vaccinations and appointments, exactly as the parent entered them.
 * Status is only a comparison of those dates with today. No schedule or vaccine is ever suggested.
 * Nothing here stores a copy: notifications and calendar marks are derived on read. */
import { addDays } from "./familyCare";
import { ofKind, sameText, type HealthEntry, type VaccineRecord } from "./healthLog";

export const VACCINE_STATUSES = [["overdue", "Quá hẹn"], ["upcoming", "Sắp đến"], ["scheduled", "Đã lên lịch"], ["done", "Đã tiêm"]] as const;
export type VaccineStatus = typeof VACCINE_STATUSES[number][0];
/** A planned date this close counts as "Sắp đến". */
export const UPCOMING_DAYS = 30;

export function vaccineStatus(record: Pick<VaccineRecord, "dueDate" | "doneDate">, today: string): VaccineStatus {
  if (record.doneDate) return "done";
  if (record.dueDate < today) return "overdue";
  return record.dueDate <= addDays(today, UPCOMING_DAYS) ? "upcoming" : "scheduled";
}
/** An appointment to ask a doctor is not a shot. Records saved before the field existed say so in their name. */
export const isConsult = (r: Pick<VaccineRecord, "name" | "consult">) => r.consult ?? /^(tư vấn|rà soát)/i.test(r.name.trim().normalize("NFC"));
export const statusLabel = (status: VaccineStatus, consult = false) => status === "done" && consult ? "Đã tư vấn" : VACCINE_STATUSES.find(([key]) => key === status)![1];
/** Counts towards a status; a finished consultation is never a shot given. */
export const counts = (r: VaccineRecord, today: string, status: VaccineStatus) => vaccineStatus(r, today) === status && !(status === "done" && isConsult(r));
/** The date a record is shown under: when it happened, otherwise when it is planned. */
export const vaccineDate = (r: Pick<VaccineRecord, "dueDate" | "doneDate">) => r.doneDate || r.dueDate;
export const vaccineTitle = (r: Pick<VaccineRecord, "name" | "dose">) => r.dose ? `${r.name} · ${r.dose}` : r.name;
/** Newest date first. Children on the same day keep the order of `childIds`, so every card lists them alike. */
export const vaccinesOf = (entries: readonly HealthEntry[], childIds: readonly string[]) =>
  ofKind(entries, "vaccine").filter(v => childIds.includes(v.childId))
    .sort((a, b) => vaccineDate(b).localeCompare(vaccineDate(a)) || sameText(a.name).localeCompare(sameText(b.name), "vi") || childIds.indexOf(a.childId) - childIds.indexOf(b.childId));


/** One card for the children who share a vaccine, dose and appointment day. Each keeps its own record. */
export type ShotGroup = { key: string; date: string; consult: boolean; records: VaccineRecord[] };
export function groupShots(records: readonly VaccineRecord[]): ShotGroup[] {
  const groups = new Map<string, ShotGroup>();
  for (const r of records) {
    const consult = isConsult(r), date = r.dueDate || r.doneDate;
    let key = [consult, sameText(r.name), sameText(r.dose), date].join("|");
    // Two records of one child never share a card.
    while (groups.get(key)?.records.some(x => x.childId === r.childId)) key += "+";
    const group = groups.get(key) ?? { key, date, consult, records: [] };
    group.records.push(r);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** The day every child in the card was done, or "" while anyone is still waiting. */
export const completedOn = (group: ShotGroup) => group.records.every(r => r.doneDate) ? group.records.map(r => r.doneDate).sort().at(-1)! : "";

/** Waiting cards from the oldest date, which puts overdue ones first, then today, then
 * what is ahead. Finished cards sit apart, latest first. */
export function orderGroups(groups: readonly ShotGroup[]) {
  const name = (g: ShotGroup) => vaccineTitle(g.records[0]);
  const time = (g: ShotGroup) => g.records.filter(r => !r.doneDate).map(r => r.time).sort()[0] ?? "";
  return {
    open: groups.filter(g => !completedOn(g)).sort((a, b) => a.date.localeCompare(b.date) || time(a).localeCompare(time(b)) || name(a).localeCompare(name(b), "vi")),
    done: groups.filter(g => completedOn(g)).sort((a, b) => completedOn(b).localeCompare(completedOn(a)) || name(a).localeCompare(name(b), "vi")),
  };
}

/** How far a date is from today, in words. */
export function dueText(date: string, today: string): { days: number; text: string } {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return { days, text: days < 0 ? `quá hẹn ${-days} ngày` : days ? `còn ${days} ngày` : "hôm nay" };
}

export type CareEvent = {
  /** `vaccine` or `visit`, then the record it comes from. */
  kind: "vaccine" | "visit"; id: string; childId: string; date: string; time: string; title: string; done: boolean; consult?: boolean;
};
export type CareGroup = CareEvent & { childIds: string[]; members: CareEvent[] };
/** The same appointment for several children, as one. Keeps the order given. */
export function groupEvents(events: readonly CareEvent[]): CareGroup[] {
  const groups = new Map<string, CareGroup>();
  for (const e of events) {
    const key = [e.kind, e.consult, e.date, sameText(e.title)].join("|");
    const group = groups.get(key);
    if (!group) { groups.set(key, { ...e, childIds: [e.childId], members: [e] }); continue; }
    group.members.push(e);
    if (!group.childIds.includes(e.childId)) group.childIds.push(e.childId);
    group.done = group.done && e.done;
    if (group.time !== e.time) group.time = "";
  }
  return [...groups.values()];
}
/** Every dated vaccination and follow-up visit, oldest first. */
export function careEvents(entries: readonly HealthEntry[], childIds: readonly string[]): CareEvent[] {
  const events: CareEvent[] = [
    ...vaccinesOf(entries, childIds).map(v => ({ kind: "vaccine" as const, id: v.id, childId: v.childId, date: vaccineDate(v), time: v.doneDate ? "" : v.time, title: isConsult(v) ? vaccineTitle(v) : `Tiêm ${vaccineTitle(v)}`, done: Boolean(v.doneDate), consult: isConsult(v) })),
    ...ofKind(entries, "visit").filter(v => childIds.includes(v.childId) && v.followUp).map(v => ({ kind: "visit" as const, id: v.id, childId: v.childId, date: v.followUp, time: "", title: `Tái khám · ${v.place || v.reason}`, done: false })),
  ];
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || sameText(a.title).localeCompare(sameText(b.title), "vi") || childIds.indexOf(a.childId) - childIds.indexOf(b.childId) || a.id.localeCompare(b.id));
}
/** What still lies ahead, plus vaccinations whose date passed without being marked. */
export const pendingEvents = (entries: readonly HealthEntry[], childIds: readonly string[], today: string) =>
  careEvents(entries, childIds).filter(e => !e.done && (e.date >= today || e.kind === "vaccine"));

export type FamilyReminder = CareGroup & { key: string; now: boolean; overdue: boolean; detail: string; href: string };
const shortDate = (date: string) => date.split("-").reverse().join("/");
export const vaccineHref = (event: Pick<CareEvent, "kind">) => `/family-care?tab=${event.kind === "vaccine" ? "vaccines" : "health"}`;

/** Due soon (within the account's lead time) or overdue. Keys change with the date, so a moved
 * appointment is announced again. */
export function familyReminders(entries: readonly HealthEntry[], childIds: readonly string[], today: string, leadDays: number): FamilyReminder[] {
  const horizon = addDays(today, leadDays);
  return groupEvents(pendingEvents(entries, childIds, today).filter(e => e.date <= horizon)).map(e => {
    const overdue = e.date < today;
    return {
      ...e, overdue, now: e.date <= today, href: vaccineHref(e),
      key: `family:${e.kind}:${e.members.map(m => m.id).sort().join("+")}:${e.date}:${overdue ? "overdue" : e.date === today ? "today" : "soon"}`,
      detail: overdue ? `Quá ngày hẹn ${shortDate(e.date)}, chưa đánh dấu ${e.consult ? "đã tư vấn" : "đã tiêm"}` : e.date === today ? `Hẹn hôm nay${e.time ? " lúc " + e.time : ""}` : `Hẹn ngày ${shortDate(e.date)}${e.time ? " lúc " + e.time : ""}`,
    };
  });
}
