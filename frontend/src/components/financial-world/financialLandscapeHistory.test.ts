import { describe,expect,it } from "vitest";
import type { NetWorthSnapshot } from "@/src/types/finance";
import { buildHistoricalLandscape, emptyHistoricalLandscape, getHistoricalLandscapeVisual, recentLandscapeMonths, resolveLandscapeMonthMode, selectLandscapeSnapshot, shiftLandscapeMonth } from "./financialLandscapeHistory";
import { getLandscapeVisual } from "./financialLandscapeVisual";

const snapshot:NetWorthSnapshot={id:"old",snapshotMonth:"2026-10-01",capturedAt:"2026-10-22T10:00:00Z",cashAndWallets:100,savings:600,investments:200,forex:100,totalAssets:1000,totalDebt:40,netWorth:960};
const previous:NetWorthSnapshot={...snapshot,id:"prev",snapshotMonth:"2026-09-01",capturedAt:"2026-09-30T10:00:00Z",totalDebt:90,netWorth:910};
const ledger:Parameters<typeof buildHistoricalLandscape>[2]={transactions:[],categories:[],savingMovements:[],forexCashTransactions:[],budgets:[]};

describe("P6 month timeline",()=>{
  it("uses real calendar month keys and caps at today",()=>{
    expect(shiftLandscapeMonth("2026-01",-1)).toBe("2025-12");
    expect(shiftLandscapeMonth("2026-12",1)).toBe("2027-01");
    expect(shiftLandscapeMonth("2026-13",1)).toBeNull();
    expect(shiftLandscapeMonth("0001-01",-1)).toBeNull();
    expect(recentLandscapeMonths("2026-11")).toHaveLength(12);
    expect(recentLandscapeMonths("2026-11").at(0)).toBe("2025-12");
    expect(recentLandscapeMonths("2026-11").at(-1)).toBe("2026-11");
  });
  it("separates historical, current, future and nonmonthly filters",()=>{
    expect(resolveLandscapeMonthMode("month","2026-10","2026-11")).toBe("history");
    expect(resolveLandscapeMonthMode("month","2026-11","2026-11")).toBe("live");
    expect(resolveLandscapeMonthMode("month","2026-12","2026-11")).toBe("future");
    expect(resolveLandscapeMonthMode("month","invalid","2026-11")).toBe("future");
    for(const mode of ["quarter","year","custom"])expect(resolveLandscapeMonthMode(mode,"2026-01","2026-11")).toBe("live");
  });
});

describe("P6 historical source integrity",()=>{
  it("requires one exact valid stored month and finite reconciled values",()=>{
    expect(selectLandscapeSnapshot([previous,snapshot],"2026-10")).toEqual(snapshot);
    expect(selectLandscapeSnapshot([previous],"2026-10")).toBeNull();
    expect(selectLandscapeSnapshot([snapshot,snapshot],"2026-10")).toBeNull();
    expect(selectLandscapeSnapshot([{...snapshot,snapshotMonth:"2026-10-15"}],"2026-10")).toBeNull();
    expect(selectLandscapeSnapshot([{...snapshot,netWorth:NaN}],"2026-10")).toBeNull();
    expect(selectLandscapeSnapshot([{...snapshot,totalAssets:2000}],"2026-10")).toBeNull();
    expect(selectLandscapeSnapshot([{...snapshot,capturedAt:"invalid"}],"2026-10")).toBeNull();
  });
  it("compares adjacent persisted observations only",()=>{
    const history=buildHistoricalLandscape("2026-10",[snapshot,previous],ledger);
    expect(history.netWorthChange).toBe(50);
    expect(buildHistoricalLandscape("2026-10",[snapshot],ledger).netWorthChange).toBeNull();
    expect(buildHistoricalLandscape("2026-10",[previous],ledger).snapshot).toBeNull();
    expect(buildHistoricalLandscape("2026-10",[previous],ledger).netWorthChange).toBeNull();
  });
  it("recomputes the selected month ledger even when no asset snapshot exists",()=>{
    const expense={id:"tx",type:"expense" as const,amount:25,categoryId:"c",walletId:"w",note:"",date:"2026-10-15"};
    const history=buildHistoricalLandscape("2026-10",[],{...ledger,transactions:[expense,{...expense,id:"later",amount:100,date:"2026-11-01"}]});
    expect(history.snapshot).toBeNull();
    expect(history.flow?.operatingNetCashFlow).toBe(-25);
    expect(history.budgets?.count).toBe(0);
    expect(getHistoricalLandscapeVisual(history,false)).toMatchObject({savingShare:null,investmentShare:null,liquidShare:null,goalProgress:null,flow:"negative"});
  });
  it("keeps unavailable liquidity and goals neutral; known snapshot shares remain truthful",()=>{
    const history=buildHistoricalLandscape("2026-10",[snapshot],ledger);
    expect(getHistoricalLandscapeVisual(history,false)).toEqual({liquidShare:null,savingShare:.6,investmentShare:.3,goalProgress:null,flow:"neutral",budgetWarning:false});
    expect(getHistoricalLandscapeVisual(history,true)).toEqual(getLandscapeVisual(null,false));
    expect(getHistoricalLandscapeVisual(emptyHistoricalLandscape("2026-12"),false)).toEqual(getLandscapeVisual(null,false));
  });
  it("retains valid negative recorded net worth but does not invent ratios",()=>{
    const negative={...snapshot,cashAndWallets:-100,savings:0,investments:0,forex:0,totalAssets:-100,totalDebt:40,netWorth:-140};
    const history=buildHistoricalLandscape("2026-10",[negative],ledger);
    expect(history.snapshot?.netWorth).toBe(-140);
    expect(getHistoricalLandscapeVisual(history,false).savingShare).toBeNull();
  });
});
