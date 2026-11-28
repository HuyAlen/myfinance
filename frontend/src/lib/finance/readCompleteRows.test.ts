import { describe, expect, it, vi } from "vitest";
import { COMPLETE_READ_PAGE_SIZE, MAX_COMPLETE_READ_ROWS, readCompleteRows } from "./readCompleteRows";

const rows = Array.from({ length: 1_237 }, (_, i) => ({ id: String(i).padStart(5, "0"), amount: i + 1 }));
function fixture(input = rows, serverCap = COMPLETE_READ_PAGE_SIZE) {
  const range = vi.fn(async (from: number, to: number) => ({
    data: input.slice(from, Math.min(to + 1, from + serverCap)),
    count: input.length,
    error: null,
  }));
  return { range };
}

describe("MYFINANCE-P0.1 complete PostgREST read", () => {
  it("retrieves all 1,237 rows, including the last partial page", async () => {
    const query = fixture();
    expect(await readCompleteRows(query)).toEqual({ data: rows, error: null });
    expect(query.range.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1236]]);
  });
  it("advances by actual returned rows when the server cap is lower than requested", async () => {
    const query = fixture(rows, 73);
    expect(await readCompleteRows(query)).toEqual({ data: rows, error: null });
    expect(query.range.mock.calls[1][0]).toBe(73);
  });
  it.each([0, 1, 500, 1000])("handles exact or empty boundaries: %i", async (count) => {
    const input = rows.slice(0, count);
    const query = fixture(input);
    expect(await readCompleteRows(query)).toEqual({ data: input, error: null });
    expect(query.range).toHaveBeenCalledTimes(Math.max(1, Math.ceil(count / 500)));
  });
  it("returns no partial data when page two fails", async () => {
    const range = vi.fn()
      .mockResolvedValueOnce({ data: rows.slice(0, 500), count: rows.length, error: null })
      .mockResolvedValueOnce({ data: null, count: null, error: { message: "connection reset" } });
    expect(await readCompleteRows({ range })).toEqual({ data: null, error: { message: "connection reset" } });
  });
  it.each([
    { data: [], count: rows.length, error: null },
    { data: rows.slice(500, 1000), count: rows.length + 1, error: null },
    { data: rows.slice(499, 999), count: rows.length, error: null },
    { data: rows.slice(500, 1000), count: null, error: null },
  ])("fails closed for a missing page, drift, duplicate or missing count", async (second) => {
    const range = vi.fn()
      .mockResolvedValueOnce({ data: rows.slice(0, 500), count: rows.length, error: null })
      .mockResolvedValueOnce(second);
    expect(await readCompleteRows({ range })).toMatchObject({ data: null, error: { message: expect.stringContaining("FINANCE_READ_INCOMPLETE") } });
  });
  it("rejects an unidentifiable row", async () => {
    const range = vi.fn().mockResolvedValue({ data: [{ amount: 1 }], count: 1, error: null });
    expect(await readCompleteRows({ range })).toMatchObject({ data: null, error: { message: expect.stringContaining("identity") } });
  });
  it("rejects oversized collections rather than silently truncating", async () => {
    const range = vi.fn().mockResolvedValue({ data: rows.slice(0, 500), count: MAX_COMPLETE_READ_ROWS + 1, error: null });
    expect(await readCompleteRows({ range })).toMatchObject({ data: null, error: { message: expect.stringContaining("budget") } });
  });
  it("preserves an intentional top-N display limit even with a lower server cap", async () => {
    const query = fixture(rows, 7);
    expect(await readCompleteRows(query, { limit: 12 })).toEqual({ data: rows.slice(0, 12), error: null });
    expect(query.range.mock.calls).toEqual([[0, 11], [7, 11]]);
  });
});
