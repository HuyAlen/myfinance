import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import path from "node:path";
import {simulateLifePlan,type PlanSnapshot,type PlanAssumptions} from "@/src/lib/goals/lifePlanner";
import type {CalendarData} from "@/src/lib/recurring/financialCalendar";
import {buildTwinFrame,buildTwinProjection,buildTwinUpcoming,defaultTwinPlan,safeTwinVisual,twinEventsForZone,twinZoneExplanation} from "./financialWorldDigitalTwin";
import {getLandscapeVisual} from "./financialLandscapeVisual";

const snapshot:PlanSnapshot={asOfMonth:"2026-12",observedFrom:"2026-06-01",observedTo:"2026-11-30",observedMonths:6,
  currentCash:1000,currentNetWorth:5000,totalDebt:200,averageIncome:100,averageExpense:80,
  goals:[{id:"g",name:"Xe",target:500,recordedFunding:0,verifiedReserved:0,note:""}]};
const plan:PlanAssumptions={...defaultTwinPlan(snapshot),monthlyIncome:100,monthlyExpense:80,reserveMonths:3,
  events:[{id:"e",name:"Chi một lần",month:2,amount:300,kind:"expense"}]};
const calendar:CalendarData={
  wallets:[{id:"w",name:"Ví",type:"bank",balance:100}],
  categories:[{id:"rent",name:"Tiền nhà",type:"expense",isRecurring:true,recurrence:"monthly",nextRunDate:"2026-12-31",defaultWalletId:"w",defaultAmount:200}],
  transactions:[{id:"t",type:"expense",amount:15,categoryId:"other",walletId:"w",date:"2026-12-05",note:"Giao dịch thật"}],
  debts:[{id:"d",name:"Nợ",totalAmount:500,remainingAmount:400,dueDate:"2027-01-03",minimumPayment:30}],
  savings:[{id:"s",name:"Sổ",type:"term_deposit",balance:1000,maturityDate:"2026-12-10"},{id:"past",name:"Sổ cũ",type:"term_deposit",balance:100,maturityDate:"2026-12-01"}],
  goals:[],
};
describe("P16 digital twin financial semantics",()=>{
  it("uses P11 as the single projection engine and permits 1/5/10/20 year frames",()=>{
    const r=buildTwinProjection(snapshot,plan);
    expect(r).toEqual(simulateLifePlan(snapshot,plan));
    expect(r.points).toHaveLength(241);
    expect([12,60,120,240].map(n=>buildTwinFrame(r,n)?.label)).toEqual(["2027-12","2031-12","2036-12","2046-12"]);
    expect(buildTwinFrame(r,241)).toBeNull();
    expect(buildTwinFrame(r,-1)).toBeNull();
  });
  it("encodes reserve coverage, goal funding and monthly cash change, never invented assets",()=>{
    const r=buildTwinProjection(snapshot,plan);
    expect(buildTwinFrame(r,0)).toMatchObject({cash:1000,delta:null,goalFundingShare:null,visual:{liquidShare:1,flow:"neutral",savingShare:null,investmentShare:null,budgetWarning:false}});
    expect(buildTwinFrame(r,2)).toMatchObject({cash:740,delta:-280,visual:{flow:"negative"}});
    expect(buildTwinFrame(r,12)).toMatchObject({cash:440,goalsDue:1,goalsFunded:1,goalShortfall:0,goalFundingShare:1,visual:{goalProgress:1}});
  });
  it("does not expose a later deficit in an earlier frame and masks every visual signal",()=>{
    const r=buildTwinProjection({...snapshot,currentCash:100},{...plan,goals:[],monthlyIncome:0,monthlyExpense:80});
    const first=buildTwinFrame(r,1)!;
    const second=buildTwinFrame(r,2)!;
    expect(first.firstDeficit).toBeNull();
    expect(second.firstDeficit).toBe(2);
    expect(second.visual.liquidShare).toBe(0);
    expect(safeTwinVisual(second,true)).toEqual(getLandscapeVisual(null,true));
    expect(twinZoneExplanation("wallets",second,null)).toContain("âm");
  });
  it("rejects invalid assumptions and leaves unavailable asset zones neutral",()=>{
    expect(()=>buildTwinProjection(snapshot,{...plan,months:1000})).toThrow();
    const frame=buildTwinFrame(buildTwinProjection(snapshot,{...plan,reserveMonths:0}),1)!;
    expect(frame.reserveCoverage).toBeNull();
    expect(frame.visual.liquidShare).toBeNull();
    expect(twinZoneExplanation("investments",frame,null)).toContain("không có dự báo");
  });
  it("surfaces upcoming P12 events across month/year boundaries without double-counting cash",()=>{
    const result=buildTwinUpcoming(calendar,"2026-12-05");
    expect(result.events.map(e=>e.id)).toEqual(["saving:s","recurring:category-rent:2026-12-31","debt:d"]);
    expect(result.counts).toEqual({overview:3,savings:1,cashflow:1,debts:1});
    expect(twinEventsForZone(result,"overview")).toHaveLength(3);
    expect(twinEventsForZone(result,"savings").map(e=>e.amount)).toEqual([1000]);
    expect(twinEventsForZone(result,"investments")).toEqual([]);
    expect(result.forecast.scheduledIncome).toBe(0);
    expect(result.forecast.scheduledExpense).toBe(200);
    expect(result.forecast.firstNegativeDate).toBe("2026-12-31");
    expect(twinZoneExplanation("cashflow",null,result)).toContain("2026-12-31");
  });
  it("keeps recorded periods, raw ledger transactions and old reference events out of the future annotations",()=>{
    const paid={...calendar,transactions:[...calendar.transactions,{id:"paid",type:"expense" as const,amount:200,categoryId:"rent",walletId:"w",date:"2026-12-05",note:"Đã trả"}]};
    const result=buildTwinUpcoming(paid,"2026-12-05");
    expect(result.events.every(e=>e.source!=="transaction"&&e.status!=="recorded")).toBe(true);
    expect(result.events.some(e=>e.source==="recurring")).toBe(false);
    expect(result.forecast.scheduledExpense).toBe(0);
  });
});
describe("P16 source boundaries",()=>{
  const read=(p:string)=>readFileSync(path.resolve(process.cwd(),"src/components/financial-world",p),"utf8");
  it("uses the existing one-scene render path and explicit simulation state",()=>{
    const page=read("FinancialWorldPage.tsx");
    expect(page).toContain("const view=<FinancialLandscapeView");
    expect(page).toContain("if(historicalMonth!==null)return view;");
    expect(page).toContain("selected={selected}>{view}</DigitalTwinWorkspace>");
    expect(page.match(/<FinancialLandscapeView\s/g)).toHaveLength(2);
    expect(page).toContain("const twin=useDigitalTwin()");
    expect(page).toContain('data-landscape-time-mode={simulation?"simulation"');
    expect(page).toContain("if (simulation)return getTwinMetric(twinFrame,id)");
    expect(page).toContain("simulation ? twinFrame?safeTwinVisual(twinFrame,hidden):getLandscapeVisual(null,hidden)");
    expect(page).toContain("!simulation&&(zone.id");
    expect(page).toContain("data-p16-zone-events");
    expect(page).toContain("data-p16-zone-insight");
    expect(page.match(/<FinancialLandscapeWebGL\s/g)).toHaveLength(1);
    expect(page.match(/<FinancialLandscapeScene\s/g)).toHaveLength(1);
  });
  it("is opt-in, privacy-gated and never persists edited assumptions or transactions",()=>{
    const ui=read("DigitalTwinWorkspace.tsx");
    const loader=read("loadDigitalTwin.ts");
    expect(ui).toContain("const enabled=open&&!hidden");
    expect(ui).toContain('if(!enabled)return;');
    expect(ui).toContain('await import("./loadDigitalTwin")');
    expect(ui).toContain("g!==generation.current");
    expect(ui).toContain("<DigitalTwinContext.Provider");
    expect(ui).not.toContain("return render(");
    expect(ui).toContain("invalidate();setOpen(false)");
    expect(ui).toContain("structuredClone(selectedPlan.assumptions)");
    expect(ui).toContain('simulation:enabled&&tab==="future"');
    expect(ui).not.toMatch(/\b(saveLifePlan|addTransaction|updateTransaction|deleteTransaction|localStorage)\b/);
    expect(loader.match(/await verifyPlannerScope\(scope,revision\)/g)).toHaveLength(2);
    expect(loader).not.toMatch(/\.(insert|update|delete|upsert|rpc)\(/);
    expect(loader).toContain("plannerError:planner.error,calendarError:calendar.error");
  });
});
