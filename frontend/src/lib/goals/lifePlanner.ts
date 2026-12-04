import type { Goal, SavingAccount, Transaction } from "@/src/types/finance";
import { calculateGoalFundingSnapshot } from "@/src/services/finance/financeCalculations";
import { isValidYearMonth } from "@/src/lib/date/calendarDate";

export const MAX_PLAN_GOALS = 50;
export const MAX_PLAN_EVENTS = 40;
export const MAX_PLAN_INPUT = 1_000_000_000_000;
export type PlanGoal = { id: string; name: string; target: number; recordedFunding: number; verifiedReserved: number; note: string };
export type PlanEvent = { id: string; name: string; month: number; kind: "income" | "expense"; amount: number };
export type PlanAssumptions = {
  version: 1; months: number; monthlyIncome: number; monthlyExpense: number;
  incomeGrowthPct: number; inflationPct: number; cashYieldPct: number; reserveMonths: number;
  goals: { goalId: string; month: number }[]; events: PlanEvent[];
};
export type PlanSnapshot = {
  asOfMonth: string; observedFrom: string; observedTo: string; observedMonths: number;
  currentCash: number; currentNetWorth: number; totalDebt: number;
  averageIncome: number; averageExpense: number; goals: PlanGoal[];
};
export type PlanPoint = { month: number; label: string; cash: number; reserve: number };
export type GoalOutcome = {
  goalId: string; name: string; month: number; target: number;
  reserved: number; allocated: number; shortfall: number;
};
export type PlanProjection = {
  points: PlanPoint[]; goals: GoalOutcome[]; endingCash: number; minimumCash: number;
  firstDeficit: number | null; firstReserveBreach: number | null; totalShortfall: number;
};

function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function integer(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
}
function decimal(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}
function text(v: unknown, max: number): v is string {
  return typeof v === "string" && !!v.trim() && v.length <= max;
}
function money(v: number): number {
  const n = Math.round(v);
  if (!Number.isSafeInteger(n)) throw new Error("Giá trị mô phỏng vượt giới hạn an toàn.");
  return n;
}

/** Validate untrusted saved JSON and reconstruct only recognized fields. */
export function parsePlanAssumptions(raw: unknown): PlanAssumptions | null {
  if (!record(raw) || raw.version !== 1 || !integer(raw.months, 12, 360) ||
      !integer(raw.monthlyIncome, 0, MAX_PLAN_INPUT) ||
      !integer(raw.monthlyExpense, 0, MAX_PLAN_INPUT) ||
      !decimal(raw.incomeGrowthPct, -50, 30) || !decimal(raw.inflationPct, 0, 20) ||
      !decimal(raw.cashYieldPct, -20, 20) || !integer(raw.reserveMonths, 0, 24) ||
      !Array.isArray(raw.goals) || raw.goals.length > MAX_PLAN_GOALS ||
      !Array.isArray(raw.events) || raw.events.length > MAX_PLAN_EVENTS) return null;
  const goals: PlanAssumptions["goals"] = [];
  const goalIds = new Set<string>();
  for (const g of raw.goals) {
    if (!record(g) || !text(g.goalId, 128) || !integer(g.month, 1, raw.months) || goalIds.has(g.goalId)) return null;
    goalIds.add(g.goalId); goals.push({goalId: g.goalId, month: g.month});
  }
  const events: PlanEvent[] = [];
  const eventIds = new Set<string>();
  for (const e of raw.events) {
    if (!record(e) || !text(e.id, 128) || !text(e.name, 100) ||
        !integer(e.month, 1, raw.months) || !integer(e.amount, 1, MAX_PLAN_INPUT) ||
        (e.kind !== "income" && e.kind !== "expense") || eventIds.has(e.id)) return null;
    eventIds.add(e.id); events.push({id:e.id,name:e.name.trim(),month:e.month,amount:e.amount,kind:e.kind});
  }
  return {version:1, months:raw.months, monthlyIncome:raw.monthlyIncome, monthlyExpense:raw.monthlyExpense,
    incomeGrowthPct:raw.incomeGrowthPct, inflationPct:raw.inflationPct, cashYieldPct:raw.cashYieldPct,
    reserveMonths:raw.reserveMonths, goals, events};
}

/**
 * Recorded progress is not a second asset. Only uniquely linked, flexible,
 * non-emergency savings are credited. Shared explicit links and potential
 * heuristic overlaps are excluded conservatively. Cash wallets are separate.
 */
