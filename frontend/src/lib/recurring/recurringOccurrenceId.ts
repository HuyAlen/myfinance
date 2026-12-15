import { isValidISODate } from "@/src/lib/date/calendarDate";
import type { RecurringMoneySchedule } from "./recurringMoney";

/**
 * Stable v8 UUID for explicit recording. The existing atomic transaction RPC
 * inserts its primary key before applying wallet effects. Editable amount,
 * date, note, wallet and actor must not affect this occurrence identity.
 */
export async function createRecurringOccurrenceTransactionId(
  ownerId: string,
  schedule: Pick<RecurringMoneySchedule, "id" | "recurrence">,
  dueDate: string,
): Promise<string> {
  if (!ownerId || !schedule.id || !schedule.recurrence || !isValidISODate(dueDate)) {
    throw new Error("Không xác định được kỳ định kỳ hợp lệ.");
  }
  const period = schedule.recurrence === "monthly" || schedule.recurrence === "yearly"
    ? "month:" + dueDate.slice(0, 7)
    : "day:" + dueDate;
  const bytes = new Uint8Array((await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(["myfinance-recurring-v1", ownerId, schedule.id, period])),
  )).slice(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
