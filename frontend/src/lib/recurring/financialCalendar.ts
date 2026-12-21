import type { Category, Debt, Goal, SavingAccount, Transaction, Wallet } from "@/src/types/finance";
import { formatLocalISODate, isValidISODate } from "@/src/lib/date/calendarDate";
import { getSpendableWalletBalance } from "@/src/services/finance/financeCalculations";
import { buildCashFlowForecast, type CashFlowForecast } from "@/src/lib/finance/cashFlowForecast";
import { expandRecurringScheduleOccurrences } from "@/src/lib/dashboard/dashboardIntelligence";
import { buildRecurringMoneySchedules, excludeRecordedRecurringOccurrences, reconcileRecurringOccurrence, resolveEffectiveNextRunDate, toRecurringScheduleInputs, type RecurringMoneySchedule } from "./recurringMoney";
import { buildRecurringMonthView } from "./recurringMonthView";
import { buildDebtsHref, buildGoalsHref, buildSavingsHref, buildTransactionsHref } from "@/src/lib/navigation/financeNavigation";
import { planMonth, type PlanAssumptions } from "@/src/lib/goals/lifePlanner";

export type CalendarData = {
  categories: Category[]; transactions: Transaction[]; wallets: Wallet[];
  debts: Debt[]; savings: SavingAccount[]; goals: Goal[];
};
export type CalendarStatus = "recorded" | "due-today" | "planned" | "past-unconfirmed" | "reference" | "hypothetical";
export type CalendarEvent = {
  id:string; date:string; title:string; kind:"income"|"expense"|"debt"|"saving"|"goal"|"scenario";
  source:"recurring"|"transaction"|"milestone"|"scenario";
  status:CalendarStatus; amount:number; actualAmount?:number; href?:string;
  transactionIds?:string[]; scheduleId?:string; detail?:string;
  category?: Pick<Category, "name" | "type">;
};
export type ScenarioCalendarEvent = Omit<CalendarEvent,"date"> & { month:string };
export type CalendarDay={date:string;day:number;inMonth:boolean;events:CalendarEvent[]};
const DAY=86_400_000;
function ordinal(key:string){return Date.parse(key+"T00:00:00Z")/DAY;}
function keyAt(day:number){return new Date(day*DAY).toISOString().slice(0,10);}
export function shiftCalendarMonth(month:string,offset:number){
  const [y,m]=month.split("-").map(Number);
  const n=y*12+m-1+offset;
  if(!Number.isInteger(n)||n<1900*12||n>=10000*12)return month;
  return String(Math.floor(n/12)).padStart(4,"0")+"-"+String(n%12+1).padStart(2,"0");
}
function validMoney(n:number){return Number.isFinite(n)&&n>0;}
function inRange(date:string|undefined,start:string,end:string):date is string {
  return !!date&&isValidISODate(date)&&date>=start&&date<=end;
}
export function calendarOccurrences(schedules:RecurringMoneySchedule[],start:string,end:string){
  // Always keep the persisted anchor for monthly/yearly dates. Starting at
  // a clamped February date would incorrectly move subsequent months to 28.
  // Resolve directly to the first relevant occurrence, then use the original
  // anchor again for every step. This also avoids the old long-history loop cap.
  const validIds=new Set(toRecurringScheduleInputs(schedules).map(s=>s.id));
  const result: {schedule:RecurringMoneySchedule;date:string}[]=[];
  for(const schedule of schedules){
    if(!validIds.has(schedule.id)||!schedule.nextRunDate||!isValidISODate(schedule.nextRunDate)||!validMoney(schedule.amount))continue;
    let next=resolveEffectiveNextRunDate(schedule.nextRunDate,schedule.recurrence,start);
    while(next&&inRange(next,start,end)){
      result.push({schedule,date:next});
      const candidate=resolveEffectiveNextRunDate(schedule.nextRunDate,schedule.recurrence,keyAt(ordinal(next)+1));
      if(!candidate||candidate<=next)break;
      next=candidate;
    }
  }
  return result;
}
export function buildFinancialCalendar(data:CalendarData,month:string,today:string){
  const view=buildRecurringMonthView(month,today);
  const schedules=buildRecurringMoneySchedules({categories:data.categories,transactions:data.transactions,wallets:data.wallets,referenceDate:view.startDate});
  const events:CalendarEvent[]=[];
  const matched=new Set<string>();
  const txById=new Map(data.transactions.map(t=>[t.id,t]));
  for(const {schedule,date} of calendarOccurrences(schedules,view.startDate,view.endDate)){
    const match=reconcileRecurringOccurrence({schedule,schedules,transactions:data.transactions,dueDate:date});
    if(match.status==="ambiguous")continue;
    const ids=match.transactionIds.filter(id=>!matched.has(id));
    const recorded=match.status==="recorded"&&ids.length>0;
    if(recorded)for(const id of ids)matched.add(id);
    events.push({
      id:"recurring:"+schedule.id+":"+date,date,title:schedule.title,kind:schedule.type,source:"recurring",
      status:recorded?"recorded":date===today?"due-today":date<today?"past-unconfirmed":"planned",
      amount:schedule.amount,actualAmount:recorded?ids.reduce((sum,id)=>sum+Math.abs(txById.get(id)?.amount??0),0):undefined,
      transactionIds:recorded?ids:undefined,scheduleId:schedule.id,
      href:recorded&&ids.length===1?buildTransactionsHref({transactionId:ids[0],month:txById.get(ids[0])?.date.slice(0,7)}):undefined,
      detail:schedule.walletName,
      category: schedule.categoryName ? { name: schedule.categoryName, type: schedule.type } : undefined,
    });
  }
  // Actual ledger events are displayed on their actual dates. Recurring
  // reconciliation above is a schedule status, not another ledger receipt.
  const cats=new Map(data.categories.map(c=>[c.id,{name:c.name,type:c.type}]));
  for(const t of data.transactions){
    if(!inRange(t.date,view.startDate,view.endDate)||!(t.type==="income"||t.type==="expense")||!validMoney(t.amount))continue;
    events.push({id:"transaction:"+t.id,date:t.date,title:t.note.trim()||cats.get(t.categoryId)?.name||"Giao dịch",
      category: cats.get(t.categoryId),
      kind:t.type,source:"transaction",status:"recorded",amount:t.amount,
      href:buildTransactionsHref({transactionId:t.id,month:t.date.slice(0,7)}),
      detail:matched.has(t.id)?"Đã đối chiếu kỳ định kỳ":"Giao dịch thực tế"});
  }
  for(const debt of data.debts){
    if(inRange(debt.dueDate,view.startDate,view.endDate)&&validMoney(debt.remainingAmount))
      events.push({id:"debt:"+debt.id,date:debt.dueDate,title:debt.name,kind:"debt",source:"milestone",status:"reference",
        amount:debt.remainingAmount,href:buildDebtsHref({debtId:debt.id}),detail:"Dư nợ tham chiếu, không phải số tiền phải trả hôm đó"});
  }
  for(const saving of data.savings){
    if(inRange(saving.maturityDate,view.startDate,view.endDate)&&validMoney(saving.balance))
      events.push({id:"saving:"+saving.id,date:saving.maturityDate,title:saving.name,kind:"saving",source:"milestone",status:"reference",
        amount:saving.balance,href:buildSavingsHref({savingId:saving.id}),detail:"Số dư tham chiếu, không tự tất toán"});
  }
  events.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const pending=events.filter(e=>e.source==="recurring"&&e.status!=="recorded");
  const actual=events.filter(e=>e.source==="transaction");
  const sum=(items:CalendarEvent[],kind:"income"|"expense")=>items.filter(e=>e.kind===kind).reduce((s,e)=>s+e.amount,0);
  return {view,events,excludedCount:schedules.filter(s=>s.enabled&&s.issues.length>0).length,
    pendingIncome:sum(pending,"income"),pendingExpense:sum(pending,"expense"),
    actualIncome:sum(actual,"income"),actualExpense:sum(actual,"expense")};
}
export function buildCalendarGrid(month:string,today:string,events:CalendarEvent[]):CalendarDay[]{
  const view=buildRecurringMonthView(month,today);
  const start=ordinal(view.startDate);
  const weekday=(new Date(start*DAY).getUTCDay()+6)%7;
  const first=start-weekday;
  const last=ordinal(view.endDate);
  const count=Math.ceil((last-first+1)/7)*7;
  const byDate=new Map<string,CalendarEvent[]>();
  for(const e of events){const items=byDate.get(e.date)??[];items.push(e);byDate.set(e.date,items);}
  return Array.from({length:count},(_,i)=>{
    const date=keyAt(first+i);return {date,day:Number(date.slice(8)),inMonth:date.slice(0,7)===view.monthKey,events:byDate.get(date)??[]};
  });
}

