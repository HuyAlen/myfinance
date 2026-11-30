import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const page=read("FinancialWorldPage.tsx"),css=read("FinancialLandscape.module.css"),engine=read("landscape3DEngine.js"),webgl=read("FinancialLandscapeWebGL.tsx");
const noop=()=>{};
describe("P4.2 one-screen layout and interaction",()=>{
  it("preserves the complete SSR fallback and all eight metrics",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden:false,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
    expect(html).toContain('data-landscape-interaction="p4.2"');
    expect(html).toContain('data-landscape-renderer="svg"');
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).toContain("Chú giải");
    expect(html).toContain("Xem chi tiết");
    expect(html).not.toMatch(/<canvas|<script/);
    expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
  });
  it("fits available desktop height with a compact two-column fallback, without locking app scroll",()=>{
    expect(css).toContain(".viewport { height: 100%; min-height: 520px; }");
    expect(css).toContain("container: landscape-space / size");
    expect(css).toContain("192.3077cqh");
    expect(css).toContain("@container landscape-space (max-height: 477px) or (max-width: 919px)");
    expect(css).toContain("grid-template-columns: minmax(0,1fr) minmax(270px,38%)");
    expect(css).toContain("min-height: 44px");
    expect(css).not.toMatch(/\.viewport\s*\{[^}]*overflow:\s*hidden/);
    expect(css).toContain("@media (max-width: 63.99rem), (max-height: 42.99rem)");
    expect(page).toContain('<details className={styles.legend}>');
  });
  it("runs camera easing in the existing guarded render loop and cancels for manual input",()=>{
    expect(engine).toContain("advanceCamera(dt)");
    expect(engine).toContain("interpolateLandscapePose");
    expect(engine).toContain('if(!running||document.visibilityState!=="visible")');
    expect(engine).toContain("if(transition){pose=transition.to;transition=null;}");
    expect(engine).toContain("const stopCamera=()=>{transition=null;onInteract();}");
    expect(engine).toContain("stopCamera();");
    expect(webgl).toContain("command(command.action, command.zone)");
    expect(page).toContain('sendCamera("focus", id)');
  });
  it("starts tour only by explicit action and cleans up when motion, visibility or scope changes",()=>{
    expect(page).toContain("onClick={toggleTour}");
    expect(page).toContain("if (tourStep === null || !tourAllowed) return;");
    expect(page).toContain('document.visibilityState !== "visible"');
    expect(page).toContain('window.matchMedia("(prefers-reduced-motion: reduce)").matches');
    expect(page).toContain("return () => window.clearTimeout(timeout)");
    expect(page).toContain('onInteract={stopTour}');
    expect(page).toContain('stopTour(); onToggleMotion();');
    expect(page).toContain('stopTour(); onRefresh();');
    expect(page).toContain("nextLandscapeTourStep(tourStep)");
    expect(page).not.toMatch(/setInterval|requestAnimationFrame|localStorage|sessionStorage/);
  });
});
