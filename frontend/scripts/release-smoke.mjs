// P5: start the actual compiled Next.js app. No live DB, credentials,
// browser login, financial mutations, deployment or external AI calls.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const dir=fileURLToPath(new URL("../",import.meta.url));
if(process.env.NEXT_PUBLIC_SUPABASE_URL!=="https://ci-placeholder.supabase.co" ||
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!=="ci-placeholder-not-a-real-api-key") {
  throw new Error("Release smoke requires the CI-only Supabase placeholders. Refusing real environment.");
}
const reservation=createServer();
reservation.listen(0,"127.0.0.1");
await once(reservation,"listening");
const port=reservation.address().port;
await new Promise((resolveClose,reject)=>reservation.close(error=>error?reject(error):resolveClose()));
const origin="http://127.0.0.1:"+port;
const child=spawn(process.execPath,[resolve(dir,"node_modules/next/dist/bin/next"),"start","--hostname","127.0.0.1","--port",String(port)],{
  cwd:dir,env:{...process.env,NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1"},stdio:"inherit",
});
let exited=false;
child.on("exit",()=>{exited=true;});
child.on("error",()=>{exited=true;});
async function request(path,init={}){
  return fetch(origin+path,{...init,redirect:"manual",signal:AbortSignal.timeout(10_000)});
}
try {
  const deadline=Date.now()+60_000;
  let ready=false;
  while(!ready&&Date.now()<deadline&&!exited){
    try {
      const response=await request("/login");
      ready=response.status===200;
      await response.body?.cancel();
    }catch{/* startup */}
    if(!ready)await delay(250);
  }
  assert.ok(ready&&!exited,"Compiled application did not become ready");
  const pages=["/","/login","/signup","/forgot-password","/transactions","/wallets","/savings","/investments","/debts","/goals","/annual-planner","/family-care","/budgets","/reports","/recurring","/ai-insights","/settings","/categories","/activity","/help"];
  for(const path of pages){
    const res=await request(path);
    assert.equal(res.status,200,path+" HTTP status");
    assert.match(res.headers.get("content-type")??"",/text\/html/i,path+" HTML");
    // The Help route deliberately overrides root metadata. Check the exact
    // expected title, not a prefix, and avoid dumping the full HTML on failure.
    const expectedTitle=path==="/help"?"Hướng Dẫn | MyFinance":"MyFinance";
    const html=await res.text();
    const title=html.match(/<title>([^<]*)<\/title>/i)?.[1];
    assert.equal(title,expectedTitle,path+" application document title");
    console.log("PASS HTML",path);
  }
  const retired=await request("/financial-world");
  assert.ok([307,308].includes(retired.status),"Retired 3D route must redirect");
  assert.equal(new URL(retired.headers.get("location")??"",origin).href,origin+"/");
  await retired.body?.cancel();
  const manifest=await request("/manifest.webmanifest");
  assert.equal(manifest.status,200);
  const metadata=await manifest.json();
  assert.equal(metadata.short_name,"MyFinance");
  assert.equal(metadata.start_url,"/");
  assert.equal(metadata.display,"standalone");
  const sw=await request("/sw.js");
  assert.equal(sw.status,200);
  assert.match(sw.headers.get("content-type")??"",/javascript/i);
  await sw.body?.cancel();
  const api=[
    ["GET","/api/ai-finance/settings"],
    ["GET","/api/ai-finance/conversations"],
    ["GET","/api/ai-finance/action-forms/options"],
    ["POST","/api/ai-finance/chat"],
    ["POST","/api/ai-finance/chat/stream"],
    ["POST","/api/ai-finance/action-forms/prepare"],
    ["POST","/api/ai-finance/actions/00000000-0000-0000-0000-000000000001/confirm"],
  ];
  for(const [method,path] of api){
    const res=await request(path,{method,...(method==="POST"?{headers:{"content-type":"application/json"},body:"{}"}:{})});
    assert.equal(res.status,401,method+" "+path+" must reject unauthenticated requests");
    const body=await res.json();
    assert.equal(typeof body.error,"string",path+" error shape");
    if(path==="/api/ai-finance/chat"||path==="/api/ai-finance/chat/stream"){
      assert.match(res.headers.get("cache-control")??"",/no-store/i,path+" response must not be cached");
    }
    console.log("PASS unauthenticated boundary",method,path);
  }
  for (const body of [JSON.stringify({name:"app_shell_visible",value:12,pathname:"/"}), "{invalid", JSON.stringify({padding:"x".repeat(5000)})]) {
    const res=await request("/api/perf",{method:"POST",headers:{"content-type":"application/json",origin},body});
    assert.equal(res.status,204,"Performance beacon must be non-blocking");
    assert.match(res.headers.get("cache-control")??"",/no-store/i);
    assert.equal(await res.text(),"");
  }
  console.log("PASS bounded telemetry HTTP boundary");
  console.log("P5_HTTP_SMOKE_PASS: "+pages.length+" HTML routes, legacy redirect, manifest, worker, "+api.length+" unauthorized API checks.");
  console.log("Scope: HTTP startup/route contracts only; not browser rendering, RLS or financial mutation acceptance.");
}finally{
  if(!exited){
    const done=once(child,"exit").catch(()=>{});
    child.kill("SIGTERM");
    await Promise.race([done,delay(4000)]);
    if(!exited){child.kill("SIGKILL");await done;}
  }
}
