/** Small pure helper: perspective tilt never scales with money or device pixels. */
export function getLandscapeTilt(bounds: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number) {
  if (![bounds.left, bounds.top, bounds.width, bounds.height, clientX, clientY].every(Number.isFinite) ||
      bounds.width <= 0 || bounds.height <= 0) return { x: 0, y: 0 };
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const horizontal = clamp((clientX - bounds.left) / bounds.width * 2 - 1);
  const vertical = clamp((clientY - bounds.top) / bounds.height * 2 - 1);
  return { x: -vertical * 2.5, y: horizontal * 3.5 };
}

export function shouldAnimateLandscape(enabled: boolean, intersecting: boolean, visible: boolean, reduced: boolean) {
  return enabled && intersecting && visible && !reduced;
}
