import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const read=(name:string)=>readFileSync(resolve(process.cwd(),"src/components/layout",name),"utf8");

describe("P17 real component lifecycle contract",()=>{
  const fab=read("QuickActionFab.tsx"), shell=read("AppShell.tsx"), provider=read("FabVisibilityProvider.tsx"), header=read("Header.tsx");
  it("renders one stable FAB wrapper and one native trigger across docking/dragging",()=>{
    expect(fab.match(/ref=\{wrapperRef\}/g)).toHaveLength(1);
    expect(fab.match(/\{renderFabButton\(\)\}/g)).toHaveLength(1);
    expect(fab.match(/ref=\{fabButtonRef\}/g)).toHaveLength(1);
    expect(fab).not.toContain("suppressNextClickRef");
    expect(fab).toContain("gestureRef.current.allowClick(event.detail)");
    expect(fab).toContain("finishDrag(previous, true)");
    expect(fab).toContain("onLostPointerCapture={handlePointerCancel}");
    expect(fab).toContain('window.addEventListener("pointerup", onPointerUp)');
    expect(fab).toContain('window.removeEventListener("pointerup", onPointerUp)');
  });
  it("uses measured visual viewport, cleans listeners and never saves temporary viewport clamps",()=>{
    expect(fab).toContain("viewport.offsetLeft");
    expect(fab).toContain("viewport.offsetTop");
    expect(fab).toContain('querySelector<HTMLElement>(".finance-bottom-nav")');
    for(const type of ["resize","scroll"]){
      expect(fab).toContain('viewport?.addEventListener("'+type+'", schedule)');
      expect(fab).toContain('viewport?.removeEventListener("'+type+'", schedule)');
    }
    expect(fab.match(/saveStoredPosition\(/g)).toHaveLength(2);
    expect(fab).toContain("if (!cancelled) saveStoredPosition(finalPosition)");
    expect(fab).toContain("maxHeight: panelPos.maxHeight");
    expect(fab).toContain("overflow-y-auto overscroll-contain");
  });
  it("only mounts the sidebar backdrop while open, and retires route-scoped header overlays",()=>{
    expect(shell).toContain("{!immersive && sidebarOpen && <div");
    expect(shell).toContain('data-mobile-sidebar-backdrop="true"');
    expect(shell).not.toContain('"pointer-events-none opacity-0"');
    expect(header).toContain("if (menuPath !== pathname)");
    expect(header).toContain("if (!event.persisted) return;");
    expect(shell).toContain('document.addEventListener("focusout", scheduleAppHeightSync)');
    expect(shell).toContain('document.removeEventListener("focusout", scheduleAppHeightSync)');
  });
  it("registers independent suppression owners, preserving genuine modal locks",()=>{
    expect(provider).toContain('const owner = Symbol("fab-suppression")');
    expect(provider).toContain("if (!setSuppressed || !isOpen) return");
    expect(provider).toContain("setSuppressed(owner, true)");
    expect(provider).toContain("return () => setSuppressed(owner, false)");
    expect(shell).toContain("!isGlobalFabSuppressed && !shellChromeOverlayOpen && <QuickActionFab />");
  });
});
