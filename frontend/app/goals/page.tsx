import { Suspense } from "react";
import AppShell from "@/src/components/layout/AppShell";
import GoalsWorkspace from "@/src/components/goals/GoalsWorkspace";

export default function Page() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <GoalsWorkspace />
      </Suspense>
    </AppShell>
  );
}
