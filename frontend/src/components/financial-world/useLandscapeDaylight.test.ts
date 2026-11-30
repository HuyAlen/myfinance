import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {localLandscapeMinute,subscribeLandscapeMinute} from "./useLandscapeDaylight";
class FakeDocument extends EventTarget{visibilityState:"visible"|"hidden"="visible";}
let doc:FakeDocument,win:EventTarget,stop:(()=>void)|undefined;
beforeEach(()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date(2026,10,30,5,29,30));
  doc=new FakeDocument();win=new EventTarget();stop=undefined;
  vi.stubGlobal("document",doc);vi.stubGlobal("window",win);
});
afterEach(()=>{stop?.();vi.useRealTimers();vi.unstubAllGlobals();});
describe("P10.4 visible local minute subscription",()=>{
  it("refreshes at the next local minute boundary, with one timer and deterministic cleanup",()=>{
    const notify=vi.fn();stop=subscribeLandscapeMinute(notify);
    expect(localLandscapeMinute()).toBe(329);expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(30020);expect(notify).toHaveBeenCalledTimes(1);
    expect(localLandscapeMinute()).toBe(330);expect(vi.getTimerCount()).toBe(1);
    stop();expect(vi.getTimerCount()).toBe(0);
    win.dispatchEvent(new Event("focus"));doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(120000);expect(notify).toHaveBeenCalledTimes(1);
  });
  it("suspends when hidden, refreshes immediately on return or focus, and never duplicates the timer",()=>{
    const notify=vi.fn();stop=subscribeLandscapeMinute(notify);
    doc.visibilityState="hidden";doc.dispatchEvent(new Event("visibilitychange"));
    expect(vi.getTimerCount()).toBe(0);vi.advanceTimersByTime(180000);expect(notify).not.toHaveBeenCalled();
    doc.visibilityState="visible";doc.dispatchEvent(new Event("visibilitychange"));
    expect(notify).toHaveBeenCalledTimes(1);expect(localLandscapeMinute()).toBe(332);
    win.dispatchEvent(new Event("focus"));expect(notify).toHaveBeenCalledTimes(2);expect(vi.getTimerCount()).toBe(1);
  });
});
