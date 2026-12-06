/**
 * Pure, framework-free position math for a draggable floating action
 * button. No React, no DOM, no localStorage access — callers own reading
 * `window.innerWidth`/`innerHeight` and localStorage; this module only
 * does the deterministic math so it can be unit-tested directly.
 */

export type FabPosition = {
  x: number;
  y: number;
};

export type FabPositionBounds = {
  viewportWidth: number;
  viewportHeight: number;
  viewportLeft?: number;
  viewportTop?: number;
  fabSize: number;
  marginX: number;
  marginTop: number;
  marginBottom: number;
};

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Keeps a FAB's top-left position fully inside the given viewport bounds —
 * never half off-screen, never under a reserved top/bottom margin (header,
 * bottom nav, safe area). If the viewport is smaller than the FAB itself
 * plus its margins, `min(max)` still returns a bounded value (may exceed
 * the intended margin, but never returns NaN/Infinity or an unclamped
 * coordinate).
 */
export function clampFabPosition(
  position: FabPosition,
  bounds: FabPositionBounds,
): FabPosition {
  const left = bounds.viewportLeft ?? 0;
  const top = bounds.viewportTop ?? 0;
  const maxX = left + Math.max(0, bounds.viewportWidth - bounds.fabSize - bounds.marginX);
  const maxY = top + Math.max(0, bounds.viewportHeight - bounds.fabSize - bounds.marginBottom);
  return {
    x: clampNumber(position.x, Math.min(left + bounds.marginX, maxX), maxX),
    y: clampNumber(position.y, Math.min(top + bounds.marginTop, maxY), maxY),
  };
}

/**
 * An old draggable FAB coordinate in the middle of the iPhone Dashboard can
 * obscure KPI titles and amounts after responsive layout changes. Restore the
 * conventional bottom-right dock on Dashboard only when the saved coordinate
 * is outside the lower 32px-adjusted safe zone. Other routes, tablets and
 * intentional dragging during the current session retain normal behavior.
 */
export function shouldDockMobileDashboardFab(
  pathname: string,
  position: FabPosition | null,
  bounds: FabPositionBounds,
): boolean {
  if (pathname !== "/" || bounds.viewportWidth >= 640 || position === null) {
    return false;
  }
  const lowerSafeZoneStart =
    (bounds.viewportTop ?? 0) + bounds.viewportHeight - bounds.marginBottom - bounds.fabSize - 32;
  return position.y < lowerSafeZoneStart;
}

/**
 * Parses a raw localStorage value into a valid FabPosition, or null if it's
 * missing, malformed, shaped wrong, or contains non-finite numbers — never
 * trust old/foreign stored data blindly (a previous app version, a
 * hand-edited value, or storage corruption must not crash or move the FAB
 * to NaN/Infinity coordinates).
 */
export function parseStoredFabPosition(
  raw: string | null,
): FabPosition | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof FabPosition, unknown>>;
    const { x, y } = parsed;

    if (typeof x !== "number" || typeof y !== "number") return null;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

    return { x, y };
  } catch {
    return null;
  }
}

/**
 * Has the pointer moved far enough from its pointerdown position to count
 * as a drag rather than a click? Compared against the raw (unclamped, can
 * be negative) delta on each axis independently, matching how a drag
 * threshold is conventionally applied (either axis alone can trigger it).
 */
export function exceedsDragThreshold(
  deltaX: number,
  deltaY: number,
  threshold: number,
): boolean {
  return Math.abs(deltaX) > threshold || Math.abs(deltaY) > threshold;
}

/**
 * The FAB's next (unclamped) top-left position such that the exact point
 * the pointer grabbed stays under the pointer for the entire drag — i.e.
 * the button moves BY the pointer's own delta since pointerdown, it is
 * never recentered/snapped under the pointer's current location. Capture
 * `startElementPosition` from the button's actual `getBoundingClientRect()`
 * at pointerdown time (not from any bottom/right-derived assumption), so
 * this is correct on the very first drag even while the button is still
 * sitting on its original CSS-anchored default position.
 */
export function computeDraggedPosition(
  startElementPosition: FabPosition,
  startPointer: FabPosition,
  currentPointer: FabPosition,
): FabPosition {
  return {
    x: startElementPosition.x + (currentPointer.x - startPointer.x),
    y: startElementPosition.y + (currentPointer.y - startPointer.y),
  };
}

