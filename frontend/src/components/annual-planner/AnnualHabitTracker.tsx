"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Flame, ListChecks, LockKeyhole, Pencil, Plus, Trash2 } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { formatISODateForDisplay, DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import { HABIT_TARGET_MAX, MAX_HABITS, type AnnualPlan, type HabitFrequency, type PlannerHabit, type PlannerSheet } from "@/src/lib/annual-planner/annualPlanner";
import { canCheckHabit, clampHabitDate, HABIT_FREQUENCIES, habitCycle, habitOverview, habitStreak, habitViewRange, habitWeekday, isHabitScheduled, navigateHabitDate, type HabitCycle, type HabitView } from "@/src/lib/annual-planner/annualHabit";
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

const GROUP_TONE: Record<PlannerSheet["color"], { edge: string; header: string }> = {
  pink: { edge: "border-l-pink-500!", header: "bg-pink-50 text-pink-800" },
  emerald: { edge: "border-l-emerald-500!", header: "bg-emerald-50 text-emerald-800" },
  blue: { edge: "border-l-blue-500!", header: "bg-blue-50 text-blue-800" },
  violet: { edge: "border-l-violet-500!", header: "bg-violet-50 text-violet-800" },
  amber: { edge: "border-l-amber-500!", header: "bg-amber-50 text-amber-800" },
  cyan: { edge: "border-l-cyan-500!", header: "bg-cyan-50 text-cyan-800" },
  slate: { edge: "border-l-slate-500!", header: "bg-slate-100 text-slate-700" },
};

type HabitEntryProps = {
  habit: PlannerHabit; year: number; anchor: string; today: string; view: HabitView; dates: string[];
  saving: boolean; progress: HabitCycle; onToggle: (habit: PlannerHabit, date: string) => void;
  onEdit: () => void; onDelete: () => void; wideLast?: boolean;
};

function HabitActions({habit,saving,onEdit,onDelete}: Pick<HabitEntryProps,"habit"|"saving"|"onEdit"|"onDelete">) {
  return <>
    <button type="button" className={ICON} aria-label={`Sửa thói quen ${habit.title}`} title="Sửa" onClick={onEdit} disabled={saving}><Pencil size={15}/></button>
    <button type="button" className={ICON+" hover:text-rose-700"} aria-label={`Xóa thói quen ${habit.title}`} title="Xóa" onClick={onDelete} disabled={saving}><Trash2 size={15}/></button>
  </>;
}

function HabitCycleDetails({habit,progress,year,anchor,today,compact}: Pick<HabitEntryProps,"habit"|"progress"|"year"|"anchor"|"today"> & {compact: boolean}) {
  const streak = useMemo(()=>habitStreak(habit,year,today),[habit,year,today]);
  const status=STATE[progress.state];
  const periodLabel=habit.frequency==="daily"?shortDate(anchor):habit.frequency==="weekly"?`Tuần ${shortDate(habitViewRange(year,anchor,"week").start)}–${shortDate(habitViewRange(year,anchor,"week").end)}`:`Tháng ${Number(anchor.slice(5,7))}`;
  // The global future-date notice is sufficient for upcoming rows in day view.
  const showStatus = !compact || (progress.state !== "open" && !(anchor > today && progress.state === "upcoming"));
  return <div className="grid min-w-0 gap-1" data-habit-cycle-details>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5">
      <span className="min-w-0 break-words text-[11px] font-medium text-slate-600">{periodLabel}</span>
      <strong className={`shrink-0 text-sm font-bold tabular-nums ${progress.state === "achieved" ? "text-emerald-700" : progress.state === "missed" ? "text-amber-700" : "text-slate-800"}`} data-habit-cycle-progress>{progress.target?`${progress.done}/${progress.target}`:"—"}</strong>
    </div>
    {progress.percent !== null && <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`Tiến độ ${habit.title}`} aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${progress.state==="achieved"?"bg-emerald-500":"bg-blue-500"}`} style={{width:`${progress.percent}%`}}/>
    </div>}
    {(showStatus||streak>0)&&<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      {showStatus&&<span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${status.style}`}>{status.label}</span>}
      {streak>0&&<span className="flex items-center gap-1 text-xs font-semibold text-amber-700"><Flame size={13} className="shrink-0" aria-hidden="true"/>{streak} {HABIT_FREQUENCIES[habit.frequency].unit} liên tiếp</span>}
    </div>}
    {progress.target>0&&progress.target<habit.target&&<p className="text-[11px] leading-tight text-slate-500" title={`Mục tiêu ${habit.target} lần, kỳ này có ${progress.target} ngày theo dõi.`}>Kỳ này: {progress.target} ngày</p>}
    {!isHabitScheduled(habit,anchor)&&<p className="text-xs text-slate-500">Theo dõi từ {shortDate(habit.startDate)}{habit.endDate?` đến ${shortDate(habit.endDate)}`:""}</p>}
  </div>;
}

