import { describe,expect,it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { calendarDayPreview,calendarPreviewAmount,calendarWeeks,filterCalendarEvents } from "./financialCalendarPresentation";
import { buildCalendarGrid,type CalendarEvent } from "./financialCalendar";

function event(overrides:Partial<CalendarEvent>={}):CalendarEvent{
  return {id:"rent",date:"2026-12-10",title:"Tiền nhà",kind:"expense",source:"recurring",status:"planned",amount:5_000_000,...overrides};
}
describe("P12 calendar-first event presentation",()=>{
  it("shows recurring plans and milestones by default, not a second transaction history",()=>{
    const pending=event(),paid=event({id:"paid",status:"recorded"}),receipt=event({id:"tx",source:"transaction",status:"recorded"}),saving=event({id:"saving",kind:"saving",source:"milestone",status:"reference"});
    const rows=[pending,paid,receipt,saving];
    expect(filterCalendarEvents(rows,"plan").map(e=>e.id)).toEqual(["rent","paid","saving"]);
    expect(filterCalendarEvents(rows,"pending").map(e=>e.id)).toEqual(["rent"]);
    expect(filterCalendarEvents(rows,"actual")).toEqual([receipt]);
    expect(filterCalendarEvents(rows,"milestone")).toEqual([saving]);
    expect(filterCalendarEvents(rows,"all")).toEqual(rows);
  });
  it("keeps actual amounts unmodified and shows compact VND in narrow cells",()=>{
    const row=event({amount:1_250_000});
    expect(calendarPreviewAmount(row)).toBe("−1,3tr");
    expect(row.amount).toBe(1_250_000);
    expect(calendarPreviewAmount(event({kind:"income",amount:500_000}))).toBe("+500k");
    expect(calendarPreviewAmount(event({source:"milestone",kind:"saving",amount:2_000_000_000}))).toBe("2tỷ");
    expect(calendarPreviewAmount(event({amount:999_999}))).toBe("−1tr");
    expect(calendarPreviewAmount(event({amount:450}))).toBe("−450");
    expect(calendarPreviewAmount(event({amount:NaN}))).toBe("—");
  });
  it("limits cell previews to two items while retaining every event for day detail",()=>{
    const receipt=event({id:"tx",source:"transaction",status:"recorded"});
    const pending=event({id:"due",status:"due-today"});
    const saving=event({id:"saving",kind:"saving",source:"milestone",status:"reference"});
    const rows=[receipt,pending,saving,event({id:"next"})];
    const preview=calendarDayPreview(rows);
    expect(preview.items.map(e=>e.id)).toEqual(["due","saving"]);
    expect(preview.remaining).toBe(2);
    const grid=buildCalendarGrid("2026-12","2026-12-05",rows);
    const weeks=calendarWeeks(grid);
    expect(weeks.every(week=>week.length===7)).toBe(true);
    expect(weeks.flat().find(d=>d.date==="2026-12-10")?.events).toEqual(rows);
    expect(rows[0]).toBe(receipt);
    expect(calendarDayPreview([])).toEqual({items:[],remaining:0});
  });
  it("keeps events in date cells and full details in the anchored day popup, with no month agenda",()=>{
    const ui=readFileSync(path.resolve(process.cwd(),"src/components/recurring/FinancialCalendarWorkspace.tsx"),"utf8");
    expect(ui).toContain('useState<CalendarFilter>("plan")');
    expect(ui).toContain("data-p12-calendar-chip");
    expect(ui).toContain("calendarPreviewAmount(event)");
    expect(ui).toContain("preview.items.map");
    expect(ui).toContain("preview.remaining");
    expect(ui).toContain("<CalendarDayPopover key={selection.date} anchor={selection.anchor}");
    expect(ui).toContain("selectedCell.events.map");
    expect(ui).toContain('aria-haspopup={d.inMonth?"dialog":undefined}');
    expect(ui).toContain("const anchor=event.currentTarget");
    expect(ui).not.toContain("data-p12-inline-day-detail");
    expect(ui).not.toContain("week.some(d=>d.date===selectedCell.date)");
    expect(ui).toContain("data-p12-month-scenarios");
    expect(ui).not.toContain("Sự kiện trong tháng");
    expect(ui).not.toContain("groups.map");
    expect(ui).toContain("Số tiền rút gọn");
  });
});
