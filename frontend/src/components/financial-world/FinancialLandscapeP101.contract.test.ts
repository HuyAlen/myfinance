import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),citizens=read("landscape3DCitizens.js"),geometry=read("landscape3DGeometry.js"),webgl=read("FinancialLandscapeWebGL.tsx"),page=read("FinancialWorldPage.tsx");
const noop=()=>{};
const view=(enabled:boolean,hidden=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop,citizensEnabled:enabled,onToggleCitizens:noop}));
describe("P10.1 ambient population integration",()=>{
  it("keeps SSR light, labels decorative citizens and supports an independent accessible toggle",()=>{
    const on=view(true),off=view(false);
    expect(on).toContain('data-landscape-citizens-version="p10.1"');
    expect(on).toContain('aria-label="Nhân vật trong cảnh 3D" aria-pressed="true"');
    expect(off).toContain('aria-label="Nhân vật trong cảnh 3D" aria-pressed="false"');
    expect(on).toContain("Ẩn nhân vật");expect(off).toContain("Hiện nhân vật");
    for(const html of [on,off,view(true,true)]){
      expect(html).toContain('data-landscape-citizens="hidden"');
      expect(html).toContain("chi tiết trang trí");
      expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
      expect(html).not.toMatch(/<canvas|<script|<image/);
      expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
    }
  });
  it("reuses existing motion, adaptive tier and visibility gates with no new scheduler",()=>{
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(geometry).toContain("citizens.animate(seconds,ambient)");
    expect(engine).toContain("world.setCitizenTier(tier)");
    expect(engine).toContain("world.animate(elapsed,false)");
    expect(engine).toContain('document.visibilityState!=="visible"');
    expect(citizens).toContain("if(disposed||!enabled||economy)return");
    expect(citizens).not.toMatch(/requestAnimationFrame|setTimeout|setInterval|TextureLoader|GLTFLoader|https?:\/\//);
  });
  it("preserves preference outside month-keyed scene, does not remount renderer, and releases instance resources",()=>{
    expect(page).toContain("const [citizensEnabled,setCitizensEnabled]=useState(true)");
    expect(page.indexOf("const [citizensEnabled,setCitizensEnabled]")).toBeGreaterThan(page.indexOf("export default function FinancialWorldPage"));
    expect(page.match(/onToggleCitizens=\{/g)).toHaveLength(3);
    expect(webgl).toContain("engineRef.current?.setCitizensEnabled(citizensEnabled)");
    expect(webgl).toContain("instance.setCitizensEnabled(latest.current.citizensEnabled)");
    expect(webgl).toContain("}, [onStatus]);");
    expect(geometry).toContain("citizens.dispose()");
    expect(citizens).toContain("mesh.raycast=()=>{}");
    expect(citizens).toContain("object.dispose()");
  });
});