/** A compact single-date check-in row, or a full period calendar without hiding any dates. */
export function HabitEntry({habit,year,anchor,today,view,dates,saving,progress,onToggle,onEdit,onDelete,wideLast=false}:HabitEntryProps) {
  const checked=new Set(habit.doneDates);
  const canCheck=canCheckHabit(habit,year,anchor,today);
  const checkedToday=checked.has(anchor)&&anchor<=today;
  const cadence=`${habit.target} lần/${HABIT_FREQUENCIES[habit.frequency].unit}`;
  if(view==="day") {
    const checkLabel=checkedToday?"Đã check-in":!canCheck?anchor>today?"Chưa đến ngày":"Ngoài thời gian theo dõi":"Check-in";
    return <article className={`@container min-w-0 rounded-xl border ${checkedToday ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200 bg-white"} ${wideLast ? "@min-[1080px]:col-span-2" : ""}`} data-habit-card={habit.id} data-habit-row="day" data-habit-wide-last={wideLast||undefined}>
      <div className="grid min-w-0 grid-cols-[44px_minmax(0,1fr)_88px] items-center gap-x-1 gap-y-0.5 px-1 py-1 @min-[520px]:grid-cols-[44px_minmax(0,1fr)_minmax(112px,148px)_88px] @min-[520px]:gap-x-2 @min-[520px]:px-2" data-habit-row-layout>
        <button type="button" data-habit-date={anchor} aria-pressed={checkedToday} aria-label={`${checkedToday?"Bỏ check-in":"Check-in"} ${habit.title} ngày ${displayDate(anchor)}`} title={checkLabel}
          className={`col-[1/2] row-start-1 inline-flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:ring-2 focus-visible:ring-blue-500 ${canCheck ? "hover:bg-emerald-50" : "cursor-not-allowed"} ${saving ? "opacity-50" : ""}`} disabled={saving||!canCheck} onClick={()=>onToggle(habit,anchor)}>
          <span className={`flex size-6 items-center justify-center rounded-lg border-2 ${checkedToday?"border-emerald-500 bg-emerald-500 text-white":canCheck?"border-slate-300 bg-white":"border-slate-200 bg-slate-100 text-slate-500"}`}>
            {checkedToday?<Check size={16} aria-hidden="true"/>:!canCheck?<LockKeyhole size={13} aria-hidden="true"/>:null}
          </span><span className="sr-only">{checkLabel}</span>
        </button>
        <div className="col-[2/4] row-start-1 min-w-0 self-center @min-[520px]:col-[2/3]" data-habit-identity>
          <h4 className="break-words text-sm font-semibold text-slate-900">{habit.title}</h4>
          <p className="mt-0.5 text-xs font-medium text-slate-500">{cadence}</p>
        </div>
        <div className="col-[2/3] row-start-2 min-w-0 pb-1 @min-[520px]:col-[3/4] @min-[520px]:row-start-1 @min-[520px]:pb-0" data-habit-progress-column><HabitCycleDetails habit={habit} progress={progress} year={year} anchor={anchor} today={today} compact/></div>
        <div className="col-[3/4] row-start-2 flex justify-end @min-[520px]:col-[4/5] @min-[520px]:row-start-1" data-habit-actions><HabitActions habit={habit} saving={saving} onEdit={onEdit} onDelete={onDelete}/></div>
      </div>
    </article>;
  }
  const viewDone=dates.filter(date=>date<=today&&checked.has(date)).length;
  return <article className="grid min-w-0 content-start gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:p-3" data-habit-card={habit.id} data-habit-row="calendar">
    <div className="flex min-w-0 items-start gap-1">
      <div className="min-w-0 flex-1 self-center"><h4 className="break-words text-sm font-semibold text-slate-900">{habit.title}</h4><p className="mt-0.5 text-xs text-slate-500">{cadence}</p></div>
      <HabitActions habit={habit} saving={saving} onEdit={onEdit} onDelete={onDelete}/>
    </div>
    <HabitCycleDetails habit={habit} progress={progress} year={year} anchor={anchor} today={today} compact={false}/>
    <div className="grid min-w-0 gap-1">
      <p className="text-xs text-slate-500">{viewDone} check-in trong {view==="week"?"tuần":"tháng"} đang xem</p>
      <div className="grid min-w-0 grid-cols-7 gap-0.5 sm:gap-1" aria-label={`Lịch check-in ${habit.title}`}>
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
    </div>
  </article>;
}

