import { describe, expect, it } from "vitest";
import { getFinancialWeather, getLandscapeWeatherPalette, LANDSCAPE_WEATHER_LABELS } from "./financialLandscapeWeather";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";
import { getLandscapeVisual } from "./financialLandscapeVisual";
import { makeLandscapeDiorama } from "./landscape3DGeometry";

const empty: LandscapeInput = {
  wallets: [], savings: [], investments: [], debts: [], goals: [], goalFundingTransactions: [],
  forexAccounts: [], forexCashTransactions: [], transactions: [], categories: [], savingMovements: [], budgets: [],
  dateRange: { startDate: "2026-11-01", endDate: "2026-11-30" }, budgetMonth: "2026-11",
};

describe("P5 truthful financial weather", () => {
  it.each([[1,"sunny"],[.001,"sunny"],[-1,"rain"],[-.001,"rain"],[0,"cloudy"],[-0,"cloudy"],[null,"neutral"],[NaN,"neutral"],[Infinity,"neutral"],[-Infinity,"neutral"]] as const)("maps %s by sign only", (net, expected) => {
    expect(getFinancialWeather(net,false,true)).toBe(expected);
  });
  it("uses canonical operating cash flow and not current assets", () => {
    const expense=buildFinancialLandscape({...empty, wallets:[{id:"w",name:"Cash",type:"cash",balance:1000000}], transactions:[{id:"t",type:"expense",amount:50,categoryId:"c",walletId:"w",note:"",date:"2026-11-10"}]});
    const income=buildFinancialLandscape({...empty,transactions:[{id:"t",type:"income",amount:50,categoryId:"c",walletId:"w",note:"",date:"2026-11-10"}]});
    expect(getFinancialWeather(expense.flow.operatingNetCashFlow,false,true)).toBe("rain");
    expect(getFinancialWeather(income.flow.operatingNetCashFlow,false,true)).toBe("sunny");
    expect(getFinancialWeather(buildFinancialLandscape(empty).flow.operatingNetCashFlow,false,true)).toBe("cloudy");
  });
  it("neutralizes every weather category when masked or disabled", () => {
    for(const net of [-999999,0,999999,null,NaN]){
      expect(getFinancialWeather(net,true,true)).toBe("neutral");
      expect(getFinancialWeather(net,false,false)).toBe("neutral");
    }
    expect(LANDSCAPE_WEATHER_LABELS.neutral).toBe("Thời tiết trung tính");
  });
  it("uses bounded categorical lighting, never magnitude-derived weather", () => {
    const sunny=getLandscapeWeatherPalette("sunny"),rain=getLandscapeWeatherPalette("rain"),neutral=getLandscapeWeatherPalette("neutral");
    expect(sunny.keyIntensity).toBeGreaterThan(rain.keyIntensity);
    expect(rain.cloudOpacity).toBeGreaterThan(sunny.cloudOpacity);
    expect(neutral.rain).toBe(false);
    for(const weather of ["neutral","sunny","cloudy","rain"] as const){
      const palette=getLandscapeWeatherPalette(weather);
      expect(palette.keyIntensity).toBeGreaterThan(0);
      expect(palette.cloudOpacity).toBeLessThanOrEqual(1);
      expect(palette.environmentIntensity).toBeGreaterThan(0);
    }
  });
});

describe("P5 actual Three.js weather state",()=>{
  it("animates one fixed rain batch only in rain mode and honors paused motion",()=>{
    for(const compact of [true,false]){
      const model=makeLandscapeDiorama({compact});
      try {
        const visual=getLandscapeVisual(null,false);
        model.update(visual,"overview","rain");model.animate(0,false);
        const initial=model.snapshot();
        expect(initial.rainCount).toBe(compact?48:96);
        expect(initial.rainVisible).toBe(true);
        model.animate(1,true);
        expect(model.snapshot().rainY).not.toBe(initial.rainY);
        model.animate(2,false);
        expect(model.snapshot().rainY).toBe(initial.rainY);
        model.update(visual,"overview","neutral");
        const cleared=model.snapshot();
        expect(cleared).toMatchObject({weather:"neutral",rainVisible:false,rainY:null,keyIntensity:getLandscapeWeatherPalette("neutral").keyIntensity});
        model.animate(5,true);
        expect(model.snapshot().rainY).toBeNull();
      } finally {model.dispose();}
    }
  });
  it("resets lighting/clouds and weather on every masked or off transition without changing share semantics",()=>{
    const model=makeLandscapeDiorama();
    try{
      const visual={...getLandscapeVisual(null,false),savingShare:.6,investmentShare:.2,flow:"negative" as const,budgetWarning:true};
      model.update(visual,"budgets","rain");
      const rain=model.snapshot();
      model.update(visual,"budgets","neutral");
      const off=model.snapshot();
      expect(off).toMatchObject({weather:"neutral",rainVisible:false,coloredTrees:rain.coloredTrees,coloredPlots:rain.coloredPlots,warningVisible:true,flow:"negative"});
      expect(off.cloudOpacity).toBe(getLandscapeWeatherPalette("neutral").cloudOpacity);
      expect(off.environmentIntensity).toBe(getLandscapeWeatherPalette("neutral").environmentIntensity);
      model.update(getLandscapeVisual(null,true),"overview","neutral");
      expect(model.snapshot()).toMatchObject({weather:"neutral",rainVisible:false,coloredTrees:0,coloredPlots:0,warningVisible:false,flow:"neutral"});
    }finally{model.dispose();}
  });
});
