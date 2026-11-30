import { describe, expect, it } from "vitest";
import { getLandscapeTilt, shouldAnimateLandscape } from "./landscapeMotion";
const bounds = { left: 100, top: 200, width: 1000, height: 500 };
describe("P3 motion safety", () => {
  it("centers and limits pointer tilt to comfortable angles", () => {
    expect(getLandscapeTilt(bounds, 600, 450)).toEqual({ x: -0, y: 0 });
    expect(getLandscapeTilt(bounds, 100, 200)).toEqual({ x: 2.5, y: -3.5 });
    expect(getLandscapeTilt(bounds, 1100, 700)).toEqual({ x: -2.5, y: 3.5 });
    expect(getLandscapeTilt(bounds, 100000, -100000)).toEqual({ x: 2.5, y: 3.5 });
  });
  it("returns a stable neutral tilt for invalid geometry", () => {
    expect(getLandscapeTilt({ ...bounds, width: 0 }, 100, 100)).toEqual({ x: 0, y: 0 });
    expect(getLandscapeTilt(bounds, NaN, 100)).toEqual({ x: 0, y: 0 });
  });
  it("requires opt-in state, visible stage, foreground tab and no reduced-motion preference", () => {
    for (const enabled of [false, true]) for (const intersecting of [false, true]) for (const visible of [false, true]) for (const reduced of [false, true]) {
      expect(shouldAnimateLandscape(enabled, intersecting, visible, reduced)).toBe(enabled && intersecting && visible && !reduced);
    }
  });
});
