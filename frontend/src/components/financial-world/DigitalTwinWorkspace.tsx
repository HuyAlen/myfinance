"use client";
import {createContext,useContext,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {CalendarClock,ChevronDown,Clock3,RefreshCw,ShieldCheck,Target,Trash2,TrendingUp,Wallet} from "lucide-react";
import {useRealtimeTable} from "@/src/components/realtime/RealtimeProvider";
import {formatVND} from "@/src/services/finance/financeCalculations";
import {PlannerValue} from "@/src/components/goals/PlannerValue";
import {MAX_PLAN_EVENTS,MAX_PLAN_INPUT,parsePlanAssumptions,type PlanAssumptions} from "@/src/lib/goals/lifePlanner";
import {buildTwinFrame,buildTwinProjection,defaultTwinPlan,twinEventsForZone,type TwinFrame,type TwinUpcoming} from "./financialWorldDigitalTwin";
import type {TwinData} from "./loadDigitalTwin";
import {getFinancialWorldZone,type FinancialWorldZoneId} from "./financialWorldZones";

const panel="min-w-0 shrink-0 rounded-2xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-3 sm:p-4";
const btn="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 text-xs font-bold text-[var(--finance-text)] disabled:opacity-50";
const field="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-2.5 text-base text-[var(--finance-text)]";
const text="text-xs text-[var(--finance-text-secondary)]";
const header="text-sm font-black text-[var(--finance-text)]";
export type TwinRender={simulation:boolean;open:boolean;frame:TwinFrame|null;upcoming:TwinUpcoming|null;toolbar:ReactNode;controls:ReactNode;close:()=>void};
const DigitalTwinContext=createContext<TwinRender|undefined>(undefined);
export function useDigitalTwin(){return useContext(DigitalTwinContext);}
type Props={userId:string;ownerId:string;hidden:boolean;selected:FinancialWorldZoneId;children:ReactNode};

/** Explicitly opened, keyed by the parent scope/period. No new initial
 * finance reads or GPU instances on the live/history default path. */
function Metric({label,value,tone}:{label:string;value:string;tone?:"warning"|"positive"}){
  return <div className="min-w-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface-soft)] p-2.5">
    <p className="text-[10px] font-bold text-[var(--finance-text-secondary)]">{label}</p>
    <PlannerValue value={value} compact className={"mt-1 font-black "+(tone==="warning"?"text-rose-600":tone==="positive"?"text-emerald-600":"text-[var(--finance-primary)]")}/>
  </div>;
}
function MoneyField({label,value,onChange}:{label:string;value:number;onChange:(n:number)=>void}){
  return <label className="block min-w-0 text-xs font-bold text-[var(--finance-text)]">{label}<input className={field} type="number" inputMode="numeric" min={0} max={MAX_PLAN_INPUT} step={1} value={value} onChange={e=>{const n=e.currentTarget.valueAsNumber;onChange(Number.isFinite(n)?Math.max(0,Math.min(MAX_PLAN_INPUT,Math.round(n))):0);}}/></label>;
}
export default function DigitalTwinWorkspace({userId,ownerId,selected,hidden,children}:Props){
  const [open,setOpen]=useState(false);
  const enabled=open&&!hidden;
  const [data,setData]=useState<TwinData|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [tab,setTab]=useState<"events"|"future">("events");
  const [plan,setPlan]=useState<PlanAssumptions|null>(null);
  const [planId,setPlanId]=useState("");
  const [month,setMonth]=useState(12);
  const [eventName,setEventName]=useState("");
  const [eventAmount,setEventAmount]=useState(0);
  const [eventMonth,setEventMonth]=useState(12);
  const [eventKind,setEventKind]=useState<"income"|"expense">("expense");
  const [formError,setFormError]=useState("");
  const active=useRef(false);
  const generation=useRef(0);
  const invalidate=useCallback(()=>{active.current=false;generation.current++;},[]);
  const reload=useCallback(async()=>{
    if(!enabled)return;
    const g=++generation.current;setLoading(true);setError("");
    try{
      const {loadDigitalTwin}=await import("./loadDigitalTwin");
      if(!active.current||g!==generation.current)return;
      const next=await loadDigitalTwin({userId,ownerId});
      if(active.current&&g===generation.current){setData(next);const snapshot=next.snapshot;if(snapshot)setPlan(previous=>previous??defaultTwinPlan(snapshot));}
    }catch(e){if(active.current&&g===generation.current){setData(null);setError(e instanceof Error?e.message:"Không tải được dữ liệu.");}}
    finally{if(active.current&&g===generation.current)setLoading(false);}
  },[userId,ownerId,enabled]);
  useEffect(()=>{
    if(!enabled)return;
    active.current=true;
    const timer=window.setTimeout(()=>void reload(),0);
    return()=>{invalidate();window.clearTimeout(timer);};
  },[reload,enabled,invalidate]);
  useRealtimeTable(enabled?["wallets","savings","saving_transactions","transactions","categories","investments","forex_accounts","forex_cash_transactions","debts","goals"]:[],reload);
  const projection=useMemo(()=>{
    if(!enabled||!data?.snapshot||!plan||tab!=="future"||loading)return {result:null,error:""};
    try{return {result:buildTwinProjection(data.snapshot,plan),error:""};}
    catch(e){return {result:null,error:e instanceof Error?e.message:"Không tính được mô phỏng."};}
  },[data,plan,tab,loading,enabled]);
  const frame=useMemo(()=>projection.result&&plan?buildTwinFrame(projection.result,Math.min(month,plan.months)):null,[projection.result,plan,month]);
  const upcoming=enabled&&!loading&&data&&tab==="events"?data.upcoming:null;
  const rows=upcoming?twinEventsForZone(upcoming,selected):[];
  function close(){invalidate();setOpen(false);setData(null);setPlan(null);setLoading(true);setPlanId("");setTab("events");setMonth(12);setEventMonth(12);setEventName("");setEventAmount(0);setEventKind("expense");setError("");setFormError("");}
  function begin(){setLoading(true);setOpen(true);}
  const toolbar=enabled?<section className="min-w-0 shrink-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-2" data-p16-toolbar>
    <div className="flex min-w-0 items-center gap-1.5"><div className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-lg bg-[var(--finance-surface-soft)] p-1">{([["events","Sự kiện & rủi ro"],["future","Tương lai 3D"]] as const).map(([id,title])=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)} className={"min-h-11 min-w-0 rounded-lg px-1 text-[11px] font-black leading-tight sm:text-xs "+(tab===id?"bg-[#2F80ED] text-white":"text-[var(--finance-text-secondary)]")}>{title}</button>)}</div><button type="button" onClick={close} className={btn+" shrink-0 px-2"}>Đóng</button></div>
    {tab==="future"&&plan&&<div className="mt-2 grid min-w-0 gap-1.5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center"><div className="grid min-w-0 grid-cols-5 gap-1 sm:flex sm:flex-wrap">{[0,12,60,120,240].filter(n=>n<=plan.months).map(n=><button key={n} type="button" aria-pressed={month===n} onClick={()=>setMonth(n)} className={btn+" px-1 text-[10px] whitespace-nowrap sm:px-2 sm:text-xs "+(month===n?"ring-1 ring-[#2F80ED]":"")}>{n===0?"Mốc 0":n/12+" năm"}</button>)}</div><label className="block min-w-0 text-xs font-bold text-[var(--finance-text)]">{frame?.label??"Tháng +"+Math.min(month,plan.months)} · +{Math.min(month,plan.months)}/{plan.months} tháng<input aria-label="Thời điểm mô phỏng" type="range" min={0} max={plan.months} step={1} value={Math.min(month,plan.months)} onChange={e=>setMonth(Number(e.currentTarget.value))} className="mt-1 w-full accent-[#2F80ED]"/></label></div>}
  </section>:<button type="button" disabled={hidden} aria-expanded={false} onClick={begin} className={btn+" w-full shrink-0"} data-p16-open><Clock3 size={15}/> Tương lai &amp; sự kiện tài chính <ChevronDown size={14}/></button>;
  function choosePlan(id:string){
    if(!data?.snapshot)return;
    const selectedPlan=data.plans.find(p=>p.id===id);
    const next=selectedPlan?structuredClone(selectedPlan.assumptions):defaultTwinPlan(data.snapshot);
    setPlanId(id);setPlan(next);setMonth(m=>Math.min(m,next.months));setEventMonth(m=>Math.min(m,next.months));setFormError("");
  }
  function patch<K extends keyof PlanAssumptions>(key:K,value:PlanAssumptions[K]){
    setPlan(p=>p?{...p,[key]:value}:p);setFormError("");
  }
  function addEvent(){
    if(!plan)return;
    if(plan.events.length>=MAX_PLAN_EVENTS){setFormError("Đã đạt giới hạn sự kiện P11.");return;}
    const next=parsePlanAssumptions({...plan,events:[...plan.events,{id:crypto.randomUUID(),name:eventName,month:eventMonth,kind:eventKind,amount:eventAmount}]});
    if(!next){setFormError("Nhập tên, tháng và số tiền hợp lệ.");return;}
    setPlan(next);setEventName("");setEventAmount(0);setFormError("");
  }
  const controls=enabled?<section className={panel} data-p16-controls>
    <div className="flex min-w-0 items-center justify-between gap-2">
      <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-wide text-[var(--finance-primary)]">Financial World Digital Twin</p><h2 className={header}>Hiện tại &amp; tương lai</h2></div>
      <div className="flex shrink-0 gap-1"><button type="button" aria-label="Làm mới Digital Twin" disabled={loading} onClick={()=>void reload()} className={btn+" px-2"}><RefreshCw size={15}/></button><button type="button" onClick={close} className={btn}>Đóng</button></div>
    </div>
    {loading?<p role="status" className={text+" mt-3"}>Đang tải dữ liệu P11/P12…</p>:error?<p role="alert" className="mt-3 text-xs text-rose-600">{error}</p>:data&&<>
      {tab==="events"&&data.calendarError&&<p role="alert" className="mt-3 text-xs text-rose-600">{data.calendarError}</p>}
      {tab==="future"&&data.plannerError&&<p role="alert" className="mt-3 text-xs text-rose-600">{data.plannerError}</p>}
      {tab==="events"&&upcoming&&<div className="mt-3 space-y-3" data-p16-live-events>
        <p className={text}>30 ngày tới · Sự kiện P12, không tự ghi giao dịch. Chọn vùng trên cảnh quan để lọc sự kiện.</p>
        <div className="grid grid-cols-2 gap-2">
          <Metric label="Tiền khả dụng thấp nhất" value={formatVND(upcoming.forecast.lowPointBalance)} tone={upcoming.forecast.lowPointBalance<0?"warning":undefined}/>
          <Metric label="Mốc âm thanh khoản" value={upcoming.forecast.firstNegativeDate??"Chưa phát hiện"} tone={upcoming.forecast.firstNegativeDate?"warning":"positive"}/>
        </div>
        <p className={"rounded-xl p-2.5 text-xs font-semibold "+(upcoming.forecast.firstNegativeDate?"bg-amber-50 text-amber-800":"bg-emerald-50 text-emerald-700")}>{upcoming.forecast.firstNegativeDate?"Kiểm tra các kỳ chi chưa ghi nhận trước mốc âm thanh khoản.":"Chưa phát hiện số dư âm trong phạm vi các lịch định kỳ hợp lệ."} {upcoming.excludedCount>0?upcoming.excludedCount+" lịch lỗi bị loại.":""}</p>
        <div className="flex items-center justify-between gap-2"><h3 className={header}>{getFinancialWorldZone(selected).label} · {rows.length} mốc</h3><Link href="/recurring" prefetch={false} className={btn}>Mở lịch</Link></div>
        <div className="max-h-64 space-y-1.5 overflow-y-auto overscroll-contain">
          {rows.length===0?<p className={text}>Không có mốc đã xác định ở khu vực này.</p>:rows.map(e=><article key={e.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 rounded-xl border border-[var(--finance-border)] p-2.5">
            <div className="min-w-0"><p className="break-words text-xs font-bold text-[var(--finance-text)]">{e.title}</p><p className={text}>{e.date} · {e.source==="milestone"?"Tham chiếu":e.status==="due-today"?"Hôm nay":"Dự kiến"}</p></div><div className="min-w-0 text-right"><PlannerValue compact value={formatVND(e.amount)} className="font-black text-[var(--finance-text)]"/><Link href={e.href??"/recurring"} prefetch={false} className="text-[11px] font-bold text-[var(--finance-primary)]">Xem chi tiết</Link></div>
            {e.source==="milestone"&&<p className={"col-span-2 "+text}>{e.detail}</p>}
          </article>)}
        </div>
        <div className="rounded-xl border border-[var(--finance-border)] p-3"><p className={header}><ShieldCheck size={15} className="mr-1 inline"/> Phân tích sức khỏe tài chính</p><p className={text+" mt-1"}>Cảnh báo ở trên là quy tắc dựa trên dữ liệu, không phải nhận định do AI tạo. Mở AI Insights nếu cần phân tích sâu hơn.</p><Link href="/ai-insights" prefetch={false} className={btn+" mt-2 w-full"}>Mở AI Insights</Link></div>
      </div>}
      {tab==="future"&&plan&&data.snapshot&&<div className="mt-3 space-y-3" data-p16-future-controls>
        <p className="rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-xs font-bold text-indigo-800">MÔ PHỎNG · Thay đổi cảnh 3D, không ghi vào tài chính thực tế. Không phải dự báo giá trị tài sản.</p>
        <label className="block text-xs font-bold text-[var(--finance-text)]">Kịch bản P11<select value={planId} onChange={e=>choosePlan(e.target.value)} className={field}><option value="">Giả định tạm thời (20 năm)</option>{data.plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {data.plansError&&<p role="status" className={text}>{data.plansError}</p>}
        <p className={text}>Mốc {data.snapshot.asOfMonth} · Dữ liệu {data.snapshot.observedMonths}/6 tháng lịch sử có giao dịch. Kịch bản mặc định không giả định tăng trưởng hay lợi suất. Bản sao chỉnh sửa chỉ tồn tại trong phiên này.</p>
        <div className="grid grid-cols-2 gap-2"><MoneyField label="Thu hàng tháng (đ)" value={plan.monthlyIncome} onChange={n=>patch("monthlyIncome",n)}/><MoneyField label="Chi hàng tháng (đ)" value={plan.monthlyExpense} onChange={n=>patch("monthlyExpense",n)}/></div>
        <details className="rounded-xl border border-[var(--finance-border)] p-3"><summary className="cursor-pointer text-xs font-black text-[var(--finance-text)]">Giả định tăng trưởng, lạm phát &amp; dự phòng</summary><div className="mt-2 grid grid-cols-2 gap-2">{([{key:"incomeGrowthPct",label:"Tăng thu (%/năm)",min:-50,max:30,step:0.5},{key:"inflationPct",label:"Lạm phát (%/năm)",min:0,max:20,step:0.5},{key:"cashYieldPct",label:"Lợi suất tiền (%/năm)",min:-20,max:20,step:0.5},{key:"reserveMonths",label:"Tháng dự phòng",min:0,max:24,step:1}] as const).map(f=><label key={f.key} className="block min-w-0 text-xs font-bold text-[var(--finance-text)]">{f.label}<input type="number" className={field} min={f.min} max={f.max} step={f.step} value={plan[f.key]} onChange={e=>{const value=e.currentTarget.valueAsNumber;if(Number.isFinite(value))patch(f.key,Math.max(f.min,Math.min(f.max,f.key==="reserveMonths"?Math.round(value):value)));}}/></label>)}</div></details>
        {projection.error&&<p role="alert" className="text-xs text-rose-600">{projection.error}</p>}
        {frame&&<div className="grid grid-cols-2 gap-2" data-p16-projection-metrics>
          <Metric label={"Tiền mô phỏng · "+frame.label} value={formatVND(frame.cash)} tone={frame.cash<0?"warning":undefined}/>
          <Metric label="Mức dự phòng giả định" value={formatVND(frame.reserve)}/>
          <Metric label="Mục tiêu đủ vốn / đến hạn" value={frame.goalsFunded+"/"+frame.goalsDue}/>
          <Metric label="Thiếu vốn mục tiêu" value={formatVND(frame.goalShortfall)} tone={frame.goalShortfall>0?"warning":undefined}/>
          {frame.firstDeficit!==null&&<p className="col-span-2 rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-800">Đã có mốc âm tiền trong mô phỏng: tháng +{frame.firstDeficit}.</p>}
          {frame.firstReserveBreach!==null&&<p className="col-span-2 rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-800">Có mốc dưới mức dự phòng: tháng +{frame.firstReserveBreach}.</p>}
        </div>}
        <details className="rounded-xl border border-[var(--finance-border)] p-3">
          <summary className="cursor-pointer text-xs font-black text-[var(--finance-text)]"><Target size={14} className="mr-1 inline"/> Thử một quyết định (mua nhà, xe, khoản thu/chi)</summary>
          <div className="mt-3 space-y-2">
            <label className="block text-xs font-bold text-[var(--finance-text)]">Tên sự kiện<input maxLength={100} value={eventName} onChange={e=>setEventName(e.target.value)} className={field} placeholder="Ví dụ: mua xe"/></label>
            <div className="grid grid-cols-2 gap-2"><label className="block text-xs font-bold text-[var(--finance-text)]">Tháng thứ<input type="number" min={1} max={plan.months} value={Math.min(eventMonth,plan.months)} onChange={e=>setEventMonth(Math.max(1,Math.min(plan.months,Math.round(e.currentTarget.valueAsNumber||1))))} className={field}/></label><label className="block text-xs font-bold text-[var(--finance-text)]">Loại<select className={field} value={eventKind} onChange={e=>setEventKind(e.target.value==="income"?"income":"expense")}><option value="expense">Chi giả định</option><option value="income">Thu giả định</option></select></label></div>
            <MoneyField label="Số tiền (đ)" value={eventAmount} onChange={setEventAmount}/>
            {formError&&<p role="alert" className="text-xs text-rose-600">{formError}</p>}
            <button type="button" onClick={addEvent} className={btn+" w-full"}>Thêm vào mô phỏng</button>
            <div className="max-h-48 space-y-1 overflow-y-auto">{plan.events.map(e=><div key={e.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--finance-border)] p-2"><div className="min-w-0 flex-1"><p className="break-words text-xs font-bold">{e.name}</p><p className={text}>+{e.month} tháng · {e.kind==="income"?"Thu":"Chi"}</p><PlannerValue compact value={formatVND(e.amount)} className="font-bold"/></div><button type="button" className={btn+" shrink-0 px-2"} aria-label={"Bỏ "+e.name} onClick={()=>patch("events",plan.events.filter(row=>row.id!==e.id))}><Trash2 size={14}/></button></div>)}</div>
          </div>
        </details>
        <div className="grid grid-cols-2 gap-2"><Link href="/goals?tab=plan" prefetch={false} className={btn}><TrendingUp size={14}/> Sửa kế hoạch P11</Link><button type="button" className={btn} onClick={()=>setTab("events")}><Wallet size={14}/> Về hiện tại</button></div>
        <p className={text}><CalendarClock size={13} className="mr-1 inline"/> Đô thị thay đổi theo chênh lệch tiền khả dụng so với mốc đầu, chuẩn hóa theo giá trị lớn hơn giữa tiền đầu kỳ tuyệt đối, dự phòng đầu kỳ và 1 triệu đồng. Các cấp tăng tại +5%, +25%, +75%, +150%, +300%; âm tiền hoặc giảm hơn 10% sẽ thu hẹp. Công trình không phải nhà đất sở hữu. Hồ là mức phủ dự phòng; sông là biến động từng tháng. Đầu tư, tiết kiệm và nợ chưa được P11 dự báo.</p>
      </div>}
    </>}
  </section>:null;
  return <DigitalTwinContext.Provider value={{simulation:enabled&&tab==="future",open:enabled,frame,upcoming,toolbar,controls,close}}>{children}</DigitalTwinContext.Provider>;
}
