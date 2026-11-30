import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
import {buildFinancialLandscape,type LandscapeInput} from "./financialLandscapeModel";
import {resolveDaylightMinute,type LandscapeDaylightMode} from "./landscapeDaylight";

const empty:LandscapeInput={wallets:[],savings:[],investments:[],debts:[],goals:[],goalFundingTransactions:[],forexAccounts:[],forexCashTransactions:[],transactions:[],categories:[],savingMovements:[],budgets:[],dateRange:{startDate:"2026-11-01",endDate:"2026-11-30"},budgetMonth:"2026-11"};
const dataFor=(flow:number)=>buildFinancialLandscape({...empty,transactions:flow===0?[]:[{id:"t",type:flow>0?"income":"expense",amount:Math.abs(flow),categoryId:"c",walletId:"w",note:"",date:"2026-11-10"}]});
const noop=()=>{};
const view=(flow:number,minute:number,hidden=false,weatherEnabled=true,mode:LandscapeDaylightMode="auto",stateKind:"ready"|"loading"|"error"="ready")=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:stateKind==="ready"?{kind:"ready",data:dataFor(flow)}:{kind:stateKind},selected:"overview",period:"tháng 11",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:false,onToggleMotion:noop,weatherEnabled,daylightMode:mode,daylightMinute:resolveDaylightMinute(mode,minute)}));
const status=(html:string)=>{const label=html.match(/<span[^>]*data-landscape-weather-label="true"[^>]*>[\s\S]*?<\/span>/)?.[0];if(!label)throw new Error("Missing status");return label;};

describe("Daylight-aware financial landscape status",()=>{
  it.each([[375,"Bình minh","dawn","sunrise"],[720,"Ban ngày","day","sun"],[1095,"Hoàng hôn","dusk","sunset"],[1385,"Ban đêm","night","moon"]] as const)("uses scene phase at local minute %s", (minute,label,phase,icon)=>{
    const html=view(100,minute);
    expect(status(html)).toContain(label+" · Dòng tiền dương");
    expect(status(html)).toContain("lucide-"+icon);
    expect(status(html)).not.toContain("Nắng");
    expect(html).toContain('data-landscape-daylight="'+phase+'"');
    expect(html).toContain('data-landscape-weather="sunny"');
  });
  it.each([[100,"Dòng tiền dương","sunny"],[0,"Dòng tiền bằng 0","cloudy"],[-100,"Dòng tiền âm","rain"]] as const)("keeps finance signal independent of the night phase: %s", (flow,label,weather)=>{
    const html=view(flow,1385);
    expect(status(html)).toContain("Ban đêm · "+label);
    expect(status(html)).toContain("lucide-moon");
    expect(status(html)).not.toContain("lucide-sun");
    expect(html).toContain('data-landscape-weather="'+weather+'"');
    expect(html).toContain('data-landscape-night-sky="true"');
    expect(html.includes('data-landscape-weather-rain="true"')).toBe(weather==="rain");
  });
  it("respects manual day/night modes rather than the device minute alone",()=>{
    expect(status(view(100,1385,false,true,"day"))).toContain("Ban ngày · Dòng tiền dương");
    expect(status(view(100,720,false,true,"night"))).toContain("Ban đêm · Dòng tiền dương");
  });
  it("does not reveal the sign when masked, disabled, loading or unavailable",()=>{
    for(const html of [view(100,1385,true),view(-100,1385,true),view(100,1385,false,false),view(100,1385,false,true,"auto","loading"),view(-100,1385,false,true,"auto","error")]){
      expect(status(html)).toContain("Ban đêm · Thời tiết trung tính");
      expect(status(html)).not.toMatch(/Dòng tiền (dương|âm|bằng 0)/);
      expect(html).toContain('data-landscape-weather="neutral"');
    }
  });
});
