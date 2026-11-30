import {readFileSync} from "node:fs";
import path from "node:path";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {FinancialLandscapeView} from "./FinancialWorldPage";
import FinancialLandscapeTimeline from "./FinancialLandscapeTimeline";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const engine=read("landscape3DEngine.js"),component=read("FinancialLandscapeWebGL.tsx"),css=read("FinancialLandscape.module.css"),page=read("FinancialWorldPage.tsx");
const noop=()=>{};
describe("P8 mobile presentation and lifecycle",()=>{
  it("retains SSR fallback, eight zones and inactive touch by default",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden:false,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
    expect(html).toContain('data-landscape-mobile-version="p8"');
    expect(html).toContain('data-landscape-renderer="svg"');
    expect(html).toContain('data-landscape-touch="false"');
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).not.toMatch(/<canvas|<script/);
    expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
  });
  it("uses one RAF owner, coalesces touch draws, stops when idle and keeps immediate data draws",()=>{
    expect(engine.match(/requestAnimationFrame\(tick\)/g)).toHaveLength(1);
    expect(engine).toContain("if(!wantsFrame(now)){lastFrame=0;return;}");
    expect(engine).toContain("manualDirty=true;wake();");
    expect(engine).toContain("sampleLandscapePressure(tier,slowFrames,gap,submit)");
    expect(engine).toContain("world.update(visual,selected,weather);draw();");
    expect(engine).toContain("renderer.shadowMap.enabled=budget.shadows");
    expect(engine).not.toMatch(/setInterval|setTimeout/);
  });
  it("preserves scroll and page zoom unless explicit canvas touch mode is enabled",()=>{
    expect(css).toContain("touch-action: pan-y pinch-zoom");
    expect(css).toContain('.webglHost[data-landscape-touch="true"] canvas { touch-action: none; }');
    expect(page).toContain('aria-label="Điều khiển bằng cảm ứng" aria-pressed={touchEnabled}');
    expect(page).toContain("touchEnabled={touchEnabled&&active3D}");
    expect(engine).toContain("if(!touchEnabled||drag");
    expect(engine).toContain("if(result.pick){draw();pick(e);}");
    expect(engine).toContain("if(!e.ctrlKey&&!e.metaKey)return");
  });
  it("cleans up captures, visibility listener and renderer; no reinitialization when touch changes",()=>{
    expect(engine).toContain("cancel();clearTouch();clearMouse();");
    expect(engine).toContain("own(()=>observer.disconnect())");
    expect(engine).toContain("disposeResources()");
    expect(engine).toContain('canvas.removeEventListener("pointercancel",clearDrag)');
    expect(engine).toContain('canvas.removeEventListener("lostpointercapture",clearDrag)');
    expect(engine).toContain('document.removeEventListener("visibilitychange",onVisibility)');
    expect(component).toContain("engineRef.current?.setTouchEnabled(touchEnabled)");
    expect(component).toContain("}, [onStatus]);");
    expect(component).toContain("instance?.dispose()");
  });
  it("keeps month picker, immersive exit, touch targets and small-screen metrics accessible",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeTimeline,{currentMonth:"2026-11",selectedMonth:"2026-10",onSelectMonth:noop,immersive:{active:true,available:true,toggle:noop}}));
    expect(html).toContain('aria-label="Thoát toàn màn hình"');
    expect(html).toContain('aria-label="Chọn tháng lịch sử"');
    expect(html).toContain('data-landscape-present="true"');
    expect(html.match(/data-landscape-timeline-month="/g)).toHaveLength(12);
    expect(css).toContain("grid-template-columns:44px minmax(0,1fr) 44px");
    expect(css).toContain(".timeline input { font-size:16px; }");
    expect(css).toContain("min-height: 44px");
    expect(css).not.toMatch(/\.timelineLayout\s*\{[^}]*overflow:\s*hidden/);
  });
});
