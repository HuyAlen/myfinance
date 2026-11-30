"use client";

import { useEffect, useState, type RefObject } from "react";
import { shouldAnimateLandscape } from "./landscapeMotion";

export function useLandscapeMotion(enabled: boolean, stageRef: RefObject<HTMLDivElement | null>) {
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
  }, [stageRef]);

  return shouldAnimateLandscape(enabled, environment.intersecting, environment.visible, environment.reduced);
}
