import { useId } from "react";
import { filledLandscapeSlots, type LandscapeVisual } from "./financialLandscapeVisual";
import { isTwinCityLevel,twinCityBuildings,type TwinCityLevel } from "./financialWorldCity";
import type { LandscapeWeather } from "./financialLandscapeWeather";
import { DAYLIGHT_NOON, getLandscapeDaylightPalette, mixDaylightColor } from "./landscapeDaylight";
import LandscapeNightSky from "./LandscapeNightSky";
import { getLandscapeWeatherReaction } from "./landscapeWeatherReactions";
import { FINANCIAL_WORLD_ZONES, type FinancialWorldZoneId } from "./financialWorldZones";
import styles from "./FinancialLandscape.module.css";

type SceneProps = { visual: LandscapeVisual; selected?: FinancialWorldZoneId; weather?: LandscapeWeather; daylightMinute?: number };

function Pine({ x, y, scale = 1, filled, index }: { x: number; y: number; scale?: number; filled: boolean | null; index: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="6" cy="3" rx="17" ry="5" fill="#244D43" opacity=".13" />
      <path d="M-2 0V-15h4V0Z" fill={filled === true ? "#896C4E" : "#91A79A"} />
      <g className={styles.treeCrown} style={{ animationDelay: -(index % 5) * .7 + "s" }}>
        <path d="M0-51 18-13 0-4-18-13Z" fill={filled === true ? "#70B994" : filled === null ? "#B4C5BB" : "#DCE6D7"} stroke={filled === true ? "#4B987A" : "#9FB8A7"} strokeWidth="1" />
      <path d="M0-51 18-13 0-4Z" fill={filled === true ? "#387D66" : filled === null ? "#91A99E" : "#CAD9CC"} />
        <path d="M0-64 14-34 0-25-14-34Z" fill={filled === true ? "#B2D9A9" : "#DFE8DD"} />
      </g>
    </g>
  );
}

function Peak({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-100 3 0-145 102 3 4 52Z" fill="#88ABB9" />
      <path d="M0-145 102 3 4 52Z" fill="#4D748D" />
      <path d="M0-145 4 52-26 7Z" fill="#AAC9CE" />
      <path d="M0-145-35-93-12-101 2-80 19-98 36-93Z" fill="#F5F9F4" />
      <path d="M0-145 36-93 19-98 2-80Z" fill="#DBE8E8" />
      <path d="M4 52 25 12 67 8 102 3" stroke="#42677C" strokeOpacity=".28" fill="none" />
    </g>
  );
}

function House({ x, y, lampStrength=0 }: { x: number; y: number; lampStrength?:number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="4" cy="20" rx="49" ry="14" fill="#35564E" opacity=".17" />
      <path d="M-32-16 0 0 0 29-32 13Z" fill="#FFF0D4" />
      <path d="M0 0 37-18 37 11 0 29Z" fill="#D0B294" />
      <path d="M-39-18-14-50 10-39 6 2Z" fill="#B96C55" />
      <path d="M-14-50 18-67 44-31 6 2 10-39Z" fill="#E69C77" />
      <path d="M-22 0-10 5v12l-12-5Z" fill={mixDaylightColor("#699DAF","#ffe1a4",lampStrength)} />
      <path d="M10 9 23 2v17l-13 7Z" fill="#866B53" />
      <path d="M28-5 33-8v10l-5 3Z" fill={mixDaylightColor("#8CB2BF","#ffe1a4",lampStrength)} />
    </g>
  );
}

function InvestmentTile({ x, y, filled }: { x: number; y: number; filled: boolean | null }) {
  const top = filled === true ? "#E9CB8A" : filled === null ? "#C7CEC5" : "#E4E7DB";
  const front = filled === true ? "#BF975B" : "#A6B5AA";
  return <g transform={`translate(${x} ${y})`}>
    <path d="M-13 0 0-7 13 0 0 7Z" fill={top} stroke="#F0E7CB" strokeWidth=".8" />
    <path d="M-13 0 0 7 0 13-13 6Z" fill={front} />
    <path d="M0 7 13 0 13 6 0 13Z" fill={filled === true ? "#9B7547" : "#91A69A"} />
    {filled === true && <path d="M-8 0 0-4 8 0" stroke="#FFF0C2" strokeWidth="1.5" fill="none" />}
  </g>;
}

