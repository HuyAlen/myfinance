import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),transport=read("landscape3DTransport.js"),geometry=read("landscape3DGeometry.js"),webgl=read("FinancialLandscapeWebGL.tsx"),page=read("FinancialWorldPage.tsx");
const noop=()=>{};
const view=(enabled:boolean,hidden=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop,transportEnabled:enabled,onToggleTransport:noop,citizensEnabled:true,onToggleCitizens:noop}));
describe("P10.2 decorative transport integration",()=>{
  it("keeps SSR light, labels transport as decorative, independent from citizens",()=>{
    const on=view(true),off=view(false);
    expect(on).toContain('data-landscape-transport-version="p10.2"');
    expect(on).toContain('aria-label="Phương tiện trong cảnh 3D" aria-pressed="true"');
    expect(off).toContain('aria-label="Phương tiện trong cảnh 3D" aria-pressed="false"');
    expect(on).toContain("Ẩn phương tiện");expect(off).toContain("Hiện phương tiện");
    for(const html of [on,off,view(true,true)]){
      expect(html).toContain('data-landscape-transport="hidden"');
      expect(html).toContain('aria-label="Nhân vật trong cảnh 3D" aria-pressed="true"');
      expect(html).toContain("không biểu thị giao dịch");
      expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
  });
  it("reuses actual river, single animation owner, adaptive tier and visibility gate",()=>{
    expect(geometry).toContain("const riverCurve=makeLandscapeRiverCurve()");
    expect(geometry).toContain("makeLandscapeTransport(island,riverCurve,{compact})");
    expect(geometry).toContain("transport.animate(seconds,ambient)");
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(engine).toContain("world.setTransportTier(tier)");
    expect(engine).toContain("world.animate(elapsed,false)");
    expect(transport).toContain("if(!enabled||economy)return");
    expect(transport).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|TextureLoader|GLTFLoader|https?:\/\//);
  });
  it("keeps page preference across keyed reloads and existing engine disposal",()=>{
    expect(page).toContain("const [transportEnabled,setTransportEnabled]=useState(true)");
    expect(page.match(/onToggleTransport=\{/g)).toHaveLength(3);
    expect(webgl).toContain("engineRef.current?.setTransportEnabled(transportEnabled)");
    expect(webgl).toContain("instance.setTransportEnabled(latest.current.transportEnabled)");
    expect(webgl).toContain("}, [onStatus]);");
    expect(geometry).toContain("transport.dispose()");
    expect(transport).toContain("mesh.raycast=()=>{}");
    expect(transport).toContain("object.dispose()");
  });
});
