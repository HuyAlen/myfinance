import { describe, expect, it, vi } from "vitest";
import { indexRowsByRequestedMonth } from "./monthIndex";
import { buildMonthlyFinanceFlowSnapshots, calculateFinanceFlowSnapshot, buildMonthlyCashFlowData } from "@/src/services/finance/financeCalculations";
import type { Category, Transaction, ForexCashTransaction } from "@/src/types/finance";

describe("P7 one-pass month index and canonical finance parity", () => {
  it("visits each row once, preserves order, excludes other months and retains empty buckets", () => {
    const rows = Array.from({length: 12000}, (_, i) => ({id:i,date:"2026-"+String(i%12+1).padStart(2,"0")+"-15"}));
    const getDate = vi.fn((row: typeof rows[number]) => row.date);
    const keys = ["2026-01","2026-03","2027-01"];
    const buckets = indexRowsByRequestedMonth(rows, keys, getDate);
    expect(getDate).toHaveBeenCalledTimes(rows.length);
    for (const key of keys) expect(buckets.get(key)).toEqual(rows.filter(row => row.date.startsWith(key)));
  });
  it("preserves canonical flow for ordinary income, expenses, Savings, Forex fees, empty months and year edges", () => {
    const categories:Category[] = [
      {id:"salary",name:"Salary",type:"income",planningGroup:"income"},
      {id:"food",name:"Food",type:"expense",planningGroup:"variable"},
    ];
    const transactions:Transaction[] = [
      {id:"a",type:"income",amount:3000,categoryId:"salary",walletId:"w",note:"",date:"2026-01-01"},
      {id:"b",type:"expense",amount:800,categoryId:"food",walletId:"w",note:"",date:"2026-01-31T10:00:00Z"},
      {id:"c",type:"expense",amount:500,categoryId:"food",walletId:"w",note:"",date:"2026-02-01"},
      {id:"d",type:"income",amount:9999,categoryId:"salary",walletId:"w",note:"",date:"2025-12-31"},
    ];
    const savingMovements = [
      {type:"deposit",amount:600,date:"2026-01-02",walletId:"w"},
      {type:"withdraw",amount:200,date:"2026-01-03",walletId:null},
      {type:"interest",amount:20,date:"2026-02-03",walletId:null},
    ];
    const forexCashTransactions:ForexCashTransaction[] = [
      {id:"f",forexAccountId:"fx",walletId:"w",type:"deposit",amount:100,fee:10,currency:"VND",transactionDate:"2026-01-31",transactionTime:"09:00"},
    ];
    const monthKeys=["2026-01","2026-02","2026-03"];
    const input={transactions,categories,savingMovements,forexCashTransactions};
    const expected=monthKeys.map(key=>calculateFinanceFlowSnapshot({...input,dateRange:{startDate:key+"-01",endDate:key+"-31"}}));
    expect(buildMonthlyFinanceFlowSnapshots({...input,monthKeys})).toEqual(expected);
    expect(expected[0].realExpense).toBe(810);
    const trend=buildMonthlyCashFlowData({...input,selectedYear:2026});
    expect(trend[0].operatingCashOut).toBe(810);
    expect(trend[1].operatingCashOut).toBe(500);
    expect(trend[2].operatingCashOut).toBe(0);
  });
});
