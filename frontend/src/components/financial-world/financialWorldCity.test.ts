import {describe,expect,it} from "vitest";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {getTwinCity,isTwinCityLevel,twinCityBuildings,type TwinCityLevel} from "./financialWorldCity";
import {buildTwinFrame,buildTwinProjection,defaultTwinPlan,safeTwinVisual} from "./financialWorldDigitalTwin";
import {getLandscapeVisual,sameLandscapeVisual} from "./financialLandscapeVisual";
import {makeLandscapeDiorama} from "./landscape3DGeometry";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import type {PlanSnapshot} from "@/src/lib/goals/lifePlanner";

const million=1_000_000;
const snapshot:PlanSnapshot={asOfMonth:"2026-12",observedFrom:"2026-06-01",observedTo:"2026-11-30",observedMonths:6,currentCash:100*million,currentNetWorth:500*million,totalDebt:0,averageIncome:20*million,averageExpense:18*million,goals:[]};
const neutral=getLandscapeVisual(null,false);
describe("P16 city evolution is derived from P11, never from elapsed time alone",()=>{
  it("distinguishes the seven bounded accumulation stages and declines",()=>{
    const start=100*million,reserve=50*million;
    expect([-1,80,100,105,125,175,250,400,1_000_000].map(value=>getTwinCity(start,reserve,value*million)?.level)).toEqual([0,0,1,2,3,4,5,6,6]);
    expect(getTwinCity(start,reserve,125*million)?.change).toBe(25*million);
    expect(getTwinCity(start,reserve,125*million)?.relativeChange).toBe(.25);
    expect(getTwinCity(0,0,10)?.level).toBe(1);
    expect(getTwinCity(0,0,50_000)?.level).toBe(2);
    expect(getTwinCity(start,reserve,NaN)).toBeNull();
    expect(getTwinCity(start,-1,start)).toBeNull();
    expect(isTwinCityLevel(7)).toBe(false);
    expect(isTwinCityLevel(1.5)).toBe(false);
  });
  it("shows visibly different 1, 5, 10 and 20 year models when cash grows, and does not grow on time alone",()=>{
    const plan=defaultTwinPlan(snapshot);
    const result=buildTwinProjection(snapshot,plan);
    const frames=[0,12,60,120,240].map(month=>buildTwinFrame(result,month)!);
    expect(frames.map(f=>f.city?.level)).toEqual([1,2,4,5,6]);
    expect(frames.map(f=>f.visual.cityLevel)).toEqual([1,2,4,5,6]);
    expect(frames.map(f=>f.cash)).toEqual([100,124,220,340,580].map(v=>v*million));
    const flat=buildTwinProjection(snapshot,{...plan,monthlyIncome:plan.monthlyExpense});
    expect(buildTwinFrame(flat,240)?.visual.cityLevel).toBe(1);
    const shock=buildTwinProjection(snapshot,{...plan,events:[{id:"car",name:"Mua xe",month:12,amount:140*million,kind:"expense"}]});
    expect(buildTwinFrame(shock,12)?.visual.cityLevel).toBe(0);
    expect(safeTwinVisual(frames[4],true)).toEqual(neutral);
    expect(sameLandscapeVisual({...neutral,cityLevel:1},{...neutral,cityLevel:4})).toBe(false);
    expect(sameLandscapeVisual(neutral,{...neutral,cityLevel:0})).toBe(false);
  });
  it("uses bounded identical sites across the renderers",()=>{
    const levels=[0,1,2,3,4,5,6] as const;
    const layouts=levels.map(twinCityBuildings);
    expect(layouts.map(rows=>rows.length)).toEqual([1,1,3,4,5,6,8]);
    expect(layouts.map(rows=>Math.max(...rows.map(row=>row.height)))).toEqual([.22,.68,.88,1.35,2.25,3.1,3.8]);
    for(const rows of layouts)for(const b of rows){
      expect(b.x).toBeGreaterThanOrEqual(-1.65);
      expect(b.x).toBeLessThanOrEqual(1.15);
      expect(b.z).toBeGreaterThanOrEqual(-3.55);
      expect(b.z).toBeLessThanOrEqual(-1.15);
    }
  });
});
describe("P16 actual geometry and fallback parity",()=>{
  it.each([true,false])("changes actual Three.js geometry and restores the original landscape (compact=%s)",compact=>{
    const world=makeLandscapeDiorama({compact});
    try{
      world.update(neutral,"overview");
      const initial=world.snapshot();
      expect(initial.cityLevel).toBeNull();
      expect(initial.cityBuildingCount).toBe(0);
      expect(initial.visibleAlpineMeshes).toBe(6);
      const levels: TwinCityLevel[]=[1,2,3,4,5,6,0,1,6];
      let allocated=0;
      for(const level of levels){
        world.update({...neutral,cityLevel:level},"overview");
        const state=world.snapshot();
        const buildings=twinCityBuildings(level);
        expect(state.cityLevel).toBe(level);
        expect(state.cityBuildingCount).toBe(buildings.length);
        expect(state.cityBuildingHeights).toEqual(buildings.map(b=>b.height));
        expect(state.visibleAlpineMeshes).toBe(0);
        expect(state.treeSlots).toBe(10);expect(state.investmentSlots).toBe(10);
        if(!allocated){allocated=state.meshCount;expect(allocated-initial.meshCount).toBeLessThanOrEqual(70);}
        else expect(state.meshCount).toBe(allocated);
      }
      world.update(neutral,"overview");
      expect(world.snapshot()).toMatchObject({cityLevel:null,cityBuildingCount:0,cityBuildingHeights:[],visibleAlpineMeshes:6,meshCount:allocated});
    }finally{world.dispose();}
  });
  it("renders the same stage and building count in SVG fallback and no simulation geometry when masked",()=>{
    for(const level of [0,1,2,3,4,5,6] as const){
      const html=renderToStaticMarkup(createElement(FinancialLandscapeScene,{visual:{...neutral,cityLevel:level}}));
      expect(html).toContain('data-p16-city-scene="'+level+'"');
      expect(html.match(/data-p16-city-building="/g)).toHaveLength(twinCityBuildings(level).length);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
    expect(renderToStaticMarkup(createElement(FinancialLandscapeScene,{visual:neutral}))).not.toContain("data-p16-city-scene");
  });
});
