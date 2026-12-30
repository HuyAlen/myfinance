"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";

const LONG_PRESS_MS = 400;
const MOUSE_THRESHOLD = 6;
const TOUCH_SLOP = 8;
const EDGE = 72;

export type DropTarget = { date: string; slot: string; slotName: string; beforeId: string };

/** The meal under the pointer, and the card to insert in front of. */
function targetAt(x: number, y: number, draggedId: string): DropTarget | null {
  const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop-slot]");
  if (!zone) return null;
  const cards = [...zone.querySelectorAll<HTMLElement>("[data-meal-entry]")].filter(card => card.dataset.mealEntry !== draggedId);
  const before = cards.find(card => { const box = card.getBoundingClientRect(); return y < box.top + box.height / 2; });
  return { date: zone.dataset.dropDate!, slot: zone.dataset.dropSlot!, slotName: zone.dataset.dropName ?? "", beforeId: before?.dataset.mealEntry ?? "" };
}

/** A mouse drags at once; touch and pen need a long press, so a swipe still scrolls. */
export function useMealDrag(onDrop: (id: string, target: DropTarget) => void) {
  const [dragging, setDragging] = useState<{ id: string; over: string } | null>(null);
  const session = useRef<(() => void) | null>(null);
  const active = useRef(false);
  const suppressClick = useRef(false);
  const dropRef = useRef(onDrop);
  useEffect(() => { dropRef.current = onDrop; });
  useEffect(() => {
    // Registered before any gesture, or iOS keeps scrolling during a drag.
    const hold = (event: TouchEvent) => { if (active.current && event.cancelable) event.preventDefault(); };
    const reset = () => { suppressClick.current = false; };
    document.addEventListener("touchmove", hold, { passive: false });
    document.addEventListener("pointerdown", reset, true);
    return () => { document.removeEventListener("touchmove", hold); document.removeEventListener("pointerdown", reset, true); session.current?.(); };
  }, []);

  const onPointerDown = useCallback((id: string, event: ReactPointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    session.current?.();
    const pointerId = event.pointerId;
    const touch = event.pointerType !== "mouse";
    const start = { x: event.clientX, y: event.clientY };
    const scroller = event.currentTarget.closest("main");
    let point = start;
    let target: DropTarget | null = null;
    let frame = 0, timer = 0;
    function update() {
      target = targetAt(point.x, point.y, id);
      setDragging({ id, over: target ? `${target.date}|${target.slot}|${target.slotName}` : "" });
    }
    function scroll() {
      const step = point.y < EDGE + 60 ? -8 : point.y > window.innerHeight - EDGE - 60 ? 8 : 0;
      if (step && scroller) { scroller.scrollTop += step; update(); }
      frame = requestAnimationFrame(scroll);
    }
    function begin() { active.current = true; suppressClick.current = true; update(); frame = requestAnimationFrame(scroll); }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      point = { x: e.clientX, y: e.clientY };
      if (active.current) { update(); return; }
      const distance = Math.hypot(point.x - start.x, point.y - start.y);
      if (touch) { if (distance > TOUCH_SLOP) end(); }
      else if (distance > MOUSE_THRESHOLD) begin();
    }
    function up(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      const result = active.current ? target : null;
      end();
      if (result) dropRef.current(id, result);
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
      active.current = false;
      session.current = null;
      setDragging(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", end);
    window.addEventListener("contextmenu", menu);
    if (touch) timer = window.setTimeout(begin, LONG_PRESS_MS);
    session.current = end;
  }, []);

  // A drag or long press must not also open the dish it started on.
  const onClickCapture = useCallback((event: MouseEvent) => {
    if (!suppressClick.current || !event.detail) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  return { dragging, onPointerDown, onClickCapture };
}
