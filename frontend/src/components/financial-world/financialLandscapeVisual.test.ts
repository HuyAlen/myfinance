import { describe, expect, it } from "vitest";
import { buildFinancialLandscape, type LandscapeInput } from "./financialLandscapeModel";
import { filledLandscapeSlots, formatAssetShare, getLandscapeVisual, sameLandscapeVisual } from "./financialLandscapeVisual";

const empty: LandscapeInput = {
  wallets: [], savings: [], investments: [], debts: [], goals: [], goalFundingTransactions: [],
  forexAccounts: [], forexCashTransactions: [], transactions: [], categories: [], savingMovements: [], budgets: [],
  dateRange: { startDate: "2026-11-01", endDate: "2026-11-30" }, budgetMonth: "2026-11",
};
const fixture = buildFinancialLandscape({
  ...empty,
  wallets: [{ id: "w", name: "Cash", type: "cash", balance: 100 }, { id: "legacy", name: "Legacy", type: "investment", balance: 100 }],
  savings: [{ id: "s", name: "Reserve", type: "emergency_fund", balance: 600 }],
  investments: [{ id: "i", name: "Gold", type: "gold", investedAmount: 100, currentValue: 200 }],
  goals: [{ id: "g", name: "Goal", currentAmount: 1, targetAmount: 4 }],
  transactions: [{ id: "t", type: "expense", amount: 50, categoryId: "c", walletId: "w", note: "", date: "2026-11-10" }],
});
describe("P2 truthful visual encoding", () => {
  it("uses total assets, not net worth or only the visible asset types", () => {
    expect(getLandscapeVisual(fixture, false)).toEqual({ liquidShare: .1, savingShare: .6, investmentShare: .2, goalProgress: .25, flow: "negative", budgetWarning: false });
  });
  it("neutralizes every visual data signal when masking", () => {
    expect(getLandscapeVisual(fixture, true)).toEqual(getLandscapeVisual(null, false));
  });
  it("does not depict missing or nonpositive total assets as zero shares", () => {
    expect(getLandscapeVisual(buildFinancialLandscape(empty), false).savingShare).toBeNull();
    const bad = { ...fixture, balance: { ...fixture.balance, liquidAssets: -10 } };
    expect(getLandscapeVisual(bad, false).liquidShare).toBeNull();
  });
  it("keeps known zero separate from unknown", () => {
    const result = getLandscapeVisual(buildFinancialLandscape({ ...empty, wallets: [{ id: "w", name: "Wallet", type: "cash", balance: 100 }] }), false);
    expect(result.liquidShare).toBe(1);
    expect(result.savingShare).toBe(0);
    expect(filledLandscapeSlots(null)).toBeNull();
    expect(filledLandscapeSlots(0)).toBe(0);
    expect(filledLandscapeSlots(.85)).toBe(9);
    expect(filledLandscapeSlots(1)).toBe(10);
  });
  it("shows exact share labels separately from rounded geometry", () => {
    expect(formatAssetShare(.047)).toBe("4,7%");
    expect(formatAssetShare(.00001)).toBe("<0,1%");
    expect(formatAssetShare(0)).toBe("0%");
    expect(formatAssetShare(null)).toBeNull();
  });
});

describe("P9 finite and deduplicated presentation",()=>{
  it.each([Infinity,-Infinity,NaN])("does not encode invalid operating flow %s as a river sign",amount=>{
    const data={...fixture,flow:{...fixture.flow,operatingNetCashFlow:amount}};
    expect(getLandscapeVisual(data,false).flow).toBe("neutral");
  });
  it("recognizes unchanged visuals without ignoring any finance or privacy signal",()=>{
    const state=getLandscapeVisual(fixture,false);
    expect(sameLandscapeVisual(state,{...state})).toBe(true);
    expect(sameLandscapeVisual(state,{...state,liquidShare:null})).toBe(false);
    expect(sameLandscapeVisual(state,{...state,savingShare:null})).toBe(false);
    expect(sameLandscapeVisual(state,{...state,investmentShare:null})).toBe(false);
    expect(sameLandscapeVisual(state,{...state,goalProgress:null})).toBe(false);
    expect(sameLandscapeVisual(state,{...state,flow:"neutral"})).toBe(false);
    expect(sameLandscapeVisual(state,{...state,budgetWarning:!state.budgetWarning})).toBe(false);
  });
});
