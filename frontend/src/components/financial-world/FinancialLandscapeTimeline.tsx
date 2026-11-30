"use client";

import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react";
import { isValidYearMonth } from "@/src/lib/date/calendarDate";
import { recentLandscapeMonths, shiftLandscapeMonth } from "./financialLandscapeHistory";
import styles from "./FinancialLandscape.module.css";

export default function FinancialLandscapeTimeline({currentMonth,selectedMonth,onSelectMonth}: {
  currentMonth:string; selectedMonth:string|null; onSelectMonth:(month:string)=>void;
}) {
  const selected = selectedMonth && isValidYearMonth(selectedMonth) ? selectedMonth : null;
  const reference = selected && selected <= currentMonth ? selected : currentMonth;
  const previous = shiftLandscapeMonth(reference,-1);
  const next = shiftLandscapeMonth(reference,1);
  const choose = (month:string) => {
    if(isValidYearMonth(month)&&month<=currentMonth&&month>="0001-01")onSelectMonth(month);
  };
  return <nav aria-label="Dòng thời gian tài chính" data-landscape-timeline="true" className={styles.timeline}>
    <div className={styles.timelineTitle}><CalendarClock size={16} aria-hidden="true"/><strong>Lịch sử</strong></div>
    <div className={styles.timelineMonths}>
      {recentLandscapeMonths(currentMonth).map(month=><button key={month} type="button" aria-label={"Xem tháng "+month} aria-pressed={month===selected} data-landscape-timeline-month={month} onClick={()=>choose(month)} title={"Tháng "+month+" · kiểm tra dữ liệu khi chọn"}>
        {month.slice(5)}/{month.slice(2,4)}
      </button>)}
    </div>
    <div className={styles.timelineControls}>
      <button type="button" aria-label="Tháng trước" disabled={!previous} onClick={()=>previous&&choose(previous)}><ChevronLeft size={17} aria-hidden="true"/></button>
      <input type="month" aria-label="Chọn tháng lịch sử" min="0001-01" max={currentMonth} value={reference} onChange={event=>choose(event.currentTarget.value)}/>
      <button type="button" aria-label="Tháng sau" disabled={!next||next>currentMonth} onClick={()=>next&&choose(next)}><ChevronRight size={17} aria-hidden="true"/></button>
      <button type="button" data-landscape-present="true" aria-pressed={selected===currentMonth} onClick={()=>choose(currentMonth)}>Hiện tại</button>
    </div>
  </nav>;
}
