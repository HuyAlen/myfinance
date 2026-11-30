import {describe,expect,it} from "vitest";
import {COMPACT_IDLE_MS,COMPACT_SLOW_FRAMES,isCompactLandscape,landscapeRenderBudget,sampleLandscapePressure,shouldRenderLandscapeFrame} from "./landscapeMobilePolicy";
describe("P8 bounded mobile renderer policy",()=>{
  it("keeps desktop budget and chooses compact on narrow/coarse/low-memory devices",()=>{
    expect(isCompactLandscape(false,1200)).toBe(false);
    expect(isCompactLandscape(false,1200,8)).toBe(false);
    expect(isCompactLandscape(true,1200)).toBe(true);
    expect(isCompactLandscape(false,430)).toBe(true);
    expect(isCompactLandscape(false,1200,2)).toBe(true);
    expect(landscapeRenderBudget("desktop")).toEqual({pixelRatio:1.5,intervalMs:33,shadows:true});
    expect(landscapeRenderBudget("compact")).toEqual({pixelRatio:1,intervalMs:50,shadows:true});
    expect(landscapeRenderBudget("economy")).toEqual({pixelRatio:.75,intervalMs:80,shadows:false});
  });
  it("downgrades only after sustained pressure, never from one slow frame",()=>{
    let state:{tier:"compact"|"economy"|"desktop";streak:number}={tier:"compact",streak:0};
    for(let i=0;i<COMPACT_SLOW_FRAMES-1;i++){state=sampleLandscapePressure(state.tier,state.streak,120,40);expect(state.tier).toBe("compact");}
    state=sampleLandscapePressure(state.tier,state.streak,120,40);
    expect(state.tier).toBe("economy");
    expect(sampleLandscapePressure(state.tier,0,20,1).tier).toBe("economy");
    expect(sampleLandscapePressure("desktop",100,999,999).tier).toBe("desktop");
  });
  it("resets streak on healthy or invalid timing",()=>{
    expect(sampleLandscapePressure("compact",10,60,5)).toEqual({tier:"compact",streak:0});
    expect(sampleLandscapePressure("compact",10,NaN,5)).toEqual({tier:"compact",streak:0});
  });
  const input={disposed:false,failed:false,visible:true,running:true,compact:true,now:1000,activeUntil:COMPACT_IDLE_MS,transitioning:false,dirty:false};
  it("stops compact animation after idle; transitions and deliberate paint wake it",()=>{
    expect(shouldRenderLandscapeFrame(input)).toBe(true);
    const idle={...input,now:COMPACT_IDLE_MS};
    expect(shouldRenderLandscapeFrame(idle)).toBe(false);
    expect(shouldRenderLandscapeFrame({...idle,transitioning:true})).toBe(true);
    expect(shouldRenderLandscapeFrame({...idle,dirty:true,running:false})).toBe(true);
    expect(shouldRenderLandscapeFrame({...idle,compact:false})).toBe(true);
  });
  it.each(["disposed","failed","visible"] as const)("never schedules background or failed rendering: %s",key=>{
    expect(shouldRenderLandscapeFrame({...input,dirty:true,transitioning:true,[key]:key!=="visible"})).toBe(false);
  });
  it("honors motion off even during active time unless a user paint is queued",()=>{
    expect(shouldRenderLandscapeFrame({...input,running:false})).toBe(false);
    expect(shouldRenderLandscapeFrame({...input,running:false,dirty:true})).toBe(true);
  });
});
