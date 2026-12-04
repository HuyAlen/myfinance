"use client";
import dynamic from "next/dynamic";
import { usePathname,useRouter,useSearchParams } from "next/navigation";
import { useState } from "react";
import GoalsPage from "./GoalsPage";

const LifePlannerWorkspace=dynamic(()=>import("./LifePlannerWorkspace"),{ssr:false,loading:()=> <p role="status" className="rounded-2xl bg-white p-4 text-sm text-slate-500">Đang mở kế hoạch tài chính…</p>});
type Tab="goals"|"plan"|"simulation";
export function resolveGoalsWorkspaceTab(search:Pick<URLSearchParams,"get">):Tab{
  // Canonical goal focus/create always win over an optional planner tab.
  if(search.get("goalId")||search.get("action")==="create")return "goals";
  const tab=search.get("tab");
  return tab==="plan"||tab==="simulation"?tab:"goals";
}
export default function GoalsWorkspace(){
  const search=useSearchParams();
  const pathname=usePathname();
  const router=useRouter();
  const tab=resolveGoalsWorkspaceTab(search);
  const [hasOpenedPlanner,setHasOpenedPlanner]=useState(tab!=="goals");
  function navigate(next:Tab){
    if(next!=="goals")setHasOpenedPlanner(true);
    const params=new URLSearchParams(search.toString());
    params.delete("goalId");params.delete("action");params.delete("quickActionMode");
    if(next==="goals")params.delete("tab");else params.set("tab",next);
    const query=params.toString();
    router.push(query?pathname+"?"+query:pathname,{scroll:false});
  }
  return <div className="min-w-0 space-y-4" data-goals-workspace="p11">
    <nav aria-label="Mục tiêu và kế hoạch" className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1fr)] gap-1 rounded-2xl border border-[#DCE6EF] bg-[#F8FBFF] p-1 shadow-[0_3px_10px_rgba(54,83,107,0.05)] sm:grid-cols-3">
      {([["goals","Mục tiêu"],["plan","Kế hoạch dài hạn"],["simulation","Mô phỏng"]] as const).map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>navigate(id)} className={"min-h-11 min-w-0 whitespace-nowrap rounded-xl px-1 py-2 text-[clamp(10px,3vw,12px)] font-black leading-tight sm:px-2 sm:text-sm "+(tab===id?"bg-[#2F80ED] text-white shadow-[0_3px_10px_rgba(47,128,237,0.20)]":"text-[#61788F] hover:bg-[#EDF3F8]")}>{label}</button>)}
    </nav>
    {tab==="goals"&&<GoalsPage/>}
    {(tab!=="goals"||hasOpenedPlanner)&&<div hidden={tab==="goals"}><LifePlannerWorkspace mode={tab==="plan"?"plan":"simulation"} onSimulate={()=>navigate("simulation")}/></div>}
  </div>;
}
