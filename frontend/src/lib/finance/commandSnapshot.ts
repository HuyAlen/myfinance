import type { Category, Transaction, Wallet } from "@/src/types/finance";
import type { SafeToSpend } from "@/src/lib/dashboard/dashboardIntelligence";
import type { RecurringMoneySchedule } from "@/src/lib/recurring/recurringMoney";
import type { CashFlowForecast } from "@/src/lib/finance/cashFlowForecast";
import { formatLocalISODate, isValidISODate } from "@/src/lib/date/calendarDate";
import { lastCompletedMonths } from "@/src/services/finance/analytics/shared";
import { getRealExpenseTransactions } from "@/src/services/finance/financeCalculations";

export function getCommandAnalyticsRange(now: Date, months = 24) {
  return {
    startDate: formatLocalISODate(new Date(now.getFullYear(), now.getMonth() - (months - 1), 1)),
    endDate: formatLocalISODate(now),
  };
}

/** The bounded current ledger wins over historical recurring metadata. */
export function mergeCommandRecurringLedger(legacy: Transaction[], bounded: Transaction[]) {
  const combined = new Map<string, Transaction>();
  for (const row of legacy) combined.set(row.id, row);
  for (const row of bounded) combined.set(row.id, row);
  return [...combined.values()];
}

export function selectLiquidRecurringSchedules(schedules: RecurringMoneySchedule[], wallets: Wallet[]) {
  const liquidWalletIds = new Set(wallets.filter(w => w.type !== "investment").map(w => w.id));
  const cashSchedules = schedules.filter(s => s.enabled && s.issues.length === 0 && liquidWalletIds.has(s.walletId));
  return { cashSchedules, validScheduleCount: cashSchedules.length,
    excludedScheduleCount: schedules.filter(s => s.enabled).length - cashSchedules.length };
}

/** Recorded activity does not prove the ledger is complete. */
export function buildCommandHistoryCoverage(transactions: Transaction[], categories: Category[], asOf: string) {
  const actuals = transactions.filter(t => isValidISODate(t.date.slice(0,10)) && t.date.slice(0,10) <= asOf);
  const expenses = getRealExpenseTransactions(actuals, categories);
  const observed = new Set([...actuals.filter(t => t.type === "income"), ...expenses]
    .filter(t => Number.isFinite(t.amount) && t.amount > 0).map(t => t.date.slice(0,7)));
  const months = lastCompletedMonths(6, asOf);
  const observedMonths = months.filter(month => observed.has(month));
  return { months, observedMonths, missingMonths: months.filter(month => !observed.has(month)),
    monthCount: observedMonths.length, hasForecastHistory: observedMonths.length === months.length,
    recentThreeReady: months.slice(0,3).every(month => observed.has(month)) };
}

export type CommandValidation = "checking" | "verified" | "unverified";
type Reason = CommandValidation | "period" | "no-budget" | "excluded-schedules" | "no-schedules";
type Availability<T> = { available: true; value: T } | { available: false; reason: Reason };
export function resolveCommandForecast(input: { validation: CommandValidation; forecast: CashFlowForecast; validScheduleCount: number; excludedScheduleCount: number }): Availability<CashFlowForecast> {
  if (input.validation !== "verified") return { available: false, reason: input.validation };
  if (input.validScheduleCount === 0 && input.forecast.startingBalance >= 0) {
    return { available: false, reason: input.excludedScheduleCount > 0 ? "excluded-schedules" : "no-schedules" };
  }
  return { available: true, value: input.forecast };
}

/** Presentation contract only: do not invent a second financial engine.
 * Verified means the necessary reads succeeded, not an atomic DB snapshot
 * or proof that every real-world obligation is recorded.
 */
export function buildCommandSnapshot(input: {
  validation: CommandValidation;
  asOf: string;
  period: { startDate: string; endDate: string };
  monthMode: boolean;
  safeToSpend: SafeToSpend;
  forecast: CashFlowForecast;
  validScheduleCount: number;
  excludedScheduleCount: number;
  income: number;
  expense: number;
  liquid: number;
  actionCount: number;
  health: { total: number; label: string; grade: string } | null;
}) {
  const { validation, safeToSpend } = input;
  let safe: Availability<Extract<SafeToSpend, {available: true}>>;
  if (validation !== "verified") safe = {available:false,reason:validation};
  else if (!input.monthMode) safe = {available:false,reason:"period"};
  else if (!safeToSpend.available) safe = {available:false,reason:safeToSpend.reason === "not-current-month" ? "period" : "no-budget"};
  else if (input.excludedScheduleCount > 0) safe = {available:false,reason:"excluded-schedules"};
  else safe = {available:true,value:safeToSpend};
  return {
    validation, asOf:input.asOf, period:input.period,
    actual: validation === "verified" ? {income:input.income,expense:input.expense,liquid:input.liquid} : null,
    safe, forecast:resolveCommandForecast(input),
    excludedScheduleCount:input.excludedScheduleCount, validScheduleCount:input.validScheduleCount,
    actionCount:validation === "verified" ? input.actionCount : null,
    health:validation === "verified" ? input.health : null,
  };
}
export type CommandSnapshot = ReturnType<typeof buildCommandSnapshot>;
