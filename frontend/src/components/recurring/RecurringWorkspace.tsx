"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import { CalendarDays,ChartNoAxesCombined,Repeat2 } from "lucide-react";
import RecurringMoneyPage from "./RecurringMoneyPage";

const FinancialCalendarWorkspace=dynamic(()=>import("./FinancialCalendarWorkspace"),{ssr:false,loading:()=> <p role="status" className="rounded-2xl bg-white p-4 text-sm text-[#71879A]">Đang mở lịch tài chính…</p>});
type Tab="recurring"|"calendar"|"cash";
const tabs=[["recurring","Định kỳ",Repeat2],["calendar","Lịch tài chính",CalendarDays],["cash","Dòng tiền",ChartNoAxesCombined]] as const;
export default function RecurringWorkspace(){
  const [tab,setTab]=useState<Tab>("recurring");
  const [focusScheduleId,setFocusScheduleId]=useState("");
  function manage(id:string){
    setFocusScheduleId(id);
    setTab("recurring");
  }
  function navigate(next:Tab){
    setFocusScheduleId("");
    setTab(next);
  }
  return <div className="min-w-0 space-y-3 md:space-y-5" data-recurring-workspace="p12">
    <nav aria-label="Định kỳ và lịch tài chính" className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-1 rounded-2xl border border-[#DCE8F1] bg-[#F8FBFE] p-1 shadow-sm sm:grid-cols-3">
      {tabs.map(([id,caption,Icon])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>navigate(id)} className={"inline-flex min-h-11 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1 text-[clamp(10px,3vw,12px)] font-black sm:gap-2 sm:text-sm "+(tab===id?"bg-linear-to-r from-[#2F80ED] to-[#17A9D4] text-white shadow-sm":"text-[#60778D] hover:bg-[#EAF3FC]")}><Icon size={15} className="hidden shrink-0 sm:inline"/>{caption}</button>)}
    </nav>
    {tab==="recurring"?<RecurringMoneyPage focusScheduleId={focusScheduleId}/>:<FinancialCalendarWorkspace mode={tab} onManage={manage}/>}
  </div>;
}
