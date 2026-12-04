import { describe,expect,it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { GOAL_PLANNER_STYLE, GOAL_PLANNER_TONES } from "./goalPlannerPresentation";

const read=(file:string)=>readFileSync(path.resolve(process.cwd(),"src/components/goals",file),"utf8");
describe("P11 follows original Goals design standard",()=>{
  it("uses the original command center gradient and four semantic KPI tones",()=>{
    const reference=read("GoalsPage.tsx");
    for(const tone of Object.values(GOAL_PLANNER_TONES))expect(reference).toContain(tone);
    expect(reference).toContain(GOAL_PLANNER_STYLE.heroInner);
    expect(reference).toContain(GOAL_PLANNER_STYLE.eyebrow);
    expect(reference).toContain(GOAL_PLANNER_STYLE.grid);
  });
  it("uses reference surface, icon treatment and visual hierarchy on both planning tabs",()=>{
    const p=read("LifePlannerWorkspace.tsx");
    expect(p).toContain("className={S.hero}");
    expect(p).toContain("className={S.heroInner}");
    expect(p).toContain("GOAL_PLANNER_TONES[tone]");
    expect(p).toContain('bg-white/85 shadow-sm');
    expect(p).toContain('data-dark-surface="goal-card-metrics"');
    expect(p).toContain('data-dark-surface="goal-forecast"');
    expect(p).toContain("data-p11-goal-card className={S.card}");
    expect(p).toContain("font-black text-[#36536B]");
    expect(p).toContain("<PlannerValue value={value}");
  });
  it("keeps P11 styles separate from legacy goal actions and full exact values",()=>{
    const p=read("LifePlannerWorkspace.tsx");
    expect(p).not.toMatch(/\b(addGoal|updateGoal|deleteGoal)\b/);
    expect(p).toContain("saveLifePlan({userId,ownerId},name,plan)");
    expect(p).toContain("deleteLifePlan({userId,ownerId},id)");
    expect(read("PlannerValue.tsx")).toContain("overflow-x-auto whitespace-nowrap");
  });
});
