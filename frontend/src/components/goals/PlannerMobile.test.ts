import { describe,expect,it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { plannerValueFontSize } from "./plannerValueSizing";

const read=(file:string)=>readFileSync(path.resolve(process.cwd(),"src/components/goals",file),"utf8");
describe("P11 mobile compact layout",()=>{
  it("scales longer exact Vietnamese amounts relative to their container",()=>{
    const ratio=(v:string)=>Number(plannerValueFontSize(v).match(/([\d.]+)cqi/)?.[1]);
    expect(ratio("9.999 đ")).toBeGreaterThan(ratio("999.999.999 đ"));
    expect(ratio("999.999.999 đ")).toBeGreaterThan(ratio("-9.007.199.254.740.991 đ"));
    expect(plannerValueFontSize("1 đ",true)).toContain("0.875rem");
    expect(plannerValueFontSize("")).not.toMatch(/NaN|Infinity/);
  });
  it("keeps exact values accessible, with a local overflow fallback instead of wrapping or clipping",()=>{
    const v=read("PlannerValue.tsx");
    expect(v).toContain('containerType:"inline-size"');
    expect(v).toContain("overflow-x-auto whitespace-nowrap");
    expect(v).toContain("title={value}");
    expect(v).toContain("tabIndex={0}");
    expect(v).not.toMatch(/className=.*(?:truncate|line-clamp|text-ellipsis)/);
    expect(v).toContain("{value}</span>");
  });
  it("prioritizes longer middle tab and compact mobile actions",()=>{
    const w=read("GoalsWorkspace.tsx"),p=read("LifePlannerWorkspace.tsx");
    expect(w).toContain("minmax(0,1.45fr)");
    expect(w).toContain("whitespace-nowrap");
    expect(p).toContain('aria-label="Làm mới dữ liệu"');
    expect(p).toContain("hidden sm:inline");
    expect(p).toContain("grid-cols-[minmax(0,1fr)_auto]");
    expect(p).toContain("grid grid-cols-3 gap-1.5 sm:flex");
  });
  it("uses shared full-value rows and input-safe compact form layout",()=>{
    const p=read("LifePlannerWorkspace.tsx");
    expect(p.match(/<PlannerAmountRow /g)?.length).toBe(8);
    expect(p).toContain("<PlannerValue value={value}");
    expect(p).toContain('className="col-span-2 sm:col-span-1" label="Thu nhập/tháng"');
    expect(read("goalPlannerPresentation.ts")).toContain("w-full min-w-0");
    expect(p).toContain("Dữ liệu chưa đủ 6 tháng");
  });
});
