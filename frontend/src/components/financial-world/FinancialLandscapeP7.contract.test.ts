import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import FinancialLandscapeTimeline from "./FinancialLandscapeTimeline";
import { FinancialLandscapeView } from "./FinancialWorldPage";

const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const page=read("FinancialWorldPage.tsx"),timeline=read("FinancialLandscapeTimeline.tsx"),hook=read("useLandscapeImmersive.ts"),css=read("FinancialLandscape.module.css"),shell=read("../layout/AppShell.tsx"),global=read("../../../app/globals.css");
const noop=()=>{};
const render=(active:boolean,available=true,disabled=false)=>renderToStaticMarkup(createElement(FinancialLandscapeTimeline,{currentMonth:"2026-11",selectedMonth:"2026-10",onSelectMonth:noop,disabled,immersive:{active,available,toggle:noop},immersiveButtonRef:noop}));

describe("P7 immersive presentation contracts",()=>{
  it("uses one stable accessible toggle with the correct pressed state",()=>{
    const normal=render(false),expanded=render(true);
    expect(normal).toContain('aria-label="Toàn màn hình" aria-pressed="false"');
    expect(expanded).toContain('aria-label="Thoát toàn màn hình" aria-pressed="true"');
    expect(expanded).toContain("Thu nhỏ");
    for(const html of [normal,expanded]){
      expect(html.match(/data-landscape-immersive-toggle="/g)).toHaveLength(1);
      expect(html.match(/data-landscape-timeline-month="/g)).toHaveLength(12);
      expect(html).toContain('data-landscape-present="true"');
      expect(html).toContain('aria-label="Chọn tháng lịch sử"');
    }
  });
  it("keeps exit available during loading or when new entry is blocked",()=>{
    const blocked=render(false,false,true).match(/<button[^>]*data-landscape-immersive-toggle[^>]*>/)?.[0]??"";
    const exit=render(true,false,true).match(/<button[^>]*data-landscape-immersive-toggle[^>]*>/)?.[0]??"";
    expect(blocked).toContain("disabled");
    expect(exit).not.toContain("disabled");
    expect(timeline).toContain("if(!disabled&&isValidYearMonth(month)");
  });
  it("preserves one keyed loader, all eight zones and SVG fallback",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden:false,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).toContain('data-landscape-renderer="svg"');
    expect(page.match(/<LandscapeLoad key=/g)).toHaveLength(1);
    expect(page.indexOf("<FinancialLandscapeTimeline")).toBeLessThan(page.indexOf("<LandscapeLoad key="));
    const keyed=page.slice(page.indexOf("<LandscapeLoad key="),page.indexOf("userId={user.id}",page.indexOf("<LandscapeLoad key=")));
    expect(keyed).not.toContain("immersive");
    expect(page).toContain('data-landscape-presentation="p7"');
    expect(page).not.toMatch(/requestFullscreen|createPortal|<canvas|localStorage|sessionStorage/);
  });
  it("hides only shell chrome while retaining one scroll owner and page subtree",()=>{
    for(const component of ["Sidebar","Header","MobileBottomNavScrollHide","SeasonalWorkspaceAmbientMotion"])expect(shell).toContain("!immersive && <"+component);
    expect(shell).toContain('!immersive && !aiAgentOpen && !isGlobalFabSuppressed && !shellChromeOverlayOpen && <QuickActionFab />');
    expect(shell).toContain('data-finance-immersive={immersive ? "true" : undefined}');
    expect(shell).toContain('const immersive = immersiveRequested && immersiveAvailable');
    expect(shell).toMatch(/if \(immersiveRequested && !immersiveAvailable\) \{\s*setImmersiveRequested\(false\);\s*\}/);
    expect(shell).toContain("finance-main min-h-0 flex-1 overflow-x-clip overflow-y-auto");
    expect(shell.match(/<ImmersiveShellProvider value=/g)).toHaveLength(1);
    expect(global).toContain('.finance-shell[data-finance-immersive="true"] [data-finance-content-shell]');
    expect(global).toContain("padding-left: 0;");
    expect(global).toContain("env(safe-area-inset-bottom)");
    expect(css).toContain('width:min(100%,1600px,192.3077cqh)');
    expect(css).not.toMatch(/\.timelineLayout\s*\{[^}]*overflow:\s*hidden/);
  });
  it("restores presentation state and keyboard focus on exit without a global listener leak",()=>{
    expect(hook).toContain('event.key!=="Escape"');
    expect(hook).toContain("event.defaultPrevented||event.isComposing");
    expect(hook).toContain('document.addEventListener("keydown",onKeyDown)');
    expect(hook).toContain('document.removeEventListener("keydown",onKeyDown)');
    expect(hook).toContain("buttonRef.current?.focus({preventScroll:true})");
    expect(hook).toContain("const attachButton=useCallback((node:HTMLButtonElement|null)=>{buttonRef.current=node;},[])");
    expect(timeline).toContain("ref={immersiveButtonRef}");
    expect(timeline).not.toContain("immersive.buttonRef");
    expect(page).toContain("immersiveButtonRef={immersive.attachButton}");
    expect(hook).toContain("useLayoutEffect(()=>()=>{exit?.();},[exit])");
    expect(hook).not.toMatch(/localStorage|sessionStorage|setInterval|requestAnimationFrame|document\.body/);
  });
});
