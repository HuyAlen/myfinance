import { getMonthDateRange, isValidISODate } from "@/src/lib/date/calendarDate";
import { vietnameseLunarDate, type VietnameseLunarDate } from "@/src/lib/date/vietnameseLunar";
import { VIETNAMESE_TET_DAY } from "@/src/lib/seasonal-auth";
import type { CalendarNote, PlannerTask } from "./annualPlanner";

export type CalendarHolidayKind = "holiday" | "compensatory" | "swap" | "workday" | "reference";
export type CalendarHoliday = { date: string; name: string; kind: CalendarHolidayKind };

// The reviewed annual schedules are intentionally separate from fixed holidays.
// Future/historical years without an announcement must not invent a Tet break,
// an extra National Day, or compensatory days.
export const ANNUAL_HOLIDAY_SOURCES = {
  2026: "https://xaydungchinhsach.chinhphu.vn/lich-nghi-le-gio-to-hung-vuong-30-4-1-5-quoc-khanh-2-9-nam-2026-119260222115822151.htm",
  2027: "https://xaydungchinhsach.chinhphu.vn/lich-nghi-tet-nghi-le-2027-119261115134738791.htm",
} as const;
export function vietnamHolidays(year: number): { reviewed: boolean; days: CalendarHoliday[]; source: string | null } {
  const days: CalendarHoliday[] = [];
  const add = (date: string, name: string, kind: CalendarHolidayKind = "holiday") => {
    days.push({ date: `${year}-${date}`, name, kind });
  };
  const range = (month: string, from: number, to: number, name: string, kind: CalendarHolidayKind = "holiday") => {
    for (let d = from; d <= to; d++) add(`${month}-${String(d).padStart(2, "0")}`, name, kind);
  };
  add("01-01", "Tết Dương lịch");
  add("04-30", "Ngày Chiến thắng");
  add("05-01", "Quốc tế Lao động");
  add("09-02", "Quốc khánh");
  // Nghị quyết 28/2026/QH16 (effective 01/07/2026).
  if (year >= 2026) add("11-24", "Ngày Văn hóa Việt Nam");
  // Luật 52/2026/QH16 (effective 01/03/2027).
  if (year >= 2027) add("07-27", "Ngày Tổ quốc tri ân – Thương binh, liệt sĩ");
  if (year === 2026) {
    // TB 12590/TB-BNV (Tết Dương lịch), TB 9441/TB-BNV (Quốc khánh).
    add("01-02", "Nghỉ hoán đổi dịp Tết Dương lịch", "swap");
    add("01-10", "Làm bù ngày 02/01", "workday");
    range("02", 16, 20, "Tết Nguyên đán");
    add("04-26", "Giỗ Tổ Hùng Vương");
    add("04-27", "Nghỉ bù Giỗ Tổ Hùng Vương", "compensatory");
    add("08-22", "Làm bù ngày 31/08", "workday");
    add("08-31", "Nghỉ hoán đổi dịp Quốc khánh", "swap");
    add("09-01", "Nghỉ lễ Quốc khánh");
  } else if (year === 2027) {
    // TB 11483/TB-BNV, 09/10/2026. Reference schedule for public employees;
    // private employers can choose another legally permitted arrangement.
    range("02", 4, 8, "Tết Nguyên đán");
    range("02", 9, 10, "Nghỉ bù Tết Nguyên đán", "compensatory");
    add("04-16", "Giỗ Tổ Hùng Vương");
    add("05-03", "Nghỉ bù Quốc tế Lao động", "compensatory");
    add("09-03", "Nghỉ lễ Quốc khánh");
  } else {
    const tet = VIETNAMESE_TET_DAY[year];
    if (tet) days.push({ date: tet, name: "Mùng 1 Tết (chưa có lịch nghỉ đối chiếu)", kind: "reference" });
  }
  const source = year === 2026 || year === 2027 ? ANNUAL_HOLIDAY_SOURCES[year] : null;
  return { reviewed: source !== null, days: days.sort((a, b) => a.date.localeCompare(b.date)), source };
}

export type CalendarDay = { date: string; day: number; lunar: VietnameseLunarDate | null; weekend: boolean; today: boolean; holiday?: CalendarHoliday; tasks: PlannerTask[]; note?: string };
export type CalendarMonth = { month: number; cells: (CalendarDay | null)[]; holidays: CalendarHoliday[]; dueCount: number; noteCount: number };

/** Calendar dates remain date-only; UTC is used solely for weekday arithmetic. */
export function buildAnnualCalendar(year: number, today: string, tasks: readonly PlannerTask[], holidays: readonly CalendarHoliday[], notes: readonly CalendarNote[] = []): CalendarMonth[] {
  const byDate = new Map<string, PlannerTask[]>();
  for (const task of tasks) {
    if (!isValidISODate(task.due) || !task.due.startsWith(`${year}-`)) continue;
    const group = byDate.get(task.due) ?? [];
    group.push(task);
    byDate.set(task.due, group);
  }
  const noteByDate = new Map(notes.map(note => [note.date, note.text]));
  const holidayByDate = new Map(holidays.map(h => [h.date, h]));
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const key = `${year}-${String(month).padStart(2, "0")}`;
    const range = getMonthDateRange(key)!;
    const offset = (new Date(`${range.dateFrom}T00:00:00Z`).getUTCDay() + 6) % 7;
    const count = Number(range.dateTo.slice(-2));
    const cells = Array.from({ length: 42 }, (_, index): CalendarDay | null => {
      const day = index - offset + 1;
      if (day < 1 || day > count) return null;
      const date = `${key}-${String(day).padStart(2, "0")}`;
      return { date, day, lunar: vietnameseLunarDate(date), weekend: index % 7 >= 5, today: today === date, holiday: holidayByDate.get(date), tasks: byDate.get(date) ?? [], note: noteByDate.get(date) };
    });
    return {
      month, cells,
      holidays: holidays.filter(h => h.date.startsWith(key + "-")),
      noteCount: cells.filter(cell => cell?.note).length,
      dueCount: cells.reduce((sum, cell) => sum + (cell?.tasks.length ?? 0), 0),
    };
  });
}

export function defaultCalendarMonth(year: number, today: string): number {
  return isValidISODate(today) && Number(today.slice(0, 4)) === year ? Number(today.slice(5, 7)) : 1;
}
