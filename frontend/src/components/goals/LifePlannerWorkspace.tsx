"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, Landmark, RefreshCw, ShieldCheck, Target, Trash2, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import { PlannerValue, PlannerAmountRow } from "./PlannerValue";
import { GOAL_PLANNER_STYLE as S, GOAL_PLANNER_TONES, type GoalPlannerTone } from "./goalPlannerPresentation";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { defaultPlan, MAX_PLAN_EVENTS, MAX_PLAN_GOALS, MAX_PLAN_INPUT, parsePlanAssumptions, planMonth, simulateLifePlan, type PlanAssumptions, type PlanSnapshot } from "@/src/lib/goals/lifePlanner";
import { deleteLifePlan, loadPlannerSnapshot, loadSavedPlans, saveLifePlan, type PlannerScope, type SavedPlan } from "@/src/lib/goals/lifePlannerStorage";

const panel=S.panel;
const button=S.secondary;
const primary=S.primary;
const field=S.field;
const title=S.title;

// Mirrors GoalsPage.KpiCard: four semantic tints, uppercase label,
// inset icon, bold complete value and short supporting text.
function Metric({label,value,note,tone,icon:Icon}:{label:string;value:string;note?:string;tone:GoalPlannerTone;icon:LucideIcon}){
  return <div data-p11-metric data-goal-kpi-tone={tone}
    className={"min-w-0 rounded-2xl border px-2.5 py-3 shadow-[0_3px_10px_rgba(54,83,107,0.05)] sm:rounded-3xl sm:p-4 "+GOAL_PLANNER_TONES[tone]}>
    <div className="flex min-w-0 items-center justify-between gap-1 sm:gap-2">
      <p className="min-w-0 text-[9px] font-black uppercase leading-tight tracking-wide opacity-75 sm:text-[10px] sm:tracking-[0.16em]">{label}</p>
      <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/85 shadow-sm sm:size-9 sm:rounded-2xl"><Icon size={15} aria-hidden="true"/></div>
    </div>
    <PlannerValue value={value} className="mt-1.5 font-black tracking-tight sm:mt-2"/>
    {note&&<p className="mt-1 text-[10px] font-semibold leading-tight opacity-75 sm:text-[11px]">{note}</p>}
  </div>;
}
function NumberField({label,value,onChange,min,max,step=1}:{label:string;value:number;onChange:(value:number)=>void;min:number;max:number;step?:number}){
  return <label className="block min-w-0 text-xs font-bold leading-tight text-slate-700 sm:text-sm">{label}<input className={field+" mt-1"} type="number" value={value} min={min} max={max} step={step} onChange={e=>onChange(e.target.valueAsNumber||0)}/></label>;
}
function errorMessage(error:unknown){return error instanceof Error?error.message:"Không thể hoàn thành thao tác.";}

export default function LifePlannerWorkspace({mode,onSimulate}:{mode:"plan"|"simulation";onSimulate:()=>void}){
  const {user}=useAuth();
  const {financeOwnerUserId,activeWorkspace,loading,error}=useHousehold();
  if(loading)return <p role="status" className={panel}>Đang xác định không gian tài chính…</p>;
  if(error||!user?.id||!financeOwnerUserId)return <p role="alert" className={panel}>Chưa xác định được phạm vi tài chính. Vui lòng thử lại.</p>;
  return <ScopedPlanner key={JSON.stringify([user.id,financeOwnerUserId,activeWorkspace?.householdId])}
    userId={user.id} ownerId={financeOwnerUserId} mode={mode} onSimulate={onSimulate}/>;
}

