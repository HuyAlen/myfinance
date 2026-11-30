/** Presentation-only budgets. No device fingerprint or finance-data input.
 * Timing measures frame delivery / CPU submission, not actual GPU completion. */
export const COMPACT_IDLE_MS = 8000;
export const COMPACT_SLOW_FRAMES = 12;
export type LandscapeRenderTier = "desktop" | "compact" | "economy";
export type LandscapeQualityMode = "auto" | "high" | "balanced" | "economy";
export const LANDSCAPE_QUALITY_MODES:readonly LandscapeQualityMode[]=["auto","high","balanced","economy"];
export const LANDSCAPE_QUALITY_LABELS:Record<LandscapeQualityMode,string>={auto:"Tự động",high:"Chất lượng cao",balanced:"Cân bằng",economy:"Tiết kiệm"};

/** Requested quality is not a promise to exceed a safe device budget.
 * A sustained-pressure downgrade remains latched for this renderer session. */
export function resolveLandscapeQuality(mode:LandscapeQualityMode,compact:boolean,pressureLimited:boolean):LandscapeRenderTier {
  if(pressureLimited||mode==="economy")return "economy";
  if(compact||mode==="balanced")return "compact";
  return "desktop";
}
export function canAnimateLandscapeTier(tier:LandscapeRenderTier){return tier!=="economy";}

export function landscapeRenderBudget(tier: LandscapeRenderTier) {
  switch (tier) {
    case "desktop": return { pixelRatio:1.5, intervalMs:33, shadows:true };
    case "compact": return { pixelRatio:1, intervalMs:50, shadows:true };
    case "economy": return { pixelRatio:.75, intervalMs:80, shadows:false };
  }
}

export function isCompactLandscape(coarse:boolean, width:number, memoryGiB?:number) {
  return coarse || !Number.isFinite(width) || width<880 ||
    (typeof memoryGiB==="number" && Number.isFinite(memoryGiB) && memoryGiB>0 && memoryGiB<=2);
}

/** Downgrade at most once per renderer session, after sustained pressure.
 * Startup, idle, hidden and intentionally paused frames are excluded by caller.
 * Avoid oscillation and shader churn; explicit renderer restart restores baseline. */
export function sampleLandscapePressure(tier:LandscapeRenderTier, streak:number, elapsedMs:number, submitMs:number) {
  if(tier!=="compact")return {tier,streak:0};
  if(!Number.isFinite(elapsedMs)||!Number.isFinite(submitMs)||elapsedMs<0||submitMs<0)return {tier,streak:0};
  const next=elapsedMs>=110||submitMs>=32?Math.max(0,streak)+1:0;
  return next>=COMPACT_SLOW_FRAMES?{tier:"economy" as const,streak:0}:{tier,streak:next};
}

export function shouldRenderLandscapeFrame(input:{
  disposed:boolean; failed:boolean; visible:boolean; running:boolean;
  compact:boolean; now:number; activeUntil:number; transitioning:boolean; dirty:boolean;
}) {
  return !input.disposed && !input.failed && input.visible &&
    (input.dirty || (input.running && (!input.compact || input.transitioning || input.now<input.activeUntil)));
}
