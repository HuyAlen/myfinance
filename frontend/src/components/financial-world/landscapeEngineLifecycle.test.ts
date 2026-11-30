import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { createLandscape3D,type Landscape3DEngine } from "./landscape3DEngine";
import { getLandscapeVisual } from "./financialLandscapeVisual";

class FakeNode extends EventTarget {
  attrs=new Map<string,string>();
  style={display:""};
  nodes:FakeNode[]=[];
  parent:FakeNode|null=null;
  captures=new Set<number>();
  clientWidth=420;
  clientHeight=220;
  setAttribute(key:string,value:string){this.attrs.set(key,value);}
  append(...nodes:FakeNode[]){for(const node of nodes){node.parent=this;this.nodes.push(node);}}
  remove(){if(this.parent)this.parent.nodes=this.parent.nodes.filter(node=>node!==this);this.parent=null;}
  setPointerCapture(id:number){this.captures.add(id);}
  hasPointerCapture(id:number){return this.captures.has(id);}
  releasePointerCapture(id:number){this.captures.delete(id);}
  getBoundingClientRect(){return {left:0,top:0,width:this.clientWidth,height:this.clientHeight};}
}
class FakeDocument extends EventTarget {
  visibilityState:"visible"|"hidden"="visible";
  createElementNS(){return new FakeNode();}
}
const h=vi.hoisted(()=>({render:vi.fn(),dispose:vi.fn(),lose:vi.fn(),ratio:vi.fn(),size:vi.fn(),disconnect:vi.fn(),observe:vi.fn(),blank:false}));
vi.mock("three",async importOriginal=>{
  const actual=await importOriginal<Record<string,unknown>>();
  return {...actual,WebGLRenderer:class {
    domElement=new FakeNode();
    shadowMap={enabled:false,type:0};
    setPixelRatio(value:number){h.ratio(value);h.blank=true;}
    setSize(w:number,hgt:number,updateStyle:boolean){h.size(w,hgt,updateStyle);h.blank=true;}
    render(){h.render();h.blank=false;}
    dispose(){h.dispose();}
    forceContextLoss(){h.lose();}
  }};
});
let doc:FakeDocument,host:FakeNode,clock:number,seq:number,frames:Map<number,FrameRequestCallback>,engine:Landscape3DEngine|undefined,resizeCallback:(()=>void)|undefined;
const fail=vi.fn(),select=vi.fn(),interact=vi.fn();
const neutral=getLandscapeVisual(null,false);
function step(ms:number){clock+=ms;const pending=[...frames.values()];frames.clear();for(const callback of pending)callback(clock);}
function visibility(next:"visible"|"hidden"){doc.visibilityState=next;doc.dispatchEvent(new Event("visibilitychange"));}
function mount(){engine=createLandscape3D(host as unknown as HTMLDivElement,select,fail,interact);return engine;}
function pointer(node:FakeNode,kind:string,id:number,x:number,y:number){node.dispatchEvent(Object.assign(new Event(kind,{cancelable:true}),{pointerType:"touch",pointerId:id,clientX:x,clientY:y,button:0}));}
beforeEach(()=>{
  vi.clearAllMocks();h.observe.mockReset();h.render.mockReset();h.ratio.mockReset();h.blank=false;doc=new FakeDocument();host=new FakeNode();clock=100;seq=0;frames=new Map();engine=undefined;resizeCallback=undefined;
  vi.stubGlobal("document",doc);
  vi.stubGlobal("window",{matchMedia:()=>({matches:true}),devicePixelRatio:3});
  vi.stubGlobal("navigator",{});
  vi.stubGlobal("requestAnimationFrame",(callback:FrameRequestCallback)=>{frames.set(++seq,callback);return seq;});
  vi.stubGlobal("cancelAnimationFrame",(id:number)=>frames.delete(id));
  vi.stubGlobal("ResizeObserver",class { constructor(callback:()=>void){resizeCallback=callback;} observe(){h.observe();} disconnect(){h.disconnect();} });
  vi.spyOn(performance,"now").mockImplementation(()=>clock);
});
afterEach(()=>{engine?.dispose();vi.restoreAllMocks();vi.unstubAllGlobals();});
describe("P9 actual WebGL engine lifecycle (simulated GPU/DOM)",()=>{
  it("deduplicates equivalent visuals and paints privacy changes synchronously",()=>{
    const e=mount();const baseline=h.render.mock.calls.length;
    e.update({...neutral},"overview","neutral");expect(h.render).toHaveBeenCalledTimes(baseline);
    e.update({...neutral,flow:"negative",savingShare:.6},"overview","rain");expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.update(neutral,"overview","neutral");expect(h.render).toHaveBeenCalledTimes(baseline+2);
  });
  it("does not submit frames while hidden, and repaints latest state on return",()=>{
    const e=mount();e.setRunning(true);step(55);visibility("hidden");
    const before=h.render.mock.calls.length;
    e.update({...neutral,flow:"positive"},"overview","sunny");e.update(neutral,"overview","neutral");e.setRunning(false);step(500);
    expect(h.render).toHaveBeenCalledTimes(before);expect(frames.size).toBe(0);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(before+1);
  });
  it("stops compact idle scheduling and wakes for a deliberate camera command",()=>{
    const e=mount();e.setRunning(true);
    for(let i=0;i<150;i++)step(60);
    expect(frames.size).toBe(0);const before=h.render.mock.calls.length;step(1000);expect(h.render).toHaveBeenCalledTimes(before);
    e.command("left");expect(frames.size).toBe(1);step(60);expect(h.render.mock.calls.length).toBeGreaterThan(before);
  });
  it("repaints after adaptive pixel-ratio reallocation, without allocating a new canvas",()=>{
    const e=mount();const canvas=host.nodes[0];e.setRunning(true);
    for(let i=0;i<20;i++)step(120);
    expect(canvas.attrs.get("data-landscape-render-tier")).toBe("economy");
    expect(h.ratio).toHaveBeenLastCalledWith(.75);expect(h.blank).toBe(false);expect(host.nodes[0]).toBe(canvas);
    // P10.6: adaptive economy is fully static, not a slower ambient loop.
    expect(frames.size).toBe(0);
  });
  it("releases active touch capture, cancels frames and disposes only once",()=>{
    const e=mount();e.setTouchEnabled(true);const canvas=host.nodes[0];
    pointer(canvas,"pointerdown",1,20,20);pointer(canvas,"pointermove",1,50,20);expect(canvas.captures.size).toBe(1);
    e.dispose();e.dispose();expect(canvas.captures.size).toBe(0);expect(frames.size).toBe(0);expect(host.nodes).toHaveLength(0);
    expect(h.dispose).toHaveBeenCalledTimes(1);expect(h.lose).toHaveBeenCalledTimes(1);expect(h.disconnect).toHaveBeenCalledTimes(1);
    e.update({...neutral,flow:"negative"},"overview","rain");expect(frames.size).toBe(0);
  });
  it("unwinds renderer, scene DOM and observer on partial initialization failure",()=>{
    h.observe.mockImplementationOnce(()=>{throw new Error("observer failure");});
    expect(()=>mount()).toThrow("observer failure");
    expect(host.nodes).toHaveLength(0);expect(h.disconnect).toHaveBeenCalledTimes(1);expect(h.dispose).toHaveBeenCalledTimes(1);expect(h.lose).toHaveBeenCalledTimes(1);expect(frames.size).toBe(0);
    visibility("hidden");visibility("visible");expect(h.render).not.toHaveBeenCalled();
  });
  it("reports context loss once, stops callbacks and releases on unmount",()=>{
    const e=mount();e.setRunning(true);const canvas=host.nodes[0];
    canvas.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));canvas.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
    const before=h.render.mock.calls.length;step(100);e.command("reset");
    expect(fail).toHaveBeenCalledTimes(1);expect(frames.size).toBe(0);expect(h.render).toHaveBeenCalledTimes(before);
    e.dispose();expect(host.nodes).toHaveLength(0);expect(h.dispose).toHaveBeenCalledTimes(1);
  });
});

