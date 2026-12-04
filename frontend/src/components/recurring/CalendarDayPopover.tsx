"use client";

import { useLayoutEffect,useRef,type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarDays,X } from "lucide-react";
import { placeCalendarDayPopup,type CalendarPopupRect } from "@/src/lib/recurring/calendarDayPopoverPlacement";

function visibleBounds(anchor:HTMLButtonElement):CalendarPopupRect{
  const viewport=window.visualViewport;
  const left=viewport?.offsetLeft??0;
  const top=viewport?.offsetTop??0;
  const bounds={left,top,right:left+(viewport?.width??window.innerWidth),bottom:top+(viewport?.height??window.innerHeight)};
  const main=anchor.closest("main");
  if(main){
    const clip=main.getBoundingClientRect();
    bounds.left=Math.max(bounds.left,clip.left);
    bounds.top=Math.max(bounds.top,clip.top);
    bounds.right=Math.min(bounds.right,clip.right);
    bounds.bottom=Math.min(bounds.bottom,clip.bottom);
  }
  // The fixed mobile navigation is a sibling of the finance scroll owner.
  // Exclude it only while actually visible (including scroll-hide transforms).
  const nav=document.querySelector<HTMLElement>(".finance-bottom-nav");
  if(nav?.getClientRects().length){
    const rect=nav.getBoundingClientRect();
    if(rect.width>0&&rect.height>0&&rect.right>bounds.left&&rect.left<bounds.right&&rect.top<bounds.bottom&&rect.bottom>=bounds.bottom){
      bounds.bottom=Math.max(bounds.top,rect.top);
    }
  }
  return bounds;
}

export default function CalendarDayPopover({anchor,title,count,onDismiss,children}:{
  anchor:HTMLButtonElement;title:string;count:number;onDismiss:()=>void;children:ReactNode;
}){
  const popupRef=useRef<HTMLDivElement>(null);
  const surfaceRef=useRef<HTMLDivElement>(null);
  const arrowRef=useRef<HTMLSpanElement>(null);
  const closeRef=useRef<HTMLButtonElement>(null);

  function closeAndRestore(){
    onDismiss();
    if(anchor.isConnected)anchor.focus({preventScroll:true});
  }

  useLayoutEffect(()=>{
    const popup=popupRef.current;
    const surface=surfaceRef.current;
    const arrow=arrowRef.current;
    if(!popup||!surface||!arrow)return;
    let frame=0;
    function position(){
      if(!popup||!surface||!arrow)return false;
      const placement=anchor.isConnected?placeCalendarDayPopup(anchor.getBoundingClientRect(),visibleBounds(anchor)):null;
      if(!placement){
        popup.style.visibility="hidden";
        onDismiss();
        return false;
      }
      popup.style.left=placement.left+"px";
      popup.style.top=placement.top+"px";
      popup.style.width=placement.width+"px";
      popup.style.transform=placement.placement==="top"?"translateY(-100%)":"none";
      popup.dataset.placement=placement.placement;
      surface.style.maxHeight=placement.maxHeight+"px";
      arrow.style.left=(placement.arrowX-6)+"px";
      arrow.style.top=placement.placement==="bottom"?"-6px":"auto";
      arrow.style.bottom=placement.placement==="top"?"-6px":"auto";
      arrow.style.display=placement.placement==="overlap"?"none":"block";
      popup.style.visibility="visible";
      return true;
    }
    function schedulePosition(){
      if(frame)cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{frame=0;position();});
    }
    function onScroll(event:Event){
      if(event.target instanceof Node&&popup?.contains(event.target))return;
      schedulePosition();
    }
    function outside(event:Event){
      const target=event.target;
      if(target instanceof Node&&(popup?.contains(target)||anchor.contains(target)))return;
      onDismiss();
    }
    function onKey(event:KeyboardEvent){
      if(event.key!=="Escape")return;
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
      if(anchor.isConnected)anchor.focus({preventScroll:true});
    }

    if(!position())return;
    closeRef.current?.focus({preventScroll:true});
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("focusin",outside,true);
    document.addEventListener("keydown",onKey,true);
    window.addEventListener("scroll",onScroll,true);
    window.addEventListener("resize",schedulePosition);
    const viewport=window.visualViewport;
    viewport?.addEventListener("resize",schedulePosition);
    viewport?.addEventListener("scroll",schedulePosition);
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(schedulePosition):null;
    observer?.observe(anchor);
    const main=anchor.closest("main");
    if(main)observer?.observe(main);
    return()=>{
      if(frame)cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("pointerdown",outside,true);
      document.removeEventListener("focusin",outside,true);
      document.removeEventListener("keydown",onKey,true);
      window.removeEventListener("scroll",onScroll,true);
      window.removeEventListener("resize",schedulePosition);
      viewport?.removeEventListener("resize",schedulePosition);
      viewport?.removeEventListener("scroll",schedulePosition);
    };
  },[anchor,onDismiss]);

  // Portal avoids clipping inside the calendar and the authenticated scroll
  // container. This view is loaded client-only by RecurringWorkspace.
  return createPortal(
    <div ref={popupRef} id="p12-selected-day-detail" role="dialog"
      aria-labelledby="p12-calendar-popup-title" aria-modal={false}
      data-p12-day-popover className="pointer-events-none fixed z-[75] min-w-0"
      style={{visibility:"hidden"}}>
      <span ref={arrowRef} aria-hidden="true" className="absolute size-3 rotate-45 border border-[#DCE8F1] bg-white"/>
      <div ref={surfaceRef} className="pointer-events-auto relative z-10 min-w-0 overflow-y-auto overscroll-contain rounded-2xl border border-[#DCE8F1] bg-white shadow-[0_14px_45px_rgba(45,76,102,0.20)]">
        <div className="sticky top-0 z-10 flex min-w-0 items-center gap-2 border-b border-[#E4ECF3] bg-[#F8FBFE] px-3 py-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF3FC] text-[#2F80ED]"><CalendarDays size={17}/></span>
          <div className="min-w-0 flex-1">
            <h3 id="p12-calendar-popup-title" className="text-sm font-black text-[#294A66]">{title}</h3>
            <p className="text-[11px] font-medium text-[#71879A]">{count} sự kiện</p>
          </div>
          <button type="button" ref={closeRef} aria-label="Đóng chi tiết ngày"
            onClick={closeAndRestore} className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE8F1] bg-white text-[#60778D] hover:bg-[#EAF3FC] focus-visible:outline-2 focus-visible:outline-[#2F80ED]"><X size={17}/></button>
        </div>
        <div className="grid min-w-0 gap-2 p-2.5 sm:p-3">{children}</div>
      </div>
    </div>,document.body);
}
