import { NextResponse } from "next/server";
import { createBeaconBudget, isSameOriginJsonBeacon, readBoundedBeacon, sanitizeBeacon } from "@/src/lib/performance/telemetryPolicy.server";

export const runtime = "nodejs";
const take = createBeaconBudget();

/** Best-effort, anonymous telemetry: no DB, raw input logs, or response body.
 * A distributed edge limit is an independent operator gate for wider rollout.
 */
export async function POST(request: Request) {
  try {
    if (isSameOriginJsonBeacon(request) && take()) {
      const entry = sanitizeBeacon(await readBoundedBeacon(request));
      if (entry) console.log("[perf]", JSON.stringify({ ...entry, timestamp: Date.now() }));
    }
  } catch {
    // Malformed or interrupted telemetry must never affect the application.
  }
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
