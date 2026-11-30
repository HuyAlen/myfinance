import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
import {type LandscapeQualityMode} from "./landscapeMobilePolicy";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),geometry=read("landscape3DGeometry.js"),webgl=read("FinancialLandscapeWebGL.tsx"),page=read("FinancialWorldPage.tsx"),css=read("FinancialLandscape.module.css");
const noop=()=>{};
const view=(qualityMode:LandscapeQualityMode,hidden=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop,qualityMode,onQualityMode:noop,onToggleCitizens:noop,onToggleTransport:noop,onToggleWildlife:noop,onToggleWeather:noop,onDaylightMode:noop}));
describe("P10.6 unified effect panel and performance contracts",()=>{
  it("provides one native quality group and one effects group with exactly one selected preset",()=>{
    for(const mode of ["auto","high","balanced","economy"] as const){
      const html=view(mode);
      expect(html).toContain('data-landscape-polish-version="p10.6"');
      expect(html.match(/data-landscape-quality-controls="true"/g)).toHaveLength(1);
      expect(html.match(/data-landscape-effects-panel="true"/g)).toHaveLength(1);
      expect(html.match(/data-landscape-quality-preset="/g)).toHaveLength(4);
      expect(html).toContain('aria-pressed="true" data-landscape-quality-preset="'+mode+'"');
      expect(html.match(/aria-pressed="true" data-landscape-quality-preset="/g)).toHaveLength(1);
      for(const name of ["citizens","transport","wildlife","weather"])expect(html.match(new RegExp('data-landscape-'+name+'-toggle="true"',"g"))).toHaveLength(1);
    }
  });
  it("preserves lightweight fallback, native labels and privacy across all requested modes",()=>{
    for(const mode of ["auto","high","balanced","economy"] as const){
      const html=view(mode,true);
      expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
      expect(html).toContain('data-landscape-renderer="svg"');
      expect(html).toContain('data-landscape-weather="neutral"');
      expect(html).toContain('data-landscape-motion="paused"');
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
  });
  it("keeps preference outside keyed scene, same canvas, single frame owner and immediate finance draws",()=>{
    expect(page).toContain('useState<LandscapeQualityMode>("auto")');
    expect(page.match(/onQualityMode=\{/g)).toHaveLength(3);
    expect(webgl).toContain("engineRef.current?.setQuality(qualityMode)");
    expect(webgl).toContain("instance.setQuality(latest.current.qualityMode)");
    expect(webgl).toContain("}, [onStatus]);");
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(engine).toContain("world.update(visual,selected,weather);draw();");
    expect(engine).toContain("running:running&&canAnimateLandscapeTier(tier)");
    expect(engine).toContain("cameraChanged||lastLeaderRegion!==selectedRegion");
    expect(engine).not.toMatch(/setInterval|setTimeout/);
  });
  it("keeps mobile targets, visible focus and independent GPU cleanup without changing finance semantics",()=>{
    expect(css).toContain(".effectGrid button { min-width:0;min-height:44px;");
    expect(css).toContain("@media (forced-colors:active)");
    expect(page).toContain("qualityMode!==\"economy\"");
    expect(geometry).toContain("ownedInstances.add(batch)");
    expect(geometry).toContain("release(()=>batch.dispose())");
    expect(geometry).toContain("catch(error){citizens.dispose();disposeBase();throw error;}");
    expect(geometry).toContain('if(flow==="neutral")return;');
  });
});
