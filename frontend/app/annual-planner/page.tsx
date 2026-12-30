import { Suspense } from "react";
import AppShell from "@/src/components/layout/AppShell";
import AnnualPlannerWorkspace from "@/src/components/annual-planner/AnnualPlannerWorkspace";

export default function Page() {
  return <AppShell><Suspense><AnnualPlannerWorkspace /></Suspense></AppShell>;
}
