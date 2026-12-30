"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Check, ChevronLeft, ChevronRight, CircleCheck, Flame, ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { formatISODateForDisplay, DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { HABIT_TARGET_MAX, MAX_HABITS, type AnnualPlan, type HabitFrequency, type PlannerHabit, type PlannerSheet } from "@/src/lib/annual-planner/annualPlanner";
import { canCheckHabit, clampHabitDate, HABIT_FREQUENCIES, habitCycle, habitOverview, habitStreak, habitViewRange, habitWeekday, isHabitScheduled, navigateHabitDate, type HabitView } from "@/src/lib/annual-planner/annualHabit";
import { isValidISODate } from "@/src/lib/date/calendarDate";

const PANEL = "min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5";
const PRIMARY = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const SECONDARY = "inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const ICON = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40";
const FIELD = "min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50 disabled:text-slate-500";
const COLORS: Record<PlannerSheet["color"],string> = { pink:"bg-pink-500", emerald:"bg-emerald-500", blue:"bg-blue-500", violet:"bg-violet-500", amber:"bg-amber-500", cyan:"bg-cyan-500", slate:"bg-slate-500" };
const WEEKDAYS = ["T2","T3","T4","T5","T6","T7","CN"];
const displayDate = (date: string) => formatISODateForDisplay(date, DEFAULT_DATE_DISPLAY_FORMAT);
const shortDate = (date: string) => date.slice(8,10) + "/" + date.slice(5,7);
const VIEWS: { key: HabitView; label: string }[] = [{key:"day",label:"Ngày"},{key:"week",label:"Tuần"},{key:"month",label:"Tháng"}];
const STATE = {
  inactive:{label:"Ngoài thời gian theo dõi",style:"bg-slate-100 text-slate-600"},
  upcoming:{label:"Chưa đến kỳ",style:"bg-slate-100 text-slate-600"},
  open:{label:"Đang theo dõi",style:"bg-blue-50 text-blue-700"},
  achieved:{label:"Đạt mục tiêu",style:"bg-emerald-50 text-emerald-700"},
  missed:{label:"Chưa đạt",style:"bg-amber-50 text-amber-700"},
} as const;
export const HABITS_TAB = "planner:habits"; // invalid sheet ID; never collides with user-created sheets

export function HabitOverviewPanel({plan,year,today,onOpen}:{plan:AnnualPlan;year:number;today:string;onOpen:()=>void}) {
  const stats = habitOverview(plan,year,today);
  return <section className={PANEL + " flex flex-wrap items-center justify-between gap-3"} data-habit-overview="true">
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><ListChecks size={21}/></span>
      <div className="min-w-0"><h2 className="text-sm font-bold text-slate-900 sm:text-base">Thói quen</h2>
        <p className="break-words text-xs text-slate-500">{stats.total ? stats.current ? `${stats.checkIns} check-in hôm nay · ${stats.active ? stats.achieved + "/" + stats.active : "—"} đạt chu kỳ` : `${stats.total} thói quen trong năm ${year}` : "Theo dõi thói quen theo ngày, tuần, tháng"}</p>
      </div>
    </div>
    <button type="button" onClick={onOpen} className={SECONDARY}>{stats.total ? "Mở thói quen" : "Bắt đầu"}<ChevronRight size={16}/></button>
  </section>;
}

