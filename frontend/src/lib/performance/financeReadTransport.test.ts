import { describe, expect, it, vi } from "vitest";
import { createFinanceReadTransport } from "./financeReadTransport";

const root = "https://finance-fixture.invalid";
const url = root + "/rest/v1/transactions?user_id=eq.fixture&limit=500";
const init = { headers: { Authorization: "Bearer fixture", Prefer: "count=exact" } };
const response = (n = 1) => Response.json([{ id: n }], { headers: { "content-range": "0-0/1" } });
const deferred = () => {
  let resolve!: (value: Response) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Response>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

describe("shared finance read transport", () => {
  it("collapses 20 identical concurrent reads to 1 HTTP call with independently readable bodies and count headers", async () => {
    const network = vi.fn(async () => response());
    const read = createFinanceReadTransport(root, network);
    const all = await Promise.all(Array.from({ length: 20 }, () => read(url, init)));
    expect(network).toHaveBeenCalledTimes(1);
    expect(new Set(all).size).toBe(20);
    expect(all.every(r => r.headers.get("content-range") === "0-0/1")).toBe(true);
    expect(await Promise.all(all.map(r => r.json()))).toEqual(Array.from({length:20}, () => [{ id: 1 }]));
    await read(url, init);
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("does not share different auth, range, count, schema or query scopes", async () => {
    const network = vi.fn(async () => response());
    const read = createFinanceReadTransport(root, network);
    await Promise.all([
      read(url, init),
      read(url, { headers: { ...init.headers, Authorization: "Bearer other" } }),
      read(url, { headers: { ...init.headers, Range: "500-999" } }),
      read(url, { headers: { ...init.headers, Prefer: "count=planned" } }),
      read(url, { headers: { ...init.headers, "Accept-Profile": "other" } }),
      read(url + "&offset=500", init),
    ]);
    expect(network).toHaveBeenCalledTimes(6);
  });
  it("does not share RPCs, writes, auth endpoints, or independent cancellation", async () => {
    const network = vi.fn(async () => response());
    const read = createFinanceReadTransport(root, network);
    const rpc = root + "/rest/v1/rpc/example";
    const auth = root + "/auth/v1/user";
    await Promise.all([
      read(rpc, { ...init, method:"POST" }), read(rpc, { ...init, method:"POST" }),
      read(url, { ...init, method:"PATCH" }), read(url, { ...init, method:"PATCH" }),
      read(auth, init), read(auth, init),
    ]);
    await Promise.all([read(url,{...init,signal:new AbortController().signal}),read(url,{...init,signal:new AbortController().signal})]);
    expect(network).toHaveBeenCalledTimes(8);
  });
  it("starts a fresh read on scope or realtime revision change without deleting a newer flight when an old one completes", async () => {
    let revision = 0;
    const old = deferred(); const fresh = deferred();
    const network = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const read = createFinanceReadTransport(root, network, () => revision);
    const first = read(url, init);
    revision++;
    const second = read(url, init);
    old.resolve(response(1));
    expect(await (await first).json()).toEqual([{ id: 1 }]);
    const third = read(url, init);
    fresh.resolve(response(2));
    expect(await (await second).json()).toEqual([{ id: 2 }]);
    expect(await (await third).json()).toEqual([{ id: 2 }]);
    expect(network).toHaveBeenCalledTimes(2);
  });
  it("fences both sides of a mutation and never shares reads while a write is in progress", async () => {
    const old = deferred(); const write = deferred(); const later = deferred();
    const network = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(write.promise)
      .mockResolvedValueOnce(response(2)).mockResolvedValueOnce(response(2)).mockReturnValueOnce(later.promise);
    const read = createFinanceReadTransport(root, network);
    const first = read(url, init);
    const mutation = read(url, { ...init, method:"PATCH" });
    await Promise.resolve();
    const during = await Promise.all([read(url, init),read(url, init)]);
    expect(during).toHaveLength(2);
    write.resolve(response(3));
    await mutation;
    const after = read(url, init);
    old.resolve(response(1)); await first;
    const joined = read(url, init);
    later.resolve(response(3));
    expect(await (await after).json()).toEqual([{ id: 3 }]);
    expect(await (await joined).json()).toEqual([{ id: 3 }]);
    expect(network).toHaveBeenCalledTimes(5);
  });
  it("releases failed reads and never caches an HTTP error or network rejection", async () => {
    const network = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response("retry",{status:503})).mockResolvedValueOnce(response());
    const read = createFinanceReadTransport(root, network);
    const a = read(url, init); const b = read(url, init);
    await expect(Promise.all([a,b])).rejects.toThrow("offline");
    expect((await read(url,init)).status).toBe(503);
    expect((await read(url,init)).ok).toBe(true);
    expect(network).toHaveBeenCalledTimes(3);
  });
});
