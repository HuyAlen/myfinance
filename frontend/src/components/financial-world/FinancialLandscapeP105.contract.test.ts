import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import {buildFinancialLandscape,type LandscapeInput} from "./financialLandscapeModel";
import {getLandscapeVisual} from "./financialLandscapeVisual";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),geometry=read("landscape3DGeometry.js"),policy=read("landscapeWeatherReactions.ts"),citizens=read("landscape3DCitizens.js"),wildlife=read("landscape3DWildlife.js"),css=read("FinancialLandscape.module.css"),page=read("FinancialWorldPage.tsx");
const noop=()=>{};
const empty:LandscapeInput={wallets:[],savings:[],investments:[],debts:[],goals:[],goalFundingTransactions:[],forexAccounts:[],forexCashTransactions:[],transactions:[],categories:[],savingMovements:[],budgets:[],dateRange:{startDate:"2026-11-01",endDate:"2026-11-30"},budgetMonth:"2026-11"};
const data=buildFinancialLandscape({...empty,transactions:[{id:"t",type:"expense",amount:120,categoryId:"c",walletId:"w",note:"",date:"2026-11-10"}]});
const view=(state:Parameters<typeof FinancialLandscapeView>[0]["state"],hidden=false,weatherEnabled=true)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state,hidden,weatherEnabled,onToggleWeather:noop,selected:"overview",period:"tháng 11",onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:false,onToggleMotion:noop,daylightMode:"night",daylightMinute:0,onDaylightMode:noop}));
describe("P10.5 presentation and privacy contracts",()=>{
  it("shows rain reactions only for current canonical rain and clears them on masked/off/loading/error views",()=>{
    const rain=view({kind:"ready",data});
    expect(rain).toContain('data-landscape-weather-reactions-version="p10.5"');
    expect(rain).toContain('data-landscape-weather-reactions-help="true"');
    expect(rain).toContain('data-landscape-weather-splashes="true"');
    expect(rain).toContain('data-landscape-weather-rain="true"');
    expect(rain).toContain('data-landscape-daylight="night"');
    for(const html of [view({kind:"ready",data},true),view({kind:"ready",data},false,false),view({kind:"loading"}),view({kind:"error"})]){
      expect(html).toContain('data-landscape-weather="neutral"');
      expect(html).not.toContain('data-landscape-weather-splashes="true"');
      expect(html).not.toContain('data-landscape-weather-rain="true"');
      expect(html).not.toContain('data-landscape-water-reflection="true"');
      expect(html).toContain('data-landscape-daylight="night"');
      expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
  });
  it("retains lightweight SVG fallback with categorical lake detail and no financial value changes",()=>{
    for(const weather of ["neutral","sunny","cloudy","rain"] as const){
      const html=renderToStaticMarkup(createElement(FinancialLandscapeScene,{visual:getLandscapeVisual(null,true),weather,daylightMinute:720}));
      expect(html.includes('data-landscape-weather-splashes="true"')).toBe(weather==="rain");
      expect(html.includes('data-landscape-water-reflection="true"')).toBe(weather==="sunny");
      expect(html).not.toContain('data-landscape-liquid-fill="true"');
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(32*1024);
    }
  });
  it("reuses the existing category, native toggle, motion gates and frame owner",()=>{
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(engine).toContain("world.setWeatherReactionTier(tier)");
    expect(geometry).toContain("reaction=getLandscapeWeatherReaction(next)");
    expect(geometry).toContain("citizens.setRainGear(reaction.wet)");
    expect(geometry).toContain("transport.setWetRoad(reaction.wet)");
    expect(geometry).toContain("wildlife.setFlightMotion(reaction.flightMotion)");
    expect(geometry).toContain("writeRainRipples(splashPositions,0,false,false)");
    expect(geometry).toContain("const moving=ambient&&!weatherEconomy");
    expect(citizens).toContain("umbrellas.instanceMatrix.array.fill(0)");
    expect(page).toContain("getFinancialWeather(data?.flow.operatingNetCashFlow ?? null, hidden, weatherEnabled)");
    expect(css).toContain('.stage[data-landscape-motion="running"][data-landscape-weather="rain"] .treeCrown');
    expect(policy+citizens+wildlife).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|TextureLoader|GLTFLoader|https?:\/\//);
  });
});