/** Same current-wallet + reconciled recurring contract as Dashboard.
 * Do NOT treat milestones, hypothetical plans, or past unconfirmed periods as
 * cash events. Never replay actual transactions against current balances.
 */
export function buildCalendarCashForecast(data:CalendarData,today:string,horizon:7|30|90){
  const schedules=buildRecurringMoneySchedules({categories:data.categories,transactions:data.transactions,wallets:data.wallets,referenceDate:today});
  const forecastInputs=toRecurringScheduleInputs(schedules).filter(s=>validMoney(s.amount));
  const occurrences=excludeRecordedRecurringOccurrences({
    occurrences:expandRecurringScheduleOccurrences(forecastInputs,today,horizon),
    schedules,transactions:data.transactions,
  }).filter(o=>formatLocalISODate(o.date)>=today);
  const forecast=buildCashFlowForecast({startingBalance:getSpendableWalletBalance(data.wallets),events:occurrences,today,horizonDays:horizon,checkpointDays:[7,30,90,horizon]});
  return {forecast,occurrences,excludedCount:schedules.filter(s=>s.enabled&&s.issues.length>0).length};
}
export function expandDailyCashPath(forecast:CashFlowForecast){
  if(!isValidISODate(forecast.startDate))return [];
  const changes=new Map(forecast.dailyPath.map(row=>[row.date,row]));
  let balance=forecast.startingBalance;
  return Array.from({length:forecast.horizonDays+1},(_,index)=>{
    const date=keyAt(ordinal(forecast.startDate)+index);
    const row=changes.get(date);
    if(row)balance=row.projectedBalance;
    return {date,balance,income:row?.scheduledIncome??0,expense:row?.scheduledExpense??0,eventCount:row?.eventCount??0};
  });
}
/** P11 plans have relative MONTHS, not dated cash receipts. Never invent day 1.
 * Scenario selection is explicit and isolated; no aggregation into calendar KPIs.
 */
export function buildScenarioCalendar(assumptions:PlanAssumptions,goals:Goal[],baseMonth:string,month:string):ScenarioCalendarEvent[]{
  const result:ScenarioCalendarEvent[]=[];
  const byId=new Map(goals.map(g=>[g.id,g]));
  for(const g of assumptions.goals){
    const goal=byId.get(g.goalId);
    if(!goal||!validMoney(goal.targetAmount)||planMonth(baseMonth,g.month)!==month)continue;
    result.push({id:"scenario-goal:"+goal.id,month,title:goal.name,kind:"goal",source:"scenario",status:"hypothetical",amount:goal.targetAmount,href:buildGoalsHref({goalId:goal.id}),detail:"Giá mục tiêu hiện tại; chưa điều chỉnh lạm phát"});
  }
  for(const e of assumptions.events){
    if(planMonth(baseMonth,e.month)!==month)continue;
    result.push({id:"scenario-event:"+e.id,month,title:e.name,kind:"scenario",source:"scenario",status:"hypothetical",amount:e.amount,detail:e.kind==="income"?"Thu giả định":"Chi giả định"});
  }
  return result;
}
