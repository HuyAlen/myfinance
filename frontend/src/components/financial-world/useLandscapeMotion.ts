"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { getLandscapeTilt, shouldAnimateLandscape } from "./landscapeMotion";

export function useLandscapeMotion(enabled: boolean) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [environment, setEnvironment] = useState({ intersecting: false, visible: false, reduced: true });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof IntersectionObserver === "undefined" || typeof window.matchMedia !== "function") return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let intersecting = false;
    const sync = () => {
      setEnvironment({
        intersecting,
        visible: document.visibilityState === "visible",
        reduced: preference.matches,
      });
      if (!intersecting || document.visibilityState !== "visible" || preference.matches) {
        stage.style.removeProperty("--landscape-tilt-x");
        stage.style.removeProperty("--landscape-tilt-y");
      }
    };
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      intersecting = Boolean(entry?.isIntersecting && entry.intersectionRatio >= .2);
      sync();
    }, { threshold: [.2] });
    observer.observe(stage);
    document.addEventListener("visibilitychange", sync);
    preference.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      preference.removeEventListener("change", sync);
      stage.style.removeProperty("--landscape-tilt-x");
      stage.style.removeProperty("--landscape-tilt-y");
    };
  }, []);

  const running = shouldAnimateLandscape(enabled, environment.intersecting, environment.visible, environment.reduced);
  const resetTilt = () => {
    stageRef.current?.style.removeProperty("--landscape-tilt-x");
    stageRef.current?.style.removeProperty("--landscape-tilt-y");
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!running || event.pointerType !== "mouse" || !window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    // The outer stage does not move, so the measured bounds stay stable.
    // Native CSS transform of the inner plane; no animation-frame loop or React render.
    const tilt = getLandscapeTilt(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
    event.currentTarget.style.setProperty("--landscape-tilt-x", tilt.x.toFixed(2) + "deg");
    event.currentTarget.style.setProperty("--landscape-tilt-y", tilt.y.toFixed(2) + "deg");
  };
  return { stageRef, running, resetTilt, onPointerMove };
}
