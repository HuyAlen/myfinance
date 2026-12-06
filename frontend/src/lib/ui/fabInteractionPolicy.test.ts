import { describe, expect, it } from "vitest";
import { createFabGestureGate, createFabSuppressionRegistry } from "./fabInteractionPolicy";
import { clampFabPosition, dockFabPosition, fitQuickActionPanel, resolveFabViewportBounds } from "./fabPosition";

describe("P17 Quick Action gesture isolation", () => {
  it("opens on the first normal touch or mouse click and keyboard activation", () => {
    const gate = createFabGestureGate();
    expect(gate.begin(1, true, 0)).toBe(true);
    expect(gate.owns(1)).toBe(true);
    expect(gate.end(1, false)).toBe(true);
    expect(gate.allowClick(1)).toBe(true);
    expect(gate.allowClick(0)).toBe(true);
  });
  it("ignores the drag's trailing click, then accepts the next tap", () => {
    const gate = createFabGestureGate();
    gate.begin(1, true, 0); gate.end(1, true);
    expect(gate.allowClick(1)).toBe(false);
    gate.begin(1, true, 0); gate.end(1, false);
    expect(gate.allowClick(1)).toBe(true);
  });
  it("accepts the first fresh tap even when Safari never dispatched the drag click", () => {
    const gate = createFabGestureGate();
    gate.begin(7, true, 0); gate.end(7, true);
    expect(gate.begin(7, true, 0)).toBe(true);
    gate.end(7, false);
    expect(gate.allowClick(1)).toBe(true);
  });
  it("recovers from lost capture, duplicate pointerup and late pointercancel", () => {
    const gate = createFabGestureGate();
    gate.begin(2, true, 0);
    expect(gate.end(2, true)).toBe(true);
    expect(gate.end(2, false)).toBe(false);
    expect(gate.active()).toBeNull();
    gate.begin(3, true, 0);
    expect(gate.end(2, true)).toBe(false);
    expect(gate.owns(3)).toBe(true);
    gate.end(3, false);
    expect(gate.allowClick(1)).toBe(true);
  });
  it("does not let secondary touches or nonprimary buttons replace the owner", () => {
    const gate = createFabGestureGate();
    expect(gate.begin(1, true, 2)).toBe(false);
    expect(gate.begin(2, false, 0)).toBe(false);
    expect(gate.begin(3, true, 0)).toBe(true);
    expect(gate.begin(4, true, 0)).toBe(false);
    expect(gate.allowClick(1)).toBe(false);
    expect(gate.owns(3)).toBe(true);
  });
  it("does not consume Enter/Space or assistive clicks after a drag", () => {
    const gate = createFabGestureGate();
    gate.begin(1, true, 0); gate.end(1, true);
    expect(gate.allowClick(0)).toBe(true);
    expect(gate.allowClick(1)).toBe(false);
  });
});

describe("P17 popup suppression ownership", () => {
  it("releases only the closing popup, not other active popups", () => {
    const events: boolean[] = [];
    const set = createFabSuppressionRegistry(value => events.push(value));
    const a = Symbol("A"), b = Symbol("B"), inactive = Symbol("inactive");
    set(a, true); set(b, true); set(inactive, false);
    set(a, false); set(a, false);
    expect(events).toEqual([true]);
    set(b, false);
    expect(events).toEqual([true, false]);
  });
  it("is idempotent and starts a new cycle after all leases are released", () => {
    const events: boolean[] = [];
    const set = createFabSuppressionRegistry(value => events.push(value));
    const owner = Symbol();
    set(owner, true); set(owner, true); set(owner, false); set(owner, false);
    set(owner, true); set(owner, false);
    expect(events).toEqual([true, false, true, false]);
  });
});

