/** Fixed decorative routes in world units. No financial or user data inputs.
 * Stadium road occupies the open strip between raised garden and house pad. */
export const ROAD = Object.freeze({left:2.28,right:4.08,z:1.0,radius:.23,halfWidth:.125,y:.061,segments:64});
export const ROAD_LENGTH=2*(ROAD.right-ROAD.left)+2*Math.PI*ROAD.radius;
export const CAR_SPEED=.37;
export const BOAT_SPEED=.24;
export const WHEEL_RADIUS=.048;
export const CAR_DESKTOP_COUNT=2;
export const CAR_COMPACT_COUNT=1;
export const RIVER_POINTS:readonly (readonly [number,number,number])[]=[
  [-2.3,.12,.12],[-1.3,.12,.55],[-.45,.12,1.55],[.65,.12,2.4],[.2,.12,3.5],[.2,.12,4.45],
];
export function wrapDistance(value:number,length:number):number{
  if(!Number.isFinite(value)||!Number.isFinite(length)||length<=0)return 0;
  return ((value%length)+length)%length;
}
export type VehiclePose={x:number;y:number;z:number;heading:number};
export function sampleRoadPose(distance:number):VehiclePose {
  const {left,right,z,radius,y}=ROAD,straight=right-left,arc=Math.PI*radius;
  let d=wrapDistance(distance,ROAD_LENGTH);
  if(d<straight)return {x:left+d,y,z:z-radius,heading:Math.PI/2};
  d-=straight;
  if(d<arc){
    const angle=d/radius-Math.PI/2;
    return {x:right+radius*Math.cos(angle),y,z:z+radius*Math.sin(angle),heading:Math.atan2(-Math.sin(angle),Math.cos(angle))};
  }
  d-=arc;
  if(d<straight)return {x:right-d,y,z:z+radius,heading:-Math.PI/2};
  const angle=(d-straight)/radius+Math.PI/2;
  return {x:left+radius*Math.cos(angle),y,z:z+radius*Math.sin(angle),heading:Math.atan2(-Math.sin(angle),Math.cos(angle))};
}
/** Lane phase is independent of speed, render tier, and account state. */
export function carRouteDistance(index:number,seconds:number){
  const t=Number.isFinite(seconds)?Math.max(0,seconds):0;
  return wrapDistance(t*CAR_SPEED+index*ROAD_LENGTH/2,ROAD_LENGTH);
}
export function wheelRoll(seconds:number){
  const t=Number.isFinite(seconds)?Math.max(0,seconds):0;
  return wrapDistance(t*CAR_SPEED/WHEEL_RADIUS,2*Math.PI);
}
