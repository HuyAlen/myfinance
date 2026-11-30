import type { LandscapeQualityMode } from "./landscapeMobilePolicy";
import type { LandscapeWeather } from "./financialLandscapeWeather";
import type { LandscapeVisual } from "./financialLandscapeVisual";
import type { FinancialWorldZoneId } from "./financialWorldZones";
import type { CameraCommandAction } from "./landscape3DCamera";
export type Landscape3DEngine = {
  update(visual: LandscapeVisual, selected: FinancialWorldZoneId, weather?: LandscapeWeather): void;
  setRunning(running: boolean): void;
  setQuality(mode:LandscapeQualityMode):void;
  setTouchEnabled(enabled: boolean): void;
  setCitizensEnabled(enabled: boolean): void;
  setTransportEnabled(enabled: boolean): void;
  setWildlifeEnabled(enabled: boolean): void;
  setDaylight(minute:number):void;
  command(action: CameraCommandAction, zone?: FinancialWorldZoneId): void;
  dispose(): void;
};
export function createLandscape3D(host: HTMLDivElement, onSelect: (zone: FinancialWorldZoneId) => void, onFailure: () => void, onInteract?: () => void): Landscape3DEngine;
