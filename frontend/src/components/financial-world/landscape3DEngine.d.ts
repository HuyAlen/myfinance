import type { LandscapeVisual } from "./financialLandscapeVisual";
import type { FinancialWorldZoneId } from "./financialWorldZones";
import type { CameraAction } from "./landscape3DCamera";
export type Landscape3DEngine = {
  update(visual: LandscapeVisual, selected: FinancialWorldZoneId): void;
  setRunning(running: boolean): void;
  command(action: CameraAction): void;
  dispose(): void;
};
export function createLandscape3D(host: HTMLDivElement, onSelect: (zone: FinancialWorldZoneId) => void, onFailure: () => void): Landscape3DEngine;
