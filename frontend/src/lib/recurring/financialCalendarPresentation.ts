import type {CalendarDay,CalendarEvent} from "./financialCalendar";

export type CalendarFilter="plan"|"pending"|"milestone"|"actual"|"all";

/** Planning first: the actual ledger is an optional overlay, not the default. */
export function filterCalendarEvents(events:readonly CalendarEvent[],filter:CalendarFilter):CalendarEvent[]{
  return events.filter(e=>{
    if(filter==="plan")return e.source==="recurring"||e.source==="milestone";
    if(filter==="pending")return e.source==="recurring"&&e.status!=="recorded";
    if(filter==="actual")return e.source==="transaction";
    if(filter==="milestone")return e.source==="milestone";
    return e.source!=="scenario";
  });
}

/** Display-only abbreviation; the original amount is never rounded in storage,
 * metrics or the expanded day. K, tr and tỷ mean thousand, million, billion VND. */
export function calendarPreviewAmount(event:Pick<CalendarEvent,"amount"|"kind"|"source">):string{
  if(!Number.isFinite(event.amount)||event.amount<0)return "—";
  const sign=event.source==="recurring"||event.source==="transaction"?event.kind==="income"?"+":event.kind==="expense"?"−":"":"";
  const units=[{scale:1_000_000_000_000,suffix:"ng.tỷ"},{scale:1_000_000_000,suffix:"tỷ"},{scale:1_000_000,suffix:"tr"},{scale:1_000,suffix:"k"}];
  const unit=units.find(u=>event.amount>=u.scale||Math.round(event.amount/u.scale*10)>=10);
  if(!unit)return sign+String(Math.round(event.amount));
  const rounded=Math.round(event.amount/unit.scale*10)/10;
  return sign+String(rounded).replace(".",",")+unit.suffix;
}

const priority:Record<CalendarEvent["status"],number>={"due-today":0,"past-unconfirmed":1,"reference":2,"planned":3,"recorded":4,"hypothetical":5};

/** Fixed cell density; the selected day exposes every event. Stable ordering
 * prefers upcoming obligations and milestones over optional ledger receipts. */
export function calendarDayPreview(events:readonly CalendarEvent[]){
  const ordered=[...events].sort((a,b)=>priority[a.status]-priority[b.status]||
    Number(a.source==="transaction")-Number(b.source==="transaction")||
    a.title.localeCompare(b.title,"vi")||a.id.localeCompare(b.id));
  return {items:ordered.slice(0,2),remaining:Math.max(0,ordered.length-2)};
}

export function calendarWeeks(days:readonly CalendarDay[]):CalendarDay[][]{
  const result:CalendarDay[][]=[];
  for(let i=0;i<days.length;i+=7)result.push(days.slice(i,i+7));
  return result;
}
