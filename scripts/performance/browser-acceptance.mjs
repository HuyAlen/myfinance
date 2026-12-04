// Node 24. Requires Playwright installed in a separate tools directory.
// Run only against local production builds and a disposable local Supabase.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { BASELINE_SHA, REQUIRED_CASES, PROFILES, MODES, MIN_RUNS, evaluateBrowserEvidence } from "../../frontend/src/lib/performance/releaseGate.ts";

const args = process.argv.slice(2);
if (args.length !== 1) throw new Error("Usage: node scripts/performance/browser-acceptance.mjs <private-config.json>");
const config = JSON.parse(readFileSync(resolve(args[0]), "utf8"));
if (JSON.stringify(config).includes("REPLACE_")) throw new Error("Complete all private fixture configuration placeholders");
const expectedCandidate = execFileSync("git", ["rev-parse","HEAD"], {encoding:"utf8"}).trim();
const origins = [config.baseline?.origin, config.candidate?.origin, config.supabaseOrigin];
function localOrigin(value) {
  const u = new URL(value);
  if (u.protocol !== "http:" || !["127.0.0.1","localhost"].includes(u.hostname) || u.origin !== value)
    throw new Error("Only explicit loopback HTTP origins are permitted");
  return u.origin;
}
origins.forEach(localOrigin);
if (new Set(origins).size !== 3 || config.baseline.sha !== BASELINE_SHA ||
    config.candidate.sha !== expectedCandidate || !config.fixtureId || config.fixtureId.length < 3)
  throw new Error("Different local origins, exact baseline/candidate SHA and fixture ID required");
for (const variant of ["baseline","candidate"]) {
  const repo = config[variant].repoPath;
  const actual = execFileSync("git",["-C",repo,"rev-parse","HEAD"],{encoding:"utf8"}).trim();
  if (actual !== config[variant].sha ||
      execFileSync("git",["-C",repo,"status","--porcelain","--untracked-files=no"],{encoding:"utf8"}).trim())
    throw new Error("Wrong or dirty source worktree: " + variant);
}
const allowed = new Set(origins);
if (!Array.isArray(config.cases) || config.cases.length !== REQUIRED_CASES.length ||
    new Set(config.cases.map(c=>c.id)).size !== REQUIRED_CASES.length)
  throw new Error("Configure every required scenario exactly once");
function checkList(checks) {
  if (!Array.isArray(checks) || !checks.length ||
      checks.some(c=>typeof c.selector!=="string" || !c.selector || typeof c.expected!=="string" || !c.expected.trim()))
    throw new Error("Every readiness list must assert exact nonempty fixture text");
}
for (const id of REQUIRED_CASES) {
  const c=config.cases.find(x=>x.id===id);
  if (!c || !c.path?.startsWith("/") || c.path.startsWith("//") ||
      !c.warmStart?.startsWith("/") || c.warmStart.startsWith("//"))
    throw new Error("Missing or invalid scenario: "+id);
  checkList(c.first);checkList(c.complete);
  for (const profile of PROFILES) {
    if (!Array.isArray(c.warmActions?.[profile]) || !c.warmActions[profile].length ||
        c.warmActions[profile].some(a=>typeof a!=="string" || !a))
      throw new Error("Configure genuine navigation/UI clicks: "+id+"/"+profile);
    if (c.coldActions?.[profile] && (!Array.isArray(c.coldActions[profile]) ||
        c.coldActions[profile].some(a=>typeof a!=="string" || !a)))
      throw new Error("Invalid cold UI actions: "+id);
  }
}
const requirePlaywright = createRequire(resolve(config.playwrightPackageJson));
const { chromium } = requirePlaywright("playwright");
const browser = await chromium.launch({headless:false});
const profiles = {
  desktop: {viewport:{width:1440,height:900},deviceScaleFactor:1,hasTouch:false,isMobile:false,cpu:1,latency:0,download:-1,upload:-1},
  mobile: {viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true,isMobile:true,cpu:4,latency:100,download:1_500_000/8,upload:750_000/8},
};
const session = {};
const report = { baselineSha: BASELINE_SHA, candidateSha: expectedCandidate, fixtureId: config.fixtureId, samples: [] };
const dashboard = config.cases.find(c=>c.id==="dashboard");
const timeout = 30000;
const delay = ms=>new Promise(r=>setTimeout(r,ms));
const norm = s=>s.replace(/\s+/g," ").trim();

