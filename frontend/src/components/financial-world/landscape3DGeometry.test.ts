import { describe, expect, it } from "vitest";
import { makeLandscapeDiorama, REGION_POINTS } from "./landscape3DGeometry";
import { getLandscapeVisual } from "./financialLandscapeVisual";
import { FINANCIAL_WORLD_ZONES } from "./financialWorldZones";
describe("P4 real geometry", () => {
  it("creates all eight interactive regions with actual Three.js meshes and fixed slots", () => {
    const model=makeLandscapeDiorama();
    try {
      const neutral=getLandscapeVisual(null,false);
      model.update(neutral,"overview");model.animate(0,false);
      expect(model.snapshot()).toMatchObject({treeSlots:10,investmentSlots:10,coloredTrees:0,coloredPlots:0,liquidVisible:false,goalVisible:false,warningVisible:false,flow:"neutral"});
      expect(model.snapshot().visibleRegions).toEqual(FINANCIAL_WORLD_ZONES.map(z=>z.id).sort());
      expect(Object.keys(REGION_POINTS).sort()).toEqual(FINANCIAL_WORLD_ZONES.map(z=>z.id).sort());
    } finally { model.dispose(); }
  });
  it("updates share slots, warning and progress without retaining masked data", () => {
    const model=makeLandscapeDiorama();
    try {
      const neutral=getLandscapeVisual(null,false);
      model.update({...neutral,liquidShare:.04,savingShare:.863,investmentShare:.097,goalProgress:.01,budgetWarning:true,flow:"positive"},"budgets");
      model.animate(2,true);
      expect(model.snapshot()).toMatchObject({coloredTrees:9,coloredPlots:1,liquidVisible:true,goalVisible:true,warningVisible:true,flow:"positive"});
      model.update(neutral,"overview");model.animate(0,false);
      expect(model.snapshot()).toMatchObject({coloredTrees:0,coloredPlots:0,liquidVisible:false,goalVisible:false,warningVisible:false,flow:"neutral"});
    } finally { model.dispose(); }
  });
});
