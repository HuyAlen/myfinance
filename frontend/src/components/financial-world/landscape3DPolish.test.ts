import {describe,expect,it,vi} from "vitest";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import {getLandscapeVisual} from "./financialLandscapeVisual";

type Node={name:string;parent:unknown;count:number;visible:boolean;castShadow:boolean;receiveShadow:boolean;instanceMatrix:{array:Float32Array};position:{x:number;y:number;z:number};geometry:{dispose:()=>void};material:{dispose:()=>void};dispose:()=>void};
function nodes(world:ReturnType<typeof makeLandscapeDiorama>,name:string){
  const result:Node[]=[];
  const scene=(world as ReturnType<typeof makeLandscapeDiorama>&{scene:{traverse:(fn:(obj:Node)=>void)=>void}}).scene;
  scene.traverse(obj=>{if(obj.name===name)result.push(obj);});return result;
}
const neutral=getLandscapeVisual(null,false);
describe("P10.6 static batching, scene ownership and smart animation",()=>{
  it("preserves all authored cliff instances in two fixed shadow-casting batches",()=>{
    for(const compact of [false,true]){
      const world=makeLandscapeDiorama({compact});
      try{
        const snap=world.snapshot(),cliffs=nodes(world,"landscape-static-cliff");
        expect(cliffs).toHaveLength(2);expect(snap.cliffBatches).toBe(2);
        expect(snap.cliffInstances).toBe(compact?31:63);
        expect(cliffs.reduce((n,b)=>n+b.count,0)).toBe(snap.cliffInstances);
        expect(cliffs.every(b=>b.castShadow&&b.receiveShadow&&b.instanceMatrix.array.every(Number.isFinite))).toBe(true);
        expect(snap.visibleRegions).toHaveLength(8);expect(snap.treeSlots).toBe(10);expect(snap.investmentSlots).toBe(10);
      }finally{world.dispose();}
    }
  });
  it("keeps static transforms unchanged across weather, financial values, privacy, daylight and animation",()=>{
    const world=makeLandscapeDiorama();
    try{
      const cliff=nodes(world,"landscape-static-cliff"),before=cliff.map(b=>Array.from(b.instanceMatrix.array));
      world.update({...neutral,flow:"negative",savingShare:.9,liquidShare:.3,budgetWarning:true},"budgets","rain");
      world.setDaylight(0);world.animate(.12,true);world.update(neutral,"overview","neutral");
      expect(cliff.map(b=>Array.from(b.instanceMatrix.array))).toEqual(before);
    }finally{world.dispose();}
  });
  it("releases all five static instance buffers and shared geometry exactly once, including repeated disposal",()=>{
    const world=makeLandscapeDiorama();
    const batches=[...nodes(world,"landscape-static-cliff"),...nodes(world,"landscape-static-detail")];
    expect(batches).toHaveLength(5);
    const spies=[...batches.map(b=>vi.spyOn(b,"dispose")),vi.spyOn(batches[0].geometry,"dispose")];
    try{world.dispose();world.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);for(const b of batches)expect(b.parent).toBeNull();}
    finally{for(const spy of spies)spy.mockRestore();}
  });
  it("skips neutral flow glints and places them immediately at valid positions when visible while paused",()=>{
    const world=makeLandscapeDiorama();
    try{
      world.update(neutral,"overview","neutral");const glints=nodes(world,"landscape-flow-glint");
      expect(glints).toHaveLength(9);const positions=()=>glints.map(n=>[n.position.x,n.position.y,n.position.z]);
      const hidden=positions();world.animate(2,true);expect(positions()).toEqual(hidden);
      world.animate(2,false);world.update({...neutral,flow:"positive"},"cashflow","sunny");
      expect(glints.every(g=>g.visible)).toBe(true);expect(positions()).not.toEqual(hidden);
      expect(positions().flat().every(Number.isFinite)).toBe(true);
      world.animate(3,true);world.update(neutral,"overview","neutral");const paused=positions();
      world.animate(5,true);expect(positions()).toEqual(paused);expect(glints.every(g=>!g.visible)).toBe(true);
    }finally{world.dispose();}
  });
  it("does not advance citizen travel during hidden population or economy and restores a bounded next pose",()=>{
    const world=makeLandscapeDiorama(),control=makeLandscapeDiorama();
    try{
      for(const w of [world,control]){w.update(neutral,"overview","rain");w.animate(.06,true);w.animate(.06,false);}
      world.setCitizensEnabled(false);world.animate(60,true);world.setCitizensEnabled(true);
      expect(world.snapshot().citizens).toEqual(control.snapshot().citizens);
      expect(world.snapshot().weatherReaction.umbrellas).toEqual(control.snapshot().weatherReaction.umbrellas);
      world.animate(60.06,true);control.animate(.12,true);
      const close=(a:number[],b:number[])=>{expect(a).toHaveLength(b.length);a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],5));};
      close(world.snapshot().citizens.matrices,control.snapshot().citizens.matrices);
      for(const w of [world,control]){w.setCitizenTier("economy");}
      world.animate(120,true);control.animate(60,true);
      expect(world.snapshot().citizens.walking).toBe(false);
      close(world.snapshot().citizens.matrices,control.snapshot().citizens.matrices);
    }finally{world.dispose();control.dispose();}
  });
});