async function assertReady(page, checks) {
  for (const check of checks) {
    // Wait for a unique visible value, not a heading, skeleton or network idle alone.
    await page.waitForFunction(({selector,expected})=>{
      const nodes=[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length>0);
      return nodes.length===1 && (nodes[0].textContent??"").replace(/\s+/g," ").trim()===expected.replace(/\s+/g," ").trim();
    },check,{timeout});
    const actual=await page.locator(check.selector).filter({visible:true}).innerText();
    if(norm(actual)!==norm(check.expected))throw new Error("Fixture value mismatch");
  }
}
async function contextFor(variant, profile, authenticated=true) {
  const {cpu,latency,download,upload,...device}=profiles[profile];
  const ctx=await browser.newContext({...device,locale:"vi-VN",timezoneId:"Asia/Ho_Chi_Minh",
    serviceWorkers:"block",...(authenticated?{storageState:session[variant]}:{})});
  await ctx.route("**/*", route=>{
    const req=route.request();const url=new URL(req.url());
    if(!allowed.has(url.origin)) return route.abort();
    return route.continue();
  });
  await ctx.addInitScript(()=>{
    window.__mfPerfLongTasks=[];
    if (typeof PerformanceObserver!=="undefined" && PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      new PerformanceObserver(list=>{for(const e of list.getEntries())window.__mfPerfLongTasks.push({start:e.startTime,duration:e.duration});}).observe({type:"longtask",buffered:true});
    }
  });
  const page=await ctx.newPage();
  const cdp=await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions",{offline:false,latency,downloadThroughput:download,uploadThroughput:upload});
  await cdp.send("Emulation.setCPUThrottlingRate",{rate:cpu});
  return {ctx,page};
}
async function login(variant) {
  const {ctx,page}=await contextFor(variant,"desktop",false);
  try {
    await page.goto(config[variant].origin+"/",{waitUntil:"domcontentloaded"});
    console.log("Log in to disposable fixture in "+variant+" browser. Complete onboarding if needed.");
    await page.waitForURL(config[variant].origin+"/",{timeout:180000});
    // Allow actual human login; do not persist or print credentials/state.
    await page.waitForFunction(({selector,expected})=>{
      const e=document.querySelector(selector);
      return e?.textContent?.replace(/\s+/g," ").trim()===expected.replace(/\s+/g," ").trim();
    },dashboard.first[0],{timeout:180000});
    await assertReady(page,dashboard.complete);
    session[variant]=await ctx.storageState();
  } finally {await ctx.close();}
}
async function clicks(page, actions) {
  for(const selector of actions??[])await page.locator(selector).click({timeout});
}
function monitor(page) {
  const pending=new Map(),active=new Map(),sizes=[];
  let reads=0,duplicates=0,errors=0,enabled=false,lastActivity=0;
  const relevant=r=>allowed.has(new URL(r.url()).origin);
  page.on("request",req=>{
    if(!enabled||!relevant(req))return;
    const u=new URL(req.url());
    const isRead=u.origin===config.supabaseOrigin && u.pathname.startsWith("/rest/v1/") && req.method()==="GET";
    const headers=req.headers();
    const key=isRead?JSON.stringify([req.method(),u.href,headers.range,headers.prefer,headers["accept-profile"]]):null;
    if(key){reads++;if(active.has(key))duplicates++;active.set(key,(active.get(key)??0)+1);}
    pending.set(req,key);lastActivity=performance.now();
  });
  function finish(req,failed) {
    if(!pending.has(req))return;
    const key=pending.get(req);pending.delete(req);lastActivity=performance.now();
    if(key){const count=active.get(key)-1;if(count===0)active.delete(key);else active.set(key,count);}
    if(failed)errors++;
    else sizes.push(req.sizes().then(s=>s.responseBodySize+s.responseHeadersSize).catch(()=>{errors++;return 0;}));
  }
  page.on("requestfinished",r=>finish(r,false));
  page.on("requestfailed",r=>finish(r,true));
  page.on("response",r=>{if(enabled&&relevant(r.request())&&r.status()>=400)errors++;});
  page.on("pageerror",()=>{if(enabled)errors++;});
  return {
    start(){enabled=true;lastActivity=performance.now();},
    async settle(){
      const start=performance.now();
      while(pending.size||performance.now()-lastActivity<500){
        if(performance.now()-start>timeout)throw new Error("Requests did not settle");
        await delay(50);
      }
      enabled=false;
      const bytes=(await Promise.all(sizes)).reduce((a,b)=>a+b,0);
      return {readCount:reads,overlappingDuplicateReads:duplicates,transferredBytes:bytes,errors};
    },
  };
}
async function sample(variant,profile,mode,c) {
  const {ctx,page}=await contextFor(variant,profile);
  try {
    const origin=config[variant].origin;
    const capture=monitor(page);
    let browserStart=0;
    if(mode==="warm"){
      await page.goto(origin+c.warmStart,{waitUntil:"domcontentloaded"});
      const warmCase=config.cases.find(x=>x.path===c.warmStart&&!x.coldActions?.[profile]?.length);
      if(!warmCase)throw new Error("Warm start must be a configured plain route");
      await assertReady(page,warmCase.complete);
      await delay(750);
      browserStart=await page.evaluate(()=>performance.now());
    }
    capture.start();
    const start=performance.now();
    if(mode==="cold"){
      await page.goto(origin+c.path,{waitUntil:"commit"});
      await clicks(page,c.coldActions?.[profile]);
    }else await clicks(page,c.warmActions[profile]);
    if(new URL(page.url()).origin!==origin||new URL(page.url()).pathname!==c.path)
      throw new Error("Scenario did not reach intended route: "+c.id);
    await assertReady(page,c.first);
    const firstReadyMs=performance.now()-start;
    await assertReady(page,c.complete);
    const allReadyMs=performance.now()-start;
    const network=await capture.settle();
    const longTaskMs=await page.evaluate(s=>window.__mfPerfLongTasks.filter(e=>e.start>=s).reduce((a,e)=>a+e.duration,0),browserStart);
    if(!Number.isFinite(longTaskMs))throw new Error("Long-task measurement unavailable");
    return {variant,profile,mode,caseId:c.id,firstReadyMs,allReadyMs,longTaskMs,parity:true,...network};
  }finally{await ctx.close();}
}
try {
  await login("baseline");await login("candidate");
  for(const profile of PROFILES)for(const mode of MODES)for(const c of config.cases)
    for(let run=0;run<MIN_RUNS;run++){
      // Alternate build order to limit drift; keep each measured context fresh.
      const order=run%2?["candidate","baseline"]:["baseline","candidate"];
      for(const variant of order)report.samples.push(await sample(variant,profile,mode,c));
      console.log(profile,mode,c.id,run+1+"/"+MIN_RUNS);
      // Aggregate numeric data only; never store sessions, HAR, DOM values or URLs.
      writeFileSync(resolve(config.output),JSON.stringify({evidence:report,result:evaluateBrowserEvidence(report,expectedCandidate)},null,2));
    }
  const result=evaluateBrowserEvidence(report,expectedCandidate);
  console.log(result.status);
  if(result.status!=="BROWSER_PASS")process.exitCode=1;
}catch(error){
  console.error("BROWSER HOLD:",error instanceof Error?error.name:"Unknown error");
  process.exitCode=1;
}finally{await browser.close();}
