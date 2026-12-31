/** Family Care P4: vaccinations and appointments, exactly as the parent entered them.
 * Status is only a comparison of those dates with today. No schedule or vaccine is ever suggested.
 * Nothing here stores a copy: notifications and calendar marks are derived on read. */
import { addDays } from "./familyCare";
import { ofKind, type HealthEntry, type VaccineRecord } from "./healthLog";

export const VACCINE_STATUSES = [["overdue", "Quá hẹn"], ["upcoming", "Sắp đến"], ["scheduled", "Đã lên lịch"], ["done", "Đã tiêm"]] as const;
export type VaccineStatus = typeof VACCINE_STATUSES[number][0];
/** A planned date this close counts as "Sắp đến". */
export const UPCOMING_DAYS = 30;

export function vaccineStatus(record: Pick<VaccineRecord, "dueDate" | "doneDate">, today: string): VaccineStatus {
  if (record.doneDate) return "done";
  if (record.dueDate < today) return "overdue";
  return record.dueDate <= addDays(today, UPCOMING_DAYS) ? "upcoming" : "scheduled";
}
export const statusLabel = (status: VaccineStatus) => VACCINE_STATUSES.find(([key]) => key === status)![1];
/** The date a record is shown under: when it happened, otherwise when it is planned. */
export const vaccineDate = (r: Pick<VaccineRecord, "dueDate" | "doneDate">) => r.doneDate || r.dueDate;
export const vaccineTitle = (r: Pick<VaccineRecord, "name" | "dose">) => r.dose ? `${r.name} · ${r.dose}` : r.name;
/** Newest date first, so planned shots sit above the history. */
export const vaccinesOf = (entries: readonly HealthEntry[], childIds: readonly string[]) =>
  ofKind(entries, "vaccine").filter(v => childIds.includes(v.childId))
    .sort((a, b) => vaccineDate(b).localeCompare(vaccineDate(a)) || a.name.localeCompare(b.name, "vi"));

export type CareEvent = {
  /** `vaccine` or `visit`, then the record it comes from. */
  kind: "vaccine" | "visit"; id: string; childId: string; date: string; time: string; title: string; done: boolean;
};
/** Every dated vaccination and follow-up visit, oldest first. */
export function careEvents(entries: readonly HealthEntry[], childIds: readonly string[]): CareEvent[] {
  const events: CareEvent[] = [
    ...vaccinesOf(entries, childIds).map(v => ({ kind: "vaccine" as const, id: v.id, childId: v.childId, date: vaccineDate(v), time: v.doneDate ? "" : v.time, title: `Tiêm ${vaccineTitle(v)}`, done: Boolean(v.doneDate) })),
    ...ofKind(entries, "visit").filter(v => childIds.includes(v.childId) && v.followUp).map(v => ({ kind: "visit" as const, id: v.id, childId: v.childId, date: v.followUp, time: "", title: `Tái khám · ${v.place || v.reason}`, done: false })),
  ];
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
}
/** What still lies ahead, plus vaccinations whose date passed without being marked. */
export const pendingEvents = (entries: readonly HealthEntry[], childIds: readonly string[], today: string) =>
  careEvents(entries, childIds).filter(e => !e.done && (e.date >= today || e.kind === "vaccine"));

export type FamilyReminder = CareEvent & { key: string; now: boolean; overdue: boolean; detail: string; href: string };
const shortDate = (date: string) => date.split("-").reverse().join("/");
export const vaccineHref = (event: Pick<CareEvent, "kind">) => `/family-care?tab=${event.kind === "vaccine" ? "vaccines" : "health"}`;

/** Due soon (within the account's lead time) or overdue. Keys change with the date, so a moved
 * appointment is announced again. */
export function familyReminders(entries: readonly HealthEntry[], childIds: readonly string[], today: string, leadDays: number): FamilyReminder[] {
  const horizon = addDays(today, leadDays);
  return pendingEvents(entries, childIds, today).filter(e => e.date <= horizon).map(e => {
    const overdue = e.date < today;
    return {
      ...e, overdue, now: e.date <= today, href: vaccineHref(e),
      key: `family:${e.kind}:${e.id}:${e.date}:${overdue ? "overdue" : e.date === today ? "today" : "soon"}`,
      detail: overdue ? `Quá ngày hẹn ${shortDate(e.date)}, chưa đánh dấu đã tiêm` : e.date === today ? `Hẹn hôm nay${e.time ? " lúc " + e.time : ""}` : `Hẹn ngày ${shortDate(e.date)}${e.time ? " lúc " + e.time : ""}`,
    };
  });
}
