import { describe, expect, it } from "vitest";
import type { Category, ForexCashTransaction, Transaction } from "@/src/types/finance";
import { calculateBudgetSpending, calculateFinanceFlowSnapshot } from "@/src/services/finance/financeCalculations";
import { buildFinanceDecisionPlan, getForecastWindowEnd } from "./decisionIntelligence";
import { lastCompletedMonths } from "./shared";
import { computeMonthlyForecast } from "./forecastAnalytics";
import { computeFinancialForecast } from "./forecastEngine";

const asOf = "2026-12-15";
const categories:Category[]=[
  {id:"salary",name:"Thu nhập",type:"income",planningGroup:"income"},
  {id:"food",name:"Ăn uống",type:"expense",planningGroup:"variable"},
  {id:"rent",name:"Nhà",type:"expense",planningGroup:"fixed"},
  {id:"saving",name:"Tích lũy",type:"expense",planningGroup:"saving"},
  {id:"investment",name:"Đầu tư",type:"expense",planningGroup:"investment"},
];
const tx = (id:string,date:string,type:Transaction["type"],categoryId:string,amount:number):Transaction=>({id,date,type,categoryId,amount,walletId:"cash",note:""});
const base = {asOf, wallets:[{id:"cash",name:"Tiền mặt",type:"cash" as const,balance:1_000_000}],categories,
  debts:[],goals:[],investments:[],budgets:[],transactions:[],forecastTransactions:[],legacyScheduleTransactions:[]};
