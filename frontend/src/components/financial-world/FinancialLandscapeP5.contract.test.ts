import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";
import { getLandscapeVisual } from "./financialLandscapeVisual";
import { getLandscapeWeatherPalette } from "./financialLandscapeWeather";

const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const page=read("FinancialWorldPage.tsx"),css=read("FinancialLandscape.module.css"),engine=read("landscape3DEngine.js"),component=read("FinancialLandscapeWebGL.tsx"),geometry=read("landscape3DGeometry.js");
const noop=()=>{};
const empty: LandscapeInput={
  wallets:[],savings:[],investments:[],debts:[],goals:[],goalFundingTransactions:[],forexAccounts:[],forexCashTransactions:[],transactions:[],categories:[],savingMovements:[],budgets:[],
  dateRange:{startDate:"2026-11-01",endDate:"2026-11-30"},budgetMonth:"2026-11",
};
const data=buildFinancialLandscape({...empty,transactions:[{id:"t",type:"expense",amount:120,categoryId:"c",walletId:"w",note:"",date:"2026-11-10"}]});
const view=(state:Parameters<typeof FinancialLandscapeView>[0]["state"],hidden=false,weatherEnabled=true)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state,hidden,weatherEnabled,onToggleWeather:noop,selected:"overview",period:"tháng 11",onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));

describe("P5 presentation contracts",()=>{
  it("renders weather for the loaded canonical period in the existing viewport",()=>{
    const html=view({kind:"ready",data});
    expect(html).toContain('data-landscape-weather-version="p5"');
    expect(html).toContain('data-landscape-weather="rain"');
    expect(html).toContain("Mưa nhẹ · Dòng tiền âm");
    expect(html).toContain('data-landscape-weather-rain="true"');
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).toContain('data-landscape-renderer="svg"');
    expect(html).toContain('aria-label="Thời tiết tài chính" aria-pressed="true"');
    expect(html).not.toMatch(/<canvas|<script|<image/);
    expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
  });
  it("never leaves a weather-derived signal on loading, error, masked or disabled views",()=>{
    for(const html of [view({kind:"loading"}),view({kind:"error"}),view({kind:"ready",data},true),view({kind:"ready",data},false,false)]){
      expect(html).toContain('data-landscape-weather="neutral"');
      expect(html).toContain("Thời tiết trung tính");
      expect(html).not.toContain('data-landscape-weather-rain="true"');
      expect(html).not.toContain("Mưa nhẹ · Dòng tiền âm");
    }
  });
  it("provides all four palettes on the SVG fallback without an extra animation loop",()=>{
    for(const weather of ["neutral","sunny","cloudy","rain"] as const){
      const html=renderToStaticMarkup(createElement(FinancialLandscapeScene,{visual:getLandscapeVisual(null,false),weather}));
      expect(html).toContain(getLandscapeWeatherPalette(weather).sky[0]);
      expect(html.includes('data-landscape-weather-rain="true"')).toBe(weather==="rain");
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(32*1024);
    }
  });
  it("uses the existing renderer lifecycle and clears weather before paint",()=>{
    expect(component).toContain("useLayoutEffect");
    expect(component).toContain("engineRef.current?.update(visual, selected, weather)");
    expect(component).toContain("latest.current.weather");
    expect(engine).toContain("world.update(visual,selected,weather)");
    expect(geometry).toContain("new THREE.LineSegments");
    expect(geometry).toContain("rainPositions.fill(0)");
    expect(geometry).toContain("ownedGeometries.add(rainGeo);ownedMaterials.add(rainMaterial)");
    expect(geometry).toContain("animateRain(seconds,ambient)");
    expect(geometry).not.toMatch(/requestAnimationFrame|setInterval|setTimeout/);
    expect(page).toContain("getFinancialWeather(data?.flow.operatingNetCashFlow ?? null, hidden, weatherEnabled)");
    expect(css).toContain('.stage[data-landscape-weather="rain"] .webglHost');
    expect(css).toContain("container: landscape-space / size");
    expect(css).not.toMatch(/will-change|backdrop-filter/);
  });
});
