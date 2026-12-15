import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const source=readFileSync(path.resolve(__dirname,"../../../public/sw.js"),"utf8");
function setup(){
  const handlers=new Map<string,(event: Record<string,unknown>)=>void>();
  const entries=new Map<string,Response>();
  const cache={match:vi.fn(async(req:Request)=>entries.get(req.url)?.clone()),put:vi.fn(async(req:Request,res:Response)=>{entries.set(req.url,res);}),
    keys:vi.fn(async()=>Array.from(entries.keys(),url=>new Request(url))),delete:vi.fn(async(req:Request)=>entries.delete(req.url))};
  const caches={open:vi.fn(async()=>cache),keys:vi.fn(async()=>["myfinance-v2","myfinance-v3","unrelated-app"]),delete:vi.fn(async()=>true)};
  const network=vi.fn<typeof fetch>(async()=>new Response("asset",{headers:{"cache-control":"public, max-age=31536000, immutable"}}));
  const self={location:{origin:"https://myfinance.test"},addEventListener:(name:string,handler:(event:Record<string,unknown>)=>void)=>handlers.set(name,handler),skipWaiting:async()=>{},clients:{claim:async()=>{}}};
  runInNewContext(source,{self,caches,fetch:network,URL,Response,Promise});
  async function dispatch(request:Request){
    let response:Promise<Response>|undefined;
    let wait:Promise<unknown>|undefined;
    handlers.get("fetch")!({request,respondWith:(p:Promise<Response>)=>{response=p;},waitUntil:(p:Promise<unknown>)=>{wait=p;}});
    if(!response)return undefined;
    const result=await response;
    await wait;
    return result;
  }
  return {handlers,entries,cache,caches,network,dispatch};
}
describe("P7 legacy worker lifecycle",()=>{
  it("deletes only older MyFinance caches",async()=>{
    const f=setup();let done:Promise<unknown>|undefined;
    f.handlers.get("activate")!({waitUntil:(p:Promise<unknown>)=>{done=p;}});
    await done;
    expect(f.caches.delete).toHaveBeenCalledExactlyOnceWith("myfinance-v2");
  });
  it("ignores API, mutable images, foreign origins and authenticated asset requests",async()=>{
    const f=setup();
    for(const req of [new Request("https://myfinance.test/api/perf"),new Request("https://myfinance.test/avatar.png"),
      new Request("https://other.test/_next/static/a.js"),new Request("https://myfinance.test/_next/static/a.js",{headers:{authorization:"fixture"}})]){
      expect(await f.dispatch(req)).toBeUndefined();
    }
    expect(f.cache.put).not.toHaveBeenCalled();
  });
  it("reuses immutable assets, skips private responses and bounds entries",async()=>{
    const f=setup();
    const req=(i:number)=>new Request("https://myfinance.test/_next/static/"+i+".js");
    await f.dispatch(req(0));await f.dispatch(req(0));expect(f.network).toHaveBeenCalledTimes(1);
    f.network.mockResolvedValueOnce(new Response("private",{headers:{"cache-control":"private, no-store"}}));
    await f.dispatch(req(1));expect(f.entries.has(req(1).url)).toBe(false);
    for(let i=2;i<105;i++)await f.dispatch(req(i));
    expect(f.entries.size).toBe(96);
    expect(f.entries.has(req(104).url)).toBe(true);
  });
});
