import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRecurringOccurrenceTransactionId } from "@/src/lib/recurring/recurringOccurrenceId";
import type { Transaction } from "@/src/types/finance";

const fixture=vi.hoisted(()=>({rpc:vi.fn(),session:vi.fn(),owner:"owner-a"}));
vi.mock("@/src/lib/supabase",()=>({supabase:{rpc:fixture.rpc,auth:{getSession:fixture.session},from:vi.fn()}}));
vi.mock("@/src/services/finance/householdService",()=>({getCachedFinanceOwnerUserId:()=>fixture.owner,getFinanceScopeRevision:()=>1}));
const {addTransaction}=await import("./financeStorage");
beforeEach(()=>{
  fixture.owner="owner-a";
  fixture.session.mockReset().mockResolvedValue({data:{session:{user:{id:"actor-a"}}}});
  fixture.rpc.mockReset();
});
const schedule={id:"category-electric",recurrence:"monthly" as const};
async function transaction(amount=100):Promise<Transaction>{
  return {id:await createRecurringOccurrenceTransactionId(fixture.owner,schedule,"2026-12-15"),
    type:"expense",amount,categoryId:"category-electric",walletId:"cash",note:"fixture",date:"2026-12-15"};
}
/** This fixture emulates the atomic PK/ledger boundary; it is not PostgreSQL/RLS evidence. */
function setup(loseFirstReply=false){
  const rows=new Set<string>();let balance=1000;
  const network=vi.fn<typeof fetch>(async(input,init)=>{
    const req=new Request(input,init);
    expect(new URL(req.url).pathname).toBe("/rest/v1/rpc/create_finance_transaction");
    const body=await req.json();
    expect(body.p_effect_wallet_id_1).toBe("cash");
    expect(body.p_effect_delta_1).toBe(-body.p_amount);
    if(rows.has(body.p_id))return Response.json({code:"23505",message:"duplicate fixture occurrence"},{status:409});
    rows.add(body.p_id);balance+=body.p_effect_delta_1;
    if(loseFirstReply)return Response.json({code:"08006",message:"fixture reply lost after commit"},{status:503});
    return Response.json(null);
  });
  const sdk=createClient("https://recurring-p6-fixture.invalid","fixture-key",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:network}});
  fixture.rpc.mockImplementation((name:string,args:Record<string,unknown>)=>sdk.rpc(name,args));
  return {rows,network,balance:()=>balance};
}
describe("P6 actual SDK recurring transaction retry contract",()=>{
  it("two concurrent calls use the same RPC identity, one fixture effect",async()=>{
    const state=setup();const [a,b]=await Promise.all([transaction(),transaction()]);
    const results=await Promise.all([addTransaction(a),addTransaction(b)]);
    expect(a.id).toBe(b.id);expect(state.network).toHaveBeenCalledTimes(2);
    expect(results.filter(r=>r.error===null)).toHaveLength(1);
    expect(state.rows.size).toBe(1);expect(state.balance()).toBe(900);
  });
  it("a lost first reply and edited amount retain occurrence identity",async()=>{
    const state=setup(true);const first=await transaction(100);
    expect((await addTransaction(first)).error).not.toBeNull();
    const retry=await transaction(200);expect(retry.id).toBe(first.id);
    expect((await addTransaction(retry)).error).not.toBeNull();
    expect(state.rows.size).toBe(1);expect(state.balance()).toBe(900);
  });
  it("does not send a write without an authenticated session",async()=>{
    const state=setup();fixture.session.mockResolvedValue({data:{session:null}});
    expect((await addTransaction(await transaction())).error).not.toBeNull();
    expect(state.network).not.toHaveBeenCalled();expect(state.balance()).toBe(1000);
  });
});
