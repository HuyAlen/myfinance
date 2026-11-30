import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import {getLandscapeVisual} from "./financialLandscapeVisual";
import {getLandscapeDaylightPalette,type LandscapeDaylightMode} from "./landscapeDaylight";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),geometry=read("landscape3DGeometry.js"),webgl=read("FinancialLandscapeWebGL.tsx"),page=read("FinancialWorldPage.tsx"),clock=read("useLandscapeDaylight.ts"),css=read("FinancialLandscape.module.css");
const noop=()=>{};
const view=(mode:LandscapeDaylightMode,minute:number,hidden=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:false,onToggleMotion:noop,daylightMode:mode,daylightMinute:minute,onDaylightMode:noop}));
describe("P10.4 local daylight presentation contracts",()=>{
  it("renders native mode controls and the same eight financial metrics in day/night/fallback",()=>{
    const day=view("day",720),night=view("night",0);
    expect(day).toContain('data-landscape-daylight-version="p10.4"');
    expect(day).toContain('aria-pressed="true" data-landscape-daylight-mode="day"');
    expect(night).toContain('aria-pressed="true" data-landscape-daylight-mode="night"');
    expect(night).toContain('data-landscape-daylight="night"');
    expect(night).toContain('data-landscape-night-sky="true"');
    for(const html of [day,night,view("auto",375,true)]){
      expect(html).toContain("không theo tháng đang xem");
      expect(html).toContain('data-landscape-weather="neutral"');
      expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
      expect(html.match(/data-landscape-daylight-mode="/g)).toHaveLength(3);
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
  });
  it("composes the night sky with all weather categories in the SVG fallback",()=>{
    for(const weather of ["neutral","sunny","cloudy","rain"] as const){
      const html=renderToStaticMarkup(createElement(FinancialLandscapeScene,{visual:getLandscapeVisual(null,false),weather,daylightMinute:0}));
      expect(html).toContain(getLandscapeDaylightPalette(weather,0).sky[0]);
      expect(html).toContain('data-landscape-night-sky="true"');
      expect(html.includes('data-landscape-weather-rain="true"')).toBe(weather==="rain");
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(32*1024);
    }
  });
  it("keeps one frame owner, page-scoped clock, native controls and no renderer remount",()=>{
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(engine).toContain("if(world.setDaylight(minute))draw()");
    expect(geometry).toContain("daylightMinute=normalized;setWeather(weather)");
    expect(webgl).toContain("engineRef.current?.setDaylight(daylightMinute)");
    expect(webgl).toContain("instance.setDaylight(latest.current.daylightMinute)");
    expect(webgl).toContain("}, [onStatus]);");
    expect(page).toContain('useState<LandscapeDaylightMode>("auto")');
    expect(page.match(/useLandscapeDaylight\(daylightMode\)/g)).toHaveLength(1);
    expect(page.match(/onDaylightMode=\{/g)).toHaveLength(3);
    expect(clock).toContain('mode==="auto"?subscribeLandscapeMinute:noSubscription');
    expect(clock).toContain('document.visibilityState!=="visible"');
    expect(clock).not.toMatch(/requestAnimationFrame|setInterval|geolocation|localStorage/);
    expect(css).toContain(".daylightModes button { min-height:44px;min-width:44px;");
  });
});
