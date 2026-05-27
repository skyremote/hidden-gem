import { TrendDashboard } from "@/components/trend-dashboard";
import { collectSignals } from "@/lib/source-adapters";
import { buildTrendReport } from "@/lib/trend-report";

export const dynamic = "force-dynamic";

export default async function Home() {
  const collected = await collectSignals("AI automation tools trends");
  const report = buildTrendReport(collected.signals, {
    mode: collected.mode,
    sourceStatus: collected.sourceStatus,
  });

  return <TrendDashboard initialReport={report} />;
}