describe("P10.1 citizen controls on the existing engine",()=>{
  it("toggles visibility with one repaint, no duplicate repaint or extra RAF",()=>{
    const e=mount();const canvas=host.nodes[0],baseline=h.render.mock.calls.length;
    e.setCitizensEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.setCitizensEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.setCitizensEnabled(true);expect(h.render).toHaveBeenCalledTimes(baseline+2);
    expect(host.nodes[0]).toBe(canvas);expect(frames.size).toBe(0);
  });
  it("does not paint a citizen toggle while hidden or after disposal",()=>{
    const e=mount();visibility("hidden");const baseline=h.render.mock.calls.length;
    e.setCitizensEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.dispose();e.setCitizensEnabled(true);expect(h.render).toHaveBeenCalledTimes(baseline+1);expect(frames.size).toBe(0);
  });
});

describe("P10.2 transport control on the existing engine",()=>{
  it("repaints once per changed preference without remounting or adding a frame",()=>{
    const e=mount(),canvas=host.nodes[0],baseline=h.render.mock.calls.length;
    e.setTransportEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.setTransportEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.setTransportEnabled(true);expect(h.render).toHaveBeenCalledTimes(baseline+2);
    expect(host.nodes[0]).toBe(canvas);expect(frames.size).toBe(0);
  });
  it("does not submit transport visibility changes in hidden tabs or after disposal",()=>{
    const e=mount();visibility("hidden");const before=h.render.mock.calls.length;
    e.setTransportEnabled(false);expect(h.render).toHaveBeenCalledTimes(before);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(before+1);
    e.dispose();e.setTransportEnabled(true);expect(h.render).toHaveBeenCalledTimes(before+1);expect(frames.size).toBe(0);
  });
});

