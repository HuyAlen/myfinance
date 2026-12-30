"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";

const LONG_PRESS_MS = 350;
const MOUSE_THRESHOLD = 5;
const TOUCH_SLOP = 8;
const EDGE = 44;

/** Insertion slot (0..n) for a content x position, given each tab's box. */
export function dropSlot(tabs: readonly { left: number; width: number }[], x: number) {
  const slot = tabs.findIndex(tab => x < tab.left + tab.width / 2);
  return slot < 0 ? tabs.length : slot;
}

export type TabDrag = { id: string; offset: number; indicator: number; slot: number };

/**
 * Pointer-based tab reordering. A mouse drags immediately; touch and pen need a
 * long press so an ordinary swipe still scrolls the tab bar. Only elements with
 * `data-sheet-tab` take part, so the fixed tabs before them can never move.
 */
export function useSheetTabDrag({ disabled, order, onDrop }: {
  disabled: boolean; order: string; onDrop: (id: string, slot: number) => void;
}) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<TabDrag | null>(null);
  const session = useRef<(() => void) | null>(null);
  const dragging = useRef(false);
  const suppressClick = useRef(false);
  const positions = useRef(new Map<string, number>());
  const dropRef = useRef(onDrop);
  useEffect(() => { dropRef.current = onDrop; });
  useEffect(() => () => session.current?.(), []);

  // Must be registered before the gesture starts, or iOS keeps scrolling.
  useEffect(() => {
    if (!container) return;
    const hold = (event: TouchEvent) => { if (dragging.current && event.cancelable) event.preventDefault(); };
    // A drag released off its tab fires no click, so any new press starts clean;
    // otherwise the next click on a fixed tab would be swallowed.
    const reset = () => { suppressClick.current = false; };
    container.addEventListener("touchmove", hold, { passive: false });
    container.addEventListener("pointerdown", reset, true);
    return () => { container.removeEventListener("touchmove", hold); container.removeEventListener("pointerdown", reset, true); };
  }, [container]);

  // Slide tabs from their old place to the new one after an order change.
  useLayoutEffect(() => {
    if (!container) return;
    const next = new Map<string, number>();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const tab of container.querySelectorAll<HTMLElement>("[data-sheet-tab]")) {
      const id = tab.dataset.sheetTab!;
      const before = positions.current.get(id);
      next.set(id, tab.offsetLeft);
      if (!still && before !== undefined && before !== tab.offsetLeft) {
        tab.animate([{ transform: `translateX(${before - tab.offsetLeft}px)` }, { transform: "none" }], { duration: 180, easing: "ease-out" });
      }
    }
    positions.current = next;
  }, [container, order]);

  const onPointerDown = useCallback((id: string, event: ReactPointerEvent<HTMLElement>) => {
    suppressClick.current = false;
    if (disabled || !container || !event.isPrimary || event.button !== 0) return;
    session.current?.();
    const pointerId = event.pointerId;
    const touch = event.pointerType !== "mouse";
    const tab = event.currentTarget;
    const start = { x: event.clientX, y: event.clientY };
    const contentX = (clientX: number) => clientX - container.getBoundingClientRect().left + container.scrollLeft;
    const grabbed = contentX(start.x);
    let pointerX = start.x;
    let current: TabDrag | null = null;
    let frame = 0;
    let timer = 0;

    const tabs = () => [...container.querySelectorAll<HTMLElement>("[data-sheet-tab]")]
      .map(element => ({ left: element.offsetLeft, width: element.offsetWidth }));
    function update() {
      const boxes = tabs();
      if (!boxes.length) return;
      const first = boxes[0];
      const last = boxes[boxes.length - 1];
      // The dragged tab stays between the fixed tabs and the end of the bar.
      const offset = Math.min(last.left + last.width - tab.offsetLeft - tab.offsetWidth, Math.max(first.left - tab.offsetLeft, contentX(pointerX) - grabbed));
      const slot = dropSlot(boxes, contentX(pointerX));
      const indicator = slot < boxes.length ? boxes[slot].left - 2 : last.left + last.width + 1;
      current = { id, offset, slot, indicator };
      setDrag(current);
    }
    function autoScroll() {
      const box = container!.getBoundingClientRect();
      const step = pointerX < box.left + EDGE ? -8 : pointerX > box.right - EDGE ? 8 : 0;
      if (step) {
        const before = container!.scrollLeft;
        container!.scrollLeft += step;
        if (container!.scrollLeft !== before) update();
      }
      frame = requestAnimationFrame(autoScroll);
    }
    function begin() {
      dragging.current = true;
      suppressClick.current = true;
      document.body.style.cursor = "grabbing";
      update();
      frame = requestAnimationFrame(autoScroll);
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      pointerX = e.clientX;
      if (dragging.current) { update(); return; }
      const distance = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (touch) { if (distance > TOUCH_SLOP) end(); }
      else if (distance > MOUSE_THRESHOLD) begin();
    }
    function up(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      const result = dragging.current ? current : null;
      end();
      if (result) dropRef.current(result.id, result.slot);
    }
    function cancel(e: PointerEvent) { if (e.pointerId === pointerId) end(); }
    function key(e: KeyboardEvent) { if (e.key === "Escape") end(); }
    function menu(e: Event) { if (touch) e.preventDefault(); }
    function end() {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", end);
      window.removeEventListener("contextmenu", menu);
      document.body.style.cursor = "";
      dragging.current = false;
      session.current = null;
      setDrag(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", end);
    window.addEventListener("contextmenu", menu);
    if (touch) timer = window.setTimeout(begin, LONG_PRESS_MS);
    session.current = end;
  }, [container, disabled]);

  // A drag or long press must not also open the tab it started on.
  const onClickCapture = useCallback((event: MouseEvent) => {
    if (!suppressClick.current || !event.detail) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return { setContainer, drag, onPointerDown, onClickCapture };
}
