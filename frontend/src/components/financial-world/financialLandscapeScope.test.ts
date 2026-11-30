import { beforeEach,describe,expect,it,vi } from "vitest";
const h=vi.hoisted(()=>({owner:"owner-a",revision:1,auth:"user",read:vi.fn<()=>Promise<unknown[]>>()}));
vi.mock("@/src/lib/supabase",()=>({supabase:{auth:{getSession:async()=>({data:{session:{user:{id:h.auth}}},error:null})}}}));
vi.mock("@/src/services/finance/householdService",()=>({getCachedFinanceOwnerUserId:()=>h.owner,getFinanceScopeRevision:()=>h.revision}));
vi.mock("@/src/services/finance/financeStorage",()=>Object.fromEntries([
  "getBudgets","getCategories","getDebts","getForexAccounts","getForexCashTransactions","getGoalFundingTransactions",
  "getGoals","getInvestments","getSavings","getSavingTransactionsInRange","getTransactionsInRange","getWallets","getNetWorthSnapshotsInRange","getForexCashTransactionsInRange",
].map(name=>[name,h.read])));
import {loadFinancialLandscape,loadHistoricalFinancialLandscape} from "./loadFinancialLandscape";
const live={userId:"user",ownerId:"owner-a",start:"2026-11-01",end:"2026-11-30",budgetMonth:"2026-11"};
const past={userId:"user",ownerId:"owner-a",month:"2026-10",currentMonth:"2026-11"};
beforeEach(()=>{h.owner="owner-a";h.auth="user";h.revision=1;h.read.mockReset().mockResolvedValue([]);});
describe("P9 actual landscape loader scope fence",()=>{
  it("loads a stable scope in both paths",async()=>{
    expect((await loadFinancialLandscape(live)).balance.netWorth).toBe(0);
    expect((await loadHistoricalFinancialLandscape(past)).snapshot).toBeNull();
  });
  it.each(["live","history"] as const)("rejects an A-B-A scope switch before publishing %s",async mode=>{
    h.read.mockImplementationOnce(async()=>{h.owner="owner-b";h.revision++;await Promise.resolve();h.owner="owner-a";h.revision++;return [];});
    await expect(mode==="live"?loadFinancialLandscape(live):loadHistoricalFinancialLandscape(past)).rejects.toThrow("Finance workspace changed");
  });
  it("fails before reading if scope or authentication is wrong",async()=>{
    h.owner="owner-b";await expect(loadFinancialLandscape(live)).rejects.toThrow("Finance workspace changed");expect(h.read).not.toHaveBeenCalled();
    h.owner="owner-a";h.auth="another-user";await expect(loadHistoricalFinancialLandscape(past)).rejects.toThrow("Finance workspace changed");expect(h.read).not.toHaveBeenCalled();
  });
  it("rejects future historical reads before accessing the ledger",async()=>{
    await expect(loadHistoricalFinancialLandscape({...past,month:"2026-12"})).rejects.toThrow("Invalid historical month");
    expect(h.read).not.toHaveBeenCalled();
  });
});