function TwinCityScene({level}:{level:TwinCityLevel}){
  // Same bounded building plan as WebGL; use the existing isometric artwork.
  const buildings=[...twinCityBuildings(level)].sort((a,b)=>a.x+a.z-b.x-b.z);
  return <g data-p16-city-scene={level}>
    <path d="M340 190 489 112 657 198 508 282Z" fill="#d5d8be" stroke="#f1e8cc" strokeWidth="2"/>
    <path d="M380 211 529 132M432 239 581 160" stroke="#a6a99f" strokeWidth="6" fill="none"/>
    {buildings.map(b=>{
      const x=498+(b.x-(b.z+2.35))*37,y=194+(b.x+b.z+2.35)*20;
      const w=b.width*30,depth=b.depth*22,h=b.height*37;
      return <g key={b.index} data-p16-city-building={b.kind} transform={`translate(${x} ${y})`}>
        <ellipse cx="4" cy="6" rx={w+5} ry="8" fill="#415951" opacity=".16"/>
        <path d={`M-${w} 0 0 ${depth} ${w} 0 0 -${depth}Z`} fill="#adb7a5"/>
        <path d={`M-${w} 0 0 ${depth} 0 ${depth-h} -${w} -${h}Z`} fill={b.color} stroke="#557b83" strokeOpacity=".25"/>
        <path d={`M0 ${depth} ${w} 0 ${w} -${h} 0 ${depth-h}Z`} fill={b.kind==="tower"?"#527f9e":b.kind==="house"?"#d4b891":"#998e7c"}/>
        <path d={`M-${w} -${h} 0 ${-depth-h} ${w} -${h} 0 ${depth-h}Z`} fill={b.kind==="house"?"#bf7059":b.kind==="tower"?"#d8ebef":"#c6b69c"}/>
        {b.kind==="tower"&&[.2,.47,.74].map((f,i)=><path key={i} d={`M${w*.15} ${depth*.85-h*f} ${w*.84} ${depth*.16-h*f}`} stroke="#d6f0fa" strokeWidth="4" opacity=".95"/>)}
        {b.kind==="house"&&<path d={`M-${w*.7} -${h*.55} -${w*.28} ${depth*.55-h*.55}v9l-${w*.42} -${depth*.55}Z`} fill="#80aebd"/>}
      </g>;
    })}
  </g>;
}

/** Decorative scene; semantic values and all controls are native HTML.
 * Only the explicitly described gauges encode ratios. No animated JS loop.
 */