describe("P10.3 wildlife control on the existing engine",()=>{
  it("repaints once per changed wildlife preference without remounting or adding a frame",()=>{
    const e=mount(),canvas=host.nodes[0],baseline=h.render.mock.calls.length;
    e.setWildlifeEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.setWildlifeEnabled(false);expect(h.render).toHaveBeenCalledTimes(baseline+1);
    e.setWildlifeEnabled(true);expect(h.render).toHaveBeenCalledTimes(baseline+2);
    expect(host.nodes[0]).toBe(canvas);expect(frames.size).toBe(0);
  });
  it("does not submit wildlife visibility changes in hidden tabs or after disposal",()=>{
    const e=mount();visibility("hidden");const before=h.render.mock.calls.length;
    e.setWildlifeEnabled(false);expect(h.render).toHaveBeenCalledTimes(before);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(before+1);
    e.dispose();e.setWildlifeEnabled(true);expect(h.render).toHaveBeenCalledTimes(before+1);expect(frames.size).toBe(0);
  });
});

describe("P10.4 local daylight on the existing engine",()=>{
  it("repaints only when the minute changes, even when motion is paused",()=>{
    const e=mount(),canvas=host.nodes[0],before=h.render.mock.calls.length;
    e.setDaylight(720);expect(h.render).toHaveBeenCalledTimes(before);
    e.setDaylight(0);expect(h.render).toHaveBeenCalledTimes(before+1);
    e.setDaylight(1440);expect(h.render).toHaveBeenCalledTimes(before+1);
    e.setDaylight(375);expect(h.render).toHaveBeenCalledTimes(before+2);
    expect(host.nodes[0]).toBe(canvas);expect(frames.size).toBe(0);
  });
  it("does not submit daylight changes in hidden tabs or after disposal",()=>{
    const e=mount();visibility("hidden");const before=h.render.mock.calls.length;
    e.setDaylight(0);expect(h.render).toHaveBeenCalledTimes(before);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(before+1);
    e.dispose();e.setDaylight(720);expect(h.render).toHaveBeenCalledTimes(before+1);expect(frames.size).toBe(0);
  });
});

describe("P10.5 reactions on the existing frame owner",()=>{
  it("repaints weather and privacy changes once even while paused",()=>{
    const e=mount(),canvas=host.nodes[0],before=h.render.mock.calls.length;
    e.update({...neutral,flow:"negative"},"overview","rain");expect(h.render).toHaveBeenCalledTimes(before+1);
    e.update({...neutral,flow:"negative"},"overview","rain");expect(h.render).toHaveBeenCalledTimes(before+1);
    e.update(neutral,"overview","neutral");expect(h.render).toHaveBeenCalledTimes(before+2);
    expect(host.nodes[0]).toBe(canvas);expect(frames.size).toBe(0);
  });
  it("does not add frames for hidden weather changes or leave an independent owner after disposal",()=>{
    const e=mount();e.setRunning(true);step(60);visibility("hidden");const before=h.render.mock.calls.length;
    e.update({...neutral,flow:"negative"},"overview","rain");e.update(neutral,"overview","neutral");
    e.setRunning(false);step(500);expect(frames.size).toBe(0);expect(h.render).toHaveBeenCalledTimes(before);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(before+1);
    e.dispose();e.update(neutral,"overview","rain");expect(frames.size).toBe(0);
  });
});

