"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  ChartPie,
  ReceiptText,
  Target,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { buildQuickActionCreateHref } from "@/src/lib/navigation/quickActionIntent";
import {
  clampFabPosition,
  computeDraggedPosition,
  dockFabPosition,
  fitQuickActionPanel,
  resolveFabViewportBounds,
  exceedsDragThreshold,
  parseStoredFabPosition,
  shouldCloseMobileMenuOnOutsidePointerDown,
  shouldDockMobileDashboardFab,
  type FabPosition,
  type FabPositionBounds,
  type FittedQuickActionPanel,
} from "@/src/lib/ui/fabPosition";
import { createFabGestureGate } from "@/src/lib/ui/fabInteractionPolicy";

const QUICK_ACTIONS = [
  {
    id: "transaction",
    label: "Thêm giao dịch",
    href: buildQuickActionCreateHref("/transactions"),
    icon: ReceiptText,
    cls: "bg-blue-600 shadow-blue-200/60 hover:bg-blue-700",
    mobileIconBg: "bg-blue-100",
    mobileIconColor: "text-blue-600",
  },
  {
    id: "wallet",
    label: "Tạo ví tiền",
    href: buildQuickActionCreateHref("/wallets"),
    icon: Wallet,
    cls: "bg-emerald-600 shadow-emerald-200/60 hover:bg-emerald-700",
    mobileIconBg: "bg-emerald-100",
    mobileIconColor: "text-emerald-600",
  },
  {
    id: "transfer",
    label: "Chuyển tiền",
    href: buildQuickActionCreateHref("/transactions", "transfer"),
    icon: ArrowLeftRight,
    cls: "bg-indigo-600 shadow-indigo-200/60 hover:bg-indigo-700",
    mobileIconBg: "bg-indigo-100",
    mobileIconColor: "text-indigo-600",
  },
  {
    id: "goal",
    label: "Tạo mục tiêu",
    href: buildQuickActionCreateHref("/goals"),
    icon: Target,
    cls: "bg-violet-600 shadow-violet-200/60 hover:bg-violet-700",
    mobileIconBg: "bg-violet-100",
    mobileIconColor: "text-violet-600",
  },
  {
    id: "budget",
    label: "Tạo ngân sách",
    href: buildQuickActionCreateHref("/budgets"),
    icon: ChartPie,
    cls: "bg-cyan-600 shadow-cyan-200/60 hover:bg-cyan-700",
    mobileIconBg: "bg-cyan-100",
    mobileIconColor: "text-cyan-600",
  },
];

// TEMPORARY visibility control — hides items from the Quick Action launcher
// without deleting their definitions (href/icon/colors above stay intact,
// so their destination pages/routes/business logic are completely
// unaffected; re-enabling later is just flipping these back to `true`).
// Keyed by the stable `id` above, never by the display label, so a future
// copy/wording change can never silently re-show or re-hide an action.
const QUICK_ACTION_VISIBILITY: Record<string, boolean> = {
  transaction: true,
  transfer: true,
  wallet: false,
  goal: false,
  budget: false,
};

const VISIBLE_QUICK_ACTIONS = QUICK_ACTIONS.filter(
  (action) => QUICK_ACTION_VISIBILITY[action.id],
);

// DASH-MOBILE-POLISH-2: the Quick Action remains easy to hit while giving
// Net Worth more visual priority on compact screens. Positioning math uses
// the same constant, so drag/clamp/panel placement stay aligned with the
// rendered 48px control.
const FAB_SIZE = 48;
const DRAG_THRESHOLD = 5;
const POSITION_STORAGE_KEY = "myfinance:quick-action-fab-position";

// Known/fixed dimensions for the mobile compact panel, not measured from
// the DOM — the panel's width is enforced via inline style below so this
// stays true (no risk of the alignment math disagreeing with an
// auto-sized box), and its height is a stable estimate (2 rows of the
// compact min-h-12 cells + row gap + panel padding) since content is kept
// on one line and can never grow the box taller in practice.
const MOBILE_PANEL_WIDTH = 272;
const MOBILE_PANEL_HEIGHT = 144;
const MOBILE_PANEL_GAP = 10;

