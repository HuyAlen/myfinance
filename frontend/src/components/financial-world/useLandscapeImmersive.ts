"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useImmersiveShell } from "../layout/ImmersiveShellProvider";

/** Keep the same scene and controls mounted. AppShell owns the single scroll
 * container; this page owns only its temporary presentation request. */
export function useLandscapeImmersive() {
  const shell=useImmersiveShell();
  const active=shell?.active??false;
  const available=shell?.available??false;
  const enter=shell?.enter;
  const exit=shell?.exit;
  const buttonRef=useRef<HTMLButtonElement>(null);
  const toggle=useCallback(()=>{
    if(active)exit?.();
    else if(available)enter?.();
  },[active,available,enter,exit]);

  // The request cannot survive route unmount (including sign-out).
  useLayoutEffect(()=>()=>{exit?.();},[exit]);

  useEffect(()=>{
    if(!active||!exit)return;
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key!=="Escape"||event.defaultPrevented||event.isComposing)return;
      event.preventDefault();
      exit();
      buttonRef.current?.focus({preventScroll:true});
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>document.removeEventListener("keydown",onKeyDown);
  },[active,exit]);

  return { supported:shell!==null,active,available,toggle,buttonRef };
}
