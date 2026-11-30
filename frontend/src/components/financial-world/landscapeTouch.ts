import { clampOrbit, type OrbitState } from "./landscape3DCamera";

export type TouchPoint = { id:number; x:number; y:number };
export type LandscapeTouchState = { points:TouchPoint[]; tapStart:TouchPoint|null; moved:boolean };
export type LandscapeTouchEvent = { kind:"down"|"move"|"up"; point:TouchPoint } | {kind:"cancel"};

export const emptyLandscapeTouch = ():LandscapeTouchState => ({points:[],tapStart:null,moved:false});
const distance=(a:TouchPoint,b:TouchPoint)=>Math.hypot(a.x-b.x,a.y-b.y);

export function applyLandscapeTouch(state:LandscapeTouchState, event:LandscapeTouchEvent, orbit:OrbitState):
  { state:LandscapeTouchState; orbit:OrbitState; changed:boolean; pick:boolean } {
  const result=(next:LandscapeTouchState=state,nextOrbit:OrbitState=orbit,changed=false,pick=false)=>({state:next,orbit:nextOrbit,changed,pick});
  if(event.kind==="cancel")return result(emptyLandscapeTouch());
  const p=event.point;
  if(![p.id,p.x,p.y].every(Number.isFinite))return result();
  const index=state.points.findIndex(point=>point.id===p.id);
  if(event.kind==="down"){
    if(index!==-1||state.points.length>=2)return result();
    return result({points:[...state.points,p],tapStart:state.points.length===0?p:null,moved:state.points.length>0||state.moved});
  }
  if(index===-1)return result();
  if(event.kind==="up"){
    const pick=state.points.length===1&&!state.moved&&state.tapStart?.id===p.id&&distance(state.tapStart,p)<=6;
    const points=state.points.filter(point=>point.id!==p.id);
    return result(points.length?{points,tapStart:null,moved:true}:emptyLandscapeTouch(),orbit,false,pick);
  }
  const previous=state.points[index];
  const points=state.points.map((point,i)=>i===index?p:point);
  if(points.length===2){
    const before=distance(state.points[0],state.points[1]),after=distance(points[0],points[1]);
    const next={points,tapStart:null,moved:true};
    if(before<8||after<8)return result(next);
    const ratio=Math.max(.8,Math.min(1.25,before/after));
    return result(next,clampOrbit({...orbit,distance:orbit.distance*ratio}),ratio!==1);
  }
  const moved=state.moved||Boolean(state.tapStart&&distance(state.tapStart,p)>6);
  const next={...state,points,moved};
  if(!moved)return result(next);
  return result(next,clampOrbit({...orbit,azimuth:orbit.azimuth-(p.x-previous.x)*.008,elevation:orbit.elevation+(p.y-previous.y)*.006}),p.x!==previous.x||p.y!==previous.y);
}