// Compact dimensions used while fewer than the full 4 actions are visible
// (see QUICK_ACTION_VISIBILITY) — avoids rendering the 2x2 grid with empty
// cells, or (for exactly 2) a horizontally-squeezed 2-column row that's too
// narrow for either label to render without truncating. Same "known/fixed,
// matched by an explicit inline width style" approach as
// MOBILE_PANEL_WIDTH/HEIGHT above.
//
// - Exactly 1 visible action: a single compact card.
// - Exactly 2: a vertical two-row mini-menu (NOT a 2-column grid) — each
//   row gets the panel's full content width, so a label like "Thêm giao
//   dịch" renders on one line instead of being squeezed into a ~120px-wide
//   grid cell and ellipsized. Reads as a small floating group attached to
//   the FAB rather than a wide, mostly-empty card.
// - 3 or 4 (not currently reachable, but kept correct): the original full
//   2x2 grid dimensions.
const MOBILE_SINGLE_ACTION_WIDTH = 224;
const MOBILE_SINGLE_ACTION_HEIGHT = 64;
const MOBILE_TWO_ACTION_WIDTH = 208;
const MOBILE_TWO_ACTION_HEIGHT = 120;
const IS_SINGLE_MOBILE_ACTION = VISIBLE_QUICK_ACTIONS.length <= 1;
const IS_TWO_ACTION_MOBILE_LAYOUT = VISIBLE_QUICK_ACTIONS.length === 2;
const EFFECTIVE_MOBILE_PANEL_WIDTH = IS_SINGLE_MOBILE_ACTION
  ? MOBILE_SINGLE_ACTION_WIDTH
  : IS_TWO_ACTION_MOBILE_LAYOUT
    ? MOBILE_TWO_ACTION_WIDTH
    : MOBILE_PANEL_WIDTH;
const EFFECTIVE_MOBILE_PANEL_HEIGHT = IS_SINGLE_MOBILE_ACTION
  ? MOBILE_SINGLE_ACTION_HEIGHT
  : IS_TWO_ACTION_MOBILE_LAYOUT
    ? MOBILE_TWO_ACTION_HEIGHT
    : MOBILE_PANEL_HEIGHT;

function getViewportBounds(): FabPositionBounds {
  const viewport = window.visualViewport;
  const nav = document.querySelector<HTMLElement>(".finance-bottom-nav")?.getBoundingClientRect();
  return resolveFabViewportBounds({
    layoutWidth: window.innerWidth, layoutHeight: window.innerHeight,
    visual: viewport ? { left: viewport.offsetLeft, top: viewport.offsetTop, width: viewport.width, height: viewport.height } : undefined,
    nav: nav ? { top: nav.top, bottom: nav.bottom, width: nav.width } : undefined,
    fabSize: FAB_SIZE, panelHeight: EFFECTIVE_MOBILE_PANEL_HEIGHT,
  });
}

function readStoredPosition(): FabPosition | null {
  if (typeof window === "undefined") return null;

  try {
    const parsed = parseStoredFabPosition(
      window.localStorage.getItem(POSITION_STORAGE_KEY),
    );
    if (!parsed) return null;
    const bounds = getViewportBounds();
    const restored = clampFabPosition(parsed, bounds);
    return shouldDockMobileDashboardFab(window.location.pathname, restored, bounds)
      ? null
      : parsed;
  } catch {
    return null;
  }
}

function saveStoredPosition(position: FabPosition) {
  try {
    window.localStorage.setItem(
      POSITION_STORAGE_KEY,
      JSON.stringify(position),
    );
  } catch {
    // Ignore localStorage errors (private browsing / storage quota).
  }
}

type DragState = {
  dragging: boolean;
  moved: boolean;
  startPointer: FabPosition;
  startElement: FabPosition;
  /** Latest clamped position computed during an active drag — read by the
   * queued rAF callback, NOT by React render. Only ever committed to React
   * state (via setPosition) at drag start (the one threshold-crossing
   * transition) and drag end. */
  latestPosition: FabPosition | null;
};

/**
 * QuickActionFab — the app's one persistent, canonical "Làm gì" (action)
 * entry point: a floating button that expands into shortcuts for the most
 * common create-flows. Lives in layout/ (not onboarding/, where it used to
 * be) because it's a permanent navigation-adjacent control, not an
 * onboarding nudge — it must never disappear once a user finishes their
 * onboarding checklist. It intentionally has NO dependency on
 * OnboardingProvider/useOnboarding: closing this menu must not affect AI,
 * and finishing onboarding must not affect this.
 *
 * P17: one stable DOM button throughout drag, viewport resize and docking.
 * Keep the saved user position separate from its transient viewport clamp.
 * Pointermove remains ref/rAF driven; only drag start/end update state.
 */
