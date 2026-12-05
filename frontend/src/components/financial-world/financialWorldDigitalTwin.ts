import {defaultPlan,parsePlanAssumptions,simulateLifePlan,type PlanAssumptions,type PlanSnapshot,type PlanProjection} from "@/src/lib/goals/lifePlanner";
import {buildCalendarCashForecast,buildFinancialCalendar,type CalendarData,type CalendarEvent} from "@/src/lib/recurring/financialCalendar";
import {formatLocalISODate,isValidISODate} from "@/src/lib/date/calendarDate";
import {shiftLandscapeMonth} from "./financialLandscapeHistory";
import {getLandscapeVisual,type LandscapeVisual} from "./financialLandscapeVisual";
import type {FinancialWorldZoneId} from "./financialWorldZones";
import {getTwinCity,type TwinCity} from "./financialWorldCity";

export type TwinFrame={
  month:number;label:string;cash:number;reserve:number;delta:number|null;
  reserveCoverage:number|null;goalsDue:number;goalsFunded:number;
  goalFundingShare:number|null;goalShortfall:number;firstDeficit:number|null;firstReserveBreach:number|null;
  city:TwinCity|null;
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
  const start=projection.points.find(p=>p.month===0);
  const city=start?getTwinCity(start.cash,start.reserve,point.cash):null;
  // Reuse the lake gauge in an explicitly labeled simulation, NOT as asset
  // share. City morphology encodes only relative liquid-cash change, not buildings owned.
  // P11 does not project debt, investments or saving account balances.
  const visual:LandscapeVisual={...getLandscapeVisual(null,false),liquidShare:reserveCoverage,
    goalProgress:goalFundingShare,cityLevel:city?.level,flow:delta===null?"neutral":delta>0?"positive":delta<0?"negative":"neutral"};
  return {month,label:point.label,cash:point.cash,reserve:point.reserve,delta,reserveCoverage,city,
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

/** Explanations for the selected region use only the already-read data.
 * No AI provider, additional network request, guessed investment returns,
 * or opaque financial score. Unknown zones are explicit in future mode. */
export function twinZoneExplanation(zone:FinancialWorldZoneId,frame:TwinFrame|null,upcoming:TwinUpcoming|null):string|null{
  if(frame){
    if(zone==="overview"||zone==="wallets"){
      if(frame.cash<0)return "Tiền mô phỏng âm tại mốc này. Thử điều chỉnh khoản thu, chi hoặc thời điểm sự kiện trong kịch bản.";
      if(frame.reserveCoverage!==null&&frame.reserveCoverage<1)return "Tiền mô phỏng chưa phủ đủ mức dự phòng đã đặt.";
      return frame.reserveCoverage===null?"Kịch bản không đặt mức dự phòng.":"Tiền mô phỏng đang phủ đủ mức dự phòng đã đặt tại mốc này.";
    }
    if(zone==="cashflow")return frame.delta===null?"Mốc đầu, chưa có tháng mô phỏng trước để so sánh.":frame.delta<0?"Tiền giảm so với tháng trước; kiểm tra các khoản chi và mục tiêu trong giả định.":"Tiền không giảm so với tháng mô phỏng trước.";
    if(zone==="goals")return frame.goalsDue===0?"Chưa có mục tiêu đến hạn trong kịch bản tại mốc này.":frame.goalShortfall>0?"Một hoặc nhiều mục tiêu đến hạn chưa đủ nguồn vốn mô phỏng.":"Các mục tiêu đến hạn đủ vốn theo giả định; không phải xác nhận đã hoàn thành thực tế.";
    return "Khu vực này không có dự báo từ P11; không suy diễn số dư hoặc lợi nhuận tương lai.";
  }
  if(!upcoming)return null;
  if(zone==="overview"||zone==="wallets"||zone==="cashflow"){
    const date=upcoming.forecast.firstNegativeDate;
    return (date?"Lịch định kỳ đang dự báo âm tiền từ "+date+". Kiểm tra khả năng chi trả trước mốc này.":"Chưa phát hiện âm tiền trong các lịch định kỳ hợp lệ của 30 ngày tới.")+(upcoming.excludedCount?" Có "+upcoming.excludedCount+" lịch lỗi chưa được tính.":"");
  }
  if(zone==="savings")return (upcoming.counts.savings??0)>0?"Có mốc đáo hạn tiết kiệm trong 30 ngày tới. Kiểm tra kỳ hạn và số tiền thực nhận; chưa tự cộng vào ví.":"Chưa có mốc đáo hạn được xác định trong 30 ngày tới.";
  if(zone==="debts")return (upcoming.counts.debts??0)>0?"Có mốc nợ đến hạn. Số dư nợ hiển thị chỉ tham chiếu; kiểm tra số tiền phải trả thực tế.":"Chưa có mốc nợ được xác định trong 30 ngày tới.";
  if(zone==="goals")return "Chuyển sang Tương lai 3D để thử khả năng tài trợ mục tiêu theo kịch bản P11.";
  if(zone==="budgets")return "Xem ngân sách và AI Insights để kiểm tra mức sử dụng hạn mức thực tế.";
  return "P12 không dự báo giá trị đầu tư. Xem số liệu thực tế hoặc mở AI Insights.";
}
