import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultAnnualPlan, reorderSheets, validateAnnualPlan, type AnnualPlan } from "./annualPlanner";
import { dropSlot } from "./useSheetTabDrag";

const ids = (plan: AnnualPlan) => plan.sheets.map(s => s.id);

describe("annual planner sheet reordering", () => {
  const plan: AnnualPlan = {
    ...defaultAnnualPlan(),
    tasks: [{ id: "t", sheetId: "family", title: "Việc", due: "", status: "todo", priority: "normal", note: "" }],
    habits: [],
  };
  it("moves the first sheet to the end and the last to the front", () => {
    const toEnd = reorderSheets(plan, "family", plan.sheets.length);
    expect(ids(toEnd)).toEqual(["health", "reserve", "english", "trading", "review", "family"]);
    expect(ids(reorderSheets(toEnd, "family", 0))).toEqual(ids(plan));
    expect(ids(reorderSheets(plan, "health", 4))).toEqual(["family", "reserve", "english", "health", "trading", "review"]);
  });
  it("keeps every sheet object and linked record, and survives a reload", () => {
    const next = reorderSheets(plan, "review", 0);
    expect(next.sheets[0]).toBe(plan.sheets[5]);
    expect(next.tasks).toBe(plan.tasks);
    expect(ids(validateAnnualPlan(JSON.parse(JSON.stringify(next)), 2027))).toEqual(ids(next));
    expect(ids(plan)[0]).toBe("family");
  });
  it("is a no-op for a drop in place, an unknown sheet or an out-of-range slot", () => {
    for (const [id, slot] of [["health", 1], ["health", 2], ["gone", 0], ["health", -1], ["health", 7], ["health", 1.5]] as const) {
      expect(reorderSheets(plan, id, slot)).toBe(plan);
    }
  });
  it("finds the insertion slot from tab midpoints, never before the first sheet", () => {
    const tabs = [{ left: 200, width: 100 }, { left: 304, width: 60 }];
    expect([0, 249, 251, 333, 335, 900].map(x => dropSlot(tabs, x))).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it("makes only goal sheets draggable and keeps the arrow buttons", () => {
    const workspace = readFileSync("src/components/annual-planner/AnnualPlannerWorkspace.tsx", "utf8");
    expect(workspace.match(/data-sheet-tab=/g)).toHaveLength(1);
    expect(workspace).toContain("data-sheet-tab={s.id}");
    expect(workspace).toContain('aria-label="Chuyển sheet sang trái"');
    expect(workspace).toContain('aria-label="Chuyển sheet sang phải"');
  });
});

describe("sheet drag click suppression", () => {
  // A drag released off its tab fires no click; the flag must not eat the next one.
  it("clears on every new press inside the tab bar", () => {
    const hook = readFileSync("src/lib/annual-planner/useSheetTabDrag.ts", "utf8");
    expect(hook).toContain('container.addEventListener("pointerdown", reset, true);');
  });
});