export function HabitEditor({habit,year,sheets,saving,error,onClose,onSave}:{habit:PlannerHabit;year:number;sheets:PlannerSheet[];saving:boolean;error:string|null;onClose:()=>void;onSave:(habit:PlannerHabit)=>void}) {
  const [draft,setDraft]=useState(habit);
  const [startValid,setStartValid]=useState(true);
  const [endValid,setEndValid]=useState(true);
  const hasHistory=habit.doneDates.length>0;
  const lastDone=habit.doneDates.reduce((last,d)=>d>last?d:last,"");
  const endMin=lastDone>draft.startDate?lastDone:draft.startDate;
  const invalid=!draft.title.trim() || !sheets.some(s=>s.id===draft.sheetId) || !startValid || !endValid || !isValidISODate(draft.startDate) ||
    (!!draft.endDate && (!isValidISODate(draft.endDate) || draft.endDate<endMin)) ||
    !Number.isInteger(draft.target) || draft.target<1 || draft.target>HABIT_TARGET_MAX[draft.frequency];
  function patch(value:Partial<PlannerHabit>){setDraft(old=>({...old,...value}));}
  function submit(e:FormEvent){e.preventDefault();if(!invalid&&!saving)onSave({...draft,title:draft.title.trim()});}
  return <AppModal open title={habit.title?"Chỉnh sửa thói quen":"Thêm thói quen"} icon={<ListChecks size={20}/>} onClose={onClose}>
    <form className="grid gap-4 p-4 sm:p-6" onSubmit={submit}>
      <SaveError message={error}/>
      <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Tên thói quen
        <input autoFocus className={FIELD} value={draft.title} maxLength={140} required placeholder="Ví dụ: Đọc sách" onChange={e=>patch({title:e.target.value})} disabled={saving}/>
      </label>
      <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Gắn với mục tiêu
        <select className={FIELD} value={draft.sheetId} onChange={e=>patch({sheetId:e.target.value})} disabled={saving}>{sheets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </label>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Tần suất
          <select className={FIELD} value={draft.frequency} onChange={e=>{const frequency=e.target.value as HabitFrequency;patch({frequency,target:HABIT_FREQUENCIES[frequency].defaultTarget});}} disabled={saving||hasHistory}>
            {Object.entries(HABIT_FREQUENCIES).map(([frequency,option])=><option key={frequency} value={frequency}>{option.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Mục tiêu mỗi {HABIT_FREQUENCIES[draft.frequency].unit}
          <input type="number" min={1} max={HABIT_TARGET_MAX[draft.frequency]} step={1} required className={FIELD} value={draft.target||""} onChange={e=>patch({target:Number(e.target.value)})} disabled={saving||hasHistory||draft.frequency==="daily"}/>
        </label>
      </div>
      <p className="text-xs text-slate-500">{hasHistory?"Đã có check-in nên tần suất, mục tiêu và ngày bắt đầu được giữ nguyên để bảo toàn lịch sử. Có thể đặt ngày kết thúc và tạo thói quen mới.":"Mỗi ngày ghi nhận tối đa 1 lần. Mục tiêu tuần tính T2–CN, tháng theo lịch dương."}</p>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1.5"><label htmlFor="habit-start" className="text-sm font-semibold text-slate-700">Ngày bắt đầu</label>
          <FormattedDateInput id="habit-start" value={draft.startDate} onChange={startDate=>patch({startDate})} onValidityChange={setStartValid} format={DEFAULT_DATE_DISPLAY_FORMAT} min={`${year}-01-01`} max={`${year}-12-31`} disabled={saving||hasHistory}/>
        </div>
        <div className="grid min-w-0 gap-1.5"><label htmlFor="habit-end" className="text-sm font-semibold text-slate-700">Ngày kết thúc (tùy chọn)</label>
          <FormattedDateInput id="habit-end" value={draft.endDate} onChange={endDate=>patch({endDate})} onValidityChange={setEndValid} format={DEFAULT_DATE_DISPLAY_FORMAT} min={endMin||`${year}-01-01`} max={`${year}-12-31`} disabled={saving}/>
          {!!draft.endDate&&draft.endDate<endMin&&<p role="alert" className="text-xs text-rose-600">Ngày kết thúc phải sau hoặc bằng ngày bắt đầu và lần check-in cuối.</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:flex sm:justify-end">
        <button type="button" className={SECONDARY} onClick={onClose} disabled={saving}>Hủy</button>
        <button type="submit" className={PRIMARY} disabled={saving||invalid}>{saving?"Đang lưu…":"Lưu thói quen"}</button>
      </div>
    </form>
  </AppModal>;
}

function HabitCard({habit,sheet,year,anchor,today,view,dates,saving,onToggle,onEdit,onDelete}:{habit:PlannerHabit;sheet?:PlannerSheet;year:number;anchor:string;today:string;view:HabitView;dates:string[];saving:boolean;onToggle:(habit:PlannerHabit,date:string)=>void;onEdit:()=>void;onDelete:()=>void}) {
  const progress=habitCycle(habit,year,anchor,today);
  const streak=useMemo(()=>habitStreak(habit,year,today),[habit,year,today]);
  const checked=new Set(habit.doneDates);
  const status=STATE[progress.state];
  const viewDone=dates.filter(date=>date<=today&&checked.has(date)).length;
  const canCheck=canCheckHabit(habit,year,anchor,today);
  const checkedToday=checked.has(anchor)&&anchor<=today;
  const periodLabel=habit.frequency==="daily"?shortDate(anchor):habit.frequency==="weekly"?`Tuần ${shortDate(habitViewRange(year,anchor,"week").start)}–${shortDate(habitViewRange(year,anchor,"week").end)}`:`Tháng ${Number(anchor.slice(5,7))}`;
  return <article className="grid min-w-0 content-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-habit-card={habit.id}>
    <div className="flex min-w-0 items-start gap-2">
      <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${sheet?COLORS[sheet.color]:"bg-slate-400"}`}/>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-sm font-bold text-slate-900 sm:text-base">{habit.title}</h3>
        <p className="mt-0.5 break-words text-xs text-slate-500">{sheet?.name} · {habit.target} lần/{HABIT_FREQUENCIES[habit.frequency].unit}</p>
      </div>
      <button type="button" className={ICON} aria-label={`Sửa thói quen ${habit.title}`} title="Sửa" onClick={onEdit} disabled={saving}><Pencil size={16}/></button>
      <button type="button" className={ICON+" hover:text-rose-700"} aria-label={`Xóa thói quen ${habit.title}`} title="Xóa" onClick={onDelete} disabled={saving}><Trash2 size={16}/></button>
    </div>
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-xs font-semibold text-slate-600">{periodLabel}</span>
        <strong className="text-sm tabular-nums text-slate-900" data-habit-cycle-progress>{progress.target?`${progress.done}/${progress.target}`:"—"}</strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`Tiến độ ${habit.title}`} aria-valuenow={progress.percent??0} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${progress.state==="achieved"?"bg-emerald-500":"bg-blue-500"}`} style={{width:`${progress.percent??0}%`}}/>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className={`rounded-lg px-2 py-1 text-xs font-semibold ${status.style}`}>{status.label}</span>
        {streak>0&&<span className="flex items-center gap-1 text-xs font-semibold text-amber-700"><Flame size={14}/>{streak} {HABIT_FREQUENCIES[habit.frequency].unit} liên tiếp</span>}
      </div>
      {progress.target>0&&progress.target<habit.target&&<p className="text-[11px] text-slate-500">Kỳ này chỉ có {progress.target} ngày theo dõi.</p>}
    </div>
    {view==="day"?<button type="button" data-habit-date={anchor} aria-pressed={checkedToday} aria-label={`${checkedToday?"Bỏ check-in":"Check-in"} ${habit.title} ngày ${displayDate(anchor)}`}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 ${checkedToday?"border-emerald-300! bg-emerald-50 text-emerald-700":"border-slate-200 bg-white text-slate-700 hover:bg-blue-50"}`}
      disabled={saving||!canCheck} onClick={()=>onToggle(habit,anchor)}>{checkedToday?<><CircleCheck size={19}/>Đã check-in</>:!canCheck?<>{anchor>today?"Chưa đến ngày":"Ngoài thời gian theo dõi"}</>:<><Check size={18}/>Check-in</>}</button>:
      <div className="grid gap-1.5">
        <p className="text-xs text-slate-500">{viewDone} check-in trong {view==="week"?"tuần":"tháng"} đang xem</p>
        <div className="grid min-w-0 grid-cols-7 gap-1" aria-label={`Lịch check-in ${habit.title}`}>
          {WEEKDAYS.map(d=><span key={d} className="text-center text-[11px] font-semibold text-slate-500">{d}</span>)}
          {Array.from({length:habitWeekday(dates[0])},(_,i)=><span key={"blank"+i} aria-hidden="true"/>)}
          {dates.map(date=>{
            const hit=checked.has(date)&&date<=today;
            const allowed=canCheckHabit(habit,year,date,today);
            return <button type="button" key={date} data-habit-date={date} aria-pressed={hit} aria-current={date===today?"date":undefined}
              aria-label={`${hit?"Bỏ check-in":"Check-in"} ${habit.title} ngày ${displayDate(date)}`} title={`${displayDate(date)}${hit?" · Đã check-in":!allowed?" · Không khả dụng":""}`}
              disabled={saving||!allowed} onClick={()=>onToggle(habit,date)}
              className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg border text-xs font-semibold tabular-nums focus-visible:ring-2 focus-visible:ring-blue-500 ${hit?"border-emerald-300! bg-emerald-100 text-emerald-800":allowed?"border-slate-200 bg-white text-slate-700 hover:bg-blue-50":"border-transparent bg-slate-50 text-slate-400"} ${date===today?"ring-1 ring-inset ring-blue-500":""}`}>
              <span>{Number(date.slice(8,10))}</span>{hit&&<Check size={12} aria-hidden="true"/>}
            </button>;
          })}
        </div>
      </div>}
    {!isHabitScheduled(habit,anchor)&&<p className="text-xs text-slate-500">Theo dõi từ {shortDate(habit.startDate)}{habit.endDate?` đến ${shortDate(habit.endDate)}`:""}</p>}
  </article>;
}

