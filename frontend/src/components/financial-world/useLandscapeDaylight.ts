"use client";

import {useSyncExternalStore} from "react";
import {DAYLIGHT_NOON,resolveDaylightMinute,type LandscapeDaylightMode} from "./landscapeDaylight";

export function localLandscapeMinute(){
  const now=new Date();
  return now.getHours()*60+now.getMinutes();
}
const noon=()=>DAYLIGHT_NOON;
const noSubscription=()=>()=>{};

/** One minute-boundary notification only in auto mode and visible tabs.
 * No extra animation loop, no GPU wake loop, no geolocation or persisted data.
 * Visibility/focus also refresh after clock or time-zone changes. */
export function subscribeLandscapeMinute(notify:()=>void){
  let timer:ReturnType<typeof setTimeout>|undefined;
  let closed=false;
  const cancel=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
  const schedule=()=>{
    cancel();
    if(closed||document.visibilityState!=="visible")return;
    timer=setTimeout(()=>{timer=undefined;refresh();},60000-(Date.now()%60000)+20);
  };
  const refresh=()=>{if(closed)return;if(document.visibilityState==="visible")notify();schedule();};
  document.addEventListener("visibilitychange",refresh);
  window.addEventListener("focus",refresh);
  schedule();
  return ()=>{closed=true;cancel();document.removeEventListener("visibilitychange",refresh);window.removeEventListener("focus",refresh);};
}

export function useLandscapeDaylight(mode:LandscapeDaylightMode){
  const minute=useSyncExternalStore(mode==="auto"?subscribeLandscapeMinute:noSubscription,mode==="auto"?localLandscapeMinute:noon,noon);
  return resolveDaylightMinute(mode,minute);
}
