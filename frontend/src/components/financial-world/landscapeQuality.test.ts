import {describe,expect,it} from "vitest";
import {LANDSCAPE_QUALITY_MODES,LANDSCAPE_QUALITY_LABELS,resolveLandscapeQuality,canAnimateLandscapeTier,landscapeRenderBudget,shouldRenderLandscapeFrame} from "./landscapeMobilePolicy";
describe("P10.6 safe quality presets",()=>{
  it("uses auto/high desktop, balanced compact and explicit economy without changing the device budget",()=>{
    expect(LANDSCAPE_QUALITY_MODES).toEqual(["auto","high","balanced","economy"]);
    expect(LANDSCAPE_QUALITY_MODES.map(m=>LANDSCAPE_QUALITY_LABELS[m])).toEqual(["Tự động","Chất lượng cao","Cân bằng","Tiết kiệm"]);
    expect(resolveLandscapeQuality("auto",false,false)).toBe("desktop");
    expect(resolveLandscapeQuality("high",false,false)).toBe("desktop");
    expect(resolveLandscapeQuality("balanced",false,false)).toBe("compact");
    expect(resolveLandscapeQuality("economy",false,false)).toBe("economy");
  });
  it("never promotes a compact device above its baseline",()=>{
    for(const mode of ["auto","high","balanced"] as const)expect(resolveLandscapeQuality(mode,true,false)).toBe("compact");
    expect(resolveLandscapeQuality("economy",true,false)).toBe("economy");
  });
  it("latches observed pressure regardless of requested mode and keeps quality budgets bounded",()=>{
    for(const mode of LANDSCAPE_QUALITY_MODES)for(const compact of [false,true])expect(resolveLandscapeQuality(mode,compact,true)).toBe("economy");
    expect(landscapeRenderBudget("economy")).toEqual({pixelRatio:.75,intervalMs:80,shadows:false});
    expect(landscapeRenderBudget("compact").pixelRatio).toBeLessThan(landscapeRenderBudget("desktop").pixelRatio);
  });
  it("allows explicit dirty paints but no ambient frames in economy or background",()=>{
    const input={disposed:false,failed:false,visible:true,running:canAnimateLandscapeTier("economy"),compact:true,now:10,activeUntil:8000,transitioning:false,dirty:false};
    expect(canAnimateLandscapeTier("desktop")).toBe(true);expect(canAnimateLandscapeTier("compact")).toBe(true);
    expect(shouldRenderLandscapeFrame(input)).toBe(false);
    expect(shouldRenderLandscapeFrame({...input,dirty:true})).toBe(true);
    expect(shouldRenderLandscapeFrame({...input,dirty:true,visible:false})).toBe(false);
  });
});
