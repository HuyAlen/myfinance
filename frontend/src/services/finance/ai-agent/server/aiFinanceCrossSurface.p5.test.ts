import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/src/lib/database.types";
import type { AdvisorInput } from "@/src/services/finance/analytics/aiAdvisorEngine";
import { buildFinanceDecisionPlan } from "@/src/services/finance/analytics/decisionIntelligence";
import { runAdvisor } from "@/src/services/finance/analytics/aiAdvisorEngine";
import { summarizeTransactionIncomeExpense } from "@/src/lib/transactions/transactionIncomeExpenseScope";
import { buildServerFinanceContext } from "./aiFinanceContext.server";
import { getFinancialSummaryTool } from "../tools/read/financeReadTools.server";

const owner = "p5-synthetic-owner";
const asOf = "2026-12-15";
const range = { startDate: "2026-12-01", endDate: asOf };
type Row = Record<string, unknown>;

const fixture: AdvisorInput = {
  asOf,
  analysisDateRange: range,
  wallets: [
    {id:"cash",name:"Cash",type:"cash",balance:3_000_000},
    {id:"bank",name:"Bank",type:"bank",balance:5_000_000},
    {id:"legacy",name:"Legacy",type:"investment",balance:1_000_000},
  ],
  categories:[
    {id:"income",name:"Salary",type:"income",planningGroup:"income"},
    {id:"food",name:"Food",type:"expense",planningGroup:"variable"},
    {id:"saving",name:"Saving allocation",type:"expense",planningGroup:"saving"},
    {id:"portfolio",name:"Portfolio allocation",type:"expense",planningGroup:"investment"},
  ],
  transactions:[
    {id:"salary",type:"income",categoryId:"income",amount:4_000_000,walletId:"bank",note:"",date:"2026-12-01"},
    {id:"food",type:"expense",categoryId:"food",amount:1_200_000,walletId:"cash",note:"",date:"2026-12-03"},
    {id:"saving",type:"expense",categoryId:"saving",amount:700_000,walletId:"bank",note:"",date:"2026-12-04"},
    {id:"portfolio",type:"expense",categoryId:"portfolio",amount:600_000,walletId:"bank",note:"",date:"2026-12-05"},
    {id:"transfer",type:"transfer",categoryId:"food",amount:800_000,walletId:"bank",transferToWalletId:"cash",note:"",date:"2026-12-06"},
    {id:"future",type:"expense",categoryId:"food",amount:9_000_000,walletId:"cash",note:"",date:"2026-12-20"},
    {id:"prior",type:"income",categoryId:"income",amount:7_000_000,walletId:"bank",note:"",date:"2026-11-30"},
  ],
  debts:[{id:"debt",name:"Loan",totalAmount:3_000_000,remainingAmount:2_000_000}],
  goals:[{id:"goal",name:"Travel",targetAmount:10_000_000,currentAmount:1_000_000,linkedSavingIds:["save"]}],
  savings:[{id:"save",name:"Travel fund",type:"savings_account",balance:4_000_000}],
  investments:[{id:"inv",name:"Fund",type:"fund",investedAmount:2_000_000,currentValue:3_000_000}],
  budgets:[{id:"budget",month:"2026-12",categoryId:"food",limitAmount:1_200_000}],
  forexAccounts:[{id:"fx",name:"FX",broker:"Fixture",currency:"USD",status:"active",currentEquity:2_000_000}],
  forexCashTransactions:[
    {id:"fx-current",forexAccountId:"fx",walletId:"cash",type:"deposit",amount:500_000,currency:"VND",fee:30_000,transactionDate:"2026-12-07",transactionTime:"09:00"},
    {id:"fx-prior",forexAccountId:"fx",walletId:"cash",type:"deposit",amount:100_000,currency:"VND",fee:80_000,transactionDate:"2026-11-30",transactionTime:"09:00"},
    {id:"fx-future",forexAccountId:"fx",walletId:"cash",type:"withdrawal",amount:100_000,currency:"VND",fee:90_000,transactionDate:"2026-12-20",transactionTime:"09:00"},
  ],
};

function tables(): Record<string, Row[]> {
  return {
    wallets:fixture.wallets.map(w=>({...w})),
    categories:fixture.categories.map(c=>({...c,planning_group:c.planningGroup})),
    transactions:fixture.transactions.map(t=>({...t})),
    debts:fixture.debts.map(d=>({...d})),
    goals:fixture.goals.map(g=>({...g,saving_category_ids:["saving:save"]})),
    savings:fixture.savings!.map(s=>({...s})),
    investments:fixture.investments.map(i=>({...i})),
    budgets:fixture.budgets.map(b=>({...b})),
    forex_accounts:fixture.forexAccounts!.map(a=>({...a,current_equity:a.currentEquity})),
    forex_cash_transactions:fixture.forexCashTransactions!.map(t=>({...t,forex_account_id:t.forexAccountId,wallet_id:t.walletId,transaction_date:t.transactionDate,transaction_time:t.transactionTime})),
  };
}