export default function QuickActionFab() {
  const router = useRouter();
  const pathname = usePathname();
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);
  const [position, setPosition] = useState<FabPosition | null>(() =>
    readStoredPosition(),
  );
  const [isDragging, setIsDragging] = useState(false);
  const [panelPosition, setPanelPosition] = useState<FittedQuickActionPanel | null>(null);
  const [viewportBounds, setViewportBounds] = useState<FabPositionBounds | null>(null);
  const resolvedPosition = viewportBounds
    ? position ? clampFabPosition(position, viewportBounds) : dockFabPosition(viewportBounds)
    : position;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const mobilePanelRef = useRef<HTMLDivElement>(null);
  const fabButtonRef = useRef<HTMLButtonElement>(null);
  const rafRef = useRef<number | null>(null);
  const dragRef = useRef<DragState>({
    dragging: false,
    moved: false,
    startPointer: { x: 0, y: 0 },
    startElement: { x: 0, y: 0 },
    latestPosition: null,
  });
  const gestureRef = useRef(createFabGestureGate());

  // A saved drag from an older dashboard layout may sit on top of a KPI.
  // Re-dock on navigation to Dashboard (even if QuickActionFab stays mounted
  // across routes); the current session's deliberate drag still works.
  useEffect(() => {
    if (pathname !== "/") return;
    // Defer the route correction to a frame callback: setting state directly
    // during effect setup violates React's set-state-in-effect contract.
    // Initial load is already docked synchronously by readStoredPosition().
    const frame = window.requestAnimationFrame(() => {
      const bounds = getViewportBounds();
      setPosition((current) =>
        shouldDockMobileDashboardFab(pathname, current, bounds) ? null : current,
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  // Coalesce visual viewport updates, including keyboard pan/resize and
  // BFCache restoration. Do not persist a temporary keyboard clamp.
  useEffect(() => {
    let frame: number | null = null;
    const viewport = window.visualViewport;
    function sync() {
      frame = null;
      const next = getViewportBounds();
      setViewportBounds(current => current && JSON.stringify(current) === JSON.stringify(next) ? current : next);
    }
    function schedule() {
      if (frame === null) frame = requestAnimationFrame(sync);
    }
    schedule();
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    window.addEventListener("pageshow", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    const nav = document.querySelector<HTMLElement>(".finance-bottom-nav");
    if (nav) observer?.observe(nav);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      observer?.disconnect();
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
      window.removeEventListener("pageshow", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
    };
  }, []);

  // Never leave a queued frame running after unmount (route change, or
  // FabVisibilityProvider suppressing this component mid-drag).
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Mobile's compact panel is a lightweight, non-modal popover — no
  // full-screen backdrop element dimming the page — so "tap outside closes
  // it" is done via a single document-level pointerdown listener instead of
  // an invisible full-viewport click-catcher. Registered only while the
  // menu is open. shouldCloseMobileMenuOnOutsidePointerDown keeps this
  // desktop-inert (desktop's stack never had outside-click-to-close and
  // must not gain it here) and never fires for a tap on the panel itself or
  // on the FAB button (which already has its own open/close toggle).
  useEffect(() => {
    if (!isQuickActionOpen) return;

    function handleOutsidePointerDown(event: Event) {
      const target = event.target as Node | null;
      const insidePanel = Boolean(mobilePanelRef.current?.contains(target));
      const insideFab = Boolean(fabButtonRef.current?.contains(target));
      if (
        shouldCloseMobileMenuOnOutsidePointerDown(
          window.innerWidth,
          insidePanel,
          insideFab,
        )
      ) {
        setIsQuickActionOpen(false);
      }
    }

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () =>
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [isQuickActionOpen]);

  // Keyboard dismissal mirrors the visible close toggle without turning this
  // lightweight popover into a modal focus trap. Returning focus to the FAB
  // keeps keyboard users anchored to the disclosure they just closed.
  useEffect(() => {
    if (!isQuickActionOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setIsQuickActionOpen(false);
      fabButtonRef.current?.focus({ preventScroll: true });
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isQuickActionOpen]);

  // On mobile, move keyboard focus into the action group after it is painted.
  // preventScroll avoids a fixed-popover focus change from nudging the page.
  useEffect(() => {
    if (!isQuickActionOpen || window.innerWidth >= 1024) return;

    const frame = window.requestAnimationFrame(() => {
      mobilePanelRef.current
        ?.querySelector<HTMLButtonElement>("button")
        ?.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [isQuickActionOpen]);

  // Follows the FAB's CURRENT on-screen rect — default anchor, restored, or
  // freshly dragged — rather than a fixed canonical spot above BottomNav.
  // useLayoutEffect (not useEffect) so the measurement + recompute happens
  // before the browser paints the commit that opened the menu, avoiding a
  // visible flash at a stale/absent position. Re-runs on `position` (the
  // FAB's own dragged coordinate) so a drag that ends while closed is
  // immediately reflected the next time the menu opens — never stale
  // coordinates from a previous drag. Only does this work while the menu
  // is actually open and only on mobile widths (desktop's stack doesn't use
  // this at all) — never runs on every pointermove/frame, only on open and
  // on resize/orientation change while open, per the "no measurement
  // loops" requirement.
  useLayoutEffect(() => {
    if (!isQuickActionOpen) return;
    if (window.innerWidth >= 1024) return;

    function reposition() {
      const fabRect = fabButtonRef.current?.getBoundingClientRect();
      if (!fabRect) return;
      setPanelPosition(fitQuickActionPanel(
        { left: fabRect.left, top: fabRect.top, width: fabRect.width, height: fabRect.height },
        getViewportBounds(), EFFECTIVE_MOBILE_PANEL_WIDTH, EFFECTIVE_MOBILE_PANEL_HEIGHT, MOBILE_PANEL_GAP,
      ));
    }

    const visualViewport = window.visualViewport;
    let repositionFrameId: number | null = null;

    function scheduleReposition() {
      if (repositionFrameId !== null) return;
      repositionFrameId = window.requestAnimationFrame(() => {
        repositionFrameId = null;
        reposition();
      });
    }

    reposition();
    visualViewport?.addEventListener("resize", scheduleReposition);
    visualViewport?.addEventListener("scroll", scheduleReposition);
    window.addEventListener("resize", scheduleReposition);
    window.addEventListener("orientationchange", scheduleReposition);
    return () => {
      visualViewport?.removeEventListener("resize", scheduleReposition);
      visualViewport?.removeEventListener("scroll", scheduleReposition);
      window.removeEventListener("resize", scheduleReposition);
      window.removeEventListener("orientationchange", scheduleReposition);
      if (repositionFrameId !== null) {
        window.cancelAnimationFrame(repositionFrameId);
      }
    };
  }, [isQuickActionOpen, position, viewportBounds]);

  function selectAction(href: string) {
    // Close synchronously, before kicking off navigation, so the expanded
    // menu never stays visible mid-transition (including a same-page
    // re-tap, which doesn't unmount this component at all).
    setIsQuickActionOpen(false);
    router.push(href);
  }

  const finishDrag = useCallback((pointerId: number, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!gestureRef.current.end(pointerId, drag.moved || cancelled)) return;
    drag.dragging = false;
    setIsDragging(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (drag.moved && drag.latestPosition) {
      const finalPosition = clampFabPosition(drag.latestPosition, getViewportBounds());
      if (wrapperRef.current) wrapperRef.current.style.transform = `translate3d(${finalPosition.x}px, ${finalPosition.y}px, 0)`;
      setPosition(finalPosition);
      if (!cancelled) saveStoredPosition(finalPosition);
    }
    drag.moved = false;
    drag.latestPosition = null;
    // End ownership before releasing: lostpointercapture may fire immediately.
    try {
      const button = fabButtonRef.current;
      if (button?.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    } catch { /* capture already lost */ }
  }, []);

  useEffect(() => {
    function interrupt() {
      const id = gestureRef.current.active();
      if (id !== null) finishDrag(id, true);
      setIsQuickActionOpen(false);
    }
    function onVisibility() { if (document.visibilityState === "hidden") interrupt(); }
    function onPageShow(event: PageTransitionEvent) { if (event.persisted) interrupt(); }
    function onPointerUp(event: globalThis.PointerEvent) {
      // The button normally owns pointerup. If it was released outside or
      // native capture failed, the window event still retires the gesture.
      finishDrag(event.pointerId, true);
    }
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", interrupt);
    window.addEventListener("pagehide", interrupt);
    window.addEventListener("orientationchange", interrupt);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", interrupt);
      window.removeEventListener("pagehide", interrupt);
      window.removeEventListener("orientationchange", interrupt);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [finishDrag]);

  const previousPathRef = useRef(pathname);
  useEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    const frame = requestAnimationFrame(() => {
      const id = gestureRef.current.active();
      if (id !== null) finishDrag(id, true);
      setIsQuickActionOpen(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, finishDrag]);

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    // A new primary gesture also recovers if an older pointer was lost
    // without any browser cancellation event.
    const previous = gestureRef.current.active();
    if (previous !== null) finishDrag(previous, true);
    if (!gestureRef.current.begin(event.pointerId, event.isPrimary, event.button)) return;
    const rect = wrapperRef.current?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      dragging: true,
      moved: false,
      startPointer: { x: event.clientX, y: event.clientY },
      startElement: { x: rect.left, y: rect.top },
      latestPosition: null,
    };
    // Normal taps need no explicit capture. Capture only a real drag.
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag.dragging || !gestureRef.current.owns(event.pointerId)) return;

    const currentPointer = { x: event.clientX, y: event.clientY };

    if (!drag.moved) {
      const deltaX = currentPointer.x - drag.startPointer.x;
      const deltaY = currentPointer.y - drag.startPointer.y;
      if (!exceedsDragThreshold(deltaX, deltaY, DRAG_THRESHOLD)) return;

      // Threshold just crossed — the ONE state update for this whole drag
      // gesture (besides the final commit at drag-end). Close the menu (it
      // must never participate in drag layout) and seed the transform
      // wrapper at the position the pointer delta already implies, so
      // switching rendering modes causes no visual jump.
      drag.moved = true;
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer may already be cancelled */ }
      if (isQuickActionOpen) setIsQuickActionOpen(false);

      const initial = clampFabPosition(
        computeDraggedPosition(
          drag.startElement,
          drag.startPointer,
          currentPointer,
        ),
        viewportBounds ?? getViewportBounds(),
      );
      drag.latestPosition = initial;
      setIsDragging(true);
      setPosition(initial);
      return;
    }

    const next = clampFabPosition(
      computeDraggedPosition(
        drag.startElement,
        drag.startPointer,
        currentPointer,
      ),
      viewportBounds ?? getViewportBounds(),
    );
    drag.latestPosition = next;

    // Coalesce a whole burst of pointermove events into at most one visual
    // update per animation frame, applied directly to the DOM node — no
    // React re-render, no CSS transition, so the wrapper's position is
    // always exactly the latest clamped pointer-derived value.
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const latest = dragRef.current.latestPosition;
        if (latest && wrapperRef.current) {
          wrapperRef.current.style.transform = `translate3d(${latest.x}px, ${latest.y}px, 0)`;
        }
      });
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    finishDrag(event.pointerId, false);
  }
  function handlePointerCancel(event: PointerEvent<HTMLButtonElement>) {
    finishDrag(event.pointerId, true);
  }
  function handlePointerLeave(event: PointerEvent<HTMLButtonElement>) {
    if (!event.currentTarget.hasPointerCapture?.(event.pointerId)) finishDrag(event.pointerId, true);
  }
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (gestureRef.current.allowClick(event.detail)) setIsQuickActionOpen(v => !v);
  }

  const fabButtonClassName = [
    // transition-transform (never transition-all/transition-colors etc.) —
    // scoped ONLY to this button's OWN transform (its hover/active scale
    // and the open/close rotate), which lives on a different element than
    // the drag-position transform below, so the two can never fight over
    // the same animated property.
    "flex size-12 touch-none select-none items-center justify-center rounded-2xl shadow-[0_6px_18px_rgba(47,128,237,0.20)] transition-transform duration-150 active:scale-95 cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2",
    isQuickActionOpen
      ? "bg-[#6F8AA3] hover:bg-[#617D96] rotate-45"
      : "bg-[#2F80ED] hover:bg-[#2676DE] hover:scale-105",
  ].join(" ");

  function renderFabButton() {
    return (
      <button
        ref={fabButtonRef}
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        data-quick-action-trigger="true"
        aria-label={
          isQuickActionOpen ? "Đóng thao tác nhanh" : "Mở thao tác nhanh"
        }
        aria-expanded={isQuickActionOpen}
        className={fabButtonClassName}
      >
        {isQuickActionOpen ? (
          <X size={20} className="text-white" />
        ) : (
          <Zap size={20} className="text-white" />
        )}
      </button>
    );
  }

  function renderActionButtons() {
    return VISIBLE_QUICK_ACTIONS.map((action) => {
      const Icon = action.icon;
      return (
        <button
          key={action.href}
          type="button"
          onClick={() => selectAction(action.href)}
          className={[
            "flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-sm font-bold text-white shadow-lg transition-all hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2",
            action.cls,
          ].join(" ")}
        >
          <Icon size={15} />
          {action.label}
        </button>
      );
    });
  }

  // Mobile-only compact action panel — a lightweight floating utility menu,
  // NOT a modal/bottom sheet: no full-screen backdrop (see the outside-tap
  // effect above for how it still closes on an outside tap), a bounded
  // height via a vertical mini-menu instead of a tall 1-column stack or a
  // squeezed 2-column grid, and positioned relative to the FAB's OWN
  // current rect (see the useLayoutEffect above) rather than a fixed
  // canonical spot — wherever the user drags the FAB, the panel opens
  // right beside it, clamped to stay fully inside the viewport and clear
  // of BottomNav/safe-area. Renders VISIBLE_QUICK_ACTIONS (not the raw
  // QUICK_ACTIONS list), and when that's fewer than 4 (see
  // QUICK_ACTION_VISIBILITY) uses the matching
  // EFFECTIVE_MOBILE_PANEL_WIDTH/HEIGHT for exactly 1 or 2 visible actions
  // instead of leaving empty cells or a horizontally-squeezed row that
  // truncates labels. Labels are `whitespace-nowrap` (never `truncate`) —
  // the 1- and 2-action panel widths are sized to fit each label on one
  // line; there is no ellipsis fallback. Reuses the exact same action
  // entries/hrefs and `selectAction` as the desktop stack — only the
  // presentation differs (light tinted-icon cells instead of solid color
  // blocks). `lg:hidden` keeps this out of the desktop layout entirely,
  // matching how BottomNav/Sidebar already split mobile vs. desktop with
  // pure Tailwind breakpoints instead of a JS media-query hook.
  function renderMobileActionPanel(panelPos: FittedQuickActionPanel) {
    return (
      <div
        ref={mobilePanelRef}
        data-quick-action-panel="true"
        className={[
          "fixed z-100 min-w-0 touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-xl lg:hidden",
          IS_SINGLE_MOBILE_ACTION
            ? "flex"
            : IS_TWO_ACTION_MOBILE_LAYOUT
              ? "flex flex-col gap-1.5"
              : "grid grid-cols-2 gap-2",
        ].join(" ")}
        style={{
          left: panelPos.left,
          top: panelPos.top,
          width: panelPos.width,
          maxHeight: panelPos.maxHeight,
        }}
      >
        {VISIBLE_QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.href}
              type="button"
              onClick={() => selectAction(action.href)}
              className="flex min-h-12 shrink-0 touch-manipulation items-center gap-2 rounded-2xl px-2.5 py-1.5 text-left transition-[background-color,transform] duration-150 active:scale-[0.98] active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-1"
            >
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${action.mobileIconBg}`}
              >
                <Icon size={17} className={action.mobileIconColor} />
              </span>
              <span className={["min-w-0 text-[13px] font-semibold text-slate-700", panelPos.width >= EFFECTIVE_MOBILE_PANEL_WIDTH ? "whitespace-nowrap" : "break-words"].join(" ")}>
                {action.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  // One wrapper and one native button, even on the first drag. Keeping
  // identity stable is essential to Safari pointer capture and focus.
  const wrapperStyle: CSSProperties = resolvedPosition ? {
    transform: `translate3d(${resolvedPosition.x}px, ${resolvedPosition.y}px, 0)`,
    willChange: isDragging ? "transform" : undefined,
  } : {};
  return (
    <>
      {isQuickActionOpen && panelPosition && panelPosition.maxHeight > 0 &&
        renderMobileActionPanel(panelPosition)}
      <div
        ref={wrapperRef}
        data-quick-action-wrapper="true"
        className={resolvedPosition
          ? "fixed left-0 top-0 z-100 size-12"
          : "fixed bottom-[calc(var(--mobile-bottom-nav-height)+env(safe-area-inset-bottom)+0.75rem)] right-4 z-100 size-12 lg:bottom-6"}
        style={wrapperStyle}
      >
        {isQuickActionOpen && (
          <div className="absolute bottom-full right-0 mb-2 hidden flex-col items-end gap-2 lg:flex">
            {renderActionButtons()}
          </div>
        )}
        {renderFabButton()}
      </div>
    </>
  );
}
