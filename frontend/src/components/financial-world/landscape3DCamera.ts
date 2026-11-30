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
