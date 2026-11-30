import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import type { NetWorthSnapshot } from "@/src/types/finance";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import FinancialLandscapeTimeline from "./FinancialLandscapeTimeline";
import { buildHistoricalLandscape,emptyHistoricalLandscape } from "./financialLandscapeHistory";

const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const page=read("FinancialWorldPage.tsx"),loader=read("loadFinancialLandscape.ts"),css=read("FinancialLandscape.module.css");
const noop=()=>{};
const snapshot:NetWorthSnapshot={id:"s",snapshotMonth:"2026-10-01",capturedAt:"2026-10-22T10:00:00Z",cashAndWallets:111111,savings:222222,investments:333333,forex:444444,totalAssets:1111110,totalDebt:55555,netWorth:1055555};
const ledger:Parameters<typeof buildHistoricalLandscape>[2]={transactions:[{id:"t",type:"expense",amount:123,categoryId:"c",walletId:"w",note:"",date:"2026-10-15"}],categories:[],savingMovements:[],forexCashTransactions:[],budgets:[]};
const history=buildHistoricalLandscape("2026-10",[snapshot],ledger);
const view=(state:Parameters<typeof FinancialLandscapeView>[0]["state"],hidden=false,futureMonth=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state,period:"tháng 10 năm 2026",historicalMonth:"2026-10",futureMonth,hidden,selected:"wallets",onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
describe("P6 time travel contracts",()=>{
  it("shows exact recorded balances, capture time, available ledger and honest unavailable fields",()=>{
    const html=view({kind:"historical",history});
    expect(html).toContain('data-landscape-history-version="p6"');
    expect(html).toContain('data-landscape-time-mode="history"');
    expect(html).toContain("1.055.555");
    expect(html).toContain("111.111");
    expect(html).toContain("222.222");
    expect(html).toContain("777.777");
    expect(html).toContain("55.555");
    expect(html).toContain(new Intl.DateTimeFormat("vi-VN",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(snapshot.capturedAt)));
    expect(html).toContain("Ví &amp; tài khoản");
    expect(html).toContain("Chưa lưu dữ liệu mục tiêu");
    expect(html).toContain("Ghi nhận lúc");
    expect(html).not.toMatch(/\bsnapshot\b/i);
    expect(html).toContain('data-landscape-weather="rain"');
    expect(html).not.toContain("data-landscape-liquid-fill");
    expect(html).not.toContain("data-landscape-goal-fill");
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
  });
  it("keeps missing snapshots and future months unknown without masking known historical flow",()=>{
    const missing=view({kind:"historical",history:buildHistoricalLandscape("2026-10",[],ledger)});
    expect(missing).toContain("Chưa có bản ghi tháng này");
    expect(missing).not.toMatch(/\bsnapshot\b/i);
    expect(missing).not.toContain("1.055.555");
    expect(missing).toContain('data-landscape-weather="rain"');
    const future=view({kind:"historical",history:emptyHistoricalLandscape("2026-12")},false,true);
    expect(future).toContain("Tháng chưa đến");
    expect(future).toContain('data-landscape-weather="neutral"');
    expect(future).not.toContain("0 đ");
  });
  it("clears historical values, capture metadata and derived weather on hidden/loading/error",()=>{
    for(const html of [view({kind:"historical",history},true),view({kind:"loading"}),view({kind:"error"})]){
      for(const value of ["1.055.555","111.111","222.222","777.777","55.555",new Intl.DateTimeFormat("vi-VN",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(snapshot.capturedAt))])expect(html).not.toContain(value);
      expect(html).toContain('data-landscape-weather="neutral"');
      expect(html).not.toContain("data-landscape-weather-rain");
    }
  });
  it("has twelve genuine calendar choices, current button and accessible month picker",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeTimeline,{currentMonth:"2026-11",selectedMonth:"2026-10",onSelectMonth:noop}));
    expect(html.match(/data-landscape-timeline-month="/g)).toHaveLength(12);
    expect(html).toContain('data-landscape-timeline-month="2026-10"');
    expect(html).toContain('aria-label="Chọn tháng lịch sử"');
    expect(html).toContain('max="2026-11"');
    expect(html).toContain('data-landscape-present="true"');
    expect(html).not.toContain("2026-12");
    expect(page).toContain("onSelectMonth={setSelectedMonth}");
    expect(page.indexOf("<FinancialLandscapeTimeline")).toBeLessThan(page.indexOf("<LandscapeLoad key="));
    expect(css).toContain(".timelineLayout .viewport { height:auto;flex:1 1 auto;min-height:0; }");
  });
  it("uses bounded scoped historical reads; never substitutes live balance APIs",()=>{
    const historical=loader.slice(loader.indexOf("export async function loadHistoricalFinancialLandscape"));
    expect(historical).toContain('getNetWorthSnapshotsInRange(previous+"-01",month+"-01")');
    expect(historical).toContain("getTransactionsInRange(range.dateFrom,range.dateTo)");
    expect(historical).toContain("getForexCashTransactionsInRange(range.dateFrom,range.dateTo)");
    expect(historical.match(/await verifyScope\(userId,ownerId\)/g)).toHaveLength(2);
    expect(historical).not.toMatch(/getWallets\(|getSavings\(|getInvestments\(|getDebts\(|getGoals\(|\.insert\(|\.update\(|\.rpc\(/);
    expect(page).toContain('futureMonth\n        ? Promise.resolve({ kind:"historical", history:emptyHistoricalLandscape(historicalMonth) })');
    expect(page).toContain('"net_worth_snapshots"], refresh');
    expect(page).toContain("if (!cancelled) setState(nextState)");
    expect(page).toContain("key={JSON.stringify([user.id, financeOwnerUserId");
  });
});
