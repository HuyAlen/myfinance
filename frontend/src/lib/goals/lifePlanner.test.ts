import { describe, expect, it } from "vitest";
import { defaultPlan, derivePlanGoals, parsePlanAssumptions, planMonth, simulateLifePlan, type PlanAssumptions, type PlanSnapshot } from "./lifePlanner";
import type { Goal, SavingAccount } from "@/src/types/finance";

const snapshot:PlanSnapshot={asOfMonth:"2026-12",observedFrom:"2026-06-01",observedTo:"2026-11-30",observedMonths:6,currentCash:100,currentNetWorth:1000,totalDebt:500,averageIncome:20,averageExpense:10,goals:[
  {id:"a",name:"A",target:100,recordedFunding:40,verifiedReserved:40,note:""},
  {id:"b",name:"B",target:100,recordedFunding:0,verifiedReserved:0,note:""},
]};
const plan:PlanAssumptions={...defaultPlan(snapshot),months:12,reserveMonths:3,goals:[],events:[]};
describe("P11 unified life planner",()=>{
  it("rolls dates across years and never uses current net worth as spendable cash",()=>{
    expect(planMonth("2026-12",1)).toBe("2027-01");
    expect(simulateLifePlan(snapshot,plan).endingCash).toBe(220);
  });
  it("funds simultaneous goals once from a shared pool while protecting the reserve",()=>{
    const result=simulateLifePlan(snapshot,{...plan,goals:[{goalId:"a",month:1},{goalId:"b",month:1}]});
    expect(result.goals.map(g=>[g.reserved,g.allocated,g.shortfall])).toEqual([[40,60,0],[0,20,80]]);
    expect(result.points[1].cash).toBe(30);
    expect(result.totalShortfall).toBe(80);
    expect(result.endingCash).toBe(140);
  });
  it("does not turn a liquidity deficit into invented borrowing or positive yield",()=>{
    const result=simulateLifePlan({...snapshot,currentCash:0},{...plan,monthlyIncome:0,monthlyExpense:10,cashYieldPct:12});
    expect(result.firstDeficit).toBe(1);
    expect(result.endingCash).toBe(-120);
  });
  it("applies hypothetical one-time events and inflation without modifying inputs",()=>{
    const e={...plan,inflationPct:12,events:[{id:"e",name:"Học phí",kind:"expense" as const,amount:30,month:1}]};
    const copy=JSON.stringify(e);
    const r=simulateLifePlan(snapshot,e);
    expect(r.points[1].cash).toBe(80);
    expect(r.endingCash).toBeLessThan(190);
    expect(JSON.stringify(e)).toBe(copy);
  });
  it("rejects deleted goals, duplicate IDs, invalid horizon and non-finite money",()=>{
    expect(()=>simulateLifePlan(snapshot,{...plan,goals:[{goalId:"missing",month:1}]})).toThrow();
    expect(parsePlanAssumptions({...plan,goals:[{goalId:"a",month:1},{goalId:"a",month:2}]})).toBeNull();
    expect(parsePlanAssumptions({...plan,months:361})).toBeNull();
    expect(parsePlanAssumptions({...plan,monthlyIncome:Infinity})).toBeNull();
    expect(parsePlanAssumptions({...plan,events:[{id:"x",name:"X",month:13,kind:"income",amount:1}]})).toBeNull();
  });
  it("drops unknown fields from saved scenarios",()=>{
    expect(parsePlanAssumptions({...plan,actualBalance:999})).toEqual(plan);
  });
  it("uses uniquely linked flexible savings only, never manual progress as additional assets",()=>{
    const goals:Goal[]=[{id:"a",name:"A",targetAmount:100,currentAmount:30,linkedSavingIds:["s"]},{id:"b",name:"B",targetAmount:100,currentAmount:20}];
    const savings:SavingAccount[]=[{id:"s",name:"Separate",type:"savings_account",balance:40}];
    const result=derivePlanGoals(goals,savings,[]);
    expect(result.map(g=>[g.recordedFunding,g.verifiedReserved])).toEqual([[70,40],[20,0]]);
    expect(derivePlanGoals([{...goals[0]},{...goals[1],linkedSavingIds:["s"]}],savings,[]).map(g=>g.verifiedReserved)).toEqual([0,0]);
    expect(derivePlanGoals(goals,[{...savings[0],type:"emergency_fund"}],[])[0].verifiedReserved).toBe(0);
    expect(derivePlanGoals(goals,[{...savings[0],maturityDate:"2028-01-01"}],[])[0].verifiedReserved).toBe(0);
  });
  it("conservatively rejects heuristic overlaps",()=>{
    const goals:Goal[]=[{id:"a",name:"A",targetAmount:100,currentAmount:0,linkedSavingIds:["s"]},{id:"b",name:"Home",targetAmount:100,currentAmount:0}];
    const savings:SavingAccount[]=[{id:"s",name:"Home",type:"savings_account",balance:40}];
    expect(derivePlanGoals(goals,savings,[]).map(g=>g.verifiedReserved)).toEqual([0,0]);
  });
});
