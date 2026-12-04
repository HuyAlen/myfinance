import { readFileSync } from "node:fs";
import path from "node:path";
import { describe,expect,it } from "vitest";
const read=(p:string)=>readFileSync(path.resolve(process.cwd(),p),"utf8");
describe("P11 goals workspace and scenario safety contract",()=>{
  it("keeps the existing goals route and CRUD page, with lazy planning",()=>{
    const route=read("app/goals/page.tsx");
    const wrapper=read("src/components/goals/GoalsWorkspace.tsx");
    expect(route).toContain("<GoalsWorkspace />");
    expect(wrapper).toContain("<GoalsPage/>");
    expect(wrapper).toContain('dynamic(()=>import("./LifePlannerWorkspace")');
    expect(wrapper).toContain('search.get("goalId")||search.get("action")==="create"');
    expect(wrapper).toContain('params.delete("tab")');
  });
  it("keeps scenario writes isolated from finance ledger writes",()=>{
    const storage=read("src/lib/goals/lifePlannerStorage.ts");
    expect(storage.match(/\.insert\(/g)).toHaveLength(1);
    expect(storage.match(/\.delete\(/g)).toHaveLength(1);
    expect(storage).toContain('from("life_plan_scenarios")');
    expect(storage).not.toMatch(/\.(update|upsert)\(/);
    expect(storage).toContain("getFinanceScopeRevision()!==revision");
    const sql=read("supabase/life-planner-p11.sql");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql.match(/actor_user_id = auth.uid\(\) AND finance_owner_user_id = public.current_finance_scope_owner_user_id\(\)/g)).toHaveLength(3);
    expect(sql).toContain("GRANT SELECT, INSERT, DELETE");
    expect(sql).not.toMatch(/ALTER TABLE public\.(wallets|savings|transactions|goals)\b/);
  });
});
