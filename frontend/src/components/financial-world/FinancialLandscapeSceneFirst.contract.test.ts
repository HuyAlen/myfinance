import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
import FinancialLandscapeTimeline from "./FinancialLandscapeTimeline";

const read = (name:string) => readFileSync(path.resolve(__dirname,name),"utf8");
const page=read("FinancialWorldPage.tsx"), timeline=read("FinancialLandscapeTimeline.tsx"), css=read("FinancialLandscape.module.css");
const noop=()=>{};
const view=(hidden=false)=>renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},period:"tháng 11 năm 2026",selected:"overview",hidden,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
describe("Scene-first financial landscape",()=>{
  it("keeps a single compact history disclosure and the stable immersive control outside it",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeTimeline,{currentMonth:"2026-11",selectedMonth:"2026-10",onSelectMonth:noop,immersive:{active:true,available:true,toggle:noop}}));
    const disclosure=html.match(/<details[^>]*data-landscape-history-disclosure="true"[^>]*>[\s\S]*?<\/details>/)?.[0]??"";
    expect(disclosure).toContain("Lịch sử");
    expect(disclosure).toContain("10/2026");
    expect(disclosure).toContain('aria-label="Chọn tháng lịch sử"');
    expect(disclosure.match(/data-landscape-timeline-month="/g)).toHaveLength(12);
    expect(disclosure).toContain('data-landscape-present="true"');
    expect(disclosure).not.toContain("data-landscape-immersive-toggle");
    expect(disclosure.match(/^<details[^>]*>/)?.[0]).not.toMatch(/\bopen(?:=|\s|>)/);
    expect(html.match(/data-landscape-immersive-toggle="true"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Thoát toàn màn hình"');
    expect(timeline).toContain("ref={immersiveButtonRef}");
  });
  it("places secondary controls in one closed native disclosure before the scene",()=>{
    const html=view();
    const disclosure=html.match(/<details[^>]*data-landscape-view-controls="true"[^>]*>[\s\S]*?<\/details>/)?.[0]??"";
    expect(disclosure).toContain('aria-label="Điều khiển bức tranh"');
    expect(disclosure.match(/^<details[^>]*>/)?.[0]).not.toMatch(/\bopen(?:=|\s|>)/);
    for(const marker of ['data-landscape-renderer-toggle="true"','data-landscape-motion-toggle="true"','aria-label="Ẩn số liệu"',"Làm mới"])expect(disclosure).toContain(marker);
    expect(view(true)).toContain('aria-label="Hiện số liệu"');
    expect(html.indexOf("data-landscape-view-controls")).toBeLessThan(html.indexOf("data-landscape-stage"));
    expect(html.match(/data-landscape-scene="true"/g)).toHaveLength(1);
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).toContain('data-landscape-detail="true"');
  });
  it("leaves tour stop and touch-mode exit reachable without expanding the camera controls",()=>{
    expect(page).toContain('aria-label={tourStep === null ? "Tham quan 3D" : "Dừng tham quan"}');
    expect(page.indexOf('data-landscape-tour="true"')).toBeLessThan(page.indexOf('data-landscape-view-controls="true"'));
    const camera=page.slice(page.indexOf('data-landscape-camera-disclosure="true"'),page.indexOf('data-landscape-touch-toggle="true"'));
    for(const label of ["Xoay trái","Xoay phải","Thu nhỏ","Phóng to"])expect(camera).toContain('aria-label="'+label+'"');
    expect(camera).toContain("</details>");
    expect(page).toContain('touchEnabled?"Trở về cuộn trang":"Cảm ứng"');
    expect(page).toContain('touchEnabled={touchEnabled&&active3D}');
    expect(page).toContain("onClick={toggleTour}");
  });
  it("uses actual content-width breakpoints, a taller portrait frame and normal native scroll",()=>{
    expect(css).toContain(".timelineHistory[open] { flex-basis:100%; }");
    expect(css).toContain(".timelinePanel .timelineControls input { min-width:0; width:100%; max-width:100%; box-sizing:border-box; }");
    expect(css).toContain(".toolCaption { display:none; }");
    expect(css).toContain(".viewportTools .compactTool { flex:0 0 44px; width:44px; padding:0; }");
    expect(css).toContain(".stage .artFrame { width:100%; aspect-ratio:4 / 3; }");
    expect(css).toContain(".stage .artFrame .scene { width:100%; height:100%; object-fit:contain; }");
    expect(css).toContain("@media (orientation:portrait)");
    expect(css).toContain("touch-action: pan-y pinch-zoom");
    expect(css).not.toMatch(/\.viewport\s*\{[^}]*overflow:\s*hidden/);
  });
  it("scopes FAB suppression to the scene page and preserves the cleanup contract",()=>{
    expect(page).toContain("useSuppressGlobalFabsWhileOpen(true)");
    expect(read("../layout/FabVisibilityProvider.tsx")).toContain("setSuppressed(owner, true);");
    expect(read("../layout/FabVisibilityProvider.tsx")).toContain("return () => setSuppressed(owner, false);");
    expect(page).toContain("<FinancialLandscapeTimeline");
    expect(page.indexOf("<FinancialLandscapeTimeline")).toBeLessThan(page.indexOf("<LandscapeLoad key="));
    expect(Buffer.byteLength(view(),"utf8")).toBeLessThan(64*1024);
    expect(view()).not.toMatch(/<canvas|<script/);
  });
});
