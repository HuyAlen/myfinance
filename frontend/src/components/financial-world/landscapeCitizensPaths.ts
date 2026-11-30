/** Local, decorative walking routes. All coordinates and density are fixed;
 * no user, account, region selection, weather or financial values are inputs.
 * The first four routes are shared by desktop and compact devices. */
export type CitizenRoute = Readonly<{
  name: string; x: number; z: number; y: number; rx: number; rz: number; phase: number;
}>;
export const CITIZEN_ROUTES: readonly CitizenRoute[] = [
  {name:"porch",x:3.12,z:3.54,y:.27,rx:1.04,rz:.075,phase:.22},
  {name:"garden-front",x:3.23,z:.36,y:.375,rx:1.25,rz:.055,phase:1.57},
  {name:"bridge",x:-3.30,z:3.55,y:.505,rx:.48,rz:.10,phase:3.14},
  {name:"west-bank",x:-1.60,z:3.45,y:.05,rx:.26,rz:.35,phase:4.71},
  {name:"house-side",x:4.25,z:2.55,y:.27,rx:.065,rz:.70,phase:2.4},
  {name:"garden-aisle",x:3.24,z:-.815,y:.375,rx:1.20,rz:.015,phase:.9},
  {name:"east-bank",x:1.48,z:2.83,y:.05,rx:.065,rz:.52,phase:3.9},
  {name:"forest-edge",x:-4.50,z:3.23,y:.05,rx:.28,rz:.045,phase:5.2},
];
export const CITIZEN_DESKTOP_COUNT=8;
export const CITIZEN_COMPACT_COUNT=4;
export const CITIZEN_BATCH_COUNT=2;

/** Narrow loops on existing solid surfaces. Analytic tangent keeps the head
 * facing the walking direction; a closed loop avoids teleporting at turns.
 * Bounded speed and gait, with no random state or pathfinding allocation. */
export function sampleCitizenPose(route:CitizenRoute,seconds:number,walking:boolean) {
  const t=Number.isFinite(seconds)?Math.max(0,seconds):0;
  const rate=.31/Math.max(.25,Math.hypot(route.rx,route.rz));
  const angle=(route.phase+t*rate)%(2*Math.PI);
  const dx=-route.rx*Math.sin(angle),dz=route.rz*Math.cos(angle);
  const swing=walking?Math.sin(t*Math.PI*3.3+route.phase)*.48:0;
  return {
    x:route.x+route.rx*Math.cos(angle),y:route.y,z:route.z+route.rz*Math.sin(angle),
    heading:Math.atan2(dx,dz),swing,
    bob:walking?Math.abs(Math.sin(t*Math.PI*3.3+route.phase))*.012:0,
  };
}