/** Matches the app's one established `lg` breakpoint (1024px), already used
 * by `getViewportBounds()`'s own desktop/mobile split — not a new value. */
const DESKTOP_BREAKPOINT_PX = 1024;

/**
 * Decides whether a pointerdown outside the mobile Quick Action panel
 * should close it. Deliberately desktop-inert: below `DESKTOP_BREAKPOINT_PX`
 * the desktop action stack isn't even rendered (see QuickActionFab.tsx's
 * `lg:flex`/`lg:hidden` split), and it never had outside-click-to-close
 * behavior before this — this function must never introduce that on
 * desktop, only give mobile's lightweight, non-modal panel a way to close
 * without a full-screen backdrop element. Takes plain booleans/numbers
 * (never a DOM Node or Event) so the decision itself is directly testable;
 * the caller does the actual `ref.contains(event.target)` containment
 * checks and the `window.innerWidth` read.
 */
export function shouldCloseMobileMenuOnOutsidePointerDown(
  viewportWidth: number,
  pointerInsidePanel: boolean,
  pointerInsideFabButton: boolean,
): boolean {
  if (viewportWidth >= DESKTOP_BREAKPOINT_PX) return false;
  return !pointerInsidePanel && !pointerInsideFabButton;
}

export type FabRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type QuickActionPanelGeometry = {
  fabRect: FabRect;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Horizontal clearance from the viewport's left/right edges. */
  margin: number;
  /** Visual separation kept between the FAB and the panel. */
  gap: number;
  /** Vertical clearance reserved above (header) and below (BottomNav +
   * safe-area-inset-bottom) the FAB — the same heuristic values
   * `getViewportBounds()` already uses for clamping the FAB itself. */
  safeTop: number;
  safeBottom: number;
};

export type QuickActionPanelPlacement =
  | "above-left"
  | "above-right"
  | "below-left"
  | "below-right";

export type QuickActionPanelPosition = {
  left: number;
  top: number;
  placement: QuickActionPanelPlacement;
};

/**
 * Positions the mobile Quick Action panel relative to the FAB's CURRENT
 * on-screen rect (default anchor, restored, or freshly dragged — this
 * function doesn't care which, it only takes the rect), instead of a fixed
 * canonical spot above BottomNav. Two independent decisions, each falling
 * back gracefully when the preferred side is too tight, then a final
 * viewport clamp so the result can never overflow regardless of how those
 * decisions landed:
 *
 * - Vertical: prefer opening ABOVE the FAB (typical for a bottom-anchored
 *   FAB); fall back to BELOW if there isn't room above but there is below;
 *   if neither side comfortably fits, pick whichever has more room.
 * - Horizontal: align toward whichever side of the FAB has more room — if
 *   the FAB's center is past the viewport's horizontal midpoint (FAB on the
 *   right half), the panel's right edge aligns with the FAB's right edge
 *   (panel extends left); otherwise the panel's left edge aligns with the
 *   FAB's left edge (panel extends right).
 *
 * `placement` names the side pair actually chosen (e.g. the default
 * bottom-right FAB position produces "above-left") — informational for
 * callers/tests, not consumed by the positioning math itself.
 */
export function computeQuickActionPanelPosition(
  geometry: QuickActionPanelGeometry,
): QuickActionPanelPosition {
  const {
    fabRect,
    panelWidth,
    panelHeight,
    viewportWidth,
    viewportHeight,
    margin,
    gap,
    safeTop,
    safeBottom,
  } = geometry;

  const fabCenterX = fabRect.left + fabRect.width / 2;
  const extendLeft = fabCenterX > viewportWidth / 2;

  const spaceAbove = fabRect.top - safeTop;
  const spaceBelow =
    viewportHeight - safeBottom - (fabRect.top + fabRect.height);

  let openAbove: boolean;
  if (spaceAbove >= panelHeight + gap) {
    openAbove = true;
  } else if (spaceBelow >= panelHeight + gap) {
    openAbove = false;
  } else {
    openAbove = spaceAbove >= spaceBelow;
  }

  const rawTop = openAbove
    ? fabRect.top - gap - panelHeight
    : fabRect.top + fabRect.height + gap;
  const rawLeft = extendLeft
    ? fabRect.left + fabRect.width - panelWidth
    : fabRect.left;

  const left = clampNumber(rawLeft, margin, viewportWidth - panelWidth - margin);
  const top = clampNumber(
    rawTop,
    safeTop + margin,
    viewportHeight - panelHeight - safeBottom - margin,
  );

  const placement: QuickActionPanelPlacement = `${openAbove ? "above" : "below"}-${
    extendLeft ? "left" : "right"
  }`;

  return { left, top, placement };
}

