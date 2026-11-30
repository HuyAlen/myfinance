import { describe, expect, it } from "vitest";
import { INITIAL_ORBIT, changeLandscapeCamera, clampOrbit } from "./landscape3DCamera";
describe("P4 camera", () => {
  it("supports orbit, zoom and exact reset", () => {
    expect(changeLandscapeCamera(INITIAL_ORBIT,"left").azimuth).toBeLessThan(INITIAL_ORBIT.azimuth);
    expect(changeLandscapeCamera(INITIAL_ORBIT,"right").azimuth).toBeGreaterThan(INITIAL_ORBIT.azimuth);
    expect(changeLandscapeCamera(INITIAL_ORBIT,"in").distance).toBeLessThan(INITIAL_ORBIT.distance);
    expect(changeLandscapeCamera(INITIAL_ORBIT,"out").distance).toBeGreaterThan(INITIAL_ORBIT.distance);
    expect(changeLandscapeCamera({azimuth:3,elevation:1,distance:27},"reset")).toEqual(INITIAL_ORBIT);
  });
  it("clamps camera distance, vertical angle and invalid inputs", () => {
    expect(clampOrbit({azimuth:9,elevation:4,distance:100}).elevation).toBe(1.12);
    expect(clampOrbit({azimuth:9,elevation:-4,distance:0}).distance).toBe(13);
    expect(clampOrbit({azimuth:NaN,elevation:NaN,distance:NaN})).toEqual(INITIAL_ORBIT);
  });
});
