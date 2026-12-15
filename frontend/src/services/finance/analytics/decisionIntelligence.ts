import type { AdvisorInput } from "./aiAdvisorEngine";
import type { Transaction } from "@/src/types/finance";
import { calculateBalanceSheetSnapshot, calculateBudgetSpending, calculateFinanceFlowSnapshot, calculateGoalFundingSnapshot, formatVND, getRealExpenseTransactions } from "@/src/services/finance/financeCalculations";
import { formatLocalISODate, getMonthDateRange, isValidISODate } from "@/src/lib/date/calendarDate";
import { lastCompletedMonths, mean } from "./shared";
import { buildCashFlowForecast } from "@/src/lib/finance/cashFlowForecast";
import { expandRecurringScheduleOccurrences } from "@/src/lib/dashboard/dashboardIntelligence";
import { buildRecurringMoneySchedules, excludeRecordedRecurringOccurrences, toRecurringScheduleInputs } from "@/src/lib/recurring/recurringMoney";
import { buildBudgetsHref, buildDebtsHref, buildGoalsHref, buildInvestmentsHref, buildTransactionsHref } from "@/src/lib/navigation/financeNavigation";

export const DECISION_HORIZONS = [30, 60, 90] as const;
export const ANOMALY_MIN_DELTA = 100_000;
export const ANOMALY_MIN_RATIO = 1.5;

type DecisionInput = AdvisorInput & {
  asOf: string;
  /** Full bounded reconciliation window, including already recorded future dates. */
  forecastTransactions: Transaction[];
  /** All legacy schedule metadata, even if the source transaction is old. */
  legacyScheduleTransactions: Transaction[];
};
export type FinanceReviewAction = {
  id: string;
  kind: "liquidity" | "schedule" | "budget" | "spending" | "goal" | "debt" | "investment" | "coverage";
  priority: "urgent" | "review";
  title: string;
  evidence: string;
  href: string;
};

export function getForecastWindowEnd(asOf: string): string {
  if (!isValidISODate(asOf)) throw new Error("Invalid finance snapshot date");
  const [y,m,d] = asOf.split("-").map(Number);
  const day = new Date(y,m-1,d);
  day.setDate(day.getDate()+90);
  return formatLocalISODate(day);
}