export default function AnnualHabitTracker({plan,year,today,saving,initialSheet,onCreate,onToggle,onEdit,onDelete}:{plan:AnnualPlan;year:number;today:string;saving:boolean;initialSheet:string;onCreate:(sheetId:string,anchor:string)=>void;onToggle:(habit:PlannerHabit,date:string)=>void;onEdit:(habit:PlannerHabit)=>void;onDelete:(habit:PlannerHabit)=>void}) {
  const [view,setView]=useState<HabitView>("day");
  const [pickedDate,setPickedDate]=useState<string|null>(null);
  const anchor=pickedDate??clampHabitDate(year,today);
  const [sheetId,setSheetId]=useState(initialSheet);
  const [limit,setLimit]=useState(8);
  const habits=plan.habits??[];
  const filtered=habits.filter(h=>!sheetId||h.sheetId===sheetId);
  const range=habitViewRange(year,anchor,view);
  const dates=range.dates;
  const cycles=filtered.map(h=>habitCycle(h,year,anchor,today));
  const measured=cycles.filter(c=>c.state==="open"||c.state==="achieved"||c.state==="missed");
  const achieved=measured.filter(c=>c.state==="achieved").length;
  const checkIns=filtered.reduce((n,h)=>n+h.doneDates.filter(d=>d>=range.start&&d<=range.end&&d<=today).length,0);
  const effectiveSheet=plan.sheets.find(s=>s.id===sheetId)?.id??plan.sheets[0]?.id??"";
  const periodLabel=view==="day"?displayDate(anchor):view==="week"?`${shortDate(range.start)} – ${shortDate(range.end)}`:`Tháng ${Number(anchor.slice(5,7))}/${year}`;
  return <section className="grid min-w-0 gap-3 sm:gap-4" data-annual-habit-tracker="true" data-habit-view={view}>
    <div className={PANEL+" grid gap-3"}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2"><ListChecks size={21} className="shrink-0 text-emerald-600"/><h2 className="text-base font-bold text-slate-900">Theo dõi thói quen</h2></div>
        <button type="button" className={PRIMARY} disabled={saving||!effectiveSheet||habits.length>=MAX_HABITS} onClick={()=>onCreate(effectiveSheet,anchor)}><Plus size={17}/>Thêm thói quen</button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-1" aria-label="Chế độ theo dõi">
          {VIEWS.map(v=><button key={v.key} type="button" aria-pressed={view===v.key} onClick={()=>{setView(v.key);setLimit(8);}} className={`min-h-10 rounded-lg px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${view===v.key?"bg-blue-600 text-white":"text-slate-600 hover:bg-white"}`}>{v.label}</button>)}
        </div>
        <select className={FIELD+" sm:w-auto"} aria-label="Lọc mục tiêu thói quen" value={sheetId} onChange={e=>{setSheetId(e.target.value);setLimit(8);}}>
          <option value="">Tất cả mục tiêu</option>{plan.sheets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <button type="button" className={SECONDARY+" w-11 shrink-0"} aria-label="Kỳ trước" disabled={range.start===`${year}-01-01`} onClick={()=>setPickedDate(navigateHabitDate(year,anchor,view,-1))}><ChevronLeft size={18}/></button>
        <input type="date" aria-label="Ngày theo dõi" className="min-h-11 min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2 text-base text-slate-900" min={`${year}-01-01`} max={`${year}-12-31`} value={anchor} onChange={e=>{if(isValidISODate(e.target.value)&&e.target.value.startsWith(year+"-"))setPickedDate(e.target.value);}}/>
        <button type="button" className={SECONDARY+" w-11 shrink-0"} aria-label="Kỳ sau" disabled={range.end===`${year}-12-31`} onClick={()=>setPickedDate(navigateHabitDate(year,anchor,view,1))}><ChevronRight size={18}/></button>
        {today.startsWith(year+"-")&&<button type="button" className={SECONDARY} onClick={()=>setPickedDate(null)}>Hôm nay</button>}
        <strong className="min-w-0 text-xs text-slate-500 sm:ml-2">{periodLabel}</strong>
      </div>
      <div className="grid min-w-0 grid-cols-3 gap-2">
        {[
          {label:"Check-in",value:checkIns,tone:"text-emerald-700"},
          {label:"Đạt chu kỳ",value:measured.length?`${achieved}/${measured.length}`:"—",tone:"text-blue-700"},
          {label:"Thói quen",value:filtered.length,tone:"text-violet-700"},
        ].map(s=><div key={s.label} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:p-3"><p className="break-words text-xs font-semibold text-slate-600">{s.label}</p><p className={`mt-0.5 text-xl font-bold tabular-nums sm:text-2xl ${s.tone}`}>{s.value}</p></div>)}
      </div>
      <p className="text-xs text-slate-500">Check-in theo ngày thực tế. Tiến độ mỗi thói quen tính theo tần suất của nó tại ngày đang chọn.</p>
      {anchor>today&&<p role="status" className="rounded-lg bg-blue-50 p-2 text-xs font-medium text-blue-700">Ngày đang xem ở tương lai. Bạn có thể lập thói quen, nhưng chỉ check-in từ ngày thực tế.</p>}
    </div>
    {!filtered.length?<div className={PANEL+" grid min-h-40 place-content-center gap-2 text-center"}>
      <ListChecks size={28} className="mx-auto text-slate-400"/><p className="text-sm font-semibold text-slate-700">{habits.length?"Mục tiêu này chưa có thói quen":"Chưa có thói quen"}</p>
      <button type="button" className={SECONDARY} disabled={saving||!effectiveSheet||habits.length>=MAX_HABITS} onClick={()=>onCreate(effectiveSheet,anchor)}><Plus size={16}/>Tạo thói quen</button>
    </div>:<div className="grid min-w-0 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
      {filtered.slice(0,limit).map(h=><HabitCard key={h.id} habit={h} sheet={plan.sheets.find(s=>s.id===h.sheetId)} year={year} anchor={anchor} today={today} view={view} dates={dates} saving={saving} onToggle={onToggle} onEdit={()=>onEdit(h)} onDelete={()=>onDelete(h)}/>)}
    </div>}
    {filtered.length>limit&&<button type="button" className={SECONDARY} onClick={()=>setLimit(n=>n+8)}>Xem thêm ({filtered.length-limit})</button>}
    {habits.length>=MAX_HABITS&&<p className="text-xs text-slate-500">Đã đạt giới hạn {MAX_HABITS} thói quen trong năm.</p>}
  </section>;
}
