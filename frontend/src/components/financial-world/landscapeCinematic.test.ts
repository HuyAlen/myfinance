import { describe, expect, it } from "vitest";
import { INITIAL_CAMERA_POSE, changeLandscapePose, focusLandscapePose, interpolateLandscapePose, CAMERA_TRANSITION_SECONDS } from "./landscape3DCamera";
import { REGION_POINTS } from "./landscape3DGeometry";
import { LANDSCAPE_TOUR_ZONES, LANDSCAPE_TOUR_DWELL_MS, nextLandscapeTourStep, canRunLandscapeTour } from "./landscapeTour";

describe("P4.2 cinematic camera", () => {
  it("focuses every landmark with bounded context-preserving zoom and pan", () => {
    for (const id of LANDSCAPE_TOUR_ZONES) {
      const pose = focusLandscapePose(REGION_POINTS[id], id === "overview");
      expect(pose.orbit.distance).toBeGreaterThanOrEqual(13);
      expect(pose.orbit.distance).toBeLessThanOrEqual(INITIAL_CAMERA_POSE.orbit.distance);
      expect(Math.abs(pose.target[0])).toBeLessThanOrEqual(2.3);
      expect(Math.abs(pose.target[2])).toBeLessThanOrEqual(2.1);
      expect(changeLandscapePose(pose,"reset")).toEqual(INITIAL_CAMERA_POSE);
    }
    expect(focusLandscapePose([NaN,0,0])).toEqual(INITIAL_CAMERA_POSE);
  });
  it("eases without overshoot and uses the shortest orbit arc", () => {
    const from = { ...INITIAL_CAMERA_POSE, orbit: { ...INITIAL_CAMERA_POSE.orbit, azimuth: 3.05 } };
    const to = { ...focusLandscapePose(REGION_POINTS.wallets), orbit: { ...INITIAL_CAMERA_POSE.orbit, azimuth: -3.05 } };
    expect(interpolateLandscapePose(from,to,0)).toEqual(from);
    expect(interpolateLandscapePose(from,to,1)).toEqual(to);
    expect(interpolateLandscapePose(from,to,NaN)).toEqual(from);
    const mid=interpolateLandscapePose(from,to,.5);
    expect(Math.abs(mid.orbit.azimuth)).toBeGreaterThan(3);
    expect(mid.target[0]).toBeCloseTo(to.target[0]/2);
    expect(CAMERA_TRANSITION_SECONDS).toBeLessThan(1);
  });
  it("keeps the current focus target for intentional orbit and zoom", () => {
    const pose=focusLandscapePose(REGION_POINTS.goals);
    expect(changeLandscapePose(pose,"left").target).toEqual(pose.target);
    expect(changeLandscapePose(pose,"in").target).toEqual(pose.target);
    expect(changeLandscapePose(pose,"in").orbit.distance).toBeLessThan(pose.orbit.distance);
  });
});

describe("P4.2 finite tour", () => {
  it("visits all eight zones once and ends rather than looping", () => {
    const visited=[];
    let step:number|null=0;
    while(step!==null){visited.push(LANDSCAPE_TOUR_ZONES[step]);step=nextLandscapeTourStep(step);}
    expect(visited).toEqual(LANDSCAPE_TOUR_ZONES);
    expect(new Set(visited).size).toBe(8);
    expect(nextLandscapeTourStep(-1)).toBeNull();
    expect(nextLandscapeTourStep(1.5)).toBeNull();
    expect(LANDSCAPE_TOUR_DWELL_MS).toBeGreaterThan(CAMERA_TRANSITION_SECONDS*1000);
  });
  it("requires a ready renderer, ready data and permitted visible motion", () => {
    for(const active3D of [false,true])for(const running of [false,true])for(const ready of [false,true]){
      expect(canRunLandscapeTour({active3D,running,ready})).toBe(active3D&&running&&ready);
    }
  });
});