export function buildFinanceDecisionPlan(input: DecisionInput) {
  const { asOf, wallets, categories, budgets, goals, debts } = input;
  if (!isValidISODate(asOf)) throw new Error("Invalid finance snapshot date");
  const actuals = input.transactions.filter(t => isValidISODate(t.date.slice(0,10)) && t.date.slice(0,10) <= asOf);
  const expenses = getRealExpenseTransactions(actuals, categories);
  // A transfer-only or principal-only month is not evidence of operating
  // income/expense history; a missing month is unknown, not a confirmed zero.
  const observed = new Set([...actuals.filter(t => t.type === "income"), ...expenses]
    .filter(t => Number.isFinite(t.amount) && t.amount > 0).map(t => t.date.slice(0,7)));
  const months = lastCompletedMonths(6,asOf);
  const observedMonths = months.filter(month => observed.has(month));
  const recentThreeReady = months.slice(0,3).every(month => observed.has(month));
  const coverage = { months, observedMonths, missingMonths: months.filter(month => !observed.has(month)), monthCount: observedMonths.length,
    hasForecastHistory: observedMonths.length === months.length, recentThreeReady };
  const month = asOf.slice(0,7);
  const currentFlow = calculateFinanceFlowSnapshot({
    transactions: actuals, categories, forexCashTransactions: input.forexCashTransactions,
    dateRange: { startDate: month+"-01", endDate: asOf },
  });
  const sheet = calculateBalanceSheetSnapshot(input);

  // Same recurring and recorded-occurrence reconciliation as Dashboard.
  // The bounded ledger takes precedence over older duplicate metadata.
  const combined = new Map<string, Transaction>();
  for (const row of input.legacyScheduleTransactions) combined.set(row.id,row);
  for (const row of input.forecastTransactions) combined.set(row.id,row);
  const reconciliation = [...combined.values()];
  const schedules = buildRecurringMoneySchedules({ categories, transactions: reconciliation, wallets, referenceDate: asOf });
  // Reconcile every schedule before limiting events to spendable wallets.
  const liquidWalletIds = new Set(wallets.filter(w => w.type !== "investment").map(w => w.id));
  const cashSchedules = schedules.filter(s => s.enabled && s.issues.length === 0 && liquidWalletIds.has(s.walletId));
  const validScheduleCount = cashSchedules.length;
  const excludedScheduleCount = schedules.filter(s => s.enabled).length - validScheduleCount;
  const events = excludeRecordedRecurringOccurrences({
    occurrences: expandRecurringScheduleOccurrences(toRecurringScheduleInputs(cashSchedules), asOf, 90),
    schedules, transactions: reconciliation,
  });
  const forecast = buildCashFlowForecast({
    startingBalance: sheet.liquidAssets, events, today: asOf, horizonDays:90, checkpointDays: DECISION_HORIZONS,
  });

  // Last fully elapsed month against the preceding three, never an
  // unfinished month against a full one. A small absolute floor suppresses
  // noisy tiny transactions. Flags are review signals, not fraud labels.
  const [targetMonth,...baselineMonths] = months.slice(0,4);
  const spend = new Map<string, Map<string,number>>();
  for (const tx of expenses) {
    if (!Number.isFinite(tx.amount) || tx.amount <= 0) continue;
    const key = tx.date.slice(0,7);
    if (!months.slice(0,4).includes(key)) continue;
    const values = spend.get(tx.categoryId) ?? new Map<string,number>();
    values.set(key,(values.get(key) ?? 0)+tx.amount);
    spend.set(tx.categoryId,values);
  }
  const anomalyReady = [targetMonth,...baselineMonths].every(m => observed.has(m));
  const anomalies = anomalyReady ? categories.flatMap(category => {
    const values = spend.get(category.id);
    if (!values) return [];
    const baseline = baselineMonths.map(m => values.get(m) ?? 0);
    if (baseline.filter(v => v > 0).length < 2) return [];
    const average = mean(baseline);
    const amount = values.get(targetMonth) ?? 0;
    if (!(amount >= average * ANOMALY_MIN_RATIO && amount - average >= ANOMALY_MIN_DELTA)) return [];
    return [{ categoryId:category.id, name:category.name, month:targetMonth, amount, baseline:Math.round(average),
      increasePercent:Math.round((amount-average)/average*100) }];
  }).sort((a,b)=>(b.amount-b.baseline)-(a.amount-a.baseline)||a.categoryId.localeCompare(b.categoryId)) : [];

  const budgetReviews = budgets.filter(b => b.month === month && b.limitAmount > 0).map(b => {
    const result = calculateBudgetSpending({budget:b,transactions:actuals,categories});
    return {...result,name:categories.find(c=>c.id===b.categoryId)?.name??"Danh mục chưa xác định"};
  }).filter(b => b.status === "over" || b.status === "at-limit" || b.status === "near")
    .sort((a,b)=> Number(b.status==="over")-Number(a.status==="over") || b.usagePercent-a.usagePercent || a.budgetId.localeCompare(b.budgetId));

  const activeGoals = goals.map(goal => ({goal,funding:calculateGoalFundingSnapshot({
    goal,transactions:input.goalFundingTransactions??actuals,savings:input.savings??[],
  })})).filter(g => g.funding.remainingAmount>0);
  const historicalSurplus = recentThreeReady ? mean(months.slice(0,3).map(m => {
    const range = getMonthDateRange(m)!;
    return calculateFinanceFlowSnapshot({transactions:actuals,categories,forexCashTransactions:input.forexCashTransactions,
      dateRange:{startDate:range.dateFrom,endDate:range.dateTo}}).netCashFlow;
  })) : null;
  const share = historicalSurplus !== null && historicalSurplus > 0 && activeGoals.length
    ? historicalSurplus/activeGoals.length : null;
  const goalScenarios = activeGoals.map(({goal,funding})=>({
    id:goal.id,name:goal.name,remaining:funding.remainingAmount,progress:funding.progressPercent,
    monthlyShare:share===null?null:Math.round(share), months:share===null?null:Math.ceil(funding.remainingAmount/share),
  })).sort((a,b)=>a.remaining-b.remaining||a.id.localeCompare(b.id));
  const exposure = sheet.investments + sheet.forex;
  const investmentShare = sheet.totalAssets > 0 && exposure >= 0
    ? Math.round(exposure/sheet.totalAssets*1000)/10 : null;

  const actions: FinanceReviewAction[] = [];
  if (forecast.firstNegativeDate) actions.push({id:"liquidity",kind:"liquidity",priority:"urgent",title:"Rà soát nguy cơ thiếu thanh khoản",
    evidence:"Số dư thấp nhất theo lịch: "+formatVND(forecast.lowPointBalance)+" vào "+forecast.lowPointDate+".",
    href:"/wallets"});
  const overdue = debts.filter(d=>d.remainingAmount>0 && d.dueDate && isValidISODate(d.dueDate) && d.dueDate<asOf)
    .sort((a,b)=>a.dueDate!.localeCompare(b.dueDate!));
  if(overdue.length) actions.push({id:"debt",kind:"debt",priority:"urgent",title:"Kiểm tra khoản nợ đã qua ngày đến hạn",
    evidence:overdue.length+" khoản còn dư nợ; "+overdue[0].name+" — "+formatVND(overdue[0].remainingAmount)+", ngày "+overdue[0].dueDate+".",
    href:buildDebtsHref({debtId:overdue[0].id})});
  if(excludedScheduleCount) actions.push({id:"schedule",kind:"schedule",priority:"review",title:"Kiểm tra lịch định kỳ không hợp lệ",
    evidence:excludedScheduleCount+" lịch đang bật bị loại khỏi dự báo do thiếu thông tin, không thể đối soát hoặc không thuộc ví khả dụng.",
    href:"/recurring"});
  for(const b of budgetReviews) actions.push({id:"budget-"+b.budgetId,kind:"budget",priority:b.status==="over"?"urgent":"review",
    title:(b.status==="over"?"Vượt hạn mức":b.status==="at-limit"?"Đạt hạn mức":"Gần hạn mức")+" · "+b.name,
    evidence:"Đã sử dụng "+formatVND(b.spent)+" / "+formatVND(b.limit)+" ("+b.usagePercent+"%).",
    href:buildBudgetsHref({budgetId:b.budgetId})});
  for(const a of anomalies) actions.push({id:"anomaly-"+a.categoryId,kind:"spending",priority:"review",title:"Rà soát chi tiêu tăng · "+a.name,
    evidence:a.month+": "+formatVND(a.amount)+", cao hơn "+a.increasePercent+"% so với trung bình ba tháng trước ("+formatVND(a.baseline)+").",
    href:buildTransactionsHref({categoryId:a.categoryId,month:a.month,type:"expense"})});
  if(goalScenarios.length && share===null) actions.push({id:"goal",kind:"goal",priority:"review",title:"Kiểm tra khả năng đóng góp cho mục tiêu",
    evidence:goalScenarios.length+" mục tiêu chưa hoàn thành; chưa có đủ căn cứ về dòng tiền dư dương để ước tính thời gian.",
    href:buildGoalsHref({goalId:goalScenarios[0].id})});
  if(investmentShare!==null && investmentShare>=50) actions.push({id:"investment",kind:"investment",priority:"review",title:"Rà soát tỷ trọng Đầu tư và Forex",
    evidence:investmentShare+"% tổng tài sản đang ở Đầu tư và Forex theo giá trị ghi nhận. Ngưỡng rà soát: 50%, không phải khuyến nghị mua/bán.",
    href:buildInvestmentsHref()});
  if(!coverage.hasForecastHistory) actions.push({id:"coverage",kind:"coverage",priority:"review",title:"Bổ sung hoặc đối chiếu lịch sử giao dịch",
    evidence:coverage.monthCount+"/6 tháng đã kết thúc có ghi nhận thu/chi; chưa đủ căn cứ cho mô hình sáu tháng.",
    href:buildTransactionsHref({})});
  const ranked = actions.sort((a,b)=>Number(b.priority==="urgent")-Number(a.priority==="urgent"));
  const first:FinanceReviewAction[]=[];
  const kinds=new Set<FinanceReviewAction["kind"]>();
  for(const action of ranked.filter(a=>a.priority==="urgent")) if(first.length<5 && !kinds.has(action.kind)){first.push(action);kinds.add(action.kind);}
  for(const action of ranked.filter(a=>a.priority==="urgent")) if(first.length<5 && !first.includes(action)) first.push(action);
  for(const action of ranked) if(first.length<5 && !kinds.has(action.kind)){first.push(action);kinds.add(action.kind);}
  for(const action of ranked) if(first.length<5 && !first.includes(action)) first.push(action);

  return {asOf,coverage,currentFlow,sheet,forecast,excludedScheduleCount,validScheduleCount,anomalyReady,anomalies,
    budgetReviews,goalScenarios,historicalSurplus,investmentShare,exposure,actions:first,actionCount:ranked.length};
}
export type FinanceDecisionPlan = ReturnType<typeof buildFinanceDecisionPlan>;
