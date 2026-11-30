import {describe,expect,it,vi} from "vitest";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import {getLandscapeVisual} from "./financialLandscapeVisual";

describe("P10.3 real Three.js wildlife batches",()=>{
  it("uses two instanced batches with bounded body and wing geometry",()=>{
    const desktop=makeLandscapeDiorama(),compact=makeLandscapeDiorama({compact:true});
    try{
      expect(desktop.snapshot().wildlife).toMatchObject({counts:{bird:4,butterfly:3,fish:3,duck:2},batches:2,bodyCount:18,wingCount:19,triangles:379,visible:true,moving:false});
      expect(compact.snapshot().wildlife).toMatchObject({counts:{bird:2,butterfly:1,fish:1,duck:1},batches:2,bodyCount:8,wingCount:8,triangles:168,visible:true,moving:false});
      expect(desktop.snapshot().wildlife.bodies).toHaveLength(18*16);
      expect(desktop.snapshot().wildlife.wings).toHaveLength(19*16);
      expect(desktop.snapshot().meshCount).toBeLessThan(300);
      expect(compact.snapshot().meshCount).toBeLessThan(desktop.snapshot().meshCount);
    }finally{desktop.dispose();compact.dispose();}
  });
  it("moves bodies and appendages with bounded local time and finite matrices",()=>{
    const world=makeLandscapeDiorama();
    try{
      const initial=world.snapshot().wildlife;world.animate(.06,true);const next=world.snapshot().wildlife;
      expect(next.moving).toBe(true);expect(next.travel).toBeCloseTo(.06);
      expect(next.bodies).not.toEqual(initial.bodies);expect(next.wings).not.toEqual(initial.wings);
      expect([...next.bodies,...next.wings].every(Number.isFinite)).toBe(true);
      world.animate(100,true);expect(world.snapshot().wildlife.travel).toBeLessThan(.181);
    }finally{world.dispose();}
  });
  it("stops nature motion for paused and economy tiers without catch-up",()=>{
    const world=makeLandscapeDiorama({compact:true});
    try{
      world.animate(.08,true);world.animate(.08,false);const paused=world.snapshot().wildlife;
      expect(paused.moving).toBe(false);
      world.animate(20,false);expect(world.snapshot().wildlife).toEqual(paused);
      world.animate(20.08,true);expect(world.snapshot().wildlife.travel).toBeCloseTo(paused.travel+.08);
      world.setWildlifeTier("economy");const econ=world.snapshot().wildlife;
      expect(econ).toMatchObject({economy:true,moving:false});
      world.animate(50,true);expect(world.snapshot().wildlife).toEqual(econ);
    }finally{world.dispose();}
  });
  it("never encodes finance, selected region, weather or privacy in wildlife",()=>{
    const world=makeLandscapeDiorama();
    try{
      const neutral=getLandscapeVisual(null,false),before=world.snapshot().wildlife;
      world.update({...neutral,liquidShare:.5,savingShare:.9,goalProgress:.8,flow:"negative",budgetWarning:true},"budgets","rain");
      expect(world.snapshot().wildlife).toEqual(before);
      world.update(neutral,"overview","neutral");expect(world.snapshot().wildlife).toEqual(before);
      expect(world.snapshot().visibleRegions).toHaveLength(8);
      expect(world.snapshot()).toMatchObject({treeSlots:10,investmentSlots:10});
    }finally{world.dispose();}
  });
  it("hides wildlife independently and resumes without advancing hidden time",()=>{
    const world=makeLandscapeDiorama();
    try{
      const start=world.snapshot().wildlife;
      expect(world.setWildlifeEnabled(false)).toBe(true);expect(world.setWildlifeEnabled(false)).toBe(false);
      world.animate(30,true);expect(world.snapshot().wildlife).toEqual({...start,visible:false});
      expect(world.snapshot().citizens.visible).toBe(true);expect(world.snapshot().transport.visible).toBe(true);
      expect(world.setWildlifeEnabled(true)).toBe(true);expect(world.snapshot().wildlife).toEqual(start);
      world.animate(30.05,true);expect(world.snapshot().wildlife.travel).toBeCloseTo(.05);
    }finally{world.dispose();}
  });
  it("disposes both wildlife batches, geometries and materials through existing scene ownership",()=>{
    type Node={name:string;isInstancedMesh?:boolean;dispose:()=>void;parent:unknown;geometry:{dispose:()=>void};material:{dispose:()=>void}};
    const world=makeLandscapeDiorama() as ReturnType<typeof makeLandscapeDiorama>&{scene:{traverse:(fn:(obj:Node)=>void)=>void}};
    const batches:Node[]=[];
    world.scene.traverse(obj=>{if(obj.name==="landscape-wildlife"&&obj.isInstancedMesh)batches.push(obj);});
    expect(batches).toHaveLength(2);
    const spies=batches.flatMap(b=>[vi.spyOn(b,"dispose"),vi.spyOn(b.geometry,"dispose"),vi.spyOn(b.material,"dispose")]);
    try{world.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);for(const batch of batches)expect(batch.parent).toBeNull();}
    finally{for(const spy of spies)spy.mockRestore();}
  });
});
