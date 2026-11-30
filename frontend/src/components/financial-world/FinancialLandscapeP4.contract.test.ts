import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),component=read("FinancialLandscapeWebGL.tsx"),page=read("FinancialWorldPage.tsx"),css=read("FinancialLandscape.module.css");
const noop=()=>{};
describe("P4 WebGL fallback and lifecycle",()=>{
  it("keeps SSR data, labels and SVG fallback without creating a canvas",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden:false,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
    expect(html).toContain('data-landscape-version="p4"');
    expect(html).toContain('data-landscape-renderer="svg"');
    expect(html).toContain('data-webgl-ready="false"');
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).not.toMatch(/<canvas|<script|<image/);
  });
  it("loads the renderer lazily and falls back on initialization or GPU failure",()=>{
    expect(component).toContain('import("./landscape3DEngine")');
    expect(component).toContain(".catch(fail)");
    expect(component).toContain('onStatus("failed")');
    expect(page).toContain('webglStatus !== "failed"');
    expect(page).toContain("Thiết bị chưa hỗ trợ 3D");
    expect(engine).toContain('canvas.addEventListener("webglcontextlost",lost)');
    expect(engine).toContain("failIfMajorPerformanceCaveat:true");
    expect(css).toContain('.webglHost[data-webgl-ready="true"]');
  });
  it("disposes resources, caps GPU cost and avoids background animation",()=>{
    expect(engine).toContain("cancelAnimationFrame(frame)");
    expect(engine).toContain('document.visibilityState!=="visible"');
    expect(engine).toContain("now-lastFrame>=budget.intervalMs");
    expect(read("landscapeMobilePolicy.ts")).toContain("intervalMs:50");
    expect(read("landscapeMobilePolicy.ts")).toContain("intervalMs:33");
    expect(engine).toContain("compact?512:1024");
    expect(engine).toContain("renderer.dispose()");
    expect(engine).toContain("world.dispose()");
    expect(engine).toContain("observer.disconnect()");
    expect(component).toContain("instance?.dispose()");
  });
  it("supports accessible camera controls and preserves regular page scrolling",()=>{
    expect(page).toContain('sendCamera("reset")');
    expect(page).toContain('aria-label="Xoay trái"');
    expect(page).toContain('aria-label="Phóng to"');
    expect(engine).toContain("if(!e.ctrlKey&&!e.metaKey)return");
    expect(engine).toContain('e.pointerType==="touch"');
    expect(engine).toContain("if(!touchEnabled||drag");
    expect(css).toContain("touch-action: pan-y pinch-zoom");
    expect(css).toContain('.webglHost[data-landscape-touch="true"] canvas { touch-action: none; }');
    expect(css).toContain("touch-action: pan-y");
    expect(engine).toContain("raycaster.intersectObjects");
    expect(engine).toContain(".project(camera)");
    expect(component).toContain("useLayoutEffect");
  });
});
