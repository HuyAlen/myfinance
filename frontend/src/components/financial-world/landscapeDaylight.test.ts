import {describe,expect,it} from "vitest";
import {DAYLIGHT_NOON,getLandscapeDaylight,getLandscapeDaylightPalette,normalizeDaylightMinute,resolveDaylightMinute,mixDaylightColor} from "./landscapeDaylight";
import {getLandscapeWeatherPalette} from "./financialLandscapeWeather";

describe("P10.4 fixed local-clock palette",()=>{
  it("maps all four phases and manual overrides including invalid and wrapped minutes",()=>{
    expect(getLandscapeDaylight(0).phase).toBe("night");
    expect(getLandscapeDaylight(375).phase).toBe("dawn");
    expect(getLandscapeDaylight(720).phase).toBe("day");
    expect(getLandscapeDaylight(1095).phase).toBe("dusk");
    expect(resolveDaylightMinute("day",0)).toBe(720);
    expect(resolveDaylightMinute("night",720)).toBe(0);
    expect(resolveDaylightMinute("auto",375)).toBe(375);
    expect(normalizeDaylightMinute(NaN)).toBe(DAYLIGHT_NOON);
    expect(normalizeDaylightMinute(Infinity)).toBe(DAYLIGHT_NOON);
    expect(normalizeDaylightMinute(-1)).toBe(1439);
    expect(normalizeDaylightMinute(1440)).toBe(0);
  });
  it("smoothly interpolates bounded day and night strengths with continuous boundaries",()=>{
    for(let t=0;t<1440;t++){
      const a=getLandscapeDaylight(t),b=getLandscapeDaylight(t+1);
      expect(a.day+a.night).toBeCloseTo(1,10);
      expect(a.day).toBeGreaterThanOrEqual(0);expect(a.day).toBeLessThanOrEqual(1);
      expect(Math.abs(b.day-a.day)).toBeLessThanOrEqual(.011);
    }
    expect(getLandscapeDaylight(375).day).toBeCloseTo(.5);
    expect(getLandscapeDaylight(1095).night).toBeCloseTo(.5);
  });
  it("preserves original weather palette exactly at noon and rain at every phase",()=>{
    for(const weather of ["neutral","sunny","cloudy","rain"] as const){
      const base=getLandscapeWeatherPalette(weather),day=getLandscapeDaylightPalette(weather,720);
      expect(day).toMatchObject(base);
      for(const t of [0,300,375,450,720,1095,1170]){
        const palette=getLandscapeDaylightPalette(weather,t);
        expect(palette.rain).toBe(base.rain);expect(palette.cloudOpacity).toBe(base.cloudOpacity);
        expect(palette.keyIntensity).toBeGreaterThan(0);expect(palette.hemisphereIntensity).toBeGreaterThan(.7);
        expect(palette.environmentIntensity).toBeGreaterThan(0);
        expect(palette.sky.every(c=>/^#[0-9a-f]{6}$/i.test(c))).toBe(true);
      }
    }
  });
  it("lights windows and moon at night without retaining daytime sun or rain stars",()=>{
    const day=getLandscapeDaylightPalette("neutral",720),night=getLandscapeDaylightPalette("neutral",0);
    expect(night.windowIntensity).toBeGreaterThan(day.windowIntensity);
    expect(night.sunOpacity).toBe(0);expect(night.moonOpacity).toBeGreaterThan(0);
    expect(night.starOpacity).toBeGreaterThan(0);expect(night.keyIntensity).toBeLessThan(day.keyIntensity);
    expect(getLandscapeDaylightPalette("rain",0).starOpacity).toBe(0);
    expect(day.moonOpacity).toBe(0);expect(day.lampStrength).toBe(0);
    expect(mixDaylightColor("#ABCDEF","#000000",0)).toBe("#ABCDEF");
    expect(mixDaylightColor("#000000","#ffffff",.5)).toBe("#808080");
  });
});
