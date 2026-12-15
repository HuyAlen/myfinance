import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getBudgetAllocationUsage, summarizeBudgetAllocation } from "./budgetAllocationUsage";

function usage(spent: number, limit: number) {
  return getBudgetAllocationUsage({
    spent,
    limit,
    remaining: limit - spent,
    percent: limit > 0 ? Math.round((spent / limit) * 100) : 0,
  });
}

describe("Budget allocation usage presentation", () => {
  it("separates actual usage from the planned allocation share", () => {
    expect(usage(3_200_000, 5_000_000)).toEqual({
      status: "on-track",
      remaining: 1_800_000,
      usagePercent: 64,
      barPercent: 64,
    });
    expect(usage(0, 5_000_000)).toMatchObject({
      status: "no-spend", usagePercent: 0, barPercent: 0,
    });
  });

  it("uses canonical near, exact-limit and over-limit status", () => {
    expect(usage(849, 1000).status).toBe("on-track");
    expect(usage(850, 1000).status).toBe("near");
    expect(usage(999, 1000)).toMatchObject({ status: "near", remaining: 1 });
    expect(usage(1000, 1000)).toMatchObject({
      status: "at-limit", remaining: 0, usagePercent: 100, barPercent: 100,
    });
    expect(usage(1500, 1000)).toMatchObject({
      status: "over", remaining: -500, usagePercent: 150, barPercent: 100,
    });
  });

  it("does not invent a percentage when the effective limit is zero", () => {
    expect(usage(500, 0)).toMatchObject({
      status: "no-budget", remaining: -500, usagePercent: null, barPercent: 0,
    });
    expect(usage(0, 0)).toMatchObject({
      status: "no-spend", remaining: 0, usagePercent: null, barPercent: 0,
    });
  });

  it("summarizes the same complete allocation dataset and preserves overage", () => {
    expect(summarizeBudgetAllocation([
      { limit: 5_000_000, spent: 3_200_000 },
      { limit: 500_000, spent: 750_000 },
    ])).toEqual({
      totalLimit: 5_500_000, totalSpent: 3_950_000, remaining: 1_550_000,
    });
    expect(summarizeBudgetAllocation([{ limit: 100, spent: 150 }]).remaining).toBe(-50);
    expect(summarizeBudgetAllocation([])).toEqual({ totalLimit: 0, totalSpent: 0, remaining: 0 });
  });

  it("keeps donut values tied to limits and wires mobile and desktop to period spending", () => {
    const source = readFileSync(path.resolve(__dirname, "BudgetsPage.tsx"), "utf8");
    expect(source).toContain("value: rollup.limit");
    expect(source).toContain("spent: rollup.spent");
    expect(source).toContain("...getBudgetAllocationUsage(rollup)");
    expect(source).toContain('dataKey="value"');
    expect(source).toContain("summarizeBudgetAllocation(periodBudgetRollups)");
    const legend = source.slice(source.indexOf("{pieData.length > 0 ?"), source.indexOf("SECTION 4 · Budget Cards"));
    expect(legend.match(/totalLimit=\{allocationSummary\.totalLimit\}/g)).toHaveLength(2);
    expect(legend.match(/categoryId: item\.categoryId/g)).toHaveLength(2);
    expect(legend.match(/dateFrom: dateRange\.startDate/g)).toHaveLength(2);
    expect(legend.match(/dateTo: dateRange\.endDate/g)).toHaveLength(2);
    const item = source.slice(source.indexOf("function BudgetAllocationItem({"), source.indexOf("function MetricTile({"));
    expect(item).toContain("Đã sử dụng:");
    expect(item).toContain("Còn lại:");
    expect(item).toContain("Vượt ngân sách:");
    expect(item).toContain('width: item.barPercent + "%"');
    expect(item).toContain("prefetch={false}");
    expect(item).not.toContain("truncate");
  });
});
