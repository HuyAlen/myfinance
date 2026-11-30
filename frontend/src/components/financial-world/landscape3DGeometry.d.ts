import type { WildlifeSnapshot } from "./landscape3DWildlife";
import type { TransportSnapshot } from "./landscape3DTransport";
import type { CitizenSnapshot } from "./landscape3DCitizens";
import type { LandscapeWeather } from "./financialLandscapeWeather";
import type { LandscapeVisual } from "./financialLandscapeVisual";
import type { FinancialWorldZoneId } from "./financialWorldZones";
export const REGION_POINTS: Readonly<Record<FinancialWorldZoneId, readonly [number, number, number]>>;
export function makeLandscapeDiorama(options?: { compact?: boolean }): {
  update(visual: LandscapeVisual, selected: FinancialWorldZoneId, weather?: LandscapeWeather): void;
  animate(seconds: number, ambient: boolean): void;
  setCitizenTier(tier:"desktop"|"compact"|"economy"):void;
  setCitizensEnabled(enabled:boolean):boolean;
  setTransportTier(tier:"desktop"|"compact"|"economy"):void;
  setTransportEnabled(enabled:boolean):boolean;
  setWildlifeTier(tier:"desktop"|"compact"|"economy"):void;
  setWildlifeEnabled(enabled:boolean):boolean;
  snapshot(): { wildlife: WildlifeSnapshot; transport: TransportSnapshot; citizens: CitizenSnapshot; weather: LandscapeWeather; rainCount: number; rainVisible: boolean; rainY: number | null; keyIntensity: number; cloudOpacity: number; environmentIntensity: number; mountainTriangles: number; detailInstances: number; meshCount: number; treeSlots: number; investmentSlots: number; coloredTrees: number; coloredPlots: number; liquidVisible: boolean; goalVisible: boolean; warningVisible: boolean; visibleRegions: string[]; flow: LandscapeVisual["flow"] };
  dispose(): void;
};
