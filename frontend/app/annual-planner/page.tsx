import { Suspense } from "react";
import FamilyCalendarEvents from "@/src/components/family-care/FamilyCalendarEvents";
import AppShell from "@/src/components/layout/AppShell";
import AnnualPlannerWorkspace from "@/src/components/annual-planner/AnnualPlannerWorkspace";

export default function Page() {
  return <AppShell><FamilyCalendarEvents><Suspense><AnnualPlannerWorkspace /></Suspense></FamilyCalendarEvents></AppShell>;
}
