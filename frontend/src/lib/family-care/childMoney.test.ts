import { describe, expect, it } from "vitest";
import { expenseSplit } from "./childMoney";

describe("expenseSplit", () => {
  it("draws a bar when the parts make up a positive total", () => {
    expect(expenseSplit(100, [40, 0, 60])).toEqual({ empty: false, barred: true });
  });
  it("is empty only when nothing at all was recorded", () => {
    expect(expenseSplit(0, [0, 0])).toEqual({ empty: true, barred: false });
    // A refund that cancels a purchase still has figures to show.
    expect(expenseSplit(0, [50, -50])).toEqual({ empty: false, barred: false });
  });
  it("shows figures without a bar for negative or partial splits", () => {
    expect(expenseSplit(-20, [-20, 0]).barred).toBe(false);
    expect(expenseSplit(30, [50, -20]).barred).toBe(false);
    // One child selected: the parts shown are not the whole.
    expect(expenseSplit(100, [40, 20]).barred).toBe(false);
  });
});
