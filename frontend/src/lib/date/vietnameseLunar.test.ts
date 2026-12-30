import { describe, expect, it } from "vitest";
import { VIETNAMESE_TET_DAY } from "@/src/lib/seasonal-auth";
import { lunarDateLabel, lunarDayLabel, vietnameseLunarDate } from "./vietnameseLunar";

describe("Vietnamese civil lunar calendar", () => {
  it("agrees with every reviewed lunar New Year date in seasonal-auth", () => {
    for (const [year, date] of Object.entries(VIETNAMESE_TET_DAY)) {
      expect(vietnameseLunarDate(date), date).toEqual({ day: 1, month: 1, year: Number(year), leap: false });
    }
  });
  // VCCI, 29 Sep 2006: https://www.vccinews.com/news/7877/.html
  it("uses Vietnam UTC+7 rather than a Chinese-calendar UTC+8 result", () => {
    expect(vietnameseLunarDate("2007-02-17")).toEqual({ day: 1, month: 1, year: 2007, leap: false });
    expect(vietnameseLunarDate("2007-02-18")).toEqual({ day: 2, month: 1, year: 2007, leap: false });
  });
  it("handles the preceding lunar year, Giỗ Tổ and Trung thu", () => {
    expect(vietnameseLunarDate("2027-01-01")).toEqual({ day: 24, month: 11, year: 2026, leap: false });
    expect(vietnameseLunarDate("2027-04-16")).toEqual({ day: 10, month: 3, year: 2027, leap: false });
    expect(vietnameseLunarDate("2026-09-25")).toEqual({ day: 15, month: 8, year: 2026, leap: false });
  });
  it("handles leap month 6 in 2025 and the unusual leap month 11 in 2033", () => {
    expect(vietnameseLunarDate("2025-07-25")).toEqual({ day: 1, month: 6, year: 2025, leap: true });
    expect(vietnameseLunarDate("2033-12-22")).toEqual({ day: 1, month: 11, year: 2033, leap: true });
    expect(vietnameseLunarDate("2034-01-20")).toEqual({ day: 1, month: 12, year: 2033, leap: false });
  });
  it("produces complete consecutive dates for the planner's 2000–2100 range", () => {
    let previous: ReturnType<typeof vietnameseLunarDate> = null;
    for (let ms = Date.UTC(2000,0,1); ms < Date.UTC(2101,0,1); ms += 86400000) {
      const date = new Date(ms).toISOString().slice(0,10);
      const current = vietnameseLunarDate(date)!;
      if (!current || current.day < 1 || current.day > 30 || current.month < 1 || current.month > 12) throw new Error("Invalid lunar date: " + date);
      if (previous) {
        if (current.day === 1) {
          if (previous.day < 29 || previous.day > 30) throw new Error("Invalid month length: " + date);
          if (current.month !== (current.leap ? previous.month : previous.month%12+1)) throw new Error("Invalid month sequence: " + date);
        } else if (current.day !== previous.day+1 || current.month !== previous.month || current.leap !== previous.leap || current.year !== previous.year) {
          throw new Error("Discontinuous lunar date: " + date);
        }
      }
      previous = current;
    }
  });
  it("formats first days and leap months compactly and rejects invalid/unsupported dates", () => {
    expect(lunarDayLabel({ day: 1, month: 6, year: 2025, leap: true })).toBe("1/6N");
    expect(lunarDayLabel({ day: 15, month: 8, year: 2026, leap: false })).toBe("15");
    expect(lunarDateLabel({ day: 1, month: 6, year: 2025, leap: true })).toBe("1/6/2025 (tháng nhuận) âm lịch");
    expect(vietnameseLunarDate("2027-02-30")).toBeNull();
    expect(vietnameseLunarDate("2101-01-01")).toBeNull();
  });
});
