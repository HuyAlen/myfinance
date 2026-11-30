"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { LandscapeVisual } from "./financialLandscapeVisual";
import type { LandscapeWeather } from "./financialLandscapeWeather";
import type { FinancialWorldZoneId } from "./financialWorldZones";
import type { Landscape3DEngine } from "./landscape3DEngine";
import type { CameraCommandAction } from "./landscape3DCamera";
import styles from "./FinancialLandscape.module.css";
import { DAYLIGHT_NOON, getLandscapeDaylightPalette } from "./landscapeDaylight";
import LandscapeNightSky from "./LandscapeNightSky";
import type { LandscapeQualityMode } from "./landscapeMobilePolicy";

export type WebGLStatus = "loading" | "ready" | "failed";
export type CameraCommand = { action: CameraCommandAction; sequence: number; zone?: FinancialWorldZoneId };

export default function FinancialLandscapeWebGL({ visual, weather, selected, running, ready, command, touchEnabled=false, citizensEnabled=true, transportEnabled=true, wildlifeEnabled=true, daylightMinute=DAYLIGHT_NOON, qualityMode="auto", onStatus, onSelect, onInteract }: {
  visual: LandscapeVisual;
  weather: LandscapeWeather;
  selected: FinancialWorldZoneId;
  running: boolean;
  ready: boolean;
  command: CameraCommand;
  touchEnabled?: boolean;
  citizensEnabled?: boolean;
  transportEnabled?: boolean;
  wildlifeEnabled?: boolean;
  daylightMinute?: number;
  qualityMode?: LandscapeQualityMode;
  onStatus: (status: WebGLStatus) => void;
  onSelect: (zone: FinancialWorldZoneId) => void;
  onInteract: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Landscape3DEngine | null>(null);
  const latest = useRef({ visual, weather, selected, running, touchEnabled, citizensEnabled, transportEnabled, wildlifeEnabled, daylightMinute, qualityMode, onSelect, onInteract });
  useLayoutEffect(() => {
    latest.current = { visual, weather, selected, running, touchEnabled, citizensEnabled, transportEnabled, wildlifeEnabled, daylightMinute, qualityMode, onSelect, onInteract };
    engineRef.current?.setTouchEnabled(touchEnabled);
    engineRef.current?.setCitizensEnabled(citizensEnabled);
    engineRef.current?.setTransportEnabled(transportEnabled);
    engineRef.current?.setWildlifeEnabled(wildlifeEnabled);
    engineRef.current?.update(visual, selected, weather);
    engineRef.current?.setDaylight(daylightMinute);
    engineRef.current?.setQuality(qualityMode);
  }, [visual, weather, selected, running, touchEnabled, citizensEnabled, transportEnabled, wildlifeEnabled, daylightMinute, qualityMode, onSelect, onInteract]);
  useEffect(() => {
    engineRef.current?.setRunning(running);
  }, [running]);
  useEffect(() => {
    engineRef.current?.command(command.action, command.zone);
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
      instance = createLandscape3D(host, (zone) => latest.current.onSelect(zone), fail, () => latest.current.onInteract());
      if (failure) { instance.dispose(); return; }
      engineRef.current = instance;
      instance.update(latest.current.visual, latest.current.selected, latest.current.weather);
      instance.setDaylight(latest.current.daylightMinute);
      instance.setTouchEnabled(latest.current.touchEnabled);
      instance.setCitizensEnabled(latest.current.citizensEnabled);
      instance.setTransportEnabled(latest.current.transportEnabled);
      instance.setWildlifeEnabled(latest.current.wildlifeEnabled);
      instance.setQuality(latest.current.qualityMode);
      instance.setRunning(latest.current.running);
      if (!failure) onStatus("ready");
    }).catch(fail);
    return () => {
      cancelled = true;
      instance?.dispose();
      engineRef.current = null;
    };
  }, [onStatus]);

  const palette=getLandscapeDaylightPalette(weather,daylightMinute);
  const backgroundImage=palette.day===1?undefined:
    `radial-gradient(circle at 72% 15%,rgba(255,239,190,${palette.sunOpacity}) 0%,transparent 14%),linear-gradient(160deg,${palette.sky[0]},${palette.sky[1]} 54%,${palette.sky[2]})`;
  return <div ref={hostRef} data-landscape-webgl-host="true" data-webgl-ready={ready ? "true" : "false"} data-landscape-touch={touchEnabled&&ready?"true":"false"} data-landscape-citizens={citizensEnabled&&ready?"visible":"hidden"} data-landscape-transport={transportEnabled&&ready?"visible":"hidden"} data-landscape-wildlife={wildlifeEnabled&&ready?"visible":"hidden"} data-landscape-daylight={palette.phase} data-landscape-quality-mode={qualityMode} style={{backgroundImage}} className={styles.webglHost} aria-hidden="true">
    {palette.night>0&&<svg viewBox="0 0 1000 520" className={styles.nightSky} aria-hidden="true" focusable="false"><LandscapeNightSky moonOpacity={palette.moonOpacity} starOpacity={palette.starOpacity}/></svg>}
  </div>;
}
