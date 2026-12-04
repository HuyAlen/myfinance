import type { CSSProperties } from "react";
import { plannerValueFontSize } from "./plannerValueSizing";

/**
 * Never abbreviate, truncate or break a monetary amount. Fit ordinary amounts
 * to their actual card width; exceptionally long values retain exact text and
 * can scroll inside their own value area, not the finance page.
 */
export function PlannerValue({value,className="",compact=false}:{value:string;className?:string;compact?:boolean}){
  const fontSize=plannerValueFontSize(value,compact);
  return <div className="min-w-0" style={{containerType:"inline-size"}}>
    <span data-p11-value title={value} tabIndex={0}
      className={"block max-w-full overflow-x-auto whitespace-nowrap leading-tight tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 "+className}
      style={{fontSize} as CSSProperties}>{value}</span>
  </div>;
}
export function PlannerAmountRow({label,value,tone="text-[#36536B]",horizontal=false}:{label:string;value:string;tone?:string;horizontal?:boolean}){
  return <div data-p11-amount-row className={"grid min-w-0 grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] items-baseline gap-x-2 "+(horizontal?"":"sm:block")}>
    <dt className="text-[10px] font-bold uppercase leading-tight tracking-wide text-[#61788F] sm:text-[10px]">{label}</dt>
    <dd className={"min-w-0 text-right "+(horizontal?"":"sm:mt-1 sm:text-left")}><PlannerValue value={value} compact className={"font-black "+tone}/></dd>
  </div>;
}