function ScopedPlanner({userId,ownerId,mode,onSimulate}:PlannerScope&{mode:"plan"|"simulation";onSimulate:()=>void}){
  const [snapshot,setSnapshot]=useState<PlanSnapshot|null>(null);
  const [plan,setPlan]=useState<PlanAssumptions|null>(null);
  const [saved,setSaved]=useState<SavedPlan[]>([]);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [savedError,setSavedError]=useState("");
  const [actionError,setActionError]=useState("");
  const [name,setName]=useState("");
  const [busy,setBusy]=useState(false);
  const [deleteId,setDeleteId]=useState<string|null>(null);
  const [compareId,setCompareId]=useState("");
  const [eventName,setEventName]=useState("");
  const [eventMonth,setEventMonth]=useState(12);
  const [eventAmount,setEventAmount]=useState("");
  const [eventKind,setEventKind]=useState<"income"|"expense">("expense");
  const generation=useRef(0);
  const savedGeneration=useRef(0);
  const mounted=useRef(false);
  const actionLock=useRef(false);

  const reload=useCallback(async()=>{
    const g=++generation.current;
    setLoading(true);setLoadError("");
    try{
      const next=await loadPlannerSnapshot({userId,ownerId});
      if(!mounted.current||generation.current!==g)return;
      setSnapshot(next);setPlan(previous=>previous??defaultPlan(next));
    }catch(error){
      if(mounted.current&&generation.current===g){setSnapshot(null);setLoadError(errorMessage(error));}
    }finally{if(mounted.current&&generation.current===g)setLoading(false);}
  },[userId,ownerId]);
  const reloadSaved=useCallback(async()=>{
    const g=++savedGeneration.current;setSavedError("");
    try{
      const next=await loadSavedPlans({userId,ownerId});
      if(mounted.current&&g===savedGeneration.current)setSaved(next);
    }catch(error){if(mounted.current&&g===savedGeneration.current){setSaved([]);setSavedError(errorMessage(error));}}
  },[userId,ownerId]);
  useEffect(()=>{
    mounted.current=true;
    const timer=window.setTimeout(()=>{void reload();void reloadSaved();},0);
    return()=>{mounted.current=false;generation.current++;savedGeneration.current++;window.clearTimeout(timer);};
  },[reload,reloadSaved]);
  useRealtimeTable(["wallets","savings","investments","debts","forex_accounts","forex_cash_transactions","goals","transactions","categories"],reload);

  const projection=useMemo(()=>{
    if(!snapshot||!plan)return {result:null,error:""};
    try{return {result:simulateLifePlan(snapshot,plan),error:""};}
    catch(error){return {result:null,error:errorMessage(error)};}
  },[snapshot,plan]);
  const comparison=useMemo(()=>{
    const other=saved.find(row=>row.id===compareId);
    if(!snapshot||!other)return {result:null,error:""};
    try{return {result:simulateLifePlan(snapshot,other.assumptions),error:""};}
    catch(error){return {result:null,error:errorMessage(error)};}
  },[snapshot,saved,compareId]);
  const chartData=useMemo(()=>{
    const points=projection.result?.points??[];
    const other=comparison.result?.points??[];
    return points.filter(p=>p.month%12===0||p.month===points.length-1).map(p=>({
      label:p.label,cash:p.cash,reserve:p.reserve,comparison:other[p.month]?.cash??null,
    }));
  },[projection.result,comparison.result]);
  function patch<K extends keyof PlanAssumptions>(key:K,value:PlanAssumptions[K]){
    setPlan(previous=>previous?{...previous,[key]:value}:previous);
    setActionError("");
  }
  function addEvent(){
    if(!plan)return;
    const candidate={...plan,events:[...plan.events,{id:crypto.randomUUID(),name:eventName,month:eventMonth,kind:eventKind,amount:Number(eventAmount)}]};
    const valid=parsePlanAssumptions(candidate);
    if(!valid){setActionError("Nhập tên, tháng và số tiền sự kiện hợp lệ.");return;}
    setPlan(valid);setEventName("");setEventAmount("");setActionError("");
  }
  async function save(){
    if(actionLock.current||!plan||loading||loadError||!projection.result)return;
    actionLock.current=true;setBusy(true);setActionError("");
    try{
      const row=await saveLifePlan({userId,ownerId},name,plan);
      if(mounted.current){savedGeneration.current++;setSaved(previous=>[row,...previous]);setName("");}
    }catch(error){if(mounted.current)setActionError(errorMessage(error));}
    finally{actionLock.current=false;if(mounted.current)setBusy(false);}
  }
  async function remove(){
    if(actionLock.current||!deleteId)return;
    const id=deleteId;actionLock.current=true;setBusy(true);setActionError("");
    try{
      await deleteLifePlan({userId,ownerId},id);
      if(mounted.current){savedGeneration.current++;setSaved(previous=>previous.filter(row=>row.id!==id));setCompareId(previous=>previous===id?"":previous);setDeleteId(null);}
    }catch(error){if(mounted.current)setActionError(errorMessage(error));}
    finally{actionLock.current=false;if(mounted.current)setBusy(false);}
  }
  if(!snapshot||!plan)return <section className={panel}>{loading?<p role="status">Đang tải dữ liệu kế hoạch tài chính…</p>:<><p role="alert" className="text-sm text-rose-700">{loadError||"Chưa có dữ liệu kế hoạch."}</p><button className={button+" mt-3"} onClick={()=>void reload()}>Thử lại</button></>}</section>;
  const result=projection.result;
  const dateAt=(month:number|null)=>month===null?"Không":month===0?"Hiện tại":planMonth(snapshot.asOfMonth,month);
  return <div className="min-w-0 space-y-4 pb-24 md:space-y-6 md:pb-0" data-life-planner="p11">
    <section className={S.hero} data-p11-command-center>
      <div className={S.heroInner}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
        <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#2F80ED] sm:text-[11px] sm:tracking-[0.18em]">Trung tâm mục tiêu</p><h1 className="mt-1 whitespace-nowrap text-[clamp(1rem,5vw,1.5rem)] font-black tracking-tight leading-tight text-[#36536B] sm:text-4xl">{mode==="plan"?"Kế hoạch tài chính":"Mô phỏng tài chính"}</h1><p className="mt-1 hidden text-sm text-[#61788F] sm:block">Lập kế hoạch dài hạn và đánh giá dòng tiền cho các mục tiêu của bạn.</p></div>
        <button type="button" aria-label="Làm mới dữ liệu" title="Làm mới dữ liệu" className={button+" inline-flex min-w-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap"} disabled={loading} onClick={()=>void reload()}><RefreshCw size={16} className="shrink-0"/><span className="hidden sm:inline">Làm mới dữ liệu</span></button>
      </div>
      {loading&&<p className="mt-3 text-xs text-amber-700" role="status">Đang cập nhật dữ liệu thực tế; kết quả cũ chỉ để tham khảo.</p>}
      <div className={S.grid}>
        <Metric label="Tài sản ròng" value={formatVND(snapshot.currentNetWorth)} tone="blue" icon={Landmark} note="Hiện tại"/>
        <Metric label="Tiền trong ví" value={formatVND(snapshot.currentCash)} tone="emerald" icon={Wallet} note="Tiền khả dụng"/>
        <Metric label="Dư nợ" value={formatVND(snapshot.totalDebt)} tone="rose" icon={ArrowUpRight} note="Còn phải trả"/>
        <Metric label="Thu − chi/tháng" value={formatVND(snapshot.averageIncome-snapshot.averageExpense)} tone="indigo" icon={TrendingUp} note="Bình quân 6 tháng"/>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 sm:text-xs"><ShieldCheck size={15} className="shrink-0"/> Chỉ mô phỏng, không sửa số dư hay giao dịch.</p>
      <details className={"mt-2 text-xs text-[#61788F] "+S.inset}>
        <summary className="cursor-pointer font-bold">Nguồn dữ liệu · {snapshot.observedMonths}/6 tháng</summary>
        <p className="mt-2 leading-relaxed">Thu chi từ {snapshot.observedFrom} đến {snapshot.observedTo}. Tháng trống vẫn tính vào bình quân. Kiểm tra giả định nếu dữ liệu chưa đủ hoặc có khoản trả nợ chưa ghi nhận.</p>
        <p className="mt-1 leading-relaxed">Chỉ dùng tiền trong ví và quỹ tiết kiệm linh hoạt được xác minh. Không sửa nợ. Đầu tư và Forex chỉ tham chiếu trong tài sản ròng.</p>
      </details>
      {snapshot.observedMonths<6&&<p className="mt-2 text-[11px] font-medium text-amber-700">Dữ liệu chưa đủ 6 tháng. Kiểm tra giả định thu chi.</p>}
      </div>
    </section>
    {mode==="plan"?<section className={panel}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0"><p className={S.eyebrow}>Ưu tiên thực hiện</p><h2 className={"mt-1 "+title}>Kế hoạch mục tiêu</h2></div><button className={primary+" inline-flex shrink-0 items-center gap-1 whitespace-nowrap"} onClick={onSimulate}>Mô phỏng <ArrowRight size={14} className="hidden sm:inline"/></button></div>
      <p className="mt-2 text-[11px] leading-4 text-[#61788F] sm:text-xs">Chọn mục tiêu, tháng hoàn thành. Cùng tháng: ưu tiên theo thứ tự chọn.</p>
      {snapshot.goals.length===0?<p className="mt-4 text-sm text-slate-500">Bạn chưa có mục tiêu. Hãy thêm mục tiêu ở tab Mục tiêu.</p>:<div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-2">
        {snapshot.goals.map(goal=>{
          const selected=plan.goals.find(g=>g.goalId===goal.id);
          const order=plan.goals.findIndex(g=>g.goalId===goal.id)+1;
          return <div key={goal.id} data-p11-goal-card className={S.card}>
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 sm:gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-blue-500 to-cyan-400 text-white shadow-sm"><Target size={20} aria-hidden="true"/></span>
              <span className="min-w-0 flex-1"><span className="block break-words text-sm font-black text-[#36536B] sm:text-base">{goal.name}</span>{selected&&<span className="mt-0.5 inline-flex rounded-full border border-blue-200 bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">Ưu tiên #{order}</span>}</span>
              <input type="checkbox" className="size-5 shrink-0 accent-[#2F80ED]" checked={!!selected} disabled={!selected&&plan.goals.length>=MAX_PLAN_GOALS} onChange={e=>patch("goals",e.target.checked?[...plan.goals,{goalId:goal.id,month:Math.min(12,plan.months)}]:plan.goals.filter(g=>g.goalId!==goal.id))}/>
            </label>
            <dl data-dark-surface="goal-card-metrics" className={"mt-3 grid gap-1.5 sm:grid-cols-3 sm:gap-2 "+S.metrics}>
              <PlannerAmountRow label="Mục tiêu" value={formatVND(goal.target)} tone="text-[#2F80ED]"/>
              <PlannerAmountRow label="Đã ghi nhận" value={formatVND(goal.recordedFunding)} tone="text-emerald-600"/>
              <PlannerAmountRow label="Quỹ xác minh" value={formatVND(goal.verifiedReserved)} tone="text-[#61788F]"/>
            </dl>
            <details className="mt-2 text-[11px] text-[#61788F]"><summary className="cursor-pointer font-semibold">Nguồn tiền mục tiêu</summary><p className="mt-1 leading-relaxed">{goal.note}</p></details>
            {selected&&<div data-dark-surface="goal-forecast" className={"mt-3 "+S.inset}><NumberField label="Sau (tháng)" value={selected.month} min={1} max={plan.months} onChange={value=>patch("goals",plan.goals.map(g=>g.goalId===goal.id?{...g,month:value}:g))}/></div>}
          </div>;
        })}
        {plan.goals.some(g=>!snapshot.goals.some(goal=>goal.id===g.goalId))&&<button className={button} onClick={()=>patch("goals",plan.goals.filter(g=>snapshot.goals.some(goal=>goal.id===g.goalId)))}>Bỏ mục tiêu đã xóa khỏi kịch bản</button>}
      </div>}
    </section>:<section className={panel}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0"><p className={S.eyebrow}>Điều chỉnh kịch bản</p><h2 className={"mt-1 "+title}>Giả định mô phỏng</h2></div><button aria-label="Dùng dữ liệu thực tế" title="Dùng dữ liệu thực tế" className={button+" whitespace-nowrap"} onClick={()=>{setPlan(defaultPlan(snapshot));setActionError("");}}><span className="sm:hidden">Đặt lại</span><span className="hidden sm:inline">Dùng dữ liệu thực tế</span></button></div>
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
        <NumberField label="Thời hạn (tháng)" value={plan.months} min={12} max={360} onChange={value=>patch("months",value)}/>
        <CurrencyInput className="col-span-2 sm:col-span-1" label="Thu nhập/tháng" value={String(plan.monthlyIncome)} onChange={raw=>patch("monthlyIncome",Number(raw))}/>
        <CurrencyInput className="col-span-2 sm:col-span-1" label="Chi phí/tháng (cả nợ)" value={String(plan.monthlyExpense)} onChange={raw=>patch("monthlyExpense",Number(raw))}/>
        <NumberField label="Tăng thu nhập/năm (%)" value={plan.incomeGrowthPct} min={-50} max={30} step={0.1} onChange={value=>patch("incomeGrowthPct",value)}/>
        <NumberField label="Lạm phát/năm (%)" value={plan.inflationPct} min={0} max={20} step={0.1} onChange={value=>patch("inflationPct",value)}/>
        <NumberField label="Tăng tiền/năm (%)" value={plan.cashYieldPct} min={-20} max={20} step={0.1} onChange={value=>patch("cashYieldPct",value)}/>
        <NumberField label="Dự phòng (tháng)" value={plan.reserveMonths} min={0} max={24} onChange={value=>patch("reserveMonths",value)}/>
      </div>
      <p className="mt-3 text-[11px] text-slate-500">Tỷ lệ giả định, không phải lợi nhuận đảm bảo. Nhập chi phí gồm trả nợ, thuế và phí.</p>
      <details className="mt-1 text-[11px] text-slate-500"><summary className="cursor-pointer font-bold">Giới hạn mô phỏng</summary><p className="mt-1 leading-relaxed">Mặc định tỷ lệ 0%. Lạm phát áp dụng vào chi phí và giá mục tiêu. Không tự tính lãi vay, biến động đầu tư, thuế hay phí; nhập các khoản dự kiến vào chi phí hoặc sự kiện.</p></details>
      <div className="mt-5 border-t border-[#E4ECF3] pt-4"><p className={S.eyebrow}>Các mốc tương lai</p><h3 className="mt-1 font-black text-[#36536B]"><CalendarDays size={17} className="mr-1.5 inline"/> Sự kiện cuộc sống</h3>
        <p className="mt-1 text-xs text-slate-500">Thêm khoản thu/chi một lần như học phí, mua xe, thưởng hoặc chi phí đột xuất. Không khai báo lại khoản đã chọn trong mục tiêu.</p>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3">
          <label className="col-span-2 min-w-0 text-xs font-bold text-slate-700 sm:col-span-1 sm:text-sm">Tên sự kiện<input className={field+" mt-1"} maxLength={100} value={eventName} onChange={e=>setEventName(e.target.value)} placeholder="Ví dụ: Học phí"/></label>
          <label className="min-w-0 text-xs font-bold text-slate-700 sm:text-sm">Loại<select className={field+" mt-1"} value={eventKind} onChange={e=>setEventKind(e.target.value==="income"?"income":"expense")}><option value="expense">Chi một lần</option><option value="income">Thu một lần</option></select></label>
          <NumberField label="Tháng phát sinh" value={eventMonth} min={1} max={Math.max(1,plan.months)} onChange={setEventMonth}/>
          <CurrencyInput className="col-span-2 sm:col-span-1" label="Số tiền sự kiện" value={eventAmount} onChange={setEventAmount}/>
        </div>
        <button className={button+" mt-3"} disabled={plan.events.length>=MAX_PLAN_EVENTS||Number(eventAmount)>MAX_PLAN_INPUT} onClick={addEvent}>Thêm sự kiện</button>
        <div className="mt-3 space-y-2">{plan.events.map(e=><div key={e.id} className={"grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm "+S.inset}><div className="min-w-0"><p className="break-words font-bold text-slate-700">{e.name}</p><dl className="mt-1"><PlannerAmountRow label={"Tháng "+e.month} value={(e.kind==="income"?"+":"−")+formatVND(e.amount)} horizontal/></dl></div><button type="button" aria-label={"Bỏ sự kiện "+e.name} onClick={()=>patch("events",plan.events.filter(item=>item.id!==e.id))} className={button+" flex min-w-11 shrink-0 items-center justify-center"}><Trash2 size={15}/></button></div>)}</div>
      </div>
    </section>}
    <section className={panel} data-life-planner-results>
      <p className={S.eyebrow}>Triển vọng tài chính</p><h2 className={"mt-1 "+title}><ChartNoAxesCombined size={18} className="mr-1.5 inline"/> Kết quả dự kiến</h2>
      {projection.error&&<p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{projection.error}</p>}
      {result&&<>
        <div className={S.grid}>
          <Metric label="Tiền cuối kỳ" value={formatVND(result.endingCash)} tone="blue" icon={Wallet}/>
          <Metric label="Mức thấp nhất" value={formatVND(result.minimumCash)} tone={result.minimumCash<0?"rose":"emerald"} icon={TrendingUp} note={"Âm tiền: "+dateAt(result.firstDeficit)}/>
          <Metric label="Còn thiếu" value={formatVND(result.totalShortfall)} tone="rose" icon={ArrowUpRight} note="Thiếu hụt mục tiêu"/>
          <Metric label="Dưới dự phòng" value={dateAt(result.firstReserveBreach)} tone="indigo" icon={ShieldCheck} note="Lần đầu dưới quỹ"/>
        </div>
        {(result.firstDeficit!==null||result.totalShortfall>0)&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">Kịch bản chưa đủ tiền. Hãy điều chỉnh thời hạn, thu chi hoặc mục tiêu. Không giả định tự động vay thêm.</p>}
        <div className="mt-3 h-56 w-full min-w-0 sm:h-64" role="img" aria-label="Biểu đồ tiền khả dụng theo năm"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{top:8,right:8,left:0,bottom:0}}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="label" fontSize={10} minTickGap={14} interval="preserveStartEnd"/><YAxis width={48} fontSize={10} tickFormatter={v=>Intl.NumberFormat("vi-VN",{notation:"compact"}).format(Number(v))}/><Tooltip formatter={v=>formatVND(Number(v))}/><Legend wrapperStyle={{fontSize:11}}/><Line type="linear" dataKey="cash" name="Tiền khả dụng" stroke="#2F80ED" dot={false} strokeWidth={2}/><Line type="linear" dataKey="reserve" name="Quỹ dự phòng" stroke="#94a3b8" dot={false} strokeDasharray="4 4"/>{comparison.result&&<Line type="linear" dataKey="comparison" name="Kịch bản so sánh" stroke="#10b981" dot={false}/>}</LineChart></ResponsiveContainer></div>
        <p className="mt-2 text-xs text-slate-500">Biểu đồ hiển thị mốc năm. Các cảnh báo tính trên toàn bộ từng tháng.</p>
        <div className="mt-3 grid gap-2 lg:grid-cols-2">{result.goals.map(goal=><div className={S.card} key={goal.goalId}><div className="flex items-start justify-between gap-2"><p className="min-w-0 break-words text-sm font-bold text-slate-800">{goal.name}</p><span className="shrink-0 whitespace-nowrap text-xs text-slate-500">{dateAt(goal.month)}</span></div><dl data-dark-surface="goal-card-metrics" className={"mt-2 grid gap-1.5 sm:grid-cols-2 sm:gap-2 "+S.metrics}><PlannerAmountRow label="Giá dự kiến" value={formatVND(goal.target)}/><PlannerAmountRow label="Quỹ riêng" value={formatVND(goal.reserved)}/><PlannerAmountRow label="Từ ví" value={formatVND(goal.allocated)}/><PlannerAmountRow label="Còn thiếu" value={formatVND(goal.shortfall)} tone={goal.shortfall?"text-rose-700":"text-emerald-700"}/></dl></div>)}</div>
      </>}
    </section>
    <section className={panel}>
      <p className={S.eyebrow}>Kế hoạch của tôi</p><h2 className={"mt-1 "+title}>Kịch bản đã lưu & so sánh</h2>
      <p className="mt-1 text-xs text-slate-500">Lưu giả định cá nhân theo không gian tài chính, không lưu số dư thực tế. Mỗi lần mở dùng dữ liệu tài chính mới nhất.</p>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input aria-label="Tên kịch bản" className={field} placeholder="Ví dụ: Kế hoạch 5 năm" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/><button className={primary+" shrink-0 whitespace-nowrap"} disabled={busy||loading||!result||!name.trim()||!!savedError} onClick={()=>void save()}>Lưu kịch bản</button></div>
      {savedError&&<div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{savedError} <button className={button} onClick={()=>void reloadSaved()}>Thử lại</button></div>}
      {actionError&&<p role="alert" className="mt-3 text-sm text-rose-700">{actionError}</p>}
      {!savedError&&saved.length===0&&<p className="mt-3 text-sm text-slate-500">Chưa có kịch bản đã lưu.</p>}
      <div className="mt-3 space-y-2">{saved.map(row=><div key={row.id} className={S.card}><div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><span className="min-w-0 break-words text-sm font-black text-[#36536B]">{row.name}</span><div className="grid grid-cols-3 gap-1.5 sm:flex"><button className={button+" whitespace-nowrap"} disabled={busy} onClick={()=>{setPlan(row.assumptions);setActionError("");onSimulate();}}>Mở</button><button className={button+" whitespace-nowrap"} onClick={()=>setCompareId(previous=>previous===row.id?"":row.id)} aria-pressed={compareId===row.id}>{compareId===row.id?"Bỏ so sánh":"So sánh"}</button><button className={button+" whitespace-nowrap"} disabled={busy} onClick={()=>setDeleteId(row.id)}>Xóa</button></div></div>{deleteId===row.id&&<div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-700"><span>Xóa kịch bản này?</span><button className={button} disabled={busy} onClick={()=>void remove()}>Xác nhận</button><button className={button} disabled={busy} onClick={()=>setDeleteId(null)}>Hủy</button></div>}</div>)}</div>
      {comparison.error&&<p role="alert" className="mt-3 text-sm text-rose-700">{comparison.error}</p>}
      {comparison.result&&<div className="mt-3"><p className={S.eyebrow}>Kịch bản so sánh</p><div className="mt-2 grid grid-cols-2 gap-2"><Metric label="Tiền cuối kỳ" value={formatVND(comparison.result.endingCash)} tone="blue" icon={Wallet} note={"Kỳ hạn "+(comparison.result.points.length-1)+" tháng"}/><Metric label="Còn thiếu" value={formatVND(comparison.result.totalShortfall)} tone="rose" icon={ArrowUpRight} note="Cùng dữ liệu thực tế"/></div></div>}
    </section>
  </div>;
}
