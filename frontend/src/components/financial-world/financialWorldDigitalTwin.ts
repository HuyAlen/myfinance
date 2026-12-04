import {defaultPlan,parsePlanAssumptions,simulateLifePlan,type PlanAssumptions,type PlanSnapshot,type PlanProjection} from "@/src/lib/goals/lifePlanner";
import {buildCalendarCashForecast,buildFinancialCalendar,type CalendarData,type CalendarEvent} from "@/src/lib/recurring/financialCalendar";
import {formatLocalISODate,isValidISODate} from "@/src/lib/date/calendarDate";
import {shiftLandscapeMonth} from "./financialLandscapeHistory";
import {getLandscapeVisual,type LandscapeVisual} from "./financialLandscapeVisual";
import type {FinancialWorldZoneId} from "./financialWorldZones";

export type TwinFrame={
  month:number;label:string;cash:number;reserve:number;delta:number|null;
  reserveCoverage:number|null;goalsDue:number;goalsFunded:number;
  goalFundingShare:number|null;goalShortfall:number;firstDeficit:number|null;firstReserveBreach:number|null;
  visual:LandscapeVisual;
};
export type TwinUpcoming={
  events:CalendarEvent[];
  counts:Partial<Record<FinancialWorldZoneId,number>>;
  forecast:ReturnType<typeof buildCalendarCashForecast>["forecast"];
  excludedCount:number;
};
export function defaultTwinPlan(snapshot:PlanSnapshot):PlanAssumptions{
  // A local copy, never a write to the saved P11 plan.
  return {...defaultPlan(snapshot),months:240};
}
export function buildTwinProjection(snapshot:PlanSnapshot,raw:PlanAssumptions){
  const plan=parsePlanAssumptions(raw);
  if(!plan)throw new Error("Giả định mô phỏng không hợp lệ.");
  return simulateLifePlan(snapshot,plan);
}
export function buildTwinFrame(projection:PlanProjection,month:number):TwinFrame|null{
  if(!Number.isInteger(month)||month<0)return null;
  const point=projection.points.find(p=>p.month===month);
  if(!point||![point.cash,point.reserve].every(Number.isFinite)||point.reserve<0)return null;
  const previous=projection.points.find(p=>p.month===month-1);
  const delta=previous?point.cash-previous.cash:null;
  const outcomes=projection.goals.filter(g=>g.month<=month);
  const total=outcomes.reduce((s,g)=>s+g.target,0);
  const funded=outcomes.reduce((s,g)=>s+g.reserved+g.allocated,0);
  const goalFundingShare=total>0?Math.max(0,Math.min(1,funded/total)):null;
  const reserveCoverage=point.reserve>0?Math.max(0,Math.min(1,point.cash/point.reserve)):null;
  const atOrBefore=(n:number|null)=>n!==null&&n<=month?n:null;
  // Reuse the lake gauge in an explicitly labeled simulation, NOT as asset
  // share. P11 does not project debt, investments, buildings or saving balances.
  const visual:LandscapeVisual={...getLandscapeVisual(null,false),liquidShare:reserveCoverage,
    goalProgress:goalFundingShare,flow:delta===null?"neutral":delta>0?"positive":delta<0?"negative":"neutral"};
  return {month,label:point.label,cash:point.cash,reserve:point.reserve,delta,reserveCoverage,
    goalsDue:outcomes.length,goalsFunded:outcomes.filter(g=>g.shortfall===0).length,
    goalFundingShare,goalShortfall:outcomes.reduce((s,g)=>s+g.shortfall,0),
    firstDeficit:atOrBefore(projection.firstDeficit),firstReserveBreach:atOrBefore(projection.firstReserveBreach),visual};
}
export function twinZoneForEvent(event:CalendarEvent):FinancialWorldZoneId{
  if(event.kind==="debt")return "debts";
  if(event.kind==="saving")return "savings";
  if(event.kind==="goal")return "goals";
  return "cashflow";
}
/** P12 is an annotation layer, not another cash-flow input to P11. Actual
 * transactions, past unconfirmed periods, and hypothetical scenarios are omitted.
 * Include explicit dated maturity/debt references, never treat as cash receipts.
 */
export function buildTwinUpcoming(data:CalendarData,today:string):TwinUpcoming{
  if(!isValidISODate(today))throw new Error("Ngày hiện tại không hợp lệ.");
  const [y,m,d]=today.split("-").map(Number);
  const end=formatLocalISODate(new Date(y,m-1,d+30));
  const months=[today.slice(0,7)];
  for(let next=shiftLandscapeMonth(months[0],1);next&&next<=end.slice(0,7);next=shiftLandscapeMonth(next,1))months.push(next);
  const events=months.flatMap(month=>buildFinancialCalendar(data,month,today).events)
    .filter(e=>e.date>=today&&e.date<=end&&(e.source==="milestone"||e.source==="recurring"&&(e.status==="planned"||e.status==="due-today")))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const counts:Partial<Record<FinancialWorldZoneId,number>>={overview:events.length};
  for(const e of events){const zone=twinZoneForEvent(e);counts[zone]=(counts[zone]??0)+1;}
  const {forecast,excludedCount}=buildCalendarCashForecast(data,today,30);
  return {events,counts,forecast,excludedCount};
}
export function twinEventsForZone(upcoming:TwinUpcoming,zone:FinancialWorldZoneId){
  return zone==="overview"?upcoming.events:upcoming.events.filter(e=>twinZoneForEvent(e)===zone);
}
export function safeTwinVisual(frame:TwinFrame,hidden:boolean):LandscapeVisual{
  return hidden?getLandscapeVisual(null,true):frame.visual;
}
