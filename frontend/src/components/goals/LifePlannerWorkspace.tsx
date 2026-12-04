"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarDays, ChartNoAxesCombined, RefreshCw, ShieldCheck, Target, Trash2 } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { defaultPlan, MAX_PLAN_EVENTS, MAX_PLAN_GOALS, MAX_PLAN_INPUT, parsePlanAssumptions, planMonth, simulateLifePlan, type PlanAssumptions, type PlanSnapshot } from "@/src/lib/goals/lifePlanner";
import { deleteLifePlan, loadPlannerSnapshot, loadSavedPlans, saveLifePlan, type PlannerScope, type SavedPlan } from "@/src/lib/goals/lifePlannerStorage";

const panel="rounded-3xl border border-[#DCE6EF] bg-white p-4 shadow-sm sm:p-6";
const button="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
const primary="min-h-11 rounded-xl bg-[#2F80ED] px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-600 disabled:opacity-50";
const field="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900";
const title="text-lg font-black text-[#36536B]";

function Metric({label,value,note}:{label:string;value:string;note?:string}){
  return <div className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50 p-3 sm:p-4"><p className="text-xs font-bold text-slate-500">{label}</p><p className="mt-2 break-words text-base font-black tabular-nums text-[#36536B] sm:text-xl">{value}</p>{note&&<p className="mt-1 text-xs text-slate-500">{note}</p>}</div>;
}
function NumberField({label,value,onChange,min,max,step=1}:{label:string;value:number;onChange:(value:number)=>void;min:number;max:number;step?:number}){
  return <label className="block text-sm font-bold text-slate-700">{label}<input className={field+" mt-1"} type="number" value={value} min={min} max={max} step={step} onChange={e=>onChange(e.target.valueAsNumber||0)}/></label>;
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
  const dateAt=(month:number|null)=>month===null?"Không phát sinh":month===0?"Hiện tại":planMonth(snapshot.asOfMonth,month);
  return <div className="space-y-4 pb-24 md:pb-0" data-life-planner="p11">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-wider text-[#2F80ED]">Mục tiêu & Kế hoạch dài hạn</p><h1 className="mt-1 text-2xl font-black text-[#36536B] sm:text-3xl">{mode==="plan"?"Kế hoạch tài chính":"Mô phỏng tài chính"}</h1></div>
        <button className={button+" inline-flex items-center gap-2"} disabled={loading} onClick={()=>void reload()}><RefreshCw size={16}/> Làm mới dữ liệu</button>
      </div>
      {loading&&<p className="mt-3 text-xs text-amber-700" role="status">Đang cập nhật dữ liệu thực tế; kết quả cũ chỉ để tham khảo.</p>}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Metric label="Tài sản ròng hiện tại" value={formatVND(snapshot.currentNetWorth)}/>
        <Metric label="Tiền khả dụng trong ví" value={formatVND(snapshot.currentCash)}/>
        <Metric label="Dư nợ hiện tại" value={formatVND(snapshot.totalDebt)}/>
        <Metric label="Thu trừ chi bình quân" value={formatVND(snapshot.averageIncome-snapshot.averageExpense)} note="6 tháng hoàn chỉnh gần nhất"/>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">Nguồn thu chi: {snapshot.observedFrom} – {snapshot.observedTo}. Có giao dịch trong {snapshot.observedMonths}/6 tháng; các tháng trống vẫn tính trong mẫu số. Kiểm tra và điều chỉnh giả định nếu dữ liệu chưa đủ hoặc có khoản trả nợ chưa ghi nhận.</p>
      <p className="mt-2 flex items-start gap-2 text-xs font-medium text-emerald-700"><ShieldCheck size={16} className="shrink-0"/> Chỉ mô phỏng tiền trong ví và quỹ tiết kiệm linh hoạt được xác minh. Không sửa số dư, nợ hay giao dịch. Tài sản đầu tư và Forex chỉ tham chiếu trong tài sản ròng hiện tại.</p>
    </section>
    {mode==="plan"?<section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className={title}><Target size={18} className="mr-2 inline"/> Kế hoạch cho mục tiêu hiện có</h2><button className={primary+" inline-flex items-center gap-2"} onClick={onSimulate}>Mô phỏng <ArrowRight size={16}/></button></div>
      <p className="mt-2 text-sm text-slate-500">Chọn mục tiêu và tháng cần hoàn thành. Những mục tiêu cùng tháng được phân bổ theo thứ tự lựa chọn.</p>
      {snapshot.goals.length===0?<p className="mt-4 text-sm text-slate-500">Bạn chưa có mục tiêu. Hãy thêm mục tiêu ở tab Mục tiêu.</p>:<div className="mt-4 space-y-3">
        {snapshot.goals.map(goal=>{
          const selected=plan.goals.find(g=>g.goalId===goal.id);
          const order=plan.goals.findIndex(g=>g.goalId===goal.id)+1;
          return <div key={goal.id} className="rounded-2xl border border-slate-200 p-3">
            <label className="flex items-start gap-2 font-bold text-slate-800"><input type="checkbox" className="mt-1 size-4" checked={!!selected} disabled={!selected&&plan.goals.length>=MAX_PLAN_GOALS} onChange={e=>patch("goals",e.target.checked?[...plan.goals,{goalId:goal.id,month:Math.min(12,plan.months)}]:plan.goals.filter(g=>g.goalId!==goal.id))}/><span className="min-w-0 break-words">{goal.name}{selected&&<span className="ml-2 text-xs text-blue-600">#{order}</span>}</span></label>
            <div className="mt-2 grid gap-2 text-xs text-slate-600 sm:grid-cols-3"><span>Đích: <b>{formatVND(goal.target)}</b></span><span>Tiến độ ghi nhận: <b>{formatVND(goal.recordedFunding)}</b></span><span>Quỹ riêng xác minh: <b>{formatVND(goal.verifiedReserved)}</b></span></div>
            <p className="mt-2 text-xs text-slate-500">{goal.note}</p>
            {selected&&<div className="mt-3 max-w-60"><NumberField label="Tháng thực hiện kể từ hiện tại" value={selected.month} min={1} max={plan.months} onChange={value=>patch("goals",plan.goals.map(g=>g.goalId===goal.id?{...g,month:value}:g))}/></div>}
          </div>;
        })}
        {plan.goals.some(g=>!snapshot.goals.some(goal=>goal.id===g.goalId))&&<button className={button} onClick={()=>patch("goals",plan.goals.filter(g=>snapshot.goals.some(goal=>goal.id===g.goalId)))}>Bỏ mục tiêu đã xóa khỏi kịch bản</button>}
      </div>}
    </section>:<section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={title}>Giả định mô phỏng</h2><button className={button} onClick={()=>{setPlan(defaultPlan(snapshot));setActionError("");}}>Dùng dữ liệu thực tế</button></div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <NumberField label="Thời hạn (tháng, 12–360)" value={plan.months} min={12} max={360} onChange={value=>patch("months",value)}/>
        <CurrencyInput label="Thu nhập mỗi tháng" value={String(plan.monthlyIncome)} onChange={raw=>patch("monthlyIncome",Number(raw))}/>
        <CurrencyInput label="Chi phí mỗi tháng (gồm tiền trả nợ)" value={String(plan.monthlyExpense)} onChange={raw=>patch("monthlyExpense",Number(raw))}/>
        <NumberField label="Tăng thu nhập giả định/năm (%)" value={plan.incomeGrowthPct} min={-50} max={30} step={0.1} onChange={value=>patch("incomeGrowthPct",value)}/>
        <NumberField label="Lạm phát giả định/năm (%)" value={plan.inflationPct} min={0} max={20} step={0.1} onChange={value=>patch("inflationPct",value)}/>
        <NumberField label="Tăng trưởng tiền khả dụng/năm (%)" value={plan.cashYieldPct} min={-20} max={20} step={0.1} onChange={value=>patch("cashYieldPct",value)}/>
        <NumberField label="Quỹ dự phòng (tháng chi phí)" value={plan.reserveMonths} min={0} max={24} onChange={value=>patch("reserveMonths",value)}/>
      </div>
      <p className="mt-3 text-xs text-slate-500">Các tỷ lệ trên là giả định do bạn nhập, mặc định 0%. Lạm phát áp dụng vào chi phí và giá mục tiêu. Mô phỏng không tự tính lãi vay, thay đổi tài sản đầu tư, thuế hay phí; hãy đưa khoản dự kiến vào chi phí hoặc sự kiện.</p>
      <div className="mt-5 border-t border-slate-100 pt-4"><h3 className="font-black text-slate-700"><CalendarDays size={17} className="mr-2 inline"/> Sự kiện cuộc sống</h3>
        <p className="mt-1 text-xs text-slate-500">Thêm khoản thu/chi một lần như học phí, mua xe, thưởng hoặc chi phí đột xuất. Không khai báo lại khoản đã chọn trong mục tiêu.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold text-slate-700">Tên sự kiện<input className={field+" mt-1"} maxLength={100} value={eventName} onChange={e=>setEventName(e.target.value)} placeholder="Ví dụ: Học phí"/></label>
          <label className="text-sm font-bold text-slate-700">Loại<select className={field+" mt-1"} value={eventKind} onChange={e=>setEventKind(e.target.value==="income"?"income":"expense")}><option value="expense">Chi một lần</option><option value="income">Thu một lần</option></select></label>
          <NumberField label="Tháng phát sinh" value={eventMonth} min={1} max={Math.max(1,plan.months)} onChange={setEventMonth}/>
          <CurrencyInput label="Số tiền tại tháng phát sinh" value={eventAmount} onChange={setEventAmount}/>
        </div>
        <button className={button+" mt-3"} disabled={plan.events.length>=MAX_PLAN_EVENTS||Number(eventAmount)>MAX_PLAN_INPUT} onClick={addEvent}>Thêm sự kiện</button>
        <div className="mt-3 space-y-2">{plan.events.map(e=><div key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm"><span className="min-w-0 break-words">{e.name} · tháng {e.month} · {e.kind==="income"?"+":"−"}{formatVND(e.amount)}</span><button type="button" aria-label={"Bỏ sự kiện "+e.name} onClick={()=>patch("events",plan.events.filter(item=>item.id!==e.id))} className={button}><Trash2 size={15}/></button></div>)}</div>
      </div>
    </section>}
    <section className={panel} data-life-planner-results>
      <h2 className={title}><ChartNoAxesCombined size={18} className="mr-2 inline"/> Kết quả dự kiến</h2>
      {projection.error&&<p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{projection.error}</p>}
      {result&&<>
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Metric label="Tiền khả dụng cuối kỳ" value={formatVND(result.endingCash)}/>
          <Metric label="Mức thấp nhất" value={formatVND(result.minimumCash)} note={"Âm tiền lần đầu: "+dateAt(result.firstDeficit)}/>
          <Metric label="Thiếu hụt mục tiêu" value={formatVND(result.totalShortfall)}/>
          <Metric label="Lần đầu dưới quỹ dự phòng" value={dateAt(result.firstReserveBreach)}/>
        </div>
        {(result.firstDeficit!==null||result.totalShortfall>0)&&<p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">Kịch bản chưa đủ tiền. Hãy điều chỉnh thời hạn, thu chi hoặc mục tiêu. Không giả định tự động vay thêm.</p>}
        <div className="mt-4 h-64 w-full min-w-0" role="img" aria-label="Biểu đồ tiền khả dụng theo năm"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="label" fontSize={11}/><YAxis fontSize={11} tickFormatter={v=>Intl.NumberFormat("vi-VN",{notation:"compact"}).format(Number(v))}/><Tooltip formatter={v=>formatVND(Number(v))}/><Legend/><Line type="linear" dataKey="cash" name="Tiền khả dụng" stroke="#2F80ED" dot={false} strokeWidth={2}/><Line type="linear" dataKey="reserve" name="Quỹ dự phòng" stroke="#94a3b8" dot={false} strokeDasharray="4 4"/>{comparison.result&&<Line type="linear" dataKey="comparison" name="Kịch bản so sánh" stroke="#10b981" dot={false}/>}</LineChart></ResponsiveContainer></div>
        <p className="mt-2 text-xs text-slate-500">Biểu đồ hiển thị mốc năm. Các cảnh báo tính trên toàn bộ từng tháng.</p>
        <div className="mt-3 space-y-2">{result.goals.map(goal=><div className="rounded-2xl border border-slate-100 p-3" key={goal.goalId}><p className="break-words font-bold text-slate-800">{goal.name} · {dateAt(goal.month)}</p><div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-4"><span>Giá dự kiến: <b>{formatVND(goal.target)}</b></span><span>Quỹ riêng: <b>{formatVND(goal.reserved)}</b></span><span>Phân bổ từ ví: <b>{formatVND(goal.allocated)}</b></span><span className={goal.shortfall?"text-rose-700":"text-emerald-700"}>Còn thiếu: <b>{formatVND(goal.shortfall)}</b></span></div></div>)}</div>
      </>}
    </section>
    <section className={panel}>
      <h2 className={title}>Kịch bản đã lưu & so sánh</h2>
      <p className="mt-1 text-xs text-slate-500">Lưu giả định cá nhân theo không gian tài chính, không lưu số dư thực tế. Mỗi lần mở dùng dữ liệu tài chính mới nhất.</p>
      <div className="mt-3 flex flex-wrap gap-2"><input aria-label="Tên kịch bản" className={field+" flex-1 min-w-32"} placeholder="Ví dụ: Kế hoạch 5 năm" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/><button className={primary} disabled={busy||loading||!result||!name.trim()||!!savedError} onClick={()=>void save()}>Lưu kịch bản</button></div>
      {savedError&&<div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="alert">{savedError} <button className={button} onClick={()=>void reloadSaved()}>Thử lại</button></div>}
      {actionError&&<p role="alert" className="mt-3 text-sm text-rose-700">{actionError}</p>}
      {!savedError&&saved.length===0&&<p className="mt-3 text-sm text-slate-500">Chưa có kịch bản đã lưu.</p>}
      <div className="mt-3 space-y-2">{saved.map(row=><div key={row.id} className="rounded-xl border border-slate-100 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words text-sm font-bold text-slate-800">{row.name}</span><div className="flex flex-wrap gap-1"><button className={button} disabled={busy} onClick={()=>{setPlan(row.assumptions);setActionError("");onSimulate();}}>Mở</button><button className={button} onClick={()=>setCompareId(previous=>previous===row.id?"":row.id)} aria-pressed={compareId===row.id}>{compareId===row.id?"Bỏ so sánh":"So sánh"}</button><button className={button} disabled={busy} onClick={()=>setDeleteId(row.id)}>Xóa</button></div></div>{deleteId===row.id&&<div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rose-700"><span>Xóa kịch bản này?</span><button className={button} disabled={busy} onClick={()=>void remove()}>Xác nhận</button><button className={button} disabled={busy} onClick={()=>setDeleteId(null)}>Hủy</button></div>}</div>)}</div>
      {comparison.error&&<p role="alert" className="mt-3 text-sm text-rose-700">{comparison.error}</p>}
      {comparison.result&&<div className="mt-3 grid grid-cols-2 gap-2"><Metric label="Kịch bản so sánh: tiền cuối kỳ" value={formatVND(comparison.result.endingCash)} note={"Kỳ hạn "+(comparison.result.points.length-1)+" tháng"}/><Metric label="Kịch bản so sánh: thiếu mục tiêu" value={formatVND(comparison.result.totalShortfall)} note="Dùng chung dữ liệu thực tế hiện tại"/></div>}
    </section>
  </div>;
}
