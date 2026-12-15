import { describe, expect, it, vi } from "vitest";
import { compileSearchMatcher, matchesSearchQuery } from "./transactionSearch";

describe("P7 lazy transaction search", () => {
  it("does not construct text or format currency for empty queries", () => {
    const text = vi.fn(() => "unnecessary work");
    const match = compileSearchMatcher("  ");
    for (let i=0;i<10000;i++) expect(match(text)).toBe(true);
    expect(text).not.toHaveBeenCalled();
  });
  it("retains accent-insensitive, numeric, multi-word and empty-query behavior", () => {
    const text = "Rút tiền mặt · 1.000.000 đ · tài khoản lương";
    for (const query of ["rut tien","RÚT TIỀN","1.000.000","tai khoan luong","missing",""]) {
      expect(compileSearchMatcher(query)(()=>text)).toBe(matchesSearchQuery(text,query));
    }
  });
});
