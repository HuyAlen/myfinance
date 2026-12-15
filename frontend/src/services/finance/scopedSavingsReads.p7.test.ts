import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(()=>({owner:"owner-a",revision:1,from:vi.fn()}));
vi.mock("@/src/lib/supabase",()=>({supabase:{from:fixture.from}}));
vi.mock("./householdService",()=>({getFinanceOwnerUserId:async()=>fixture.owner,getFinanceScopeRevision:()=>fixture.revision}));
const {captureFinanceReadScope,readScopedSavingsAccounts,readScopedSavingsMovements}=await import("./scopedSavingsReads");
beforeEach(()=>{fixture.owner="owner-a";fixture.revision=1;fixture.from.mockReset();});
function setup(mode:"ok"|"missing"|"switch"="ok"){
  const rows=Array.from({length:1237},(_,i)=>({id:String(i),user_id:"owner-a",balance:i,amount:i,wallet_id:i%2===0?"recorded-wallet":null}));
  const network=vi.fn<typeof fetch>(async(input,init)=>{
    const req=new Request(input,init);const url=new URL(req.url);
    expect(url.searchParams.get("user_id")).toBe("eq.owner-a");
    if (url.pathname.endsWith("/saving_transactions")) {
      expect(url.searchParams.get("select")?.split(",")).toEqual(["id","saving_id","user_id","type","amount","wallet_id","transaction_date","note","created_at"]);
    } else {
      expect(url.pathname).toBe("/rest/v1/savings");
      expect(url.searchParams.get("select")).toBe("*");
    }
    expect(req.headers.get("prefer")).toContain("count=exact");
    expect(url.searchParams.get("order")).toMatch(/id\.(asc|desc)$/);
    const offset=Number(url.searchParams.get("offset")??0);
    const size=Math.min(200,Number(url.searchParams.get("limit")??500)); // server cap below requested size
    const page=rows.slice(offset,offset+size);
    if(mode==="switch") fixture.revision++;
    const headers:Record<string,string>={};
    if(mode!=="missing")headers["content-range"]=offset+"-"+(offset+page.length-1)+"/"+rows.length;
    return Response.json(page,{headers});
  });
  const client=createClient("https://p7-savings-fixture.invalid","fixture-key",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:network}});
  fixture.from.mockImplementation((table:string)=>client.from(table));
  return {rows,network};
}
describe("P7 shared exact scoped savings readers",()=>{
  it("reads both complete collections with explicit owner and stable ordering despite a lower server cap",async()=>{
    const {rows,network}=setup();const scope=await captureFinanceReadScope();
    const results=await Promise.all([readScopedSavingsAccounts(scope),readScopedSavingsMovements(scope)]);
    expect(results).toEqual([{data:rows,error:null},{data:rows,error:null}]);
    expect(network).toHaveBeenCalledTimes(14);
  });
  it("rejects missing exact counts rather than silently publishing truncated history",async()=>{
    setup("missing");const scope=await captureFinanceReadScope();
    expect((await readScopedSavingsMovements(scope)).error?.message).toContain("FINANCE_READ_INCOMPLETE");
  });
  it("refuses a stale scope or a scope changed during the read",async()=>{
    const {network}=setup("switch");const scope=await captureFinanceReadScope();
    await expect(readScopedSavingsAccounts(scope)).rejects.toThrow("Không gian tài chính đã thay đổi");
    const calls=network.mock.calls.length;
    await expect(readScopedSavingsMovements(scope)).rejects.toThrow();
    expect(network).toHaveBeenCalledTimes(calls);
  });
});
