/** P16 illustrative city scale, not a property portfolio or wealth score.
 * Growth is measured against the initial available cash and normalized by
 * max(abs(initial cash), initial reserve, 1 million VND). The floor avoids
 * exaggerated percentages for near-zero balances. Only bounded geometry
 * tokens, never actual money, enter the renderer.
 */
export type TwinCityLevel=0|1|2|3|4|5|6;
export const TWIN_CITY_LABELS=["Thu hẹp","Làng nhỏ","Khu dân cư","Thị trấn","Đô thị","Thành phố","Đô thị phát triển"] as const;
export type TwinCity={level:TwinCityLevel;change:number;relativeChange:number};
export function getTwinCity(startCash:number,startReserve:number,cash:number):TwinCity|null{
  if(![startCash,startReserve,cash].every(Number.isFinite)||startReserve<0)return null;
  const change=cash-startCash;
  const relativeChange=change/Math.max(Math.abs(startCash),startReserve,1_000_000);
  if(!Number.isFinite(change)||!Number.isFinite(relativeChange))return null;
  const level:TwinCityLevel=cash<0||relativeChange<-.1?0:relativeChange<.05?1:relativeChange<.25?2:relativeChange<.75?3:relativeChange<1.5?4:relativeChange<3?5:6;
  return {level,change,relativeChange};
}
export function isTwinCityLevel(value:unknown):value is TwinCityLevel{
  return typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=6;
}
// Both WebGL and SVG use the same sites, heights, colors and count. The site
// replaces the decorative alpine massif in simulation only; existing asset
// regions retain their original semantics.
export const TWIN_CITY_SITES=[[-.25,-2.35],[-1.65,-2.35],[1.15,-2.35],[-1.65,-3.55],[-.25,-3.55],[1.15,-3.55],[-.95,-1.15],[.55,-1.15]] as const;
const heights=[
  [.22],
  [.68],
  [.75,.64,.88],
  [1.35,.86,1.16,1.06],
  [2.0,1.32,1.62,1.42,2.25],
  [2.8,1.65,2.25,1.95,3.1,2.45],
  [3.4,2.2,2.85,2.45,3.8,3.05,1.7,2.1],
] as const;
export type TwinCityBuilding={index:number;x:number;z:number;height:number;width:number;depth:number;kind:"site"|"house"|"tower";color:string};
export function twinCityBuildings(level:TwinCityLevel):TwinCityBuilding[]{
  if(!isTwinCityLevel(level))return [];
  return heights[level].map((height,index)=>{
    const [x,z]=TWIN_CITY_SITES[index];
    const kind=level===0?"site":height<1.1?"house":"tower";
    return {index,x,z,height,width:kind==="site"?1:kind==="house"?.91:.84,depth:kind==="site"?.88:kind==="house"?.82:.87,kind,
      color:kind==="site"?"#b7a791":kind==="house"?"#f4e4c2":index%3===0?"#80b6d1":index%3===1?"#a7c8d9":"#83a9bb"};
  });
}
