import {describe,expect,it,vi} from "vitest";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import {getLandscapeVisual} from "./financialLandscapeVisual";

const neutral=getLandscapeVisual(null,false);
const rainVisual={...neutral,flow:"negative" as const,savingShare:.6,investmentShare:.3,liquidShare:.4,goalProgress:.5,budgetWarning:true};
describe("P10.5 real Three.js environmental reactions",()=>{
  it("adds only a fixed umbrella batch and a line batch, preserves counts and financial geometry",()=>{
    for(const compact of [false,true]){
      const world=makeLandscapeDiorama({compact});
      try{
        const dry=world.snapshot();world.update(rainVisual,"budgets","rain");const rain=world.snapshot();
        expect(rain.weatherReaction).toMatchObject({wet:true,splashesVisible:true,splashCount:compact?4:8,umbrellas:{visible:true,count:compact?4:8,triangles:compact?64:128}});
        expect(rain.weatherReaction.splashes.some(v=>v!==0)).toBe(true);
        expect(rain.weatherReaction.umbrellas.matrices.every(Number.isFinite)).toBe(true);
        expect(rain.meshCount).toBe(dry.meshCount);expect(rain.meshCount).toBeLessThan(300);
        expect(rain.citizens).toEqual(dry.citizens);expect(rain.transport).toEqual(dry.transport);expect(rain.wildlife).toEqual(dry.wildlife);
        expect(rain).toMatchObject({coloredTrees:6,coloredPlots:3,liquidVisible:true,goalVisible:true,warningVisible:true,flow:"negative",visibleRegions:dry.visibleRegions});
      }finally{world.dispose();}
    }
  });
  it("applies wet material only to decorative surfaces and composes with night",()=>{
    const world=makeLandscapeDiorama();
    try{
      world.update(rainVisual,"overview","neutral");const base=world.snapshot().weatherReaction;
      world.update(rainVisual,"overview","rain");const rain=world.snapshot().weatherReaction;
      expect(rain.road.roughness).toBeLessThan(base.road.roughness);
      expect(rain.lakeRoughness).toBeGreaterThan(base.lakeRoughness);
      expect(rain.gaugeReflection).toBe(base.gaugeReflection);expect(rain.riverColor).toBe(base.riverColor);
      world.setDaylight(0);expect(world.snapshot().weatherReaction).toEqual(rain);
      expect(world.snapshot()).toMatchObject({rainVisible:true,daylight:{phase:"night"},transport:{headlightsVisible:true}});
      world.update(rainVisual,"overview","sunny");const sun=world.snapshot().weatherReaction;
      expect(sun.lakeReflection).toBeGreaterThan(base.lakeReflection);expect(sun.road).toEqual(base.road);expect(sun.riverColor).toBe(base.riverColor);
    }finally{world.dispose();}
  });
  it("uses the same elapsed time for wind and splashes and freezes new reactions in economy",()=>{
    const world=makeLandscapeDiorama({compact:true});
    try{
      world.update(rainVisual,"overview","rain");const initial=world.snapshot().weatherReaction;
      world.animate(.1,true);const moving=world.snapshot().weatherReaction;
      expect(moving.splashes).not.toEqual(initial.splashes);expect(moving.treeAngles).not.toEqual(initial.treeAngles);
      expect(moving.cloudOffsets).not.toEqual(initial.cloudOffsets);expect(moving.flagAngle).not.toBe(0);
      world.animate(.1,false);const paused=world.snapshot().weatherReaction;
      expect(paused.splashes).toEqual(initial.splashes);expect(paused.treeAngles.every(v=>v===0)).toBe(true);
      world.setWeatherReactionTier("economy");const frozen=world.snapshot().weatherReaction;
      world.setCitizenTier("economy");world.setTransportTier("economy");world.setWildlifeTier("economy");
      const staticGear=world.snapshot().weatherReaction.umbrellas;
      world.animate(60,true);const econ=world.snapshot().weatherReaction;
      expect(econ).toMatchObject({economy:true,splashes:frozen.splashes,cloudOffsets:frozen.cloudOffsets,treeAngles:frozen.treeAngles,flagAngle:0,umbrellas:staticGear});
    }finally{world.dispose();}
  });
  it("follows citizens and hides umbrellas immediately with the independent population toggle",()=>{
    const world=makeLandscapeDiorama();
    try{
      world.update(rainVisual,"overview","rain");const start=world.snapshot().weatherReaction.umbrellas;
      world.animate(.1,true);expect(world.snapshot().weatherReaction.umbrellas.matrices).not.toEqual(start.matrices);
      world.setCitizensEnabled(false);const hidden=world.snapshot().weatherReaction.umbrellas;
      expect(hidden.visible).toBe(false);expect(hidden.matrices.every(v=>v===0)).toBe(true);
      world.animate(.2,true);expect(world.snapshot().weatherReaction.umbrellas).toEqual(hidden);
      world.setCitizensEnabled(true);expect(world.snapshot().weatherReaction.umbrellas.visible).toBe(true);
      expect(world.snapshot().weatherReaction.splashesVisible).toBe(true);
    }finally{world.dispose();}
  });
  it("attenuates flying appendages only, and restores neutral pose and every wet signal immediately on privacy reset",()=>{
    const rainy=makeLandscapeDiorama(),clear=makeLandscapeDiorama();
    try{
      rainy.update(rainVisual,"overview","rain");clear.update(rainVisual,"overview","neutral");
      for(const world of [rainy,clear])world.animate(.08,true);
      expect(rainy.snapshot().wildlife.travel).toBe(clear.snapshot().wildlife.travel);
      expect(rainy.snapshot().wildlife.wings).not.toEqual(clear.snapshot().wildlife.wings);
      expect(rainy.snapshot().wildlife.counts).toEqual(clear.snapshot().wildlife.counts);
      for(const world of [rainy,clear])world.update(getLandscapeVisual(null,true),"overview","neutral");
      const restored=rainy.snapshot();expect(restored.weatherReaction).toEqual(clear.snapshot().weatherReaction);
      expect(restored.wildlife).toEqual(clear.snapshot().wildlife);
      expect(restored.weatherReaction.splashes.every(v=>v===0)).toBe(true);
      expect(restored.weatherReaction.umbrellas.matrices.every(v=>v===0)).toBe(true);
      expect(restored).toMatchObject({weather:"neutral",rainVisible:false,flow:"neutral",warningVisible:false,liquidVisible:false});
    }finally{rainy.dispose();clear.dispose();}
  });
  it("releases owned rain geometry/material and umbrella instances without orphaning scene nodes",()=>{
    type Node={name:string;parent:unknown;dispose:()=>void;geometry:{dispose:()=>void};material:{dispose:()=>void}};
    const world=makeLandscapeDiorama() as ReturnType<typeof makeLandscapeDiorama>&{scene:{traverse:(fn:(obj:Node)=>void)=>void}};
    const umbrellas:Node[]=[],splashes:Node[]=[];
    world.scene.traverse(obj=>{if(obj.name==="landscape-citizen-umbrellas")umbrellas.push(obj);if(obj.name==="landscape-weather-splashes")splashes.push(obj);});
    expect(umbrellas).toHaveLength(1);expect(splashes).toHaveLength(1);
    const spies=[vi.spyOn(umbrellas[0],"dispose"),vi.spyOn(umbrellas[0].geometry,"dispose"),vi.spyOn(umbrellas[0].material,"dispose"),vi.spyOn(splashes[0].geometry,"dispose"),vi.spyOn(splashes[0].material,"dispose")];
    try{world.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);expect(umbrellas[0].parent).toBeNull();}
    finally{for(const spy of spies)spy.mockRestore();}
  });
});
