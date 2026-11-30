import { describe, expect, it } from "vitest";
import { makeLandscapeDiorama } from "./landscape3DGeometry";
import { getLandscapeVisual } from "./financialLandscapeVisual";
describe("P4.1 premium procedural geometry",()=>{
  it("adds deterministic bounded mountain detail and instanced landscaping",()=>{
    const a=makeLandscapeDiorama(),b=makeLandscapeDiorama(),mobile=makeLandscapeDiorama({compact:true});
    try {
      const visual=getLandscapeVisual(null,false);
      for(const scene of [a,b,mobile]){scene.update(visual,"overview");scene.animate(0,false);}
      const desktop=a.snapshot(),compact=mobile.snapshot();
      expect(desktop).toEqual(b.snapshot());
      expect(desktop.mountainTriangles).toBeGreaterThan(1500);
      expect(desktop.mountainTriangles).toBeLessThan(3000);
      expect(compact.mountainTriangles).toBeLessThan(desktop.mountainTriangles);
      expect(compact.detailInstances).toBeLessThan(desktop.detailInstances);
      expect(desktop.meshCount).toBeLessThan(300);
      expect(compact.meshCount).toBeLessThan(desktop.meshCount);
      expect(desktop.treeSlots).toBe(10);
      expect(desktop.investmentSlots).toBe(10);
    } finally {a.dispose();b.dispose();mobile.dispose();}
  });
  it("preserves all status encodings across desktop and compact geometry",()=>{
    const visual=getLandscapeVisual(null,false);
    for(const compact of [false,true]){
      const scene=makeLandscapeDiorama({compact});
      try {
        scene.update({...visual,savingShare:.9,investmentShare:.1,liquidShare:.03,goalProgress:.02,flow:"negative",budgetWarning:true},"budgets");
        scene.animate(1,true);
        expect(scene.snapshot()).toMatchObject({coloredTrees:9,coloredPlots:1,liquidVisible:true,goalVisible:true,warningVisible:true,flow:"negative"});
        scene.update(visual,"overview");scene.animate(0,false);
        expect(scene.snapshot()).toMatchObject({coloredTrees:0,coloredPlots:0,liquidVisible:false,goalVisible:false,warningVisible:false,flow:"neutral"});
      } finally {scene.dispose();}
    }
  });
});
