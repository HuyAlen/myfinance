import {describe,expect,it} from "vitest";
import {CITIZEN_ROUTES,CITIZEN_DESKTOP_COUNT,CITIZEN_COMPACT_COUNT,CITIZEN_BATCH_COUNT,sampleCitizenPose} from "./landscapeCitizensPaths";
describe("P10.1 decorative route policy",()=>{
  it("uses deterministic bounded density and a shared compact subset",()=>{
    expect(CITIZEN_ROUTES).toHaveLength(CITIZEN_DESKTOP_COUNT);
    expect(CITIZEN_DESKTOP_COUNT).toBe(8);expect(CITIZEN_COMPACT_COUNT).toBe(4);expect(CITIZEN_BATCH_COUNT).toBe(2);
    expect(new Set(CITIZEN_ROUTES.map(r=>r.name)).size).toBe(8);
  });
  it("keeps all poses finite, within their authored walking surfaces and fixed height",()=>{
    for(const r of CITIZEN_ROUTES){
      for(let i=0;i<=100;i++){
        const p=sampleCitizenPose(r,i*.3,true);
        expect(Object.values(p).every(Number.isFinite)).toBe(true);
        expect(Math.abs(p.x-r.x)).toBeLessThanOrEqual(r.rx+1e-8);
        expect(Math.abs(p.z-r.z)).toBeLessThanOrEqual(r.rz+1e-8);
        expect(p.y).toBe(r.y);expect(Math.abs(p.swing)).toBeLessThanOrEqual(.48);
        expect(p.bob).toBeLessThanOrEqual(.012);
      }
    }
  });
  it("walks continuously around closed paths rather than teleporting at the ends",()=>{
    for(const r of CITIZEN_ROUTES){
      const a=sampleCitizenPose(r,0,true),b=sampleCitizenPose(r,1,true);
      expect(Math.hypot(b.x-a.x,b.z-a.z)).toBeGreaterThan(.001);
      expect(Math.hypot(b.x-a.x,b.z-a.z)).toBeLessThanOrEqual(.311);
      const period=2*Math.PI/(.31/Math.max(.25,Math.hypot(r.rx,r.rz)));
      const end=sampleCitizenPose(r,period,true);
      expect(end.x).toBeCloseTo(a.x,8);expect(end.z).toBeCloseTo(a.z,8);
    }
  });
  it("neutralizes invalid times and static gait",()=>{
    const r=CITIZEN_ROUTES[0];
    expect(sampleCitizenPose(r,NaN,false)).toEqual(sampleCitizenPose(r,0,false));
    expect(sampleCitizenPose(r,-1,false)).toEqual(sampleCitizenPose(r,0,false));
    expect(sampleCitizenPose(r,Infinity,false)).toEqual(sampleCitizenPose(r,0,false));
    expect(sampleCitizenPose(r,2,false)).toMatchObject({swing:0,bob:0});
  });
});