const history = lastCompletedMonths(6,asOf).flatMap(m=>[
  tx("i-"+m,m+"-02","income","salary",2_000_000),
  tx("e-"+m,m+"-10","expense","food",m==="2026-11"?300_000:100_000),
]);
describe("P4 evidence-backed financial decisions",()=>{
  it("uses completed consecutive calendar months and keeps year boundaries",()=>{
    expect(lastCompletedMonths(3,"2027-01-03")).toEqual(["2026-12","2026-11","2026-10"]);
    expect(getForecastWindowEnd("2026-12-15")).toBe("2027-03-15");
    expect(()=>lastCompletedMonths(6,"2026-02-30")).toThrow();
    const plan=buildFinanceDecisionPlan({...base,transactions:[
      tx("current","2026-12-01","income","salary",10),
      tx("transfer","2026-11-04","transfer","food",100),
      tx("principal","2026-10-04","expense","saving",100),
      ...history.filter(t=>t.date.startsWith("2026-09")),
    ]});
    expect(plan.coverage.observedMonths).toEqual(["2026-09"]);
    expect(plan.coverage.hasForecastHistory).toBe(false);
    expect(plan.coverage.recentThreeReady).toBe(false);
    expect(plan.anomalyReady).toBe(false);
    expect(plan.anomalies).toEqual([]);
    expect(plan.actions.some(a=>a.kind==="coverage")).toBe(true);
  });
  it("compares closed periods and preserves canonical realized flow, budget status and capital boundaries",()=>{
    const transactions=[...history,
      tx("dec","2026-12-10","expense","food",250_000),
      tx("rent","2026-12-11","expense","rent",150_000),
      tx("transfer","2026-11-11","transfer","food",9_000_000),
      tx("saving","2026-11-11","expense","saving",9_000_000),
      tx("invest","2026-11-11","expense","investment",9_000_000),
      tx("future","2026-12-20","expense","food",7_000_000),
    ];
    const budgets=[{id:"food-b",categoryId:"food",month:"2026-12",limitAmount:250_000},
      {id:"rent-b",categoryId:"rent",month:"2026-12",limitAmount:100_000}];
    const plan=buildFinanceDecisionPlan({...base,transactions,budgets});
    expect(plan.coverage.hasForecastHistory).toBe(true);
    expect(plan.anomalies).toEqual([{categoryId:"food",name:"Ăn uống",month:"2026-11",amount:300_000,baseline:100_000,increasePercent:200}]);
    const actual=transactions.filter(t=>t.date<=asOf);
    expect(plan.currentFlow).toEqual(calculateFinanceFlowSnapshot({transactions:actual,categories,dateRange:{startDate:"2026-12-01",endDate:asOf}}));
    expect(plan.budgetReviews.map(b=>({id:b.budgetId,status:b.status}))).toEqual([{id:"rent-b",status:"over"},{id:"food-b",status:"at-limit"}]);
    expect(plan.budgetReviews[1].spent).toBe(calculateBudgetSpending({budget:budgets[0],transactions:actual,categories}).spent);
    expect(plan.actions[0]).toMatchObject({kind:"budget",priority:"urgent"});
    expect(plan.actions.find(a=>a.id==="budget-food-b")?.title).toContain("Đạt hạn mức");
    expect(plan.actions.find(a=>a.kind==="spending")?.href).toContain("month=2026-11");
    expect(plan.actions.length).toBeLessThanOrEqual(5);
  });
  it("reconciles an early recorded recurring payment and includes a legacy schedule outside the history window",()=>{
    const recurringCategories:Category[]=[
      ...categories.map(c=>c.id==="rent"?{...c,isRecurring:true,recurrence:"monthly" as const,defaultAmount:400_000,defaultWalletId:"cash",nextRunDate:"2026-12-20"}:c),
      {id:"invalid",name:"Invalid",type:"expense",isRecurring:true,recurrence:"monthly",nextRunDate:"2026-12-20",defaultAmount:100},
      {id:"paused",name:"Paused",type:"expense",isRecurring:false,recurrence:"monthly",nextRunDate:"2026-12-20",defaultWalletId:"cash",defaultAmount:100},
    ];
    const legacy={...tx("old","2022-01-05","expense","food",300_000),isRecurring:true,recurrence:"monthly" as const,nextRunDate:"2027-01-05"};
    const paid=tx("paid","2026-12-05","expense","rent",400_000);
    const plan=buildFinanceDecisionPlan({...base,categories:recurringCategories,transactions:[paid],forecastTransactions:[paid],legacyScheduleTransactions:[legacy]});
    expect(plan.validScheduleCount).toBe(2);
    expect(plan.excludedScheduleCount).toBe(1);
    expect(plan.forecast.checkpoints.map(p=>p.days)).toEqual([30,60,90]);
    expect(plan.forecast.checkpoints.map(p=>p.projectedBalance)).toEqual([700_000,0,-700_000]);
    expect(plan.forecast.firstNegativeDate).toBe("2027-02-20");
    expect(plan.actions[0].kind).toBe("liquidity");
    expect(plan.actions.some(a=>a.kind==="schedule")).toBe(true);
  });
  it("does not add investment-wallet schedules to spendable cash or project no-data goals",()=>{
    const plan=buildFinanceDecisionPlan({...base,
      wallets:[...base.wallets,{id:"locked",name:"Legacy",type:"investment",balance:9_000_000}],
      categories:categories.map(c=>c.id==="salary"?{...c,isRecurring:true,recurrence:"monthly",nextRunDate:"2026-12-20",defaultWalletId:"locked",defaultAmount:9_000_000}:c),
      goals:[{id:"g",name:"Mục tiêu",targetAmount:1_000_000,currentAmount:100_000}],
    });
    expect(plan.forecast.startingBalance).toBe(1_000_000);
    expect(plan.validScheduleCount).toBe(0);
    expect(plan.excludedScheduleCount).toBe(1);
    expect(plan.forecast.eventCount).toBe(0);
    expect(plan.goalScenarios[0]).toMatchObject({remaining:900_000,monthlyShare:null,months:null});
  });
  it("splits positive historical surplus across active goals, without treating investments as cash",()=>{
    const plan=buildFinanceDecisionPlan({...base,transactions:history,
      goals:[{id:"a",name:"A",targetAmount:2_000_000,currentAmount:0},{id:"b",name:"B",targetAmount:3_000_000,currentAmount:1_000_000}],
      investments:[{id:"i",name:"Fund",type:"fund",investedAmount:3_000_000,currentValue:3_000_000}],
    });
    expect(plan.historicalSurplus).toBeCloseTo((1_900_000+1_900_000+1_700_000)/3);
    expect(plan.goalScenarios.map(g=>g.months)).toEqual([3,3]);
    expect(plan.investmentShare).toBe(75);
    expect(plan.forecast.startingBalance).toBe(1_000_000);
  });
  it("forecasts only real spending plus Forex fees, never capital allocations or outside-period fees",()=>{
    const months=lastCompletedMonths(6,asOf);
    const rows=months.flatMap(m=>[
      tx("income-"+m,m+"-01","income","salary",2_000_000),
      tx("expense-"+m,m+"-02","expense","food",300_000),
      tx("saving-"+m,m+"-03","expense","saving",800_000),
      tx("invest-"+m,m+"-04","expense","investment",600_000),
      tx("transfer-"+m,m+"-05","transfer","food",900_000),
    ]);
    const forex:ForexCashTransaction[] = [...months.map(m=>({
      id:"fx-"+m,forexAccountId:"fx",walletId:"cash",type:"deposit" as const,
      amount:700_000,currency:"VND" as const,fee:20_000,transactionDate:m+"-06",transactionTime:"10:00",
    })),{
      id:"fx-current",forexAccountId:"fx",walletId:"cash",type:"withdrawal",
      amount:500_000,currency:"VND",fee:500_000,transactionDate:"2026-12-06",transactionTime:"10:00",
    }];
    const monthly=computeMonthlyForecast(rows,6,categories,asOf,forex);
    const scenarios=computeFinancialForecast(base.wallets,[],[],rows,6,categories,[],0,asOf,forex);
    expect(monthly).toMatchObject({projectedIncome:2_000_000,projectedExpense:320_000,projectedSaving:1_680_000});
    expect(scenarios.expected).toMatchObject({projectedIncome:2_000_000,projectedExpense:320_000,projectedSaving:1_680_000});
  });
  it("uses closed months for both forecast models and keeps negative hypothetical balances visible",()=>{
    const rows=lastCompletedMonths(6,asOf).flatMap(m=>[
      tx("inc-"+m,m+"-01","income","salary",100_000),
      tx("exp-"+m,m+"-02","expense","food",500_000),
    ]);
    rows.push(tx("partial","2026-12-01","income","salary",9_000_000));
    const monthly=computeMonthlyForecast(rows,6,categories,asOf);
    const scenarios=computeFinancialForecast([{id:"cash",name:"Cash",type:"cash",balance:100_000}],[],[],rows,6,categories,[],0,asOf);
    expect(monthly).toMatchObject({forecastMonth:"2027-01",projectedIncome:100_000,projectedExpense:500_000,projectedSaving:-400_000});
    expect(scenarios.expected).toMatchObject({projectedIncome:100_000,projectedExpense:500_000,endOfMonthBalance:-300_000});
  });
});
