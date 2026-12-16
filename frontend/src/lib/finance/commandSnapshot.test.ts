import { describe, expect, it } from "vitest";
import type { Transaction, Wallet } from "@/src/types/finance";
import { buildCashFlowForecast } from "@/src/lib/finance/cashFlowForecast";
import { buildSafeToSpend } from "@/src/lib/dashboard/dashboardIntelligence";
import { buildCommandSnapshot, buildCommandHistoryCoverage, getCommandAnalyticsRange, mergeCommandRecurringLedger, resolveCommandForecast, selectLiquidRecurringSchedules } from "./commandSnapshot";
import type { RecurringMoneySchedule } from "@/src/lib/recurring/recurringMoney";

const asOf="2026-12-16";
const safeToSpend=buildSafeToSpend({selectedMonthKey:"2026-12",today:asOf,spendableCash:1000,budgetConfigured:true,budgetRemaining:600,budgetedCategoryIds:[],occurrences:[]});
const forecast=buildCashFlowForecast({today:asOf,startingBalance:1000,events:[{id:"x",type:"expense",amount:1100,date:"2027-01-03"}],checkpointDays:[7,30,90]});
const base={asOf,period:{startDate:"2026-12-01",endDate:"2026-12-31"},monthMode:true,safeToSpend,forecast,validScheduleCount:1,excludedScheduleCount:0,income:0,expense:0,liquid:1000,actionCount:0,health:{total:70,label:"fixture",grade:"B"}};
describe("P8 command snapshot",()=>{
  it("distinguishes pending or failed reads from verified zero",()=>{
    for(const validation of ["checking","unverified"] as const){
      const r=buildCommandSnapshot({...base,validation});
      expect(r.actual).toBeNull();expect(r.actionCount).toBeNull();expect(r.health).toBeNull();
      expect(r.safe).toEqual({available:false,reason:validation});
      expect(r.forecast).toEqual({available:false,reason:validation});
    }
    const r=buildCommandSnapshot({...base,validation:"verified"});
    expect(r.actual).toEqual({income:0,expense:0,liquid:1000});
    expect(r.safe).toEqual({available:true,value:safeToSpend});
    expect(r.forecast).toEqual({available:true,value:forecast});
  });
  it("withholds safe spending for non-month mode and excluded schedules",()=>{
    expect(buildCommandSnapshot({...base,validation:"verified",monthMode:false}).safe).toEqual({available:false,reason:"period"});
    expect(buildCommandSnapshot({...base,validation:"verified",excludedScheduleCount:1}).safe).toEqual({available:false,reason:"excluded-schedules"});
    expect(buildCommandSnapshot({...base,validation:"verified",excludedScheduleCount:1}).forecast.available).toBe(true);
  });
  it("withholds a flat forecast with no valid schedules but shows existing negative cash",()=>{
    const flat=buildCashFlowForecast({today:asOf,startingBalance:1000,events:[]});
    expect(resolveCommandForecast({validation:"verified",forecast:flat,validScheduleCount:0,excludedScheduleCount:0})).toEqual({available:false,reason:"no-schedules"});
    const negative=buildCashFlowForecast({today:asOf,startingBalance:-1,events:[]});
    expect(resolveCommandForecast({validation:"verified",forecast:negative,validScheduleCount:0,excludedScheduleCount:0}).available).toBe(true);
  });
  it("keeps old schedule metadata, uses current ledger precedence, excludes non-liquid and invalid schedules",()=>{
    const tx=(id:string,amount:number):Transaction=>({id,amount,type:"income",categoryId:"c",walletId:"w",date:"2026-01-01",note:""});
    expect(mergeCommandRecurringLedger([tx("legacy",1),tx("same",2)],[tx("same",3)])).toEqual([tx("legacy",1),tx("same",3)]);
    const schedule=(id:string,walletId:string,enabled=true,invalid=false)=>({id,walletId,enabled,issues:invalid?["fixture-invalid"]:[]} as unknown as RecurringMoneySchedule);
    const wallets=[{id:"w",type:"cash"},{id:"i",type:"investment"}] as Wallet[];
    const r=selectLiquidRecurringSchedules([schedule("valid","w"),schedule("investment","i"),schedule("bad","w",true,true),schedule("paused","w",false)],wallets);
    expect(r.cashSchedules.map(s=>s.id)).toEqual(["valid"]);expect(r.excludedScheduleCount).toBe(2);
  });
  it("uses the 24-month window and completed-month recorded coverage",()=>{
    expect(getCommandAnalyticsRange(new Date(2026,11,16))).toEqual({startDate:"2025-01-01",endDate:asOf});
    const rows:Transaction[]=["2026-09-01","2026-10-01","2026-11-01","2026-12-30"].map((date,i)=>({id:String(i),type:"income",amount:100,categoryId:"c",walletId:"w",date,note:""}));
    const coverage=buildCommandHistoryCoverage(rows,[],asOf);
    expect(coverage.monthCount).toBe(3);expect(coverage.recentThreeReady).toBe(true);
    expect(buildCommandHistoryCoverage(rows.slice(1),[],asOf).recentThreeReady).toBe(false);
  });
});
