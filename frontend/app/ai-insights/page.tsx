import AppShell from "@/src/components/layout/AppShell";
import AIInsightsPage from "@/src/components/ai-insights/AIInsightsPage";

export default function Page() {
  return (
    <AppShell showAICompanionEntry>
      <AIInsightsPage />
    </AppShell>
  );
}