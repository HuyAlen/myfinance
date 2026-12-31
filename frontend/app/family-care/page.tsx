import { Suspense } from "react";
import AppShell from "@/src/components/layout/AppShell";
import FamilyCareWorkspace from "@/src/components/family-care/FamilyCareWorkspace";

export default function Page() {
  return <AppShell><Suspense><FamilyCareWorkspace /></Suspense></AppShell>;
}
