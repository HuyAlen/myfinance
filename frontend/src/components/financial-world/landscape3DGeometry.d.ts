import type { LandscapeVisual } from "./financialLandscapeVisual";
import type { FinancialWorldZoneId } from "./financialWorldZones";
export const REGION_POINTS: Readonly<Record<FinancialWorldZoneId, readonly [number, number, number]>>;
export function makeLandscapeDiorama(): {
  update(visual: LandscapeVisual, selected: FinancialWorldZoneId): void;
  animate(seconds: number, ambient: boolean): void;
  snapshot(): { treeSlots: number; investmentSlots: number; coloredTrees: number; coloredPlots: number; liquidVisible: boolean; goalVisible: boolean; warningVisible: boolean; visibleRegions: string[]; flow: LandscapeVisual["flow"] };
  dispose(): void;
};