describe("P17 visual viewport and real navigation clearance", () => {
  const viewport = (width:number,height:number,navTop:number,top=0,left=0) =>
    resolveFabViewportBounds({layoutWidth:width,layoutHeight:height,visual:{left,top,width,height},nav:{top:navTop,bottom:top+height,width},fabSize:48,panelHeight:120});
  it.each([320,375,390,430,768,1023])("keeps docked and dragged launchers clear of the bottom nav at %spx",width=>{
    const bounds=viewport(width,740,654);
    const dock=dockFabPosition(bounds);
    expect(dock.x).toBeGreaterThanOrEqual(12);
    expect(dock.x+48).toBeLessThanOrEqual(width-12);
    expect(dock.y+48).toBeLessThanOrEqual(654-12);
    expect(clampFabPosition({x:1e5,y:1e5},bounds).y+48).toBeLessThanOrEqual(654-12);
  });
  it("uses visual viewport offsets when the keyboard pans the layout",()=>{
    const bounds=viewport(375,310,345,100,18);
    const dock=dockFabPosition(bounds);
    expect(dock.x).toBeGreaterThanOrEqual(18+12);
    expect(dock.y).toBeGreaterThanOrEqual(100);
    expect(dock.y+48).toBeLessThanOrEqual(345-12);
    const panel=fitQuickActionPanel({left:dock.x,top:dock.y,width:48,height:48},bounds,208,120,10);
    expect(panel.left).toBeGreaterThanOrEqual(18);
    expect(panel.left+panel.width).toBeLessThanOrEqual(393);
    expect(panel.top).toBeGreaterThanOrEqual(100);
    expect(panel.top+panel.maxHeight).toBeLessThanOrEqual(dock.y-10);
  });
  it("restores the saved position after the keyboard closes without changing the saved coordinate",()=>{
    const stored={x:300,y:530};
    const small=viewport(375,340,260);
    const large=viewport(375,740,654);
    expect(clampFabPosition(stored,small).y).toBeLessThan(stored.y);
    expect(clampFabPosition(stored,large)).toEqual(stored);
  });
  it("fits a scrollable menu in a short landscape viewport without overlapping the button",()=>{
    const bounds=viewport(812,220,144);
    const dock=dockFabPosition(bounds);
    const panel=fitQuickActionPanel({left:dock.x,top:dock.y,width:48,height:48},bounds,208,120,10);
    expect(panel.maxHeight).toBeGreaterThan(0);
    expect(panel.maxHeight).toBeLessThan(120);
    expect(panel.top+panel.maxHeight).toBeLessThanOrEqual(dock.y-10);
    expect(dock.y+48).toBeLessThanOrEqual(144-12);
  });
  it("does not reserve nav space for a desktop or offscreen navigation element",()=>{
    const desktop=resolveFabViewportBounds({layoutWidth:1200,layoutHeight:800,nav:{top:700,bottom:800,width:1200},fabSize:48,panelHeight:120});
    expect(desktop.marginBottom).toBe(24);
    const keyboard=resolveFabViewportBounds({layoutWidth:390,layoutHeight:844,visual:{left:0,top:80,width:390,height:280},nav:{top:760,bottom:844,width:390},fabSize:48,panelHeight:120});
    expect(keyboard.marginBottom).toBe(12);
    expect(dockFabPosition(keyboard).y+48).toBeLessThanOrEqual(360);
  });
});

describe("P17 preserves compact panel sizing and relative placement", () => {
  const bounds = resolveFabViewportBounds({layoutWidth:375,layoutHeight:740,nav:{top:654,bottom:740,width:375},fabSize:48,panelHeight:120});
  it("keeps the normal 208px two-action menu fully visible and above the dock",()=>{
    const dock=dockFabPosition(bounds);
    const panel=fitQuickActionPanel({left:dock.x,top:dock.y,width:48,height:48},bounds,208,120,10);
    expect(panel.width).toBe(208);
    expect(panel.maxHeight).toBe(120);
    expect(panel.top+panel.maxHeight).toBe(dock.y-10);
    expect(panel.left+panel.width).toBe(dock.x+48);
  });
  it("opens below an upper-left FAB when there is insufficient room above it",()=>{
    const panel=fitQuickActionPanel({left:12,top:36,width:48,height:48},bounds,208,120,10);
    expect(panel).toEqual({left:12,top:94,width:208,maxHeight:120});
  });
  it("fits a narrow visible viewport instead of overflowing the requested width",()=>{
    const narrow=resolveFabViewportBounds({layoutWidth:375,layoutHeight:740,visual:{left:48,top:80,width:180,height:320},fabSize:48,panelHeight:120});
    const dock=dockFabPosition(narrow);
    const panel=fitQuickActionPanel({left:dock.x,top:dock.y,width:48,height:48},narrow,208,120,10);
    expect(panel.width).toBe(156);
    expect(panel.left).toBe(60);
    expect(panel.left+panel.width).toBeLessThanOrEqual(228);
    expect(panel.top+panel.maxHeight).toBeLessThanOrEqual(dock.y-10);
  });
});
