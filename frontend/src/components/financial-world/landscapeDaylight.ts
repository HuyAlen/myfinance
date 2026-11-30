import {getLandscapeWeatherPalette,type LandscapeWeather} from "./financialLandscapeWeather";

/** Artistic local-clock cycle, not astronomical sunrise or a finance signal. */
export type LandscapeDaylightMode="auto"|"day"|"night";
export type LandscapeDaylightPhase="dawn"|"day"|"dusk"|"night";
export const DAYLIGHT_NOON=720;
export const DAYLIGHT_MODES:readonly LandscapeDaylightMode[]=["auto","day","night"];
export const DAYLIGHT_MODE_LABELS:Record<LandscapeDaylightMode,string>={auto:"Tự động",day:"Ban ngày",night:"Ban đêm"};
export const DAYLIGHT_PHASE_LABELS:Record<LandscapeDaylightPhase,string>={dawn:"Bình minh",day:"Ban ngày",dusk:"Hoàng hôn",night:"Ban đêm"};
export function normalizeDaylightMinute(minute:number):number{
  return Number.isFinite(minute)?((Math.floor(minute)%1440)+1440)%1440:DAYLIGHT_NOON;
}
export function resolveDaylightMinute(mode:LandscapeDaylightMode,localMinute:number):number{
  return mode==="day"?DAYLIGHT_NOON:mode==="night"?0:normalizeDaylightMinute(localMinute);
}
const smooth=(x:number)=>x*x*(3-2*x);
export function getLandscapeDaylight(minute:number){
  const time=normalizeDaylightMinute(minute);
  let day=0,phase:LandscapeDaylightPhase="night";
  if(time>=300&&time<450){phase="dawn";day=smooth((time-300)/150);}
  else if(time>=450&&time<1020){phase="day";day=1;}
  else if(time>=1020&&time<1170){phase="dusk";day=1-smooth((time-1020)/150);}
  const night=1-day,warmth=Math.sin(Math.PI*day)*(phase==="dawn"||phase==="dusk"?1:0);
  return {minute:time,phase,day,night,warmth};
}
/** Preserve the exact original P5 colors when the mix is zero. */
export function mixDaylightColor(from:string,to:string,amount:number){
  const ratio=Math.max(0,Math.min(1,Number.isFinite(amount)?amount:0));
  if(ratio===0)return from;if(ratio===1)return to;
  const a=Number.parseInt(from.slice(1),16),b=Number.parseInt(to.slice(1),16);
  const channels=[16,8,0].map(shift=>Math.round(((a>>shift)&255)*(1-ratio)+((b>>shift)&255)*ratio).toString(16).padStart(2,"0"));
  return "#"+channels.join("");
}

/** Time and weather compose, never replace the finance-derived weather
 * category. Rain visibility and cloud density stay exactly as P5 defines. */
export function getLandscapeDaylightPalette(weather:LandscapeWeather,minute:number){
  const base=getLandscapeWeatherPalette(weather),light=getLandscapeDaylight(minute);
  const {night,warmth,day}=light;
  const tint=(color:string,dark:string,warm:string)=>mixDaylightColor(mixDaylightColor(color,dark,night*.88),warm,warmth*.52);
  const sky=[
    tint(base.sky[0],"#101e3d","#d391b0"),
    tint(base.sky[1],"#24385b","#f2ae92"),
    tint(base.sky[2],"#52647b","#f9d6a4"),
  ];
  return {...base,...light,sky,
    sunOpacity:base.sunOpacity*day,
    moonOpacity:night*(1-base.cloudOpacity*.72),
    starOpacity:base.rain?0:night*(1-base.cloudOpacity*.72),
    cloudColor:tint(base.cloudColor,"#6d829f","#f3bea7"),
    hemisphereColor:tint(base.hemisphereColor,"#98b8ef","#ffe2c5"),
    hemisphereIntensity:base.hemisphereIntensity*(1-night*.42),
    keyColor:tint(base.keyColor,"#9ab7f5","#ffc78a"),
    keyIntensity:base.keyIntensity*(1-night*.76),
    fillColor:tint(base.fillColor,"#9fc5ff","#ebc2ce"),
    fillIntensity:base.fillIntensity*(1-night*.36),
    environmentIntensity:base.environmentIntensity*(1-night*.68),
    windowIntensity:.17+night*1.65,
    lampStrength:night,
  };
}