export default function AnnualHabitTracker({plan,year,today,saving,initialSheet,onCreate,onToggle,onEdit,onDelete}:{plan:AnnualPlan;year:number;today:string;saving:boolean;initialSheet:string;onCreate:(sheetId:string,anchor:string,frequency?:HabitFrequency)=>void;onToggle:(habit:PlannerHabit,date:string)=>void;onEdit:(habit:PlannerHabit)=>void;onDelete:(habit:PlannerHabit)=>void}) {
  const [view,setView]=useState<HabitView>("day");
  const [pickedDate,setPickedDate]=useState<string|null>(null);
  const anchor=pickedDate??clampHabitDate(year,today);
  const [sheetId,setSheetId]=useState(initialSheet);
  const [frequency,setFrequency]=useState<""|HabitFrequency>("");
  const [collapsed,setCollapsed]=useState<string[]>([]);
  const habits=plan.habits??[];
  const filtered=habits.filter(h=>(!sheetId||h.sheetId===sheetId)&&(!frequency||h.frequency===frequency));
  const range=habitViewRange(year,anchor,view);
  const dates=range.dates;
  const entries=filtered.map(h=>({habit:h,progress:habitCycle(h,year,anchor,today)}));
  const measured=entries.filter(({progress:c})=>c.state==="open"||c.state==="achieved"||c.state==="missed");
  const achieved=measured.filter(({progress:c})=>c.state==="achieved").length;
  const checkIns=filtered.reduce((n,h)=>n+h.doneDates.filter(d=>d>=range.start&&d<=range.end&&d<=today).length,0);
  const groups=plan.sheets.map(sheet=>({sheet,entries:entries.filter(e=>e.habit.sheetId===sheet.id)})).filter(g=>g.entries.length>0);
  const effectiveSheet=plan.sheets.find(s=>s.id===sheetId)?.id??plan.sheets[0]?.id??"";
  const periodLabel=view==="week"?`${shortDate(range.start)} – ${shortDate(range.end)}`:view==="month"?`Tháng ${Number(anchor.slice(5,7))}/${year}`:"";
  const cannotCreate=saving||!effectiveSheet||habits.length>=MAX_HABITS;
  return <section className="grid min-w-0 gap-2.5 sm:gap-3" data-annual-habit-tracker="true" data-habit-view={view}>
    <div className="grid min-w-0 gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4" data-habit-toolbar>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="flex min-w-0 items-center gap-2"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><ListChecks size={19}/></span><h2 className="break-words text-sm font-bold text-slate-900 sm:text-base">Theo dõi thói quen</h2></div>
        <button type="button" className={PRIMARY+" lg:col-start-3 lg:row-start-1"} aria-label="Thêm thói quen" disabled={cannotCreate} onClick={()=>onCreate(effectiveSheet,anchor,frequency||undefined)}><Plus size={17}/><span>Thêm<span className="hidden sm:inline"> thói quen</span></span></button>
        <div className="col-span-2 grid min-w-0 grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 lg:col-start-2 lg:row-start-1 lg:col-span-1 lg:w-full lg:max-w-sm lg:justify-self-start" data-habit-kpis>
          {[
            {label:"Check-in",value:checkIns,tone:"text-emerald-700"},
            {label:"Đạt chu kỳ",value:measured.length?`${achieved}/${measured.length}`:"—",tone:"text-blue-700"},
            {label:"Thói quen",value:filtered.length,tone:"text-violet-700"},
          ].map((s,i)=><div key={s.label} className={`min-w-0 px-2 py-1.5 sm:px-3 ${i?"border-l border-slate-200":""}`}><p className="break-words text-[11px] font-semibold text-slate-600">{s.label}</p><p className={`text-lg font-bold leading-tight tabular-nums ${s.tone}`}>{s.value}</p></div>)}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
        <div className="grid min-w-0 flex-1 grid-cols-3 rounded-xl border border-slate-200 bg-slate-50 p-0.5 sm:flex-none" aria-label="Chế độ theo dõi">
          {VIEWS.map(v=><button key={v.key} type="button" aria-pressed={view===v.key} onClick={()=>{setView(v.key);setCollapsed([]);}} className={`min-h-11 rounded-lg px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${view===v.key?"bg-blue-600 text-white":"text-slate-600 hover:bg-white"}`}>{v.label}</button>)}
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
          <div className="grid min-w-[216px] max-w-full flex-1 grid-cols-[44px_minmax(0,1fr)_44px] gap-1 sm:flex-none sm:grid-cols-[44px_150px_44px]">
            <button type="button" className={SECONDARY+" w-11 shrink-0"} aria-label="Kỳ trước" disabled={range.start===`${year}-01-01`} onClick={()=>setPickedDate(navigateHabitDate(year,anchor,view,-1))}><ChevronLeft size={18}/></button>
            <input type="date" aria-label="Ngày theo dõi" className="min-h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2 text-base text-slate-900" min={`${year}-01-01`} max={`${year}-12-31`} value={anchor} onChange={e=>{if(isValidISODate(e.target.value)&&e.target.value.startsWith(year+"-"))setPickedDate(e.target.value);}}/>
            <button type="button" className={SECONDARY+" w-11 shrink-0"} aria-label="Kỳ sau" disabled={range.end===`${year}-12-31`} onClick={()=>setPickedDate(navigateHabitDate(year,anchor,view,1))}><ChevronRight size={18}/></button>
          </div>
          {today.startsWith(year+"-")&&<button type="button" className={SECONDARY} onClick={()=>setPickedDate(null)}>Hôm nay</button>}
          {periodLabel&&<strong className="min-w-0 text-xs text-slate-500">{periodLabel}</strong>}
        </div>
        <div className="grid w-full min-w-0 grid-cols-2 gap-1.5 lg:ml-auto lg:w-auto lg:flex">
          <select className={FIELD+" lg:max-w-48 lg:w-auto sm:text-sm"} aria-label="Lọc mục tiêu thói quen" value={sheetId} onChange={e=>{setSheetId(e.target.value);setCollapsed([]);}}>
            <option value="">Tất cả mục tiêu</option>{plan.sheets.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className={FIELD+" lg:w-auto sm:text-sm"} aria-label="Lọc tần suất thói quen" value={frequency} onChange={e=>{setFrequency(e.target.value as ""|HabitFrequency);setCollapsed([]);}}>
            <option value="">Mọi tần suất</option>{Object.entries(HABIT_FREQUENCIES).map(([value,item])=><option key={value} value={value}>{item.label}</option>)}
          </select>
        </div>
      </div>
      {anchor>today ? <p role="status" className="flex items-center gap-1.5 rounded-lg bg-blue-50 px-2 py-1.5 text-xs font-medium text-blue-700"><LockKeyhole size={14} className="shrink-0" aria-hidden="true"/>Ngày đang xem ở tương lai. Có thể lập thói quen, chỉ check-in khi đến ngày.</p>:
        <p className="text-xs text-slate-500">Tiến độ tính theo tần suất từng thói quen tại ngày đang chọn.</p>}
    </div>
    {!filtered.length?<div className={PANEL+" grid min-h-36 place-content-center gap-2 text-center"}>
      <ListChecks size={26} className="mx-auto text-slate-400"/><p className="text-sm font-semibold text-slate-700">{frequency?"Không có thói quen phù hợp":habits.length?"Mục tiêu này chưa có thói quen":"Chưa có thói quen"}</p>
      {frequency?<button type="button" className={SECONDARY} onClick={()=>setFrequency("")}>Xóa lọc tần suất</button>:
        <button type="button" className={SECONDARY} disabled={cannotCreate} onClick={()=>onCreate(effectiveSheet,anchor,frequency||undefined)}><Plus size={16}/>Tạo thói quen</button>}
    </div>:<div className="grid min-w-0 grid-cols-1 gap-3" data-habit-groups data-habit-layout="full-width">
      {groups.map(({sheet,entries:group})=>{
        const groupCollapsed=collapsed.includes(sheet.id);
        const eligible=view==="day"?group.filter(({habit})=>canCheckHabit(habit,year,anchor,today)):[];
        const groupHits=eligible.filter(({habit})=>habit.doneDates.includes(anchor)).length;
        const tone=GROUP_TONE[sheet.color];
        return <section key={sheet.id} className={`@container min-w-0 rounded-2xl border border-l-4 border-slate-200 bg-white ${tone.edge}`} data-habit-group={sheet.id}>
          <h3><button type="button" aria-expanded={!groupCollapsed} aria-controls={`habit-group-${sheet.id}`} aria-label={`${groupCollapsed?"Mở":"Thu gọn"} nhóm ${sheet.name}`} onClick={()=>setCollapsed(old=>old.includes(sheet.id)?old.filter(id=>id!==sheet.id):[...old,sheet.id])} className={`flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-tr-xl px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${tone.header} ${groupCollapsed ? "rounded-br-xl" : ""}`}>
            <span className="flex min-w-0 flex-1 basis-36 items-center gap-2"><span className={`size-2.5 shrink-0 rounded-full ${COLORS[sheet.color]}`} aria-hidden="true"/><span className="min-w-0 break-words text-sm font-bold">{sheet.name}</span><span className="shrink-0 rounded-md bg-white/80 px-1.5 py-0.5 text-xs font-semibold tabular-nums">{group.length} thói quen</span></span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-semibold">{eligible.length>0&&<span className="tabular-nums text-emerald-700">{groupHits}/{eligible.length} check-in</span>}{groupCollapsed?<ChevronRight size={16} aria-hidden="true"/>:<ChevronDown size={16} aria-hidden="true"/>}</span>
          </button></h3>
          <div id={`habit-group-${sheet.id}`} hidden={groupCollapsed} data-habit-group-layout={view==="day"?"checklist":"calendar"} className={groupCollapsed?"hidden":view==="day"?"grid min-w-0 grid-cols-1 gap-2 p-2 @min-[1080px]:grid-cols-2":"grid min-w-0 grid-cols-1 gap-2 p-2 @min-[620px]:grid-cols-2 @min-[1050px]:grid-cols-3"}>
            {!groupCollapsed&&group.map(({habit,progress},index)=><HabitEntry key={habit.id} habit={habit} progress={progress} wideLast={view==="day"&&group.length%2===1&&index===group.length-1} year={year} anchor={anchor} today={today} view={view} dates={dates} saving={saving} onToggle={onToggle} onEdit={()=>onEdit(habit)} onDelete={()=>onDelete(habit)}/>)}
          </div>
        </section>;
      })}
    </div>}
    {habits.length>=MAX_HABITS&&<p className="text-xs text-slate-500">Đã đạt giới hạn {MAX_HABITS} thói quen trong năm.</p>}
  </section>;
}
