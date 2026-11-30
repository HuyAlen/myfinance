import {describe,expect,it} from "vitest";
import {applyLandscapeTouch,emptyLandscapeTouch,type LandscapeTouchEvent} from "./landscapeTouch";
import {INITIAL_ORBIT} from "./landscape3DCamera";
function gesture(){
  let state=emptyLandscapeTouch(),orbit={...INITIAL_ORBIT};
  return (kind:"down"|"move"|"up"|"cancel",id=1,x=0,y=0)=>{
    const event:LandscapeTouchEvent=kind==="cancel"?{kind}:{kind,point:{id,x,y}};
    const next=applyLandscapeTouch(state,event,orbit);state=next.state;orbit=next.orbit;return next;
  };
}
describe("P8 touch gesture state",()=>{
  it("allows a tap, including small motion",()=>{const g=gesture();g("down");g("move",1,2,1);expect(g("up",1,2,1).pick).toBe(true);});
  it("orbits a drag without firing a tap",()=>{const g=gesture();g("down");const m=g("move",1,30,20);expect(m.changed).toBe(true);expect(m.orbit.azimuth).not.toBe(INITIAL_ORBIT.azimuth);expect(g("up",1,30,20).pick).toBe(false);});
  it("pinches in both directions and never picks after a second finger",()=>{const g=gesture();g("down",1);g("down",2,100,0);const close=g("move",2,50,0);expect(close.orbit.distance).toBeGreaterThan(INITIAL_ORBIT.distance);const open=g("move",2,100,0);expect(open.orbit.distance).toBeLessThan(close.orbit.distance);expect(g("up",2,100,0).pick).toBe(false);expect(g("up",1).pick).toBe(false);});
  it("clamps repeated pinch to safe camera distances",()=>{const g=gesture();g("down",1);g("down",2,100,0);for(let i=1;i<20;i++)g("move",2,100+i*100,0);expect(g("move",2,9999,0).orbit.distance).toBeGreaterThanOrEqual(13);});
  it("ignores third fingers, unknown pointer ids and invalid positions",()=>{const g=gesture();g("down",1);g("down",2,100,0);expect(g("down",3,50,50).state.points).toHaveLength(2);expect(g("move",3,30,50).changed).toBe(false);expect(g("move",1,NaN,0).changed).toBe(false);});
  it("cancellation clears pointers and prevents unintended selection",()=>{const g=gesture();g("down");g("move",1,40,10);expect(g("cancel").state.points).toEqual([]);expect(g("up",1,40,10).pick).toBe(false);g("down",2);expect(g("up",2).pick).toBe(true);});
  it("does not divide by near-zero pinch distances",()=>{const g=gesture();g("down",1);g("down",2,0,0);expect(g("move",2,1,0).changed).toBe(false);});
});
