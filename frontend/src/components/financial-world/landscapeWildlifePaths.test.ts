import {describe,expect,it} from "vitest";
import {LAKE_SURFACE,wildlifeCounts,wildlifeRoutes,sampleWildlifePose} from "./landscapeWildlifePaths";
describe("P10.3 fixed nature route policy",()=>{
  it("bounds desktop and mobile populations using a deterministic subset",()=>{
    expect(wildlifeCounts(false)).toEqual({bird:4,butterfly:3,fish:3,duck:2});
    expect(wildlifeCounts(true)).toEqual({bird:2,butterfly:1,fish:1,duck:1});
    expect(wildlifeRoutes(false)).toHaveLength(12);expect(wildlifeRoutes(true)).toHaveLength(5);
    for(const route of wildlifeRoutes(true))expect(wildlifeRoutes(false)).toContainEqual(route);
  });
  it("keeps flying poses finite and within authored height and path bounds",()=>{
    for(const r of wildlifeRoutes(false).filter(r=>r.kind==="bird"||r.kind==="butterfly")){
      for(let i=0;i<120;i++){
        const p=sampleWildlifePose(r,i*.21,true);
        expect(Object.values(p).every(Number.isFinite)).toBe(true);
        expect(Math.abs(p.x-r.x)).toBeLessThanOrEqual(r.rx+1e-8);
        expect(Math.abs(p.z-r.z)).toBeLessThanOrEqual(r.rz+1e-8);
        expect(Math.abs(p.y-r.y)).toBeLessThanOrEqual(r.bob+1e-8);
        expect(Math.abs(p.flap)).toBeLessThanOrEqual(1);
        if(r.kind==="bird")expect(p.y-.13).toBeGreaterThan(4.655);
        else expect(Math.abs(p.x)).toBeLessThan(5.2);
      }
    }
  });
  it("keeps fish and ducks inside the lake with conservative body margins and separate lanes",()=>{
    const aquatic=wildlifeRoutes(false).filter(r=>r.kind==="fish"||r.kind==="duck");
    for(let i=0;i<120;i++){
      const poses=aquatic.map(r=>({kind:r.kind,...sampleWildlifePose(r,i*.25,true)}));
      for(const p of poses){
        // All centers plus the authored radius fit the existing lake ellipse.
        expect(Math.hypot((p.x-LAKE_SURFACE.x)/LAKE_SURFACE.rx,(p.z-LAKE_SURFACE.z)/LAKE_SURFACE.rz)+.18/LAKE_SURFACE.rz).toBeLessThan(1);
        expect(Math.abs(p.y-LAKE_SURFACE.y)).toBeLessThanOrEqual(.008);
      }
      for(const f of poses.filter(p=>p.kind==="fish"))for(const d of poses.filter(p=>p.kind==="duck"))expect(Math.hypot(f.x-d.x,f.z-d.z)).toBeGreaterThan(.25);
    }
  });
  it("uses closed continuous paths, safe invalid times and neutral static appendages",()=>{
    for(const r of wildlifeRoutes(false)){
      const a=sampleWildlifePose(r,0,false),b=sampleWildlifePose(r,2*Math.PI/r.rate,false);
      expect(b.x).toBeCloseTo(a.x,8);expect(b.z).toBeCloseTo(a.z,8);
      expect(sampleWildlifePose(r,NaN,false)).toEqual(a);
      expect(sampleWildlifePose(r,Infinity,false)).toEqual(a);
      expect(sampleWildlifePose(r,-1,false)).toEqual(a);
      expect(sampleWildlifePose(r,2,false)).toMatchObject({y:r.y,flap:0});
      const c=sampleWildlifePose(r,.02,true);
      expect(Math.hypot(c.x-a.x,c.z-a.z)).toBeLessThan(.03);
    }
  });
});
