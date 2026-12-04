import { afterEach, describe, expect, it, vi } from "vitest";
import { createEventBatch, createLatestRefreshQueue, REALTIME_BATCH_MS } from "./refreshCoalescing";

afterEach(() => vi.useRealTimers());

describe("Performance V2 refresh coalescing", () => {
  it("combines repeated and multi-table events within a bounded window", () => {
    vi.useFakeTimers();
    const flush = vi.fn();
    const batch = createEventBatch<string>(flush);
    batch.add("savings");
    vi.advanceTimersByTime(50);
    batch.add("savings");
    batch.add("wallets");
    expect(flush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REALTIME_BATCH_MS - 50);
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenCalledWith(new Set(["savings", "wallets"]));
    batch.add("transactions");
    vi.advanceTimersByTime(REALTIME_BATCH_MS);
    expect(flush).toHaveBeenCalledTimes(2);
  });
  it("drops queued events and rejects old-channel events after disposal", () => {
    vi.useFakeTimers();
    const flush = vi.fn();
    const batch = createEventBatch<string>(flush);
    batch.add("savings");
    batch.dispose();
    batch.add("wallets");
    vi.runAllTimers();
    expect(flush).not.toHaveBeenCalled();
  });
  it("runs one current and one latest trailing read instead of overlapping reads", async () => {
    const queue = createLatestRefreshQueue();
    let release!: () => void;
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const first = vi.fn(() => slow);
    const obsolete = vi.fn(async () => {});
    const latest = vi.fn(async () => {});
    const p = queue.request(first);
    await Promise.resolve();
    expect(first).toHaveBeenCalledTimes(1);
    const q = queue.request(obsolete);
    const r = queue.request(latest);
    expect(q).toBe(p);
    expect(r).toBe(p);
    expect(latest).not.toHaveBeenCalled();
    release();
    await Promise.all([p, q, r]);
    expect(obsolete).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
  });
  it("coalesces requests before work starts and remains usable after a rejection", async () => {
    const queue = createLatestRefreshQueue();
    const replaced = vi.fn(async () => {});
    const failing = vi.fn(async () => { throw new Error("network"); });
    const p = queue.request(replaced);
    queue.request(failing);
    await expect(p).rejects.toThrow("network");
    expect(replaced).not.toHaveBeenCalled();
    expect(failing).toHaveBeenCalledTimes(1);
    const retry = vi.fn(async () => {});
    await queue.request(retry);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
