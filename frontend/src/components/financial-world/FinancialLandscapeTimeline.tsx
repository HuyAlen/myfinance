"use client";

import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Maximize, Minimize } from "lucide-react";
import type { RefCallback } from "react";
import { isValidYearMonth } from "@/src/lib/date/calendarDate";
import { recentLandscapeMonths, shiftLandscapeMonth } from "./financialLandscapeHistory";
import styles from "./FinancialLandscape.module.css";

export default function FinancialLandscapeTimeline({currentMonth,selectedMonth,onSelectMonth,disabled=false,immersive,immersiveButtonRef}: {
  currentMonth:string; selectedMonth:string|null; onSelectMonth:(month:string)=>void;
  disabled?:boolean;
  immersive?:{active:boolean;available:boolean;toggle:()=>void};
  immersiveButtonRef?:RefCallback<HTMLButtonElement>;
}) {
  const selected = selectedMonth && isValidYearMonth(selectedMonth) ? selectedMonth : null;
  const reference = selected && selected <= currentMonth ? selected : currentMonth;
  const previous = shiftLandscapeMonth(reference,-1);
  const next = shiftLandscapeMonth(reference,1);
  const choose = (month:string) => {
    if(!disabled&&isValidYearMonth(month)&&month<=currentMonth&&month>="0001-01")onSelectMonth(month);
  };
  return <nav aria-label="Dòng thời gian tài chính" data-landscape-timeline="true" className={styles.timeline}>
    <details className={styles.timelineHistory} data-landscape-history-disclosure="true">
      <summary className={styles.timelineSummary} aria-label="Lịch sử tài chính"><CalendarClock size={16} aria-hidden="true"/><span>Lịch sử · {reference.slice(5)}/{reference.slice(0,4)}</span><ChevronDown size={14} aria-hidden="true"/></summary>
      <div className={styles.timelinePanel}>
    <div className={styles.timelineMonths}>
      {recentLandscapeMonths(currentMonth).map(month=><button key={month} type="button" aria-label={"Xem tháng "+month} aria-pressed={month===selected} disabled={disabled} data-landscape-timeline-month={month} onClick={()=>choose(month)} title={"Tháng "+month+" · kiểm tra dữ liệu khi chọn"}>
        {month.slice(5)}/{month.slice(2,4)}
      </button>)}
    </div>
    <div className={styles.timelineControls}>
      <button type="button" aria-label="Tháng trước" disabled={disabled||!previous} onClick={()=>previous&&choose(previous)}><ChevronLeft size={17} aria-hidden="true"/></button>
      <input type="month" aria-label="Chọn tháng lịch sử" min="0001-01" max={currentMonth} value={reference} disabled={disabled} onChange={event=>choose(event.currentTarget.value)}/>
      <button type="button" aria-label="Tháng sau" disabled={disabled||!next||next>currentMonth} onClick={()=>next&&choose(next)}><ChevronRight size={17} aria-hidden="true"/></button>
      <button type="button" data-landscape-present="true" aria-pressed={selected===currentMonth} disabled={disabled} onClick={()=>choose(currentMonth)}>Hiện tại</button>
    </div>
      </div>
    </details>
    {immersive && <button ref={immersiveButtonRef} type="button" data-landscape-immersive-toggle="true" className={styles.immersiveToggle} aria-label={immersive.active?"Thoát toàn màn hình":"Toàn màn hình"} aria-pressed={immersive.active} disabled={!immersive.active&&!immersive.available} title={immersive.active?"Thoát toàn màn hình (Esc)":"Toàn màn hình trong ứng dụng"} onClick={immersive.toggle}>
        {immersive.active?<Minimize size={17} aria-hidden="true"/>:<Maximize size={17} aria-hidden="true"/>}
        <span>{immersive.active?"Thu nhỏ":"Toàn màn hình"}</span>
      </button>}
  </nav>;
}
