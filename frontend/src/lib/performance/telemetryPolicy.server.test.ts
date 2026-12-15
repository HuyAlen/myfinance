import { describe, expect, it, vi } from "vitest";
import { createBeaconBudget, isSameOriginJsonBeacon, MAX_BEACON_BYTES, readBoundedBeacon, sanitizeBeacon } from "./telemetryPolicy.server";
import { POST } from "../../../app/api/perf/route";

const url = "https://myfinance.test/api/perf";
const valid = { name: "app_shell_visible", value: 123.456, pathname: "/wallets", rating: "good" };
function request(body: string, headers: Record<string, string> = {}) {
  return new Request(url, { method: "POST", body, headers: {
    origin: "https://myfinance.test", "content-type": "application/json",
    "sec-fetch-site": "same-origin", ...headers,
  } });
}
describe("P6 bounded, privacy-preserving performance telemetry", () => {
  it("retains only closed vocabulary fields and rounded finite values", () => {
    expect(sanitizeBeacon({ ...valid, context: { token: "private" }, sessionId: "private",
      timestamp: 1, id: "private", device: { viewportWidth: 123 }, navigationType: "private" })).toEqual({
      name: "app_shell_visible", value: 123.46, rating: "good", pathname: "/wallets", status: "success", env: "production",
    });
    expect(sanitizeBeacon({ ...valid, pathname: "/wallets/private?token=x", rating: "private" }))
      .toMatchObject({ pathname: "unknown", rating: undefined });
    for (const raw of [null, [], {}, { ...valid, name: "other" }, { ...valid, value: Infinity },
      { ...valid, value: -1 }, { ...valid, value: 1e20 }, { ...valid, value: "123" }]) {
      expect(sanitizeBeacon(raw)).toBeNull();
    }
  });
  it("requires exact same-origin JSON rather than trusting forwarded headers", () => {
    expect(isSameOriginJsonBeacon(request("{}"))).toBe(true);
    expect(isSameOriginJsonBeacon(request("{}", { origin: "https://other.test", "x-forwarded-host": "other.test" }))).toBe(false);
    expect(isSameOriginJsonBeacon(request("{}", { "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(isSameOriginJsonBeacon(request("{}", { "content-type": "text/plain" }))).toBe(false);
    expect(isSameOriginJsonBeacon(new Request(url, { method: "POST" }))).toBe(false);
  });
  it("checks actual streamed byte size as well as declared length and malformed JSON", async () => {
    expect(await readBoundedBeacon(request(JSON.stringify(valid)))).toEqual(valid);
    expect(await readBoundedBeacon(request("{}", { "content-length": String(MAX_BEACON_BYTES + 1) }))).toBeNull();
    expect(await readBoundedBeacon(request(JSON.stringify({ value: "x".repeat(MAX_BEACON_BYTES) }), { "content-length": "2" }))).toBeNull();
    expect(await readBoundedBeacon(request("{invalid"))).toBeNull();
  });
  it("caps per-process admission with a bounded counter and rolls the window", () => {
    let time = 100;
    const take = createBeaconBudget(2, () => time);
    expect([take(), take(), take()]).toEqual([true, true, false]);
    time += 60_000;
    expect([take(), take(), take()]).toEqual([true, true, false]);
  });
  it("exercises the real handler: no body, no-store, no untrusted log content", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      for (const req of [
        request(JSON.stringify({ ...valid, context: { token: "private-sentinel" }, pathname: "/private-sentinel" })),
        request(JSON.stringify(valid), { origin: "https://other.test" }),
        request(JSON.stringify({ ...valid, context: { padding: "x".repeat(MAX_BEACON_BYTES) } })),
        request("not-json"),
      ]) {
        const response = await POST(req);
        expect(response.status).toBe(204);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(await response.text()).toBe("");
      }
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBe("[perf]");
      expect(spy.mock.calls[0][1]).not.toContain("private-sentinel");
      expect(JSON.parse(spy.mock.calls[0][1] as string)).toMatchObject({ name: valid.name, pathname: "unknown", value: 123.46 });
    } finally { spy.mockRestore(); }
  });
});
