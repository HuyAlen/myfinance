export type CameraAction = "reset" | "left" | "right" | "in" | "out";
export type OrbitState = { azimuth: number; elevation: number; distance: number };
export const INITIAL_ORBIT: OrbitState = { azimuth: 0.34, elevation: 0.67, distance: 17.8 };
export const clampOrbit = (state: OrbitState): OrbitState => ({
  azimuth: Number.isFinite(state.azimuth) ? Math.atan2(Math.sin(state.azimuth), Math.cos(state.azimuth)) : INITIAL_ORBIT.azimuth,
  elevation: Number.isFinite(state.elevation) ? Math.max(.28, Math.min(1.12, state.elevation)) : INITIAL_ORBIT.elevation,
  distance: Number.isFinite(state.distance) ? Math.max(13, Math.min(28, state.distance)) : INITIAL_ORBIT.distance,
});
export function changeLandscapeCamera(state: OrbitState, action: CameraAction): OrbitState {
  switch(action) {
    case "reset": return { ...INITIAL_ORBIT };
    case "left": return clampOrbit({ ...state, azimuth: state.azimuth - .28 });
    case "right": return clampOrbit({ ...state, azimuth: state.azimuth + .28 });
    case "in": return clampOrbit({ ...state, distance: state.distance * .88 });
    case "out": return clampOrbit({ ...state, distance: state.distance / .88 });
  }
}

/** Camera transitions are local presentation only; no financial values. */
export type CameraCommandAction = CameraAction | "focus";
export type CameraTarget = readonly [number, number, number];
export type CameraPose = { orbit: OrbitState; target: CameraTarget };
export const CAMERA_TRANSITION_SECONDS = .72;
export const INITIAL_CAMERA_POSE: CameraPose = { orbit: INITIAL_ORBIT, target: [0, 1.08, 0] };

export function changeLandscapePose(pose: CameraPose, action: CameraAction): CameraPose {
  if (action === "reset") return { orbit: { ...INITIAL_ORBIT }, target: [...INITIAL_CAMERA_POSE.target] };
  return { orbit: changeLandscapeCamera(pose.orbit, action), target: pose.target };
}

/** Slight dolly and pan: emphasize the chosen landmark without losing context. */
export function focusLandscapePose(point: CameraTarget, overview = false): CameraPose {
  if (overview || !point.every(Number.isFinite)) return changeLandscapePose(INITIAL_CAMERA_POSE, "reset");
  const [x,y,z] = point;
  return {
    orbit: clampOrbit({ azimuth: INITIAL_ORBIT.azimuth + Math.max(-.36, Math.min(.36, x * .08)), elevation: .65, distance: 16.2 }),
    target: [Math.max(-2.3, Math.min(2.3, x * .48)), Math.max(.75, Math.min(2.2, 1.08 + (y - 1.08) * .35)), Math.max(-2.1, Math.min(2.1, z * .48))],
  };
}

export function interpolateLandscapePose(from: CameraPose, to: CameraPose, progress: number): CameraPose {
  const p = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  if (p === 0) return from;
  if (p === 1) return to;
  const t = p * p * (3 - 2 * p);
  const mix = (a: number, b: number) => a + (b - a) * t;
  const delta = Math.atan2(Math.sin(to.orbit.azimuth - from.orbit.azimuth), Math.cos(to.orbit.azimuth - from.orbit.azimuth));
  return {
    orbit: clampOrbit({
      azimuth: from.orbit.azimuth + delta * t,
      elevation: mix(from.orbit.elevation, to.orbit.elevation),
      distance: mix(from.orbit.distance, to.orbit.distance),
    }),
    target: [mix(from.target[0],to.target[0]),mix(from.target[1],to.target[1]),mix(from.target[2],to.target[2])],
  };
}
