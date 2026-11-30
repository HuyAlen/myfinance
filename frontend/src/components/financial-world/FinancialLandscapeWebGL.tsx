"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { LandscapeVisual } from "./financialLandscapeVisual";
import type { FinancialWorldZoneId } from "./financialWorldZones";
import type { Landscape3DEngine } from "./landscape3DEngine";
import type { CameraAction } from "./landscape3DCamera";
import styles from "./FinancialLandscape.module.css";

export type WebGLStatus = "loading" | "ready" | "failed";
export type CameraCommand = { action: CameraAction; sequence: number };

export default function FinancialLandscapeWebGL({ visual, selected, running, ready, command, onStatus, onSelect }: {
  visual: LandscapeVisual;
  selected: FinancialWorldZoneId;
  running: boolean;
  ready: boolean;
  command: CameraCommand;
  onStatus: (status: WebGLStatus) => void;
  onSelect: (zone: FinancialWorldZoneId) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Landscape3DEngine | null>(null);
  const latest = useRef({ visual, selected, running, onSelect });
  useLayoutEffect(() => {
    latest.current = { visual, selected, running, onSelect };
    engineRef.current?.update(visual, selected);
  }, [visual, selected, running, onSelect]);
  useEffect(() => {
    engineRef.current?.setRunning(running);
  }, [running]);
  useEffect(() => {
    engineRef.current?.command(command.action);
  }, [command]);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let instance: Landscape3DEngine | null = null;
    let failure = false;
    const fail = () => {
      if (cancelled || failure) return;
      failure = true;
      onStatus("failed");
    };
    // No renderer, assets, or GPU allocation on the server or other routes.
    void import("./landscape3DEngine").then(({ createLandscape3D }) => {
      if (cancelled) return;
      if (typeof ResizeObserver === "undefined") { fail(); return; }
      instance = createLandscape3D(host, (zone) => latest.current.onSelect(zone), fail);
      if (failure) { instance.dispose(); return; }
      engineRef.current = instance;
      instance.update(latest.current.visual, latest.current.selected);
      instance.setRunning(latest.current.running);
      if (!failure) onStatus("ready");
    }).catch(fail);
    return () => {
      cancelled = true;
      instance?.dispose();
      engineRef.current = null;
    };
  }, [onStatus]);

  return <div ref={hostRef} data-landscape-webgl-host="true" data-webgl-ready={ready ? "true" : "false"} className={styles.webglHost} aria-hidden="true" />;
}
