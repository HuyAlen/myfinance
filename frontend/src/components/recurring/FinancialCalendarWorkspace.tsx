"use client";

import { CategoryIcon } from "@/src/components/categories/CategoryIcon";
import { Fragment,useCallback,useEffect,useMemo,useRef,useState } from "react";
import Link from "next/link";
import { AlertTriangle,ArrowDownRight,ArrowUpRight,CalendarDays,CheckCircle2,ChevronLeft,ChevronRight,Landmark,PiggyBank,RefreshCw,Repeat2,Target,Wallet } from "lucide-react";
import { CartesianGrid,Line,LineChart,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis } from "recharts";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import CalendarDayPopover from "./CalendarDayPopover";
import { useAccountDateFormat } from "@/src/lib/date/dateFormatPreference";
import { formatISODateForDisplay } from "@/src/lib/date/dateDisplay";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { PlannerValue } from "@/src/components/goals/PlannerValue";
import { buildCalendarCashForecast,buildCalendarGrid,buildFinancialCalendar,buildScenarioCalendar,expandDailyCashPath,shiftCalendarMonth,type CalendarData,type CalendarEvent,type ScenarioCalendarEvent } from "@/src/lib/recurring/financialCalendar";
import { loadFinancialCalendar,type CalendarScope } from "@/src/lib/recurring/financialCalendarStorage";
import { calendarPreviewAmount,calendarDayPreview,calendarWeeks,filterCalendarEvents,type CalendarFilter } from "@/src/lib/recurring/financialCalendarPresentation";
import { loadSavedPlans,type SavedPlan } from "@/src/lib/goals/lifePlannerStorage";

const panel="min-w-0 rounded-3xl border border-slate-200/80 bg-white p-3 shadow-sm sm:rounded-4xl sm:p-5";
const heading="min-w-0 text-base font-black text-[#294A66] sm:text-lg";
const label="text-[10px] font-black uppercase tracking-[0.08em] text-[#71879A]";
const button="inline-flex min-h-11 min-w-0 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#DCE8F1] bg-white px-2.5 text-xs font-black text-[#294A66] hover:bg-[#EAF3FC] disabled:opacity-50 sm:px-4";
const primary="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-linear-to-r from-[#2F80ED] to-[#17A9D4] px-3 text-xs font-black text-white shadow-[0_8px_20px_rgba(47,128,237,0.18)] hover:opacity-90";
const statusLabels={recorded:"Đã ghi nhận","due-today":"Đến hạn hôm nay",planned:"Dự kiến","past-unconfirmed":"Chưa xác nhận kỳ cũ",reference:"Mốc tham chiếu",hypothetical:"Giả định P11"} as const;
const kindLabels={income:"Thu",expense:"Chi",debt:"Nợ đến hạn",saving:"Đáo hạn tiết kiệm",goal:"Mục tiêu",scenario:"Sự kiện"} as const;
const kindStyles={income:"text-emerald-600",expense:"text-rose-500",debt:"text-amber-700",saving:"text-blue-600",goal:"text-indigo-600",scenario:"text-indigo-600"} as const;
const dots={income:"bg-emerald-500",expense:"bg-rose-500",debt:"bg-amber-500",saving:"bg-blue-500",goal:"bg-indigo-500",scenario:"bg-indigo-500"} as const;
const eventColors={income:"border-emerald-200 bg-emerald-50 text-emerald-700",expense:"border-rose-200 bg-rose-50 text-rose-700",debt:"border-amber-200 bg-amber-50 text-amber-800",saving:"border-blue-200 bg-blue-50 text-blue-700",goal:"border-indigo-200 bg-indigo-50 text-indigo-700",scenario:"border-indigo-200 bg-indigo-50 text-indigo-700"} as const;

/** A day is the only interactive surface. Chips remain real text, with the
 * full title and value available in the expanded day (no nested buttons). */
