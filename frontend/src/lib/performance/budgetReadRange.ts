import { getMonthDateRange, isValidISODate, formatLocalYearMonth } from "@/src/lib/date/calendarDate";

/**
 * Smart Budget uses the anchor month and the two preceding months.
 * Read the union with the exact selected period; never trim a month
 * needed by the recommendation/violation engine.
 */
export function resolveBudgetReadRange(
  selected: { startDate: string; endDate: string },
  anchorMonth: string,
): { startDate: string; endDate: string } {
  const anchor = getMonthDateRange(anchorMonth);
  if (!anchor || !isValidISODate(selected.startDate) || !isValidISODate(selected.endDate) ||
      selected.startDate > selected.endDate) throw new Error("Invalid budget date range");
  const [year, month] = anchorMonth.split("-").map(Number);
  const previous = getMonthDateRange(formatLocalYearMonth(new Date(year, month - 3, 1)));
  if (!previous) throw new Error("Invalid budget lookback range");
  return {
    startDate: selected.startDate < previous.dateFrom ? selected.startDate : previous.dateFrom,
    endDate: selected.endDate > anchor.dateTo ? selected.endDate : anchor.dateTo,
  };
}
