import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
const fixture=vi.hoisted(()=>({owner:"owner-a",revision:1,from:vi.fn(),session:vi.fn()}));
vi.mock("@/src/lib/supabase",()=>({supabase:{from:fixture.from,auth:{getSession:fixture.session}}}));
vi.mock("@/src/services/finance/householdService",()=>({getCachedFinanceOwnerUserId:()=>fixture.owner,getFinanceScopeRevision:()=>fixture.revision}));
const {getRecurringScheduleTransactions}=await import("./financeStorage");
beforeEach(()=>{
  fixture.owner="owner-a";fixture.revision=1;
  fixture.session.mockReset().mockResolvedValue({data:{session:{user:{id:"actor-a"}}}});
  fixture.from.mockReset();
});
function mockSdk(mode:"ok"|"switch"|"missing"|"error"="ok"){
  const row={id:"legacy",type:"expense",date:"2022-01-05",amount:100,categoryId:"food",walletId:"cash",note:"",isRecurring:false,recurrence:"monthly",nextRunDate:"2027-01-05"};
  const network=vi.fn<typeof fetch>(async(input,init)=>{
    const request=new Request(input,init);const url=new URL(request.url);
    expect(request.method).toBe("GET");
    expect(url.pathname).toBe("/rest/v1/transactions");
    expect(url.searchParams.get("user_id")).toBe("eq.owner-a");
    expect(url.searchParams.get("type")).toBe("in.(income,expense)");
    expect(url.searchParams.get("or")).toBe("(isRecurring.eq.true,recurrence.not.is.null,nextRunDate.not.is.null)");
    expect(url.searchParams.has("date")).toBe(false);
    expect(url.searchParams.get("order")).toBe("date.desc,id.asc");
    expect(request.headers.get("prefer")).toContain("count=exact");
    if(mode==="error")return new Response(JSON.stringify({message:"offline"}),{status:400,headers:{"content-type":"application/json"}});
    if(mode==="switch"){fixture.owner="owner-b";fixture.revision++;}
    const headers:Record<string,string>={"content-type":"application/json"};
    if(mode!=="missing")headers["content-range"]="0-0/1";
    return new Response(JSON.stringify([row]),{status:200,headers});
  });
  const client=createClient("https://finance-recurring-fixture.invalid","fixture-key",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:network}});
  fixture.from.mockImplementation((table:string)=>client.from(table));
  return network;
}
describe("P4 scoped recurring metadata reader using actual Supabase SDK",()=>{
  it("reads old paused schedule metadata without a ledger date cap",async()=>{
    const network=mockSdk();
    expect(await getRecurringScheduleTransactions()).toMatchObject([{id:"legacy",isRecurring:false,recurrence:"monthly"}]);
    expect(network).toHaveBeenCalledTimes(1);
  });
  it("rejects missing counts, request failures and scope changes",async()=>{
    mockSdk("missing");await expect(getRecurringScheduleTransactions()).rejects.toThrow();
    mockSdk("error");await expect(getRecurringScheduleTransactions()).rejects.toThrow("offline");
    mockSdk("switch");await expect(getRecurringScheduleTransactions()).rejects.toThrow("Không gian tài chính đã thay đổi");
  });
  it("fails before data access without auth",async()=>{
    const network=mockSdk();fixture.session.mockResolvedValue({data:{session:null}});
    await expect(getRecurringScheduleTransactions()).rejects.toThrow();
    expect(network).not.toHaveBeenCalled();
  });
});