function CalendarEventChip({event}:{event:CalendarEvent}){
  const completed=event.source==="recurring"&&event.status==="recorded";
  const actual=event.source==="transaction";
  return <span data-p12-calendar-chip={event.source} data-p12-calendar-status={event.status}
    title={event.title+" · "+statusLabels[event.status]+" · "+formatVND(event.amount)}
    className={"block min-w-0 max-w-full rounded-[4px] border px-[2px] py-0.5 text-left leading-tight sm:rounded-md sm:px-1.5 sm:py-1 "+eventColors[event.kind]+" "+(completed?"border-dashed opacity-80":actual?"border-solid":"border-solid")}>
    <span className="block truncate text-[9px] font-bold sm:text-[10px] lg:text-xs">{completed?"✓ ":actual?"TT ":""}{event.title}</span>
    <span className="block truncate whitespace-nowrap text-[9px] font-black tabular-nums sm:text-[10px] lg:text-[11px]">{calendarPreviewAmount(event)}</span>
  </span>;
}
function errorText(error:unknown){return error instanceof Error?error.message:"Không thể tải dữ liệu lịch tài chính.";}
function Metric({label:caption,value,note,tone="blue"}:{label:string;value:string;note?:string;tone?:"blue"|"green"|"rose"}){
  return <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#DCE8F1] bg-[#FCFEFF] p-2.5 sm:p-3.5">
    <p className={label}>{caption}</p>
    <PlannerValue value={value} className={"mt-1.5 font-black "+(tone==="green"?"text-emerald-600":tone==="rose"?"text-rose-500":"text-[#2F80ED]")}/>
    {note&&<p className="mt-1 text-[10px] font-medium leading-tight text-[#71879A] sm:text-[11px]">{note}</p>}
  </div>;
}
function EventRow({event,onManage}:{event:CalendarEvent|ScenarioCalendarEvent;onManage:(id:string)=>void}){
  const Icon=event.kind==="income"?ArrowUpRight:event.kind==="expense"?ArrowDownRight:event.kind==="debt"?Landmark:event.kind==="saving"?PiggyBank:Target;
  const sign=event.source==="transaction"||event.source==="recurring"?event.kind==="income"?"+":"−":"";
  return <article className="min-w-0 rounded-2xl border border-[#DCE8F1] bg-[#FCFEFF] p-2.5 sm:p-3" data-p12-event-source={event.source}>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] items-start gap-2">
      <div className="flex min-w-0 items-start gap-2"><span className={"flex size-8 shrink-0 items-center justify-center rounded-xl bg-[#F1F7FC] "+kindStyles[event.kind]}>{event.category ? <CategoryIcon category={event.category} /> : <Icon size={15}/>}</span><div className="min-w-0"><p className="break-words text-xs font-black text-[#294A66] sm:text-sm">{event.title}</p><p className="mt-0.5 text-[10px] font-medium text-[#71879A]">{kindLabels[event.kind]} · {event.source==="recurring"?"Định kỳ":event.source==="transaction"?"Thực tế":event.source==="scenario"?"Kịch bản":"Mốc tài sản"}</p></div></div>
      <div className="min-w-0 text-right"><PlannerValue value={sign+formatVND(event.amount)} compact className={"font-black "+kindStyles[event.kind]}/><p className="mt-1 text-[10px] font-bold text-[#71879A]">{event.source==="recurring"?"Dự tính":event.source==="milestone"?"Tham chiếu":event.source==="scenario"?"Giả định":"Đã ghi nhận"}</p></div>
    </div>
    <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
      <span className={"rounded-full px-2 py-1 text-[10px] font-black "+(event.status==="recorded"?"bg-emerald-50 text-emerald-700":event.status==="due-today"||event.status==="past-unconfirmed"?"bg-amber-50 text-amber-800":event.status==="hypothetical"?"bg-indigo-50 text-indigo-700":"bg-blue-50 text-blue-700")}>{statusLabels[event.status]}</span>
      {event.href&&<Link href={event.href} className="inline-flex min-h-9 items-center rounded-xl px-2 text-xs font-black text-[#2F80ED] hover:bg-blue-50">Xem chi tiết</Link>}
      {event.source==="recurring"&&event.scheduleId&&event.status!=="recorded"&&<button type="button" className="inline-flex min-h-9 items-center rounded-xl px-2 text-xs font-black text-[#2F80ED] hover:bg-blue-50" onClick={()=>onManage(event.scheduleId!)}>Mở định kỳ</button>}
    </div>
    {event.actualAmount!==undefined&&<div className="mt-1 grid grid-cols-2 items-baseline gap-2"><span className="text-[11px] text-[#71879A]">Đã ghi nhận</span><PlannerValue value={formatVND(event.actualAmount)} compact className="text-right font-black text-emerald-700"/></div>}
    {event.detail&&<p className="mt-1 text-[11px] leading-snug text-[#71879A]">{event.detail}</p>}
  </article>;
}
export default function FinancialCalendarWorkspace({mode,onManage}:{mode:"calendar"|"cash";onManage:(id:string)=>void}){
  const {user}=useAuth();
  const {financeOwnerUserId,activeWorkspace,loading,error}=useHousehold();
  if(loading)return <p className={panel} role="status">Đang xác định không gian tài chính…</p>;
  if(error||!user?.id||!financeOwnerUserId)return <p className={panel} role="alert">Không xác định được không gian tài chính.</p>;
  return <ScopedCalendar key={JSON.stringify([user.id,financeOwnerUserId,activeWorkspace?.householdId])}
    userId={user.id} ownerId={financeOwnerUserId} mode={mode} onManage={onManage}/>;
}
function ScopedCalendar({userId,ownerId,mode,onManage}:CalendarScope&{mode:"calendar"|"cash";onManage:(id:string)=>void}){
  const {selectedMonth,setSelectedMonth,filterMode}=useDateFilter();
  const dateFormat=useAccountDateFormat();
  const today=formatLocalISODate();
  const [selection,setSelection]=useState<{date:string;anchor:HTMLButtonElement}|null>(null);
  const dismissDay=useCallback(()=>setSelection(null),[]);
  const [filter,setFilter]=useState<CalendarFilter>("plan");
  const [horizon,setHorizon]=useState<7|30|90>(90);
  const [data,setData]=useState<CalendarData|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [plans,setPlans]=useState<SavedPlan[]>([]);
  const [planId,setPlanId]=useState("");
  const [plansOpen,setPlansOpen]=useState(false);
  const [plansLoading,setPlansLoading]=useState(false);
  const [plansError,setPlansError]=useState("");
  const generation=useRef(0);
  const planGeneration=useRef(0);
  const active=useRef(false);
  const reload=useCallback(async()=>{
    const g=++generation.current;setLoading(true);setError("");
    try{
      const next=await loadFinancialCalendar({userId,ownerId});
      if(active.current&&generation.current===g)setData(next);
    }catch(e){
      if(active.current&&generation.current===g){setData(null);setError(errorText(e));}
    }finally{if(active.current&&generation.current===g)setLoading(false);}
  },[userId,ownerId]);
  useEffect(()=>{
    active.current=true;
    const timer=window.setTimeout(()=>void reload(),0);
    return()=>{active.current=false;generation.current++;planGeneration.current++;window.clearTimeout(timer);};
  },[reload]);
  useRealtimeTable(["categories","transactions","wallets","debts","savings","goals"],reload);
  async function openPlans(){
    const g=++planGeneration.current;setPlansOpen(true);setPlansLoading(true);setPlansError("");
    try{
      const rows=await loadSavedPlans({userId,ownerId});
      if(active.current&&g===planGeneration.current){setPlans(rows);setPlanId(previous=>rows.some(r=>r.id===previous)?previous:"");}
    }catch(e){if(active.current&&g===planGeneration.current){setPlans([]);setPlanId("");setPlansError(errorText(e));}}
    finally{if(active.current&&g===planGeneration.current)setPlansLoading(false);}
  }
  const calendar=useMemo(()=>mode==="calendar"&&data?buildFinancialCalendar(data,selectedMonth,today):null,[data,selectedMonth,today,mode]);
  const cash=useMemo(()=>mode==="cash"&&data?buildCalendarCashForecast(data,today,horizon):null,[data,today,horizon,mode]);
  const visible=useMemo(()=>filterCalendarEvents(calendar?.events??[],filter),[calendar,filter]);
  const grid=useMemo(()=>calendar?buildCalendarGrid(calendar.view.monthKey,today,visible):[],[calendar,today,visible]);
  const weeks=useMemo(()=>calendarWeeks(grid),[grid]);
  const day=calendar&&selection?.date.slice(0,7)===calendar.view.monthKey?selection.date:null;
  const selectedCell=day?grid.find(cell=>cell.date===day&&cell.inMonth):undefined;
  useSuppressGlobalFabsWhileOpen(Boolean(selectedCell));
  const cashPath=useMemo(()=>cash?expandDailyCashPath(cash.forecast):[],[cash]);
  const scenario=useMemo(()=>{
    const plan=plans.find(p=>p.id===planId);
    return plan&&data&&calendar?buildScenarioCalendar(plan.assumptions,data.goals,today.slice(0,7),calendar.view.monthKey):[];
  },[plans,planId,data,calendar,today]);
  if(!data)return <section className={panel}>{loading?<p role="status" className="text-sm text-[#71879A]">Đang tải lịch tài chính…</p>:<><p role="alert" className="text-sm text-rose-700">{error||"Không có dữ liệu."}</p><button className={button+" mt-3"} onClick={()=>void reload()}>Thử lại</button></>}</section>;
  const fmt=(date:string)=>formatISODateForDisplay(date,dateFormat);
  function move(offset:number){
    setSelectedMonth(shiftCalendarMonth(calendar?.view.monthKey??selectedMonth,offset));
    dismissDay();
  }
  return <div className="min-w-0 space-y-3 md:space-y-5" data-p12-workspace={mode}>
    <section className="relative min-w-0 overflow-hidden rounded-3xl border border-[#C9DCEB] bg-white p-3.5 shadow-[0_14px_34px_rgba(45,76,102,0.10)] sm:rounded-4xl sm:p-6">
      <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-blue-100/70 blur-3xl"/>
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="min-w-0"><span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-2.5 py-1 text-[10px] font-black text-blue-700"><Repeat2 size={13}/> DÒNG TIỀN ĐỊNH KỲ</span><h1 className="mt-2 whitespace-nowrap text-[clamp(1.15rem,5vw,1.5rem)] font-black tracking-tight text-[#294A66] sm:text-3xl">{mode==="calendar"?"Lịch tài chính":"Dự báo dòng tiền"}</h1></div>
        <button type="button" aria-label="Làm mới dữ liệu" title="Làm mới dữ liệu" disabled={loading} onClick={()=>void reload()} className={button+" min-w-11"}><RefreshCw size={16}/><span className="hidden sm:inline">Làm mới</span></button>
      </div>
      {loading&&<p role="status" className="relative mt-2 text-xs text-amber-700">Đang cập nhật; dữ liệu hiện tại chỉ tham khảo.</p>}
      {calendar&&<div className={"relative mt-3 grid grid-cols-2 gap-2 "+(filter==="all"?"lg:grid-cols-4":"")} data-p12-calendar-summary>
        {filter!=="actual"&&<>
          <Metric label="Thu chờ ghi nhận" value={formatVND(calendar.pendingIncome)} tone="green" note="Định kỳ cả tháng"/>
          <Metric label="Chi chờ ghi nhận" value={formatVND(calendar.pendingExpense)} tone="rose" note="Định kỳ cả tháng"/>
        </>}
        {(filter==="actual"||filter==="all")&&<>
          <Metric label="Thu thực tế" value={formatVND(calendar.actualIncome)} tone="green" note="Giao dịch cả tháng"/>
          <Metric label="Chi thực tế" value={formatVND(calendar.actualExpense)} tone="rose" note="Giao dịch cả tháng"/>
        </>}
      </div>}
      {cash&&<div className="relative mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Metric label="Tiền trong ví" value={formatVND(cash.forecast.startingBalance)}/>
        <Metric label="Dự kiến thu" value={formatVND(cash.forecast.scheduledIncome)} tone="green"/>
        <Metric label="Dự kiến chi" value={formatVND(cash.forecast.scheduledExpense)} tone="rose"/>
        <Metric label="Số dư cuối kỳ" value={formatVND(cashPath.at(-1)?.balance??cash.forecast.startingBalance)} tone={(cashPath.at(-1)?.balance??0)<0?"rose":"blue"}/>
      </div>}
      {((calendar?.excludedCount??cash?.excludedCount??0)>0)&&<p role="status" className="relative mt-2 rounded-xl bg-amber-50 p-2 text-[11px] font-bold text-amber-800">{calendar?.excludedCount??cash?.excludedCount} lịch chưa hợp lệ, không đưa vào dự báo. <button className="underline" onClick={()=>onManage("")}>Kiểm tra định kỳ</button></p>}
    </section>
    {calendar&&<section className={panel} data-p12-calendar-first>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <button type="button" className={button+" min-w-11"} aria-label="Tháng trước" onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
          <h2 className="text-center text-base font-black text-[#294A66]">Tháng {calendar.view.monthLabel}</h2>
          <button type="button" className={button+" min-w-11"} aria-label="Tháng sau" onClick={()=>move(1)}><ChevronRight size={18}/></button>
        </div>
        {filterMode!=="month"&&<p className="mt-2 text-[11px] text-amber-700">Hiển thị tháng đầu của khoảng lọc hiện tại.</p>}
        <div className="no-scrollbar mt-3 flex min-w-0 gap-1.5 overflow-x-auto pb-1" aria-label="Bộ lọc lịch tài chính">
          {([["plan","Kế hoạch"],["pending","Chưa ghi nhận"],["milestone","Nợ & tiết kiệm"],["actual","Thực tế"],["all","Tất cả"]] as const).map(([id,caption])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>{dismissDay();setFilter(id);}} className={"min-h-10 shrink-0 whitespace-nowrap rounded-xl px-2.5 text-[11px] font-black sm:flex-1 sm:px-3 sm:text-xs "+(filter===id?"bg-[#EAF3FC] text-[#1F6FCA]":"bg-[#F8FBFE] text-[#60778D]")}>{caption}</button>)}
        </div>
        <div className="mt-2 grid grid-cols-7 gap-0.5 sm:gap-1.5" data-p12-month-grid>
          {["T2","T3","T4","T5","T6","T7","CN"].map(d=><span key={d} className="py-1.5 text-center text-[10px] font-black text-[#71879A] sm:text-xs">{d}</span>)}
          {weeks.map(week=><Fragment key={week[0].date}>
            {week.map(d=>{
              const preview=calendarDayPreview(d.events);
              const selected=day===d.date;
              const description=preview.items.map(e=>e.title+" "+statusLabels[e.status]+" "+formatVND(e.amount)).join("; ");
              return <button type="button" key={d.date} disabled={!d.inMonth}
                aria-haspopup={d.inMonth?"dialog":undefined} aria-expanded={d.inMonth?selected:undefined} aria-controls={selected?"p12-selected-day-detail":undefined}
                aria-current={d.date===today?"date":undefined}
                aria-label={fmt(d.date)+", "+d.events.length+" sự kiện"+(description?": "+description:"")+(preview.remaining?", còn "+preview.remaining+" sự kiện":"")}
                onClick={event=>{const anchor=event.currentTarget;setSelection(previous=>previous?.date===d.date?null:{date:d.date,anchor});}}
                data-p12-calendar-day={d.date}
                className={"flex min-h-[86px] min-w-0 flex-col items-stretch overflow-hidden rounded-md border p-[2px] text-left sm:min-h-[112px] sm:rounded-xl sm:p-1.5 lg:min-h-[132px] "+(!d.inMonth?"border-transparent bg-slate-50/40 text-slate-300":selected?"border-blue-400 bg-[#EAF3FC] ring-1 ring-inset ring-blue-300":d.date===today?"border-blue-200 bg-blue-50/60":"border-[#E4ECF3] bg-[#FCFEFF] hover:bg-[#F8FBFE]")}>
                <span className={"mb-1 flex size-5 items-center justify-center rounded-full text-[10px] font-black sm:size-6 sm:text-xs "+(d.inMonth?d.date===today?"bg-[#2F80ED] text-white":"text-[#294A66]":"text-slate-300")}>{d.day}</span>
                <span className="flex min-w-0 flex-col gap-0.5 sm:gap-1">
                  {preview.items.map(e=><CalendarEventChip key={e.id} event={e}/>)}
                  {preview.remaining>0&&<span className="block whitespace-nowrap px-0.5 text-[9px] font-black text-[#2F80ED] sm:text-[11px]">+{preview.remaining}<span className="hidden lg:inline"> khác</span></span>}
                </span>
              </button>;
            })}
          </Fragment>)}
        </div>
        {selection&&selectedCell&&<CalendarDayPopover key={selection.date} anchor={selection.anchor} title={fmt(selectedCell.date)} count={selectedCell.events.length} onDismiss={dismissDay}>
          {selectedCell.events.length?selectedCell.events.map(e=><EventRow key={e.id} event={e} onManage={onManage}/>):<p className="rounded-xl bg-[#F8FBFE] p-3 text-center text-xs text-[#71879A]">Không có sự kiện phù hợp trong ngày.</p>}
        </CalendarDayPopover>}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-bold text-[#71879A]">
          {(["income","expense","debt","saving"] as const).map(k=><span className="inline-flex items-center gap-1" key={k}><span className={"size-2 rounded-full "+dots[k]}/>{kindLabels[k]}</span>)}
        </div>
        <p className="mt-2 text-center text-[10px] leading-snug text-[#71879A]">✓ Kỳ đã ghi nhận · TT Giao dịch thực tế · Số tiền rút gọn. Chạm ngày để mở popup chi tiết ngay cạnh ô ngày.</p>
        {filter==="all"&&<p className="mt-1 text-center text-[10px] text-[#71879A]">Kỳ định kỳ và giao dịch thực tế là hai lớp riêng; tổng thực tế chỉ tính giao dịch.</p>}
        {visible.length===0&&<p role="status" className="mt-2 rounded-xl bg-[#F8FBFE] px-3 py-2 text-center text-xs text-[#71879A]">Không có sự kiện phù hợp trong tháng.</p>}
        <div className="mt-4 min-w-0 border-t border-[#E4ECF3] pt-3" data-p12-month-scenarios>
        <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className={label}>Riêng biệt với lịch thực tế</p><h2 className={heading}>Kịch bản P11</h2></div><button type="button" className={button} disabled={plansLoading} onClick={()=>void openPlans()}>{plansOpen?"Làm mới":"Xem kế hoạch"}</button></div>
        <p className="mt-2 text-[11px] leading-snug text-[#71879A]">Kế hoạch P11 chỉ xác định tháng tương đối. Dùng tháng hiện tại làm mốc; không suy đoán ngày hoặc đưa vào số dư dự báo.</p>
        {plansOpen&&<div className="mt-3">
          {plansLoading?<p role="status" className="text-xs text-[#71879A]">Đang tải kịch bản…</p>:plansError?<p role="alert" className="text-xs text-amber-800">{plansError}</p>:<><label className="block text-xs font-black text-[#294A66]">Kịch bản đã lưu<select value={planId} onChange={e=>setPlanId(e.target.value)} className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[#DCE8F1] bg-[#F8FBFE] px-3 text-base"><option value="">Chọn kịch bản</option>{plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{plans.length===0&&<p className="mt-2 text-xs text-[#71879A]">Chưa có kịch bản đã lưu. <Link href="/goals?tab=plan" className="font-bold text-blue-700">Mở Mục tiêu</Link></p>}{planId&&<div className="mt-3 space-y-2">{scenario.length?scenario.map(e=><EventRow key={e.id} event={e} onManage={onManage}/>):<p className="text-xs text-[#71879A]">Không có mục tiêu hoặc sự kiện giả định trong tháng này.</p>}</div>}</>}
        </div>}
        </div>
      </section>}
    {cash&&<>
      <section className={panel}>
        <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className={label}>Thanh khoản dự kiến</p><h2 className={heading}>Số dư theo ngày</h2></div><Wallet size={20} className="shrink-0 text-[#2F80ED]"/></div>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-[#F1F5F9] p-1">{([7,30,90] as const).map(n=><button type="button" key={n} aria-pressed={horizon===n} onClick={()=>setHorizon(n)} className={"min-h-11 whitespace-nowrap rounded-xl text-xs font-black "+(horizon===n?"bg-white text-[#294A66] shadow-sm":"text-[#71879A]")}>{n} ngày</button>)}</div>
        <p className="mt-2 text-[11px] font-medium text-[#71879A]">Tính từ hôm nay ({fmt(today)}), không phụ thuộc tháng lọc lịch.</p>
        <div className="mt-3 grid grid-cols-2 gap-2"><Metric label="Số dư thấp nhất" value={formatVND(cash.forecast.lowPointBalance)} tone={cash.forecast.lowPointBalance<0?"rose":"blue"} note={fmt(cash.forecast.lowPointDate)}/><Metric label="Âm tiền lần đầu" value={cash.forecast.firstNegativeDate?fmt(cash.forecast.firstNegativeDate):"Không"} tone={cash.forecast.firstNegativeDate?"rose":"green"} note={cash.forecast.firstNegativeDate?"Cần kiểm tra thanh khoản":"Trong kỳ dự báo"}/></div>
        <div role="status" className={"mt-3 flex items-start gap-2 rounded-2xl p-3 text-xs font-bold "+(cash.forecast.firstNegativeDate?"bg-amber-50 text-amber-800":"bg-emerald-50 text-emerald-700")}>{cash.forecast.firstNegativeDate?<AlertTriangle size={16} className="shrink-0"/>:<CheckCircle2 size={16} className="shrink-0"/>}{cash.forecast.firstNegativeDate?"Có nguy cơ thiếu tiền theo lịch hiện tại.":"Không âm tiền theo các lịch hợp lệ đã ghi nhận."}</div>
        <div className="mt-3 h-56 min-w-0 sm:h-72" role="img" aria-label="Biểu đồ dự báo số dư ví theo ngày"><ResponsiveContainer width="100%" height="100%"><LineChart data={cashPath} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey="date" fontSize={10} minTickGap={20} tickFormatter={v=>String(v).slice(5).replace("-","/")}/><YAxis width={52} fontSize={10} tickFormatter={v=>Intl.NumberFormat("vi-VN",{notation:"compact"}).format(Number(v))}/><ReferenceLine y={0} stroke="#F43F5E" strokeDasharray="4 4"/><Tooltip formatter={v=>formatVND(Number(v))} labelFormatter={v=>fmt(String(v))}/><Line dataKey="balance" name="Số dư dự kiến" type="stepAfter" stroke="#2F80ED" strokeWidth={2} dot={false}/></LineChart></ResponsiveContainer></div>
        <details className="mt-2 rounded-xl bg-[#F8FBFE] p-2.5 text-xs text-[#60778D]"><summary className="cursor-pointer font-black">Phạm vi dự báo</summary><p className="mt-2 leading-relaxed">Dùng số dư ví khả dụng hiện tại và các khoản định kỳ hợp lệ chưa ghi nhận. Không replay giao dịch đã thực hiện, không tự thêm khoản vay, nợ đến hạn, tiền tiết kiệm đáo hạn, thu chi chưa đặt lịch hoặc kịch bản P11.</p></details>
      </section>
      <section className={panel}>
        <h2 className={heading}><CalendarDays size={16} className="mr-1.5 inline"/> Chi tiết từng ngày</h2>
        <p className="mt-1 text-[11px] text-[#71879A]">Số dư cuối ngày; các ngày không phát sinh vẫn giữ số dư trước đó.</p>
        <div className="mt-3 space-y-1.5" data-p12-daily-path>{cashPath.map(row=><div key={row.date} className="rounded-xl border border-[#E4ECF3] bg-[#F8FBFE] p-2.5"><div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-2"><span className="whitespace-nowrap text-xs font-black text-[#294A66]">{fmt(row.date)}</span><PlannerValue value={formatVND(row.balance)} compact className={"text-right font-black "+(row.balance<0?"text-rose-600":"text-[#2F80ED]")}/></div>{row.eventCount>0&&<div className="mt-1 grid grid-cols-2 gap-2 text-[10px] font-semibold text-[#71879A]"><div className="min-w-0">Thu <PlannerValue value={formatVND(row.income)} compact className="font-bold text-emerald-600"/></div><div className="min-w-0">Chi <PlannerValue value={formatVND(row.expense)} compact className="font-bold text-rose-500"/></div></div>}</div>)}</div>
      </section>
    </>}
  </div>;
}