export default function FinancialLandscapeScene({ visual, selected = "overview", weather = "neutral", daylightMinute = DAYLIGHT_NOON }: SceneProps) {
  const id = useId();
  const palette = getLandscapeDaylightPalette(weather,daylightMinute);
  const reaction = getLandscapeWeatherReaction(weather);
  const river = visual.flow === "negative" ? "#C28C70" : visual.flow === "positive" ? "#5CAFAF" : "#9CB5C1";
  const forest = filledLandscapeSlots(visual.savingShare);
  const garden = filledLandscapeSlots(visual.investmentShare);
  const trees = [[297,307,.72],[323,321,.83],[350,335,.91],[377,349,.83],[404,363,.72],[280,331,.7],[307,346,.85],[334,360,.93],[361,374,.83],[388,388,.7]];
  const tiles = Array.from({ length: 10 }, (_, i) => [631 + (i % 5) * 20 + Math.floor(i / 5) * 17, 254 + (i % 5) * 10 - Math.floor(i / 5) * 9]);
  return (
    <svg viewBox="0 0 1000 520" aria-hidden="true" focusable="false" data-landscape-scene="true" data-landscape-daylight={palette.phase} className={styles.scene}>
      <defs>
        <linearGradient id={id + "-sky"} x1="0" y1="0" x2="0" y2="1"><stop stopColor={palette.sky[0]} /><stop offset=".7" stopColor={palette.sky[1]} /><stop offset="1" stopColor={palette.sky[2]} /></linearGradient>
        <radialGradient id={id + "-sun"}><stop stopColor="#FFFBE5" /><stop offset=".68" stopColor="#FBE2A7" /><stop offset="1" stopColor="#F5C77B" /></radialGradient>
        <radialGradient id={id + "-halo"}><stop stopColor="#FDE4A4" stopOpacity=".55" /><stop offset="1" stopColor="#FDE4A4" stopOpacity="0" /></radialGradient>
        <linearGradient id={id + "-river"} x1="0" y1="0" x2="1" y2="1"><stop stopColor={river} /><stop offset=".52" stopColor={river} /><stop offset="1" stopColor={visual.flow === "negative" ? "#A96953" : visual.flow === "positive" ? "#368B9E" : "#7897AA"} /></linearGradient>
        <linearGradient id={id + "-land"} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#F1E5B5" /><stop offset=".6" stopColor="#C2D8A9" /><stop offset="1" stopColor="#8FBDA7" /></linearGradient>
        <linearGradient id={id + "-edge"} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#82AE91" /><stop offset="1" stopColor="#426E70" /></linearGradient>
        <linearGradient id={id + "-water"} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#B9E3DF" /><stop offset="1" stopColor="#5FAEBA" /></linearGradient>
      </defs>
      <rect width="1000" height="520" rx="26" fill={`url(#${id}-sky)`} />
      <g opacity={palette.sunOpacity}>
        <circle cx="719" cy="77" r="79" fill={`url(#${id}-halo)`} className={styles.sunHalo} />
        <circle cx="719" cy="77" r="46" fill={`url(#${id}-sun)`} />
      </g>
      {palette.night>0&&<LandscapeNightSky moonOpacity={palette.moonOpacity} starOpacity={palette.starOpacity}/>}
      <path d="M280 141 390 67 475 122 570 55 705 133 790 86 879 155" fill="#C9DCE0" opacity=".7" />
      <g className={styles.cloudDrift} fill={palette.cloudColor} opacity={palette.cloudOpacity}>
        <path d="M184 98c0-8 8-14 18-13 6-10 22-11 30-2 11-4 24 2 25 10 11-1 19 4 19 10H184Z" />
        <path d="M755 130c3-10 14-14 25-12 8-9 26-8 33 2 12-3 24 2 26 10Z" />
      </g>
      <g className={styles.cloudDriftBack} fill={palette.cloudColor} opacity={palette.cloudOpacity * .79}><path d="M311 69c5-6 15-9 24-7 11-10 29-8 35 3 11-2 20 2 22 7h-81Z" /></g>
      {palette.rain && <g data-landscape-weather-rain="true" stroke="#E4F4FC" strokeWidth="2.2" strokeLinecap="round" opacity=".7">
        {Array.from({ length: 32 }, (_, i) => {
          const x = 105 + (i * 137) % 785, y = 32 + (i * 43) % 126;
          return <path key={i} d={`M${x} ${y}l-6 19`} />;
        })}
      </g>}
      <ellipse cx="500" cy="439" rx="344" ry="46" fill="#597C76" opacity=".12" />
      <ellipse cx="500" cy="439" rx="276" ry="31" fill="#597C76" opacity=".12" />
      <path d="M190 267 500 441 810 267 810 293 500 470 190 293Z" fill={`url(#${id}-edge)`} />
      <path d="M190 267 500 441 500 470 190 293Z" fill="#6E9C87" />
      <path d="M199 286 500 455 802 286" stroke="#D2E2B8" strokeWidth="2" opacity=".4" fill="none" />
      <path d="M190 267 500 100 810 267 500 441Z" fill={`url(#${id}-land)`} stroke="#F2F4D7" strokeWidth="2" />
      <path d="M213 267 500 115 788 267 500 425Z" fill="none" stroke="#E9EBCD" strokeWidth="2" opacity=".8" />
      <path d="M275 251 500 129 725 251 500 373Z" fill="#BBD2A4" opacity=".65" />
      {isTwinCityLevel(visual.cityLevel)?<TwinCityScene level={visual.cityLevel}/>:<>
        <Peak x={425} y={197} scale={.73} />
        <Peak x={574} y={202} scale={.79} />
        <Peak x={501} y={197} scale={.94} />
      </>}
      <path d="M502 249C461 229 409 226 373 241C340 254 387 274 439 283C496 293 456 312 461 337C466 366 532 360 504 425L544 417C578 365 518 344 501 330C484 316 538 295 487 271L514 250Z" fill={`url(#${id}-river)`} stroke="#E8F3DE" strokeWidth="3.5" />
      <path d="M420 272C457 281 486 289 478 310C464 342 533 350 527 382L519 406" fill="none" stroke="#F8FCF1" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="9 14" opacity=".8" className={visual.flow === "neutral" ? undefined : styles.riverGlint} />
      <ellipse cx="332" cy="239" rx="80" ry="35" fill="#7BAEA3" stroke="#ECEDCC" strokeWidth="4" />
      <ellipse cx="332" cy="237" rx="72" ry="29" fill={`url(#${id}-water)`} />
      <path d="M287 230q22-12 47-11m8 32q16-1 31-7" fill="none" stroke="#EBFAF4" strokeWidth="3" opacity=".85" strokeLinecap="round" />
      <g fill="none" stroke="#F1FCF4" strokeWidth="1.5"><ellipse cx="332" cy="237" rx="26" ry="10" className={styles.waterRipple} /><ellipse cx="332" cy="237" rx="26" ry="10" className={styles.waterRippleDelayed} /></g>
      {reaction.wet && <g data-landscape-weather-splashes="true" fill="none" stroke="#e8faff" strokeWidth="1.3" opacity=".8">
        {[[300,232],[340,222],[356,242],[317,251]].map(([x,y],i)=><ellipse key={i} cx={x} cy={y} rx={6+i%2*3} ry={2+i%2}/>) }
      </g>}
      {weather==="sunny" && <path data-landscape-water-reflection="true" d="M306 238q17-5 31-4m6 8 13-2" fill="none" stroke="#fff3c8" strokeWidth="2" strokeLinecap="round" opacity={palette.day*.72}/>}
      {/* Lake gauge: height is a share of total assets, not an emergency target. */}
      <g transform="translate(389 218)">
        <rect width="14" height="47" fill="#E8F2EC" stroke="#6F9A9A" strokeWidth="1.2" rx="3" />
        {visual.liquidShare !== null && <rect x="2" y={45 - 43 * visual.liquidShare} width="10" height={43 * visual.liquidShare} rx="2" fill="#4C9BAE" data-landscape-liquid-fill="true" />}
        <path d="M15 2h4m-4 21h4m-4 22h4" stroke="#6F9A9A" strokeWidth="1.3" />
      </g>
      <path d="M267 312 343 273 439 321 361 401Z" fill="#C0D6A5" stroke="#E5E9B6" strokeWidth="2" />
      {trees.map(([x,y,scale], i) => <Pine key={i} x={x} y={y} scale={scale} filled={forest === null ? null : i < forest} index={i} />)}
      <path d="M596 260 656 224 756 273 691 309Z" fill="#C8D1A1" stroke="#E7E6B9" strokeWidth="3" />
      <path d="M607 260 691 300M637 240 721 280" stroke="#EEF0D1" strokeWidth="3" />
      {tiles.map(([x,y], i) => <InvestmentTile key={i} x={x} y={y} filled={garden === null ? null : i < garden} />)}
      <path d="M271 369 305 385 354 358 349 349 305 373 276 358Z" fill="#8D785C" />
      <path d="M271 359 305 375 354 349 354 342 305 368 271 352Z" fill="#E3C196" stroke="#9F8263" strokeWidth="1.5" />
      {[0,1,2,3].map(i => <path key={i} d={`M${277+i*7} ${355+i*3.5}v10`} stroke="#FAE2BA" strokeWidth="2.5" />)}
      <path d="M643 354 720 314 785 346 717 385Z" fill="#E7D5AA" stroke="#F1E8C8" strokeWidth="3" />
      <House x={718} y={347} lampStrength={palette.lampStrength} />
      {visual.budgetWarning && <g data-landscape-budget-alert="true"><circle cx="763" cy="313" r="19" fill="#F7B98F" className={styles.budgetPulse} /><circle cx="763" cy="313" r="14" fill="#FBE1C3" /><circle cx="763" cy="313" r="9" fill="#AE5748" /><path d="M763 308v6m0 3v1" stroke="#FFF" strokeWidth="2" strokeLinecap="round" /></g>}
      <path d="M634 186 672 166 710 185 673 207Z" fill="#D1DCAC" stroke="#F0E9C9" strokeWidth="2" />
      <path d="M673 179v-61" stroke="#607C7D" strokeWidth="3" strokeLinecap="round" />
      <g className={styles.flagWave}><path d="M675 119 705 128 675 144Z" fill="#E4B270" /><path d="M675 119 695 129 675 134Z" fill="#F5D295" /></g>
      {visual.goalProgress !== null && <g data-landscape-goal-fill="true"><rect x="651" y="188" width="44" height="5" rx="2.5" fill="#EFF2DB" stroke="#A1B39C" strokeWidth=".7" /><rect x="651" y="188" width={44 * visual.goalProgress} height="5" rx="2.5" fill="#548F76" /></g>}
      <g data-landscape-selection="true" fill="none" pointerEvents="none">
        {FINANCIAL_WORLD_ZONES.filter((zone) => zone.id === selected).map(({ id, anchor }) => <g key={id}><circle cx={anchor.point[0]} cy={anchor.point[1]} r="12" stroke="#FEFFF7" strokeWidth="3" opacity=".9" /><circle cx={anchor.point[0]} cy={anchor.point[1]} r="12" stroke="#397C91" strokeWidth="1.6" strokeDasharray="4 3" /></g>)}
      </g>
      <g className={styles.leaders} fill="none" stroke="#557B83" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity=".75">
        {FINANCIAL_WORLD_ZONES.map(({ id, anchor }) => {
          const [x,y] = anchor.point;
          const startX = anchor.side === "left" ? anchor.x + 91 : anchor.side === "right" ? anchor.x - 91 : anchor.x;
          const startY = anchor.side === "center" ? anchor.y + (id === "overview" ? 26 : -24) : anchor.y;
          return <g key={id}><path d={anchor.side === "center" ? `M${startX} ${startY}L${x} ${y}` : `M${startX} ${startY}H${startX + (anchor.side === "left" ? 18 : -18)}L${x} ${y}`} strokeDasharray="3 3" /><circle cx={x} cy={y} r="3.5" fill="#F8FCF5" strokeWidth="1.5" /></g>;
        })}
      </g>
    </svg>
  );
}