/** P17: visual viewport and the actual bottom bar use the same layout
 * coordinate space as getBoundingClientRect. A keyboard can reduce available
 * height without changing innerWidth or firing a window resize. */
export function resolveFabViewportBounds(input: {
  layoutWidth: number;
  layoutHeight: number;
  visual?: { left: number; top: number; width: number; height: number };
  nav?: { top: number; bottom: number; width: number };
  fabSize: number;
  panelHeight: number;
}): FabPositionBounds {
  const mobile = input.layoutWidth < 1024;
  const left = Math.max(0, Math.round(input.visual?.left ?? 0));
  const top = Math.max(0, Math.round(input.visual?.top ?? 0));
  const viewportWidth = Math.max(1, Math.round(input.visual?.width ?? input.layoutWidth));
  const viewportHeight = Math.max(1, Math.round(input.visual?.height ?? input.layoutHeight));
  const bottom = top + viewportHeight;
  const nav = input.nav;
  const navVisible = mobile && nav && nav.width > 0 && nav.bottom > nav.top && nav.top < bottom && nav.bottom > top;
  const reservedBottom = navVisible ? Math.ceil(bottom - nav.top + 12) : mobile ? 12 : 24;
  const marginBottom = Math.max(0, Math.min(reservedBottom, viewportHeight - input.fabSize));
  const marginTop = Math.min(mobile ? 216 : 76,
    Math.max(0, viewportHeight - marginBottom - input.fabSize - input.panelHeight - 24));
  return { viewportLeft: left, viewportTop: top, viewportWidth, viewportHeight,
    fabSize: input.fabSize, marginX: 12, marginTop, marginBottom };
}

export function dockFabPosition(bounds: FabPositionBounds): FabPosition {
  return clampFabPosition({
    x: (bounds.viewportLeft ?? 0) + bounds.viewportWidth - bounds.fabSize - 16,
    y: (bounds.viewportTop ?? 0) + bounds.viewportHeight - bounds.fabSize - bounds.marginBottom,
  }, bounds);
}

export type FittedQuickActionPanel = { left: number; top: number; width: number; maxHeight: number };

/** Shrink the menu, not its touch targets, in short keyboard/landscape
 * viewports. Internal scrolling leaves both the FAB and nav uncovered. */
export function fitQuickActionPanel(
  fabRect: FabRect, bounds: FabPositionBounds, desiredWidth: number,
  desiredHeight: number, gap: number,
): FittedQuickActionPanel {
  const left = bounds.viewportLeft ?? 0;
  const top = bounds.viewportTop ?? 0;
  const right = left + bounds.viewportWidth;
  const safeTop = top + Math.min(12, bounds.marginTop);
  const safeBottom = top + bounds.viewportHeight - bounds.marginBottom;
  const width = Math.max(1, Math.min(desiredWidth, bounds.viewportWidth - 2 * bounds.marginX));
  const above = Math.max(0, fabRect.top - gap - safeTop);
  const below = Math.max(0, safeBottom - fabRect.top - fabRect.height - gap);
  const openAbove = above >= desiredHeight || (below < desiredHeight && above >= below);
  const maxHeight = Math.min(desiredHeight, openAbove ? above : below);
  const rawLeft = fabRect.left + fabRect.width / 2 > left + bounds.viewportWidth / 2
    ? fabRect.left + fabRect.width - width : fabRect.left;
  return {
    left: clampNumber(rawLeft, left + Math.min(bounds.marginX, Math.max(0, bounds.viewportWidth - width)), Math.max(left, right - width - bounds.marginX)),
    top: openAbove ? Math.max(safeTop, fabRect.top - gap - maxHeight) : Math.min(safeBottom, fabRect.top + fabRect.height + gap),
    width, maxHeight,
  };
}
