import {describe,expect,it,vi} from "vitest";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import {getLandscapeVisual} from "./financialLandscapeVisual";
describe("P10.1 real Three.js citizen batches",()=>{
  it("uses two fixed batches and bounded geometry on desktop and compact",()=>{
    const desktop=makeLandscapeDiorama(),compact=makeLandscapeDiorama({compact:true});
    try{
      expect(desktop.snapshot().citizens).toMatchObject({count:8,batches:2,triangles:640,visible:true,walking:false});
      expect(compact.snapshot().citizens).toMatchObject({count:4,batches:2,triangles:320,visible:true,walking:false});
      expect(desktop.snapshot().citizens.matrices).toHaveLength(8*5*16);
      expect(desktop.snapshot().citizens.heads).toHaveLength(8*16);
      expect(desktop.snapshot().meshCount).toBeLessThan(300);
      expect(compact.snapshot().meshCount).toBeLessThan(desktop.snapshot().meshCount);
    }finally{desktop.dispose();compact.dispose();}
  });
  it("advances existing matrices without changing the batch count",()=>{
    const world=makeLandscapeDiorama();
    try{
      const start=world.snapshot().citizens;
      world.animate(2,true);const next=world.snapshot().citizens;
      expect(next.matrices).not.toEqual(start.matrices);expect(next.heads).not.toEqual(start.heads);
      expect(next.matrices.every(Number.isFinite)).toBe(true);expect(next.batches).toBe(start.batches);
    }finally{world.dispose();}
  });
  it("keeps paused and economy poses static",()=>{
    const world=makeLandscapeDiorama({compact:true});
    try{
      world.animate(2,true);world.animate(3,false);const paused=world.snapshot().citizens;
      expect(paused.walking).toBe(false);world.animate(20,false);expect(world.snapshot().citizens).toEqual(paused);
      world.animate(21,true);expect(world.snapshot().citizens.matrices).not.toEqual(paused.matrices);
      world.setCitizenTier("economy");const economy=world.snapshot().citizens;
      expect(economy).toMatchObject({count:4,economy:true,walking:false});
      world.animate(40,true);expect(world.snapshot().citizens).toEqual(economy);
    }finally{world.dispose();}
  });
  it("never encodes amounts, privacy, selected zone or weather in citizen matrices",()=>{
    const world=makeLandscapeDiorama();
    try{
      const neutral=getLandscapeVisual(null,false),baseline=world.snapshot().citizens;
      world.update({...neutral,savingShare:.9,investmentShare:.1,liquidShare:.4,goalProgress:.8,budgetWarning:true,flow:"negative"},"budgets","rain");
      expect(world.snapshot().citizens).toEqual(baseline);
      world.update(neutral,"overview","neutral");
      expect(world.snapshot().citizens).toEqual(baseline);
      expect(world.snapshot().visibleRegions).toHaveLength(8);
      expect(world.snapshot()).toMatchObject({treeSlots:10,investmentSlots:10});
    }finally{world.dispose();}
  });
  it("hides and restores the same instance buffers without animating hidden citizens",()=>{
    const world=makeLandscapeDiorama();
    try{
      const before=world.snapshot().citizens;
      expect(world.setCitizensEnabled(false)).toBe(true);expect(world.setCitizensEnabled(false)).toBe(false);
      world.animate(9,true);expect(world.snapshot().citizens).toEqual({...before,visible:false});
      expect(world.setCitizensEnabled(true)).toBe(true);expect(world.snapshot().citizens).toEqual(before);
    }finally{world.dispose();}
  });
  it("disposes citizen GPU resources through the diorama's existing lifecycle",()=>{
    // Inspect actual named batches through a narrowly typed diagnostic shape.
    type Batch={name:string;isInstancedMesh?:boolean;dispose:()=>void};
    const world=makeLandscapeDiorama() as ReturnType<typeof makeLandscapeDiorama>&{scene:{traverse:(fn:(obj:Batch)=>void)=>void}};
    const batches:Batch[]=[];
    world.scene.traverse(obj=>{if(obj.name==="landscape-citizens"&&obj.isInstancedMesh)batches.push(obj);});
    expect(batches).toHaveLength(2);
    const spies=batches.map(batch=>vi.spyOn(batch,"dispose"));
    try{world.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);}
    finally{for(const spy of spies)spy.mockRestore();}
  });
});
