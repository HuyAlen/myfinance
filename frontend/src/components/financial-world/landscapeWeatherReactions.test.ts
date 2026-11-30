import {describe,expect,it} from "vitest";
import {getLandscapeWeatherReaction,makeRainRippleBuffer,rainRippleCount,RAIN_RING_SEGMENTS,writeRainRipples} from "./landscapeWeatherReactions";
import {LAKE_SURFACE} from "./landscapeWildlifePaths";
import type {LandscapeWeather} from "./financialLandscapeWeather";
describe("P10.5 fixed weather reaction policy",()=>{
  it("keeps neutral baseline and only categorical bounded reactions",()=>{
    const neutral=getLandscapeWeatherReaction("neutral"),rain=getLandscapeWeatherReaction("rain"),sun=getLandscapeWeatherReaction("sunny"),cloud=getLandscapeWeatherReaction("cloudy");
    expect(neutral).toEqual({wind:1,windRate:1,wet:false,waterReflection:1,flightMotion:1});
    expect(rain.wet).toBe(true);expect(rain.wind).toBeGreaterThan(neutral.wind);
    expect(rain.flightMotion).toBeLessThan(cloud.flightMotion);
    expect(sun.waterReflection).toBeGreaterThan(neutral.waterReflection);
    expect(cloud.windRate).toBeLessThan(neutral.windRate);
    for(const weather of ["neutral","sunny","cloudy","rain"] as const){
      const r=getLandscapeWeatherReaction(weather);
      expect(r.wind).toBeGreaterThan(0);expect(r.wind).toBeLessThan(2);
      expect(r.waterReflection).toBeGreaterThan(.5);expect(r.waterReflection).toBeLessThan(1.5);
      expect(r.flightMotion).toBeGreaterThan(0);expect(r.flightMotion).toBeLessThanOrEqual(1);
    }
    expect(getLandscapeWeatherReaction("unexpected" as LandscapeWeather)).toEqual(neutral);
  });
  it("allocates fixed desktop and compact line budgets",()=>{
    expect(rainRippleCount(false)).toBe(8);expect(rainRippleCount(true)).toBe(4);
    for(const compact of [false,true]){
      expect(makeRainRippleBuffer(compact)).toHaveLength(rainRippleCount(compact)*RAIN_RING_SEGMENTS*6);
    }
  });
  it("keeps every ring vertex inside the actual lake with finite positions",()=>{
    for(const compact of [false,true]){
      const b=makeRainRippleBuffer(compact);
      for(let i=0;i<80;i++){
        writeRainRipples(b,i*.08,true,true);
        for(let j=0;j<b.length;j+=3){
          expect(Math.hypot((b[j]-LAKE_SURFACE.x)/LAKE_SURFACE.rx,(b[j+2]-LAKE_SURFACE.z)/LAKE_SURFACE.rz)).toBeLessThan(.85);
          expect(b[j+1]).toBeCloseTo(LAKE_SURFACE.y+.013,6);
        }
      }
    }
  });
  it("animates deterministically, freezes without motion and clears the entire buffer",()=>{
    const b=makeRainRippleBuffer(false);
    writeRainRipples(b,0,false,true);const initial=Array.from(b);
    writeRainRipples(b,.4,true,true);expect(Array.from(b)).not.toEqual(initial);
    writeRainRipples(b,500,false,true);expect(Array.from(b)).toEqual(initial);
    writeRainRipples(b,NaN,true,true);expect(Array.from(b)).toEqual(initial);
    writeRainRipples(b,.4,true,false);expect(b.every(value=>value===0)).toBe(true);
  });
});
