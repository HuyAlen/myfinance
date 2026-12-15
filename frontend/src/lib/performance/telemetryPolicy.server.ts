// P6: treat all beacon fields as untrusted. No arbitrary strings, IDs, context,
// authentication data, or client timestamps reach server logs.
export const MAX_BEACON_BYTES = 4096;
export const MAX_BEACONS_PER_WINDOW = 240;
const WINDOW_MS = 60_000;
const BODY_TIMEOUT_MS = 3000;
const MAX_VALUE = 600_000;
const NAMES = new Set([
  "web_vital_ttfb", "web_vital_fcp", "web_vital_lcp", "web_vital_inp", "web_vital_cls",
  "auth_ready", "dashboard_snapshot", "dashboard_critical_ready", "route_transition",
  "ai_first_open", "realtime_ready", "app_shell_visible",
]);
const PATHS = new Set([
  "/", "/login", "/signup", "/forgot-password", "/transactions", "/wallets",
  "/savings", "/investments", "/debts", "/goals", "/budgets", "/reports",
  "/recurring", "/ai-insights", "/settings", "/categories", "/activity", "/help",
]);
const RATINGS = new Set(["good", "needs-improvement", "poor"]);

export function sanitizeBeacon(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  if (typeof b.name !== "string" || !NAMES.has(b.name) ||
      typeof b.value !== "number" || !Number.isFinite(b.value) ||
      b.value < 0 || b.value > MAX_VALUE) return null;
  return {
    name: b.name,
    value: Math.round(b.value * 100) / 100,
    rating: typeof b.rating === "string" && RATINGS.has(b.rating) ? b.rating : undefined,
    pathname: typeof b.pathname === "string" && PATHS.has(b.pathname) ? b.pathname : "unknown",
    status: b.status === "error" ? "error" : "success",
    env: b.env === "development" ? "development" : "production",
  };
}

/** A bounded, per-process best-effort cap, not a distributed rate limiter. */
export function createBeaconBudget(limit = MAX_BEACONS_PER_WINDOW, now = Date.now) {
  let windowStart = now();
  let count = 0;
  return () => {
    const current = now();
    if (current < windowStart || current - windowStart >= WINDOW_MS) {
      windowStart = current;
      count = 0;
    }
    if (count >= limit) return false;
    count++;
    return true;
  };
}

export function isSameOriginJsonBeacon(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  // Exact origin only; never trust a client-supplied forwarded host.
  return origin === new URL(request.url).origin &&
    (!fetchSite || fetchSite === "same-origin") && mediaType === "application/json";
}

/** Check both declared size and actual streamed bytes; do not buffer arbitrary bodies. */
export async function readBoundedBeacon(request: Request): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d{1,10}$/.test(declared) || Number(declared) > MAX_BEACON_BYTES)) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Beacon body timeout")), BODY_TIMEOUT_MS);
    });
    while (true) {
      const part = await Promise.race([reader.read(), timeout]);
      if (part.done) { finished = true; break; }
      total += part.value.byteLength;
      if (total > MAX_BEACON_BYTES) return null;
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (!finished) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
