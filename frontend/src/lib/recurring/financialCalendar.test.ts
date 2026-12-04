import {describe,expect,it} from "vitest";
import {buildFinancialCalendar,buildCalendarGrid,buildCalendarCashForecast,expandDailyCashPath,buildScenarioCalendar,shiftCalendarMonth,calendarOccurrences,type CalendarData} from "./financialCalendar";
import {buildRecurringMoneySchedules} from "./recurringMoney";
import type {PlanAssumptions} from "@/src/lib/goals/lifePlanner";
const data:CalendarData={
  wallets:[{id:"w",name:"Ví",type:"bank",balance:100},{id:"i",name:"Đầu tư",type:"investment",balance:10000}],
  categories:[{id:"rent",name:"Nhà",type:"expense",isRecurring:true,recurrence:"monthly",nextRunDate:"2026-01-31",defaultWalletId:"w",defaultAmount:60},
    {id:"pay",name:"Lương",type:"income",isRecurring:true,recurrence:"monthly",nextRunDate:"2026-01-31",defaultWalletId:"w",defaultAmount:20}],
  transactions:[{id:"t",type:"expense",amount:55,categoryId:"rent",walletId:"w",date:"2026-02-10",note:"Tiền nhà"}],
  debts:[{id:"d",name:"Nợ",totalAmount:500,remainingAmount:400,dueDate:"2026-02-20",minimumPayment:30}],
  savings:[{id:"s",name:"Sổ",type:"term_deposit",balance:1000,maturityDate:"2026-02-22"}],
  goals:[{id:"g",name:"Xe",targetAmount:500,currentAmount:0}],
};
describe("P12 unified financial calendar",()=>{
  it("shows paid occurrence at due date and actual at actual date, but counts cash only once",()=>{
    const r=buildFinancialCalendar(data,"2026-02","2026-02-15");
    const plan=r.events.find(e=>e.scheduleId==="category-rent");
    expect(plan).toMatchObject({date:"2026-02-28",status:"recorded",amount:60,actualAmount:55,transactionIds:["t"]});
    expect(r.actualExpense).toBe(55);
    expect(r.pendingExpense).toBe(0);
    expect(r.pendingIncome).toBe(20);
    expect(r.events.find(e=>e.id==="transaction:t")?.date).toBe("2026-02-10");
    expect(r.events.filter(e=>e.source==="milestone").map(e=>e.amount)).toEqual([400,1000]);
  });
  it("does not claim past unmatched schedules are overdue",()=>{
    const r=buildFinancialCalendar(data,"2026-02","2026-03-02");
    expect(r.events.find(e=>e.scheduleId==="category-pay")?.status).toBe("past-unconfirmed");
  });
  it("keeps the original anchor across short months and old daily schedules",()=>{
    const s=buildRecurringMoneySchedules({categories:data.categories,transactions:data.transactions,wallets:data.wallets});
    const dates=calendarOccurrences(s,"2026-02-01","2026-04-30").filter(e=>e.schedule.categoryId==="rent").map(e=>e.date);
    expect(dates).toEqual(["2026-02-28","2026-03-31","2026-04-30"]);
    const daily=buildRecurringMoneySchedules({categories:[{...data.categories[0],recurrence:"daily",nextRunDate:"2020-01-01"}],transactions:[],wallets:data.wallets});
    expect(calendarOccurrences(daily,"2026-02-01","2026-02-28")).toHaveLength(28);
  });
  it("uses only current spendable wallets and pending recurring cash for forecast",()=>{
    const r=buildCalendarCashForecast(data,"2026-02-15",30);
    expect(r.forecast.startingBalance).toBe(100);
    expect(r.forecast.scheduledIncome).toBe(20);
    expect(r.forecast.scheduledExpense).toBe(0);
    const path=expandDailyCashPath(r.forecast);
    expect(path).toHaveLength(31);
    expect(path[0].balance).toBe(100);
    expect(path.at(-1)?.balance).toBe(120);
  });
  it("preserves the original anchor in the shared forecast across February",()=>{
    const r=buildCalendarCashForecast(data,"2026-02-15",90);
    expect(r.occurrences.filter(o=>o.scheduleId==="category-pay").map(o=>[o.date.getMonth()+1,o.date.getDate()])).toEqual([[2,28],[3,31],[4,30]]);
  });
  it("aggregates same-day flows and carries balances across empty days",()=>{
    const fixture={...data,transactions:[],wallets:[{...data.wallets[0],balance:10}]};
    const r=buildCalendarCashForecast(fixture,"2026-02-25",7);
    expect(r.forecast.firstNegativeDate).toBe("2026-02-28");
    expect(expandDailyCashPath(r.forecast).at(-1)?.balance).toBe(-30);
  });
  it("excludes paused and ambiguous schedules, and ignores invalid milestones",()=>{
    const fixture={...data,categories:[{...data.categories[0],isRecurring:false},data.categories[1]],savings:[{...data.savings[0],maturityDate:"2026-02-30"}],debts:[{...data.debts[0],remainingAmount:0}]};
    const r=buildFinancialCalendar(fixture,"2026-02","2026-02-15");
    expect(r.events.filter(e=>e.source==="milestone")).toEqual([]);
    expect(r.events.some(e=>e.scheduleId==="category-rent")).toBe(false);
    const ambiguous={...data,transactions:[...data.transactions,{...data.transactions[0],id:"legacy",isRecurring:true,recurrence:"monthly" as const,nextRunDate:"2026-02-12",amount:99}]};
    const a=buildFinancialCalendar(ambiguous,"2026-02","2026-02-15");
    expect(a.excludedCount).toBe(2);
    expect(a.events.some(e=>e.kind==="expense"&&e.source==="recurring")).toBe(false);
  });
  it("constructs a Monday-first month grid including leap day and shifts months",()=>{
    const grid=buildCalendarGrid("2028-02","2028-02-01",[]);
    expect(grid[0].date).toBe("2028-01-31");
    expect(grid.filter(d=>d.inMonth)).toHaveLength(29);
    expect(grid.length%7).toBe(0);
    expect(shiftCalendarMonth("2026-12",1)).toBe("2027-01");
  });
  it("keeps P11 month-only scenarios out of real dated cash events",()=>{
    const plan:PlanAssumptions={version:1,months:12,monthlyIncome:0,monthlyExpense:0,incomeGrowthPct:0,inflationPct:0,cashYieldPct:0,reserveMonths:0,goals:[{goalId:"g",month:1}],events:[{id:"x",name:"Học phí",kind:"expense",amount:100,month:1}]};
    const rows=buildScenarioCalendar(plan,data.goals,"2026-02","2026-03");
    expect(rows).toHaveLength(2);
    expect(rows.every(r=>r.status==="hypothetical"&&!("date" in r))).toBe(true);
    expect(buildScenarioCalendar(plan,data.goals,"2026-02","2026-02")).toEqual([]);
  });
});