describe("P10.6 bounded quality, projection and paint lifecycle",()=>{
  it("switches desktop quality without replacing the renderer, and balances at the existing compact budget",()=>{
    vi.stubGlobal("window",{matchMedia:()=>({matches:false}),devicePixelRatio:3});host.clientWidth=1200;
    const e=mount(),canvas=host.nodes[0];
    expect(canvas.attrs.get("data-landscape-render-tier")).toBe("desktop");
    e.setQuality("balanced");expect(canvas.attrs.get("data-landscape-render-tier")).toBe("compact");expect(h.ratio).toHaveBeenLastCalledWith(1);
    const before=h.render.mock.calls.length;e.setQuality("balanced");expect(h.render).toHaveBeenCalledTimes(before);
    e.setQuality("high");expect(canvas.attrs.get("data-landscape-render-tier")).toBe("desktop");expect(h.ratio).toHaveBeenLastCalledWith(1.5);
    expect(host.nodes[0]).toBe(canvas);expect(h.dispose).not.toHaveBeenCalled();
  });
  it("caps high quality on compact devices and does not bypass a pressure downgrade",()=>{
    const e=mount(),canvas=host.nodes[0];e.setQuality("high");expect(canvas.attrs.get("data-landscape-render-tier")).toBe("compact");
    e.setRunning(true);for(let i=0;i<20;i++)step(120);
    expect(canvas.attrs.get("data-landscape-render-tier")).toBe("economy");expect(frames.size).toBe(0);
    const before=h.render.mock.calls.length;e.setQuality("auto");e.setQuality("balanced");e.setQuality("high");
    expect(canvas.attrs.get("data-landscape-render-tier")).toBe("economy");expect(h.render).toHaveBeenCalledTimes(before);expect(frames.size).toBe(0);
  });
  it("uses no ambient frames in manual economy, but paints data, daylight and camera changes",()=>{
    const e=mount(),canvas=host.nodes[0];e.setRunning(true);expect(frames.size).toBe(1);
    e.setQuality("economy");expect(frames.size).toBe(0);expect(canvas.attrs.get("data-landscape-render-tier")).toBe("economy");
    const before=h.render.mock.calls.length;step(1000);expect(h.render).toHaveBeenCalledTimes(before);
    e.update({...neutral,flow:"negative"},"cashflow","rain");e.setDaylight(0);e.command("left");
    expect(h.render).toHaveBeenCalledTimes(before+3);expect(frames.size).toBe(0);expect(host.nodes[0]).toBe(canvas);
    e.setQuality("auto");expect(canvas.attrs.get("data-landscape-render-tier")).toBe("compact");expect(frames.size).toBe(1);
  });
  it("preserves deliberate coalesced touch paints in static economy",()=>{
    const e=mount(),canvas=host.nodes[0];e.setQuality("economy");e.setTouchEnabled(true);
    const before=h.render.mock.calls.length;
    pointer(canvas,"pointerdown",1,20,20);pointer(canvas,"pointermove",1,55,25);pointer(canvas,"pointermove",1,85,30);
    expect(frames.size).toBe(1);step(85);expect(h.render).toHaveBeenCalledTimes(before+1);expect(frames.size).toBe(0);
    e.setTouchEnabled(false);expect(canvas.captures.size).toBe(0);
  });
  it("does not write leader attributes on stationary-camera ambient frames, but refreshes on selection and orbit",()=>{
    const e=mount(),line=host.nodes[1].nodes[0],attributes=vi.spyOn(line,"setAttribute");
    e.setRunning(true);step(60);step(60);expect(attributes).not.toHaveBeenCalled();
    e.update(neutral,"wallets","neutral");expect(attributes).toHaveBeenCalled();
    attributes.mockClear();e.command("left");step(60);step(60);expect(attributes).toHaveBeenCalled();
  });
  it("deduplicates same-size observer notifications and refreshes camera projection on actual resize",()=>{
    mount();const before=h.render.mock.calls.length,size=h.size.mock.calls.length;
    const line=host.nodes[1].nodes[0],attributes=vi.spyOn(line,"setAttribute");
    resizeCallback?.();resizeCallback?.();expect(h.size).toHaveBeenCalledTimes(size);expect(h.render).toHaveBeenCalledTimes(before);expect(attributes).not.toHaveBeenCalled();
    host.clientWidth+=40;resizeCallback?.();expect(h.size).toHaveBeenCalledTimes(size+1);expect(h.render).toHaveBeenCalledTimes(before+1);expect(attributes).toHaveBeenCalled();
  });
  it("changes quality while hidden without submitting a frame, restores latest canvas on return and ignores disposal",()=>{
    const e=mount();visibility("hidden");const before=h.render.mock.calls.length;
    e.setQuality("economy");e.update({...neutral,flow:"negative"},"overview","rain");e.update(neutral,"overview","neutral");
    expect(h.render).toHaveBeenCalledTimes(before);expect(frames.size).toBe(0);
    visibility("visible");expect(h.render).toHaveBeenCalledTimes(before+1);expect(h.blank).toBe(false);
    e.dispose();e.setQuality("high");expect(h.render).toHaveBeenCalledTimes(before+1);expect(frames.size).toBe(0);
  });
});
