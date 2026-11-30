import {describe,expect,it,vi} from "vitest";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import {getLandscapeVisual} from "./financialLandscapeVisual";
import {getLandscapeWeatherPalette} from "./financialLandscapeWeather";
describe("P10.4 real Three.js daylight integration",()=>{
  it("changes existing lights and fixed lamps without reallocating scene geometry",()=>{
    for(const compact of [false,true]){
      const world=makeLandscapeDiorama({compact});
      try{
        const day=world.snapshot();
        expect(day.daylight).toMatchObject({minute:720,phase:"day",night:0,streetLampCount:compact?1:2});
        expect(world.setDaylight(0)).toBe(true);
        const night=world.snapshot();
        expect(night.daylight).toMatchObject({minute:0,phase:"night",night:1});
        expect(night.daylight.windowIntensity).toBeGreaterThan(day.daylight.windowIntensity);
        expect(night.keyIntensity).toBeLessThan(day.keyIntensity);
        expect(night.meshCount).toBe(day.meshCount);expect(night.meshCount).toBeLessThan(300);
        expect(world.setDaylight(1440)).toBe(false);
        expect(world.setDaylight(720)).toBe(true);
        expect(world.snapshot().keyIntensity).toBe(getLandscapeWeatherPalette("neutral").keyIntensity);
      }finally{world.dispose();}
    }
  });
  it("preserves rain and every financial semantic signal when changing illumination",()=>{
    const world=makeLandscapeDiorama();
    try{
      const visual={...getLandscapeVisual(null,false),savingShare:.6,investmentShare:.2,liquidShare:.4,goalProgress:.5,flow:"negative" as const,budgetWarning:true};
      world.update(visual,"budgets","rain");const day=world.snapshot();
      world.setDaylight(0);const night=world.snapshot();
      expect(night).toMatchObject({weather:"rain",rainVisible:true,flow:"negative",coloredTrees:day.coloredTrees,coloredPlots:day.coloredPlots,liquidVisible:true,goalVisible:true,warningVisible:true,visibleRegions:day.visibleRegions});
      expect(night.citizens).toEqual(day.citizens);expect(night.wildlife).toEqual(day.wildlife);
      expect(night.transport.boxes).toEqual(day.transport.boxes);
      world.update(getLandscapeVisual(null,true),"overview","neutral");
      expect(world.snapshot()).toMatchObject({weather:"neutral",rainVisible:false,rainY:null,flow:"neutral",coloredTrees:0,coloredPlots:0,liquidVisible:false,goalVisible:false,warningVisible:false,daylight:{phase:"night"}});
    }finally{world.dispose();}
  });
  it("keeps headlights independent of motion, finance and the transport preference",()=>{
    const world=makeLandscapeDiorama({compact:true});
    try{
      expect(world.snapshot().transport).toMatchObject({headlightsVisible:false,headlightCount:2,headlightTriangles:24});
      world.setDaylight(0);expect(world.snapshot().transport.headlightsVisible).toBe(true);
      world.setTransportTier("economy");world.animate(1,true);
      expect(world.snapshot().transport).toMatchObject({headlightsVisible:true,economy:true,moving:false});
      world.setTransportEnabled(false);expect(world.snapshot().transport.headlightsVisible).toBe(false);
      world.setTransportEnabled(true);expect(world.snapshot().transport.headlightsVisible).toBe(true);
      world.setDaylight(720);expect(world.snapshot().transport.headlightsVisible).toBe(false);
    }finally{world.dispose();}
  });
  it("releases the headlight batch and its material through existing ownership",()=>{
    type Node={name:string;dispose:()=>void;parent:unknown;material:{dispose:()=>void}};
    const world=makeLandscapeDiorama() as ReturnType<typeof makeLandscapeDiorama>&{scene:{traverse:(fn:(obj:Node)=>void)=>void}};
    const lamps:Node[]=[];world.scene.traverse(obj=>{if(obj.name==="landscape-transport-headlights")lamps.push(obj);});
    expect(lamps).toHaveLength(1);
    const spies=[vi.spyOn(lamps[0],"dispose"),vi.spyOn(lamps[0].material,"dispose")];
    try{world.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);expect(lamps[0].parent).toBeNull();}
    finally{for(const spy of spies)spy.mockRestore();}
  });
});
