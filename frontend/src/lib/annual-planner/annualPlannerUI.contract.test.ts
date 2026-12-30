import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Annual Planner route and mobile contract", () => {
  const workspace = readFileSync("src/components/annual-planner/AnnualPlannerWorkspace.tsx", "utf8");
  const header = readFileSync("src/components/layout/Header.tsx", "utf8");
  it("uses the existing app shell, responsive sheet scrolling and accessible tap targets", () => {
    expect(readFileSync("app/annual-planner/page.tsx", "utf8")).toContain("<AppShell>");
    expect(workspace).toContain("overflow-x-auto overscroll-x-contain");
    expect(workspace).toContain("min-h-11");
    expect(workspace).toContain("useSuppressGlobalFabsWhileOpen(true)");
    expect(workspace).toContain("lg:grid-cols-[44px_minmax(0,1fr)_115px_115px_98px]");
  });
  it("uses the annual selector, not the unrelated monthly financial control", () => {
    expect(header.match(/pathname !== "\/annual-planner" && <div/g)).toHaveLength(2);
    expect(workspace).toContain('aria-label="Chọn năm kế hoạch"');
    expect(workspace).toContain("FormattedDateInput");
    expect(workspace).toContain("invalid={!dateValid}");
  });
});