export function derivePlanGoals(goals: Goal[], savings: SavingAccount[], transactions: Transaction[]): PlanGoal[] {
  const funding = goals.map(goal=>({goal,f:calculateGoalFundingSnapshot({goal,savings,transactions})}));
  const counts = new Map<string,number>();
  for (const {f} of funding) for (const id of f.linkedSavingIds) counts.set(id,(counts.get(id)??0)+1);
  const heuristicOverlap = funding.some(({f})=>f.source==="heuristic-saving");
  return funding.map(({goal,f})=>{
    const target = money(goal.targetAmount);
    if (target <= 0) throw new Error("Mục tiêu có số tiền không hợp lệ.");
    const eligible = !heuristicOverlap && f.source==="linked-saving" ?
      savings.filter(s=>f.linkedSavingIds.includes(s.id)&&counts.get(s.id)===1&&s.type==="savings_account"&&!s.maturityDate) : [];
    const verifiedReserved = money(Math.min(target,eligible.reduce((sum,s)=>sum+Math.max(0,s.balance),0)));
    const note = verifiedReserved > 0
      ? "Chỉ tính tiền tiết kiệm linh hoạt, liên kết duy nhất; không cộng vào ví."
      : "Tiến độ hiện tại chỉ tham chiếu; chưa xác minh nguồn tiền riêng có thể dùng.";
    return {id:goal.id,name:goal.name,target,recordedFunding:money(f.effectiveCurrentAmount),verifiedReserved,note};
  });
}

export function defaultPlan(snapshot: PlanSnapshot): PlanAssumptions {
  return {version:1,months:60,monthlyIncome:Math.max(0,Math.min(MAX_PLAN_INPUT,money(snapshot.averageIncome))),
    monthlyExpense:Math.max(0,Math.min(MAX_PLAN_INPUT,money(snapshot.averageExpense))),
    incomeGrowthPct:0,inflationPct:0,cashYieldPct:0,reserveMonths:3,
    goals:snapshot.goals.filter(g=>g.recordedFunding<g.target).slice(0,MAX_PLAN_GOALS).map(g=>({goalId:g.id,month:12})),events:[]};
}
export function planMonth(base: string, offset: number): string {
  if (!isValidYearMonth(base)||!integer(offset,0,360)) throw new Error("Tháng mô phỏng không hợp lệ.");
  const [year,month]=base.split("-").map(Number);
  const n=year*12+month-1+offset;
  return String(Math.floor(n/12))+"-"+String(n%12+1).padStart(2,"0");
}

/** One common cash pool; contributions are hypothetical reservations, not writes. */
export function simulateLifePlan(snapshot: PlanSnapshot, raw: PlanAssumptions): PlanProjection {
  const plan=parsePlanAssumptions(raw);
  if (!plan||!isValidYearMonth(snapshot.asOfMonth)) throw new Error("Kiểm tra lại giả định, thời hạn và số tiền.");
  const byId = new Map(snapshot.goals.map(g=>[g.id,g]));
  if (byId.size!==snapshot.goals.length||plan.goals.some(g=>!byId.has(g.goalId)))
    throw new Error("Mục tiêu đã thay đổi hoặc bị xóa. Hãy cập nhật kịch bản.");
  const incomeRate=Math.pow(1+plan.incomeGrowthPct/100,1/12);
  const inflation=Math.pow(1+plan.inflationPct/100,1/12);
  const yieldRate=Math.pow(1+plan.cashYieldPct/100,1/12)-1;
  let cash=money(snapshot.currentCash);
  let minimumCash=cash;
  let firstDeficit: number|null=cash<0?0:null;
  let firstReserveBreach: number|null=cash<plan.monthlyExpense*plan.reserveMonths?0:null;
  const points: PlanPoint[]=[{month:0,label:snapshot.asOfMonth,cash,reserve:money(plan.monthlyExpense*plan.reserveMonths)}];
  const outcomes: GoalOutcome[]=[];
  for(let month=1;month<=plan.months;month++){
    const income=money(plan.monthlyIncome*Math.pow(incomeRate,month-1));
    const expense=money(plan.monthlyExpense*Math.pow(inflation,month-1));
    const reserve=money(expense*plan.reserveMonths);
    cash=money(cash+money(Math.max(0,cash)*yieldRate)+income-expense);
    for(const event of plan.events.filter(e=>e.month===month)) cash=money(cash+(event.kind==="income"?event.amount:-event.amount));
    // Same-month goals use visible selection order; later goals cannot reuse cash.
    for(const g of plan.goals.filter(g=>g.month===month)){
      const goal=byId.get(g.goalId)!;
      if(!integer(goal.target,1,Number.MAX_SAFE_INTEGER)||!integer(goal.verifiedReserved,0,goal.target))
        throw new Error("Nguồn tiền mục tiêu không hợp lệ.");
      const target=money(goal.target*Math.pow(inflation,month));
      const reserved=Math.min(target,goal.verifiedReserved);
      const allocated=Math.min(target-reserved,Math.max(0,cash-reserve));
      cash=money(cash-allocated);
      outcomes.push({goalId:goal.id,name:goal.name,month,target,reserved,allocated,shortfall:target-reserved-allocated});
    }
    if(cash<0&&firstDeficit===null)firstDeficit=month;
    if(cash<reserve&&firstReserveBreach===null)firstReserveBreach=month;
    minimumCash=Math.min(cash,minimumCash);
    points.push({month,label:planMonth(snapshot.asOfMonth,month),cash,reserve});
  }
  return {points,goals:outcomes,endingCash:cash,minimumCash,firstDeficit,firstReserveBreach,
    totalShortfall:money(outcomes.reduce((sum,g)=>sum+g.shortfall,0))};
}
