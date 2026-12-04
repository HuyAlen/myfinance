import { readFileSync } from "node:fs";
import path from "node:path";
import { describe,expect,it } from "vitest";
const read=(p:string)=>readFileSync(path.resolve(process.cwd(),p),"utf8");
describe("P12 recurring workspace safety",()=>{
  it("preserves the default recurring tab and lazy loads new read-only views",()=>{
    expect(read("app/recurring/page.tsx")).toContain("<RecurringWorkspace />");
    const w=read("src/components/recurring/RecurringWorkspace.tsx");
    expect(w).toContain('useState<Tab>("recurring")');
    expect(w).toContain("<RecurringMoneyPage focusScheduleId={focusScheduleId}/>");
    expect(w).toContain('dynamic(()=>import("./FinancialCalendarWorkspace")');
  });
  it("does not create transactions from either new tab or replay actual cash",()=>{
    const ui=read("src/components/recurring/FinancialCalendarWorkspace.tsx");
    const store=read("src/lib/recurring/financialCalendarStorage.ts");
    expect(ui).not.toMatch(/\b(addTransaction|updateTransaction|deleteTransaction|saveLifePlan)\b/);
    expect(store).not.toMatch(/\.(insert|update|delete|upsert|rpc)\(/);
    expect(store).toContain("getFinanceScopeRevision()!==revision");
    expect(ui).toContain("loadSavedPlans({userId,ownerId})");
    expect(ui).toContain("onManage(event.scheduleId!)");
    expect(read("src/components/recurring/RecurringMoneyPage.tsx")).toContain('id={"recurring-schedule-" + schedule.id}');
  });
});
