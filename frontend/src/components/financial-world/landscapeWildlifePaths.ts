/** Fixed decorative population and routes in world coordinates.
 * Population, palette, speed and motion never depend on financial data. */
export type WildlifeKind = "bird" | "butterfly" | "fish" | "duck";
export type WildlifeRoute = Readonly<{
  kind: WildlifeKind; x:number; y:number; z:number; rx:number; rz:number;
  rate:number; phase:number; bob:number; frequency:number;
}>;
export const LAKE_SURFACE = Object.freeze({x:-3.35,z:-.05,y:.305,rx:1.39,rz:1.39*.68});
const loop = (kind:WildlifeKind,count:number,center:{x:number;y:number;z:number},rx:number,rz:number,rate:number,bob:number,frequency:number):WildlifeRoute[] =>
  Array.from({length:count},(_,i)=>({kind,...center,rx,rz,rate,bob,frequency,phase:i*2*Math.PI/count+.35}));
const birds=loop("bird",4,{x:-.4,y:4.94,z:-1.85},2.15,1.36,.24,.07,1.5);
const butterflies:WildlifeRoute[]=[
  {kind:"butterfly",x:4.92,y:.76,z:-1.55,rx:.16,rz:.34,rate:.75,phase:.5,bob:.065,frequency:3.2},
  {kind:"butterfly",x:-4.42,y:1.86,z:1.72,rx:.22,rz:.25,rate:.58,phase:2.1,bob:.065,frequency:3.2},
  {kind:"butterfly",x:4.91,y:.82,z:-.15,rx:.17,rz:.23,rate:.67,phase:3.3,bob:.055,frequency:3.2},
];
const fish=loop("fish",3,{x:LAKE_SURFACE.x,y:LAKE_SURFACE.y,z:LAKE_SURFACE.z},.47,.26,.49,0,2.3);
const ducks=loop("duck",2,{x:LAKE_SURFACE.x,y:LAKE_SURFACE.y,z:LAKE_SURFACE.z},.91,.61,.31,.007,1.3);

export function wildlifeRoutes(compact:boolean):readonly WildlifeRoute[] {
  return [...birds.slice(0,compact?2:4),...butterflies.slice(0,compact?1:3),...fish.slice(0,compact?1:3),...ducks.slice(0,compact?1:2)];
}
export function wildlifeCounts(compact:boolean):Record<WildlifeKind,number> {
  const counts={bird:0,butterfly:0,fish:0,duck:0};
  for(const route of wildlifeRoutes(compact))counts[route.kind]++;
  return counts;
}

/** Analytic tangent and bounded local bob/flap; no per-agent timer or random state.
 * A stopped pose retains position and heading but relaxes its appendages. */
export function sampleWildlifePose(route:WildlifeRoute,seconds:number,moving:boolean){
  const t=Number.isFinite(seconds)?Math.max(0,seconds):0;
  const angle=route.phase+(t%(2*Math.PI/route.rate))*route.rate;
  const wave=Math.sin((t%(1/route.frequency))*2*Math.PI*route.frequency+route.phase);
  return {
    x:route.x+Math.cos(angle)*route.rx,
    z:route.z+Math.sin(angle)*route.rz,
    y:route.y+(moving?wave*route.bob:0),
    heading:Math.atan2(-route.rx*Math.sin(angle),route.rz*Math.cos(angle)),
    flap:moving?wave:0,
  };
}
