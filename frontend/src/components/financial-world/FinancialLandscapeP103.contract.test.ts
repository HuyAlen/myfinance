import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),wildlife=read("landscape3DWildlife.js"),geometry=read("landscape3DGeometry.js"),webgl=read("FinancialLandscapeWebGL.tsx"),page=read("FinancialWorldPage.tsx");
const noop=()=>{};
const view=(enabled:boolean,hidden=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop,wildlifeEnabled:enabled,onToggleWildlife:noop,citizensEnabled:true,onToggleCitizens:noop,transportEnabled:true,onToggleTransport:noop}));
describe("P10.3 decorative wildlife integration",()=>{
  it("keeps SSR light and labels an independent accessible wildlife control",()=>{
    const on=view(true),off=view(false);
    expect(on).toContain('data-landscape-wildlife-version="p10.3"');
    expect(on).toContain('aria-label="Động vật trong cảnh 3D" aria-pressed="true"');
    expect(off).toContain('aria-label="Động vật trong cảnh 3D" aria-pressed="false"');
    expect(on).toContain("Ẩn động vật");expect(off).toContain("Hiện động vật");
    for(const html of [on,off,view(true,true)]){
      expect(html).toContain('data-landscape-wildlife="hidden"');
      expect(html).toContain('aria-label="Nhân vật trong cảnh 3D" aria-pressed="true"');
      expect(html).toContain('aria-label="Phương tiện trong cảnh 3D" aria-pressed="true"');
      expect(html).toContain("không biểu thị sức khỏe tài chính");
      expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
  });
  it("shares the lake surface, existing animation owner and adaptive quality gates",()=>{
    expect(geometry).toContain("disc(mats.water,LAKE_SURFACE.x,LAKE_SURFACE.y-.045,LAKE_SURFACE.z,LAKE_SURFACE.rx,.09,.68");
    expect(geometry).toContain("makeLandscapeWildlife(island,{compact})");
    expect(geometry).toContain("wildlife.animate(seconds,ambient)");
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(engine).toContain("world.setWildlifeTier(tier)");
    expect(engine).toContain("world.animate(elapsed,false)");
    expect(wildlife).toContain("if(!enabled||economy)return");
    expect(wildlife).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|TextureLoader|GLTFLoader|https?:\/\//);
  });
  it("keeps preference across keyed reloads without remount and releases allocated batches",()=>{
    expect(page).toContain("const [wildlifeEnabled,setWildlifeEnabled]=useState(true)");
    expect(page.match(/onToggleWildlife=\{/g)).toHaveLength(3);
    expect(webgl).toContain("engineRef.current?.setWildlifeEnabled(wildlifeEnabled)");
    expect(webgl).toContain("instance.setWildlifeEnabled(latest.current.wildlifeEnabled)");
    expect(webgl).toContain("}, [onStatus]);");
    expect(geometry).toContain("wildlife.dispose()");
    expect(geometry).toContain("catch(error){transport.dispose();citizens.dispose();disposeBase();throw error;}");
    expect(wildlife).toContain("mesh.raycast=()=>{}");
    expect(wildlife).toContain("object.dispose()");
  });
});
