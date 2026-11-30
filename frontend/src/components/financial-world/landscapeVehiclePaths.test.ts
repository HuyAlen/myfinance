import {describe,expect,it} from "vitest";
import {ROAD,ROAD_LENGTH,CAR_SPEED,BOAT_SPEED,carRouteDistance,sampleRoadPose,wheelRoll,WHEEL_RADIUS} from "./landscapeVehiclePaths";
import {CITIZEN_ROUTES} from "./landscapeCitizensPaths";
import {makeLandscapeRiverCurve,makeBoatRoute,sampleBoatPose} from "./landscape3DTransport";

describe("P10.2 authored route clearance and continuity",()=>{
  it("keeps car road inside the strip between garden and house, away from all citizen loops",()=>{
    const minZ=ROAD.z-ROAD.radius-ROAD.halfWidth,maxZ=ROAD.z+ROAD.radius+ROAD.halfWidth;
    expect(minZ).toBeGreaterThan(.575);expect(maxZ).toBeLessThan(1.425);
    for(let i=0;i<128;i++){
      const p=sampleRoadPose(i*ROAD_LENGTH/128);
      expect(Object.values(p).every(Number.isFinite)).toBe(true);
      expect(p.x-ROAD.halfWidth).toBeGreaterThan(1.8);
      expect(p.x+ROAD.halfWidth).toBeLessThan(4.5);
      for(const r of CITIZEN_ROUTES){
        // Conservative distance from path center to pedestrian-route rectangle.
        const dx=Math.max(0,Math.abs(p.x-r.x)-r.rx),dz=Math.max(0,Math.abs(p.z-r.z)-r.rz);
        expect(Math.hypot(dx,dz)).toBeGreaterThan(.25);
      }
    }
  });
  it("wraps the stadium continuously and maintains half-track separation",()=>{
    const a=sampleRoadPose(0),b=sampleRoadPose(ROAD_LENGTH);
    expect(b.x).toBeCloseTo(a.x,10);expect(b.z).toBeCloseTo(a.z,10);
    for(let i=0;i<60;i++){
      const d=carRouteDistance(0,i),other=carRouteDistance(1,i);
      expect(Math.abs(d-other)).toBeCloseTo(ROAD_LENGTH/2,8);
      const p=sampleRoadPose(d),q=sampleRoadPose(d+.01);
      expect(Math.hypot(q.x-p.x,q.z-p.z)).toBeLessThanOrEqual(.010001);
    }
  });
  it("derives wheel roll from distance and normalizes invalid inputs",()=>{
    expect(wheelRoll(.2)).toBeCloseTo(.2*CAR_SPEED/WHEEL_RADIUS);
    expect(wheelRoll(NaN)).toBe(0);
    expect(carRouteDistance(0,Infinity)).toBe(0);
    expect(sampleRoadPose(NaN)).toEqual(sampleRoadPose(0));
  });
  it("keeps boat centerline on actual river and away from the mouth and waterfall",()=>{
    const river=makeLandscapeRiverCurve(),route=makeBoatRoute(river);
    const samples=Array.from({length:401},(_,i)=>river.getPointAt(i/400));
    const period=route.getLength()/BOAT_SPEED;
    expect(period).toBeGreaterThan(5);
    for(let i=0;i<160;i++){
      const p=sampleBoatPose(route,i*period/160);
      expect(Object.values(p).every(Number.isFinite)).toBe(true);
      expect(p.y).toBeCloseTo(.145,6);expect(p.z).toBeGreaterThan(.35);expect(p.z).toBeLessThan(4.05);
      const nearest=Math.min(...samples.map(q=>Math.hypot(p.x-q.x,p.z-q.z)));
      // Center plus conservative hull bounding radius fits the .39 river half width.
      expect(nearest+Math.hypot(.083,.155)).toBeLessThan(.39);
    }
    const a=sampleBoatPose(route,0),b=sampleBoatPose(route,period);
    expect(b.x).toBeCloseTo(a.x,6);expect(b.z).toBeCloseTo(a.z,6);
    expect(sampleBoatPose(route,NaN)).toEqual(a);
  });
});