function scopedFixtureClient(failTable?: string) {
  const data = tables();
  const requests: string[]=[];
  const network=vi.fn<typeof fetch>(async(input,init)=>{
    const req=new Request(input,init);
    const url=new URL(req.url);
    const table=url.pathname.split("/").at(-1)!;
    expect(url.origin).toBe("https://p5-fixture.invalid");
    expect(req.method).toBe("GET");
    expect(url.searchParams.get("user_id")).toBe("eq."+owner);
    expect(req.headers.get("prefer")).toContain("count=exact");
    expect(url.searchParams.get("order")).toContain("id.asc");
    expect(Object.hasOwn(data,table)).toBe(true);
    requests.push(table);
    if(table===failTable) return Response.json({message:"fixture read failed"},{status:400});
    // The fixture honors the owner predicate and exact count. A second
    // owner's row deliberately exists but may never reach either consumer.
    const rows=[...data[table].map(r=>({...r,user_id:owner})),{id:"other",user_id:"another-owner",balance:999_000_000}]
      .filter(r=>"eq."+r.user_id===url.searchParams.get("user_id"));
    const offset=Number(url.searchParams.get("offset")??0);
    const limit=Number(url.searchParams.get("limit")??500);
    const page=rows.slice(offset,offset+limit);
    return Response.json(page,{headers:{"content-range":page.length?offset+"-"+(offset+page.length-1)+"/"+rows.length:"*/"+rows.length}});
  });
  const client=createClient<Database>("https://p5-fixture.invalid","fixture-not-a-secret",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:network}});
  return {client,requests};
}

afterEach(()=>vi.useRealTimers());
describe("P5 cross-surface fixture reconciliation (actual SDK, no live RLS claim)",()=>{
  it("reconciles the balance sheet, fee-inclusive cash flow and goal funding across AI context, summary and Insights at Vietnam midnight",async()=>{
    // 17:10 UTC is the next day in Vietnam; never use deployment-host month/day.
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-12-14T17:10:00.000Z"));
    const {client,requests}=scopedFixtureClient();
    const context=await buildServerFinanceContext(client,owner);
    const summary=await getFinancialSummaryTool.execute({userId:owner,supabase:client},{});
    const actual=fixture.transactions.filter(t=>t.date<=asOf);
    const plan=buildFinanceDecisionPlan({...fixture,asOf,transactions:actual,forecastTransactions:fixture.transactions,legacyScheduleTransactions:[]});
    const advisor=runAdvisor({...fixture,transactions:actual});
    // Independent oracle: wallets 9m + Savings 4m + Portfolio 3m + FX 2m - debt 2m.
    // Liquid wallets = 8m; actual expense = 1.2m + 30k FX fee, not capital.
    expect(summary.ok).toBe(true);
    expect(summary.data).toMatchObject({month:"2026-12",asOf,netWorth:16_000_000,totalAssets:18_000_000,totalDebt:2_000_000,
      liquidAssets:8_000_000,walletAssets:9_000_000,savingsAssets:4_000_000,investmentAssets:3_000_000,forexAssets:2_000_000,
      income:4_000_000,expense:1_230_000,cashFlow:2_770_000});
    expect(context.totals).toMatchObject({netWorth:16_000_000,totalAssets:18_000_000,currentMonthIncome:4_000_000,currentMonthExpense:1_230_000,currentMonthCashFlow:2_770_000});
    expect(plan.sheet).toMatchObject({netWorth:16_000_000,liquidAssets:8_000_000});
    expect(plan.currentFlow).toMatchObject({income:4_000_000,realExpense:1_230_000,netCashFlow:2_770_000});
    expect(advisor).toMatchObject({income:4_000_000,expense:1_230_000,saving:2_770_000});
    expect(context.goals[0]).toMatchObject({currentAmount:5_000_000,progressPercent:50});
    expect(plan.goalScenarios[0]).toMatchObject({remaining:5_000_000,progress:50});
    expect(plan.budgetReviews[0]).toMatchObject({status:"at-limit",spent:1_200_000});
    // Ordinary Transactions intentionally excludes separately owned FX ledger.
    expect(summarizeTransactionIncomeExpense({transactions:fixture.transactions,categories:fixture.categories,scope:{effectiveRange:range}}))
      .toMatchObject({income:4_000_000,expense:1_200_000,net:2_800_000});
    expect(requests.filter(t=>t==="forex_cash_transactions")).toHaveLength(2);
  });
  it.each([
    {instant:"2026-11-30T16:59:59.000Z",day:"2026-11-30",month:"2026-11",income:7_000_000,expense:80_000,net:6_920_000},
    {instant:"2026-11-30T17:00:00.000Z",day:"2026-12-01",month:"2026-12",income:4_000_000,expense:0,net:4_000_000},
  ])("keeps the actual month-to-date ledger on the Vietnam month boundary: $instant",async(row)=>{
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date(row.instant));
    const {client}=scopedFixtureClient();
    const context=await buildServerFinanceContext(client,owner);
    const summary=await getFinancialSummaryTool.execute({userId:owner,supabase:client},{});
    expect(summary.ok).toBe(true);
    expect(summary.data).toMatchObject({month:row.month,asOf:row.day,income:row.income,expense:row.expense,cashFlow:row.net});
    expect(context.totals).toMatchObject({currentMonthIncome:row.income,currentMonthExpense:row.expense,currentMonthCashFlow:row.net});
  });
  it("fails closed if a required fee ledger cannot be loaded",async()=>{
    const {client}=scopedFixtureClient("forex_cash_transactions");
    await expect(buildServerFinanceContext(client,owner)).rejects.toThrow();
    const result=await getFinancialSummaryTool.execute({userId:owner,supabase:client},{});
    expect(result.ok).toBe(false);
    expect(result.data).toBeUndefined();
  });
});
