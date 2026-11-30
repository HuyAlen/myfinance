import {describe,expect,it,vi} from "vitest";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import {getLandscapeVisual} from "./financialLandscapeVisual";

describe("P10.2 real Three.js transport batches",()=>{
  it("adds only three batches and one road with bounded desktop/compact geometry",()=>{
    const desktop=makeLandscapeDiorama(),compact=makeLandscapeDiorama({compact:true});
    try{
      expect(desktop.snapshot().transport).toMatchObject({carCount:2,boatCount:1,batches:3,roadTriangles:128,vehicleTriangles:544,visible:true,moving:false,wakeVisible:false});
      expect(compact.snapshot().transport).toMatchObject({carCount:1,boatCount:1,batches:3,roadTriangles:128,vehicleTriangles:308,visible:true,moving:false});
      expect(desktop.snapshot().transport.boxes).toHaveLength(22*16);
      expect(compact.snapshot().transport.wheels).toHaveLength(4*16);
      expect(desktop.snapshot().meshCount).toBeLessThan(300);
      expect(compact.snapshot().meshCount).toBeLessThan(desktop.snapshot().meshCount);
    }finally{desktop.dispose();compact.dispose();}
  });
  it("moves car, wheels and boat with bounded elapsed time and finite matrices",()=>{
    const world=makeLandscapeDiorama();
    try{
      const initial=world.snapshot().transport;world.animate(.06,true);const next=world.snapshot().transport;
      expect(next.moving).toBe(true);expect(next.wakeVisible).toBe(true);expect(next.travel).toBeCloseTo(.06);
      expect(next.boxes).not.toEqual(initial.boxes);expect(next.wheels).not.toEqual(initial.wheels);expect(next.hull).not.toEqual(initial.hull);
      expect([...next.boxes,...next.wheels,...next.hull].every(Number.isFinite)).toBe(true);
      world.animate(100,true);expect(world.snapshot().transport.travel).toBeLessThan(.181);
    }finally{world.dispose();}
  });
  it("stops travel and removes wake in motion-off and economy mode",()=>{
    const world=makeLandscapeDiorama({compact:true});
    try{
      world.animate(.08,true);world.animate(.08,false);const paused=world.snapshot().transport;
      expect(paused).toMatchObject({moving:false,wakeVisible:false});
      world.animate(20,false);expect(world.snapshot().transport).toEqual(paused);
      world.animate(20.08,true);expect(world.snapshot().transport.travel).toBeGreaterThan(paused.travel);
      world.setTransportTier("economy");const econ=world.snapshot().transport;
      expect(econ).toMatchObject({economy:true,moving:false,wakeVisible:false});
      world.animate(50,true);expect(world.snapshot().transport).toEqual(econ);
    }finally{world.dispose();}
  });
  it("does not use data, weather, selection or privacy state for transport",()=>{
    const world=makeLandscapeDiorama();
    try{
      const neutral=getLandscapeVisual(null,false),before=world.snapshot().transport;
      world.update({...neutral,savingShare:.9,flow:"negative",budgetWarning:true},"budgets","rain");
      expect(world.snapshot().transport).toEqual(before);
      world.update(neutral,"overview","neutral");
      expect(world.snapshot().transport).toEqual(before);expect(world.snapshot().visibleRegions).toHaveLength(8);
      expect(world.snapshot()).toMatchObject({treeSlots:10,investmentSlots:10});
    }finally{world.dispose();}
  });
  it("hides transport independently of citizens and resumes without catching up hidden time",()=>{
    const world=makeLandscapeDiorama();
    try{
      const start=world.snapshot().transport;expect(world.setTransportEnabled(false)).toBe(true);
      expect(world.setTransportEnabled(false)).toBe(false);world.animate(30,true);
      expect(world.snapshot().transport).toEqual({...start,visible:false});
      expect(world.snapshot().citizens.visible).toBe(true);
      expect(world.setTransportEnabled(true)).toBe(true);expect(world.snapshot().transport).toEqual(start);
      world.animate(30.05,true);expect(world.snapshot().transport.travel).toBeCloseTo(.05);
    }finally{world.dispose();}
  });
  it("releases each instanced batch, road and materials through existing scene lifecycle",()=>{
    type Node={name:string;isInstancedMesh?:boolean;dispose:()=>void;parent:unknown;geometry:{dispose:()=>void};material:{dispose:()=>void}};
    const world=makeLandscapeDiorama() as ReturnType<typeof makeLandscapeDiorama>&{scene:{traverse:(fn:(obj:Node)=>void)=>void}};
    const batches:Node[]=[],roads:Node[]=[];
    world.scene.traverse(obj=>{if(obj.name==="landscape-transport"&&obj.isInstancedMesh)batches.push(obj);if(obj.name==="landscape-transport-road")roads.push(obj);});
    expect(batches).toHaveLength(3);expect(roads).toHaveLength(1);
    const spies=[...batches.map(b=>vi.spyOn(b,"dispose")),vi.spyOn(roads[0].geometry,"dispose"),vi.spyOn(roads[0].material,"dispose"),vi.spyOn(batches[0].material,"dispose")];
    try{world.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);expect(roads[0].parent).toBeNull();for(const batch of batches)expect(batch.parent).toBeNull();}
    finally{for(const spy of spies)spy.mockRestore();}
  });
});
