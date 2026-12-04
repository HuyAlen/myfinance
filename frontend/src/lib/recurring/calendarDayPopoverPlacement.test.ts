import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import path from "node:path";
import {placeCalendarDayPopup,type CalendarPopupRect} from "./calendarDayPopoverPlacement";

describe("P12 day popup geometry",()=>{
  const phone={left:0,right:320,top:84,bottom:494};
  it("clamps width and arrow for a date on the left of a narrow phone",()=>{
    const result=placeCalendarDayPopup({left:12,right:51,top:100,bottom:186},phone)!;
    expect(result.placement).toBe("bottom");
    expect(result.left).toBe(8);
    expect(result.width).toBe(304);
    expect(result.top).toBe(196);
    expect(result.arrowX).toBeCloseTo(23.5);
    expect(result.top+result.maxHeight).toBeLessThanOrEqual(phone.bottom-8);
  });
  it("flips above a date near the bottom/right edge",()=>{
    const result=placeCalendarDayPopup({left:270,right:309,top:390,bottom:476},phone)!;
    expect(result.placement).toBe("top");
    expect(result.top).toBe(380);
    expect(result.top-result.maxHeight).toBeGreaterThanOrEqual(phone.top+8);
    expect(result.arrowX).toBeLessThanOrEqual(result.width-14);
  });
  it("honors desktop scroll-container bounds and caps width and height",()=>{
    const bounds={left:256,right:1440,top:76,bottom:900};
    const result=placeCalendarDayPopup({left:670,right:810,top:200,bottom:330},bounds)!;
    expect(result).toMatchObject({left:568,top:340,width:344,maxHeight:420,placement:"bottom",arrowX:172});
  });
  it("handles a short visual viewport without clipping or claiming a false arrow",()=>{
    const bounds={left:25,right:385,top:120,bottom:345};
    const result=placeCalendarDayPopup({left:100,right:145,top:177,bottom:274},bounds)!;
    expect(result.placement).toBe("overlap");
    expect(result.left).toBeGreaterThanOrEqual(bounds.left+8);
    expect(result.top).toBeGreaterThanOrEqual(bounds.top+8);
    expect(result.top+result.maxHeight).toBeLessThanOrEqual(bounds.bottom-8);
  });
  it("anchors to the visible part of a partially clipped date",()=>{
    const result=placeCalendarDayPopup({left:12,right:51,top:35,bottom:115},phone)!;
    expect(result.placement).toBe("bottom");
    expect(result.top).toBe(125);
  });
  it("dismisses a completely scrolled-out date and invalid geometry",()=>{
    expect(placeCalendarDayPopup({left:12,right:51,top:500,bottom:586},phone)).toBeNull();
    expect(placeCalendarDayPopup({left:12,right:51,top:0,bottom:84},phone)).toBeNull();
    expect(placeCalendarDayPopup({left:NaN,right:51,top:100,bottom:186},phone)).toBeNull();
  });
  it("keeps popup bounds inside representative mobile viewports",()=>{
    for(const width of [320,375,390,430])for(const height of [200,440,640]){
      const bounds:CalendarPopupRect={left:0,right:width,top:64,bottom:64+height};
      for(const x of [0,width/2-20,width-40])for(const y of [64,64+height/2-40,64+height-80]){
        const result=placeCalendarDayPopup({left:x,right:x+40,top:y,bottom:y+80},bounds)!;
        expect(result.left).toBeGreaterThanOrEqual(bounds.left+8);
        expect(result.left+result.width).toBeLessThanOrEqual(bounds.right-8);
        const top=result.placement==="top"?result.top-result.maxHeight:result.top;
        const bottom=result.placement==="top"?result.top:result.top+result.maxHeight;
        expect(top).toBeGreaterThanOrEqual(bounds.top+8);
        expect(bottom).toBeLessThanOrEqual(bounds.bottom-8);
      }
    }
  });
  it("uses a portal, scroll/viewport tracking, dismissal, and keyboard focus restoration",()=>{
    const component=readFileSync(path.resolve(process.cwd(),"src/components/recurring/CalendarDayPopover.tsx"),"utf8");
    expect(component).toContain("createPortal(");
    expect(component).toContain("document.body");
    expect(component).toContain('role="dialog"');
    expect(component).toContain("window.visualViewport");
    expect(component).toContain('window.addEventListener("scroll",onScroll,true)');
    expect(component).toContain('document.addEventListener("pointerdown",outside,true)');
    expect(component).toContain('document.removeEventListener("pointerdown",outside,true)');
    expect(component).toContain('event.key!=="Escape"');
    expect(component).toContain("anchor.focus({preventScroll:true})");
    expect(component).toContain("overflow-y-auto overscroll-contain");
  });
});
