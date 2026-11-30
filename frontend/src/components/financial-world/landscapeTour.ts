import { FINANCIAL_WORLD_ZONES, type FinancialWorldZoneId } from "./financialWorldZones";

export const LANDSCAPE_TOUR_ZONES: readonly FinancialWorldZoneId[] = FINANCIAL_WORLD_ZONES.map(zone => zone.id);
export const LANDSCAPE_TOUR_DWELL_MS = 4500;

export function nextLandscapeTourStep(step: number): number | null {
  return Number.isInteger(step) && step >= 0 && step + 1 < LANDSCAPE_TOUR_ZONES.length ? step + 1 : null;
}

export function canRunLandscapeTour({ active3D, running, ready }: { active3D: boolean; running: boolean; ready: boolean }) {
  return active3D && running && ready;
}
