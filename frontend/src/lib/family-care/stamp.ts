/** `at` is local wall time with its UTC offset, e.g. 2027-01-04T21:00+07:00. */
import { isValidISODate } from "@/src/lib/date/calendarDate";

const STAMP = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d[+-](0\d|1[0-4]):[0-5]\d$/;
export const isStamp = (v: unknown): v is string => typeof v === "string" && STAMP.test(v) && isValidISODate(v.slice(0, 10));
export const dateOf = (at: string) => at.slice(0, 10);
export const timeOf = (at: string) => at.slice(11, 16);
export const instant = (at: string) => Date.parse(at);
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
