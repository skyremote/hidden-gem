import { NextResponse } from "next/server";
import { collectSignals } from "@/lib/source-adapters";
import { buildTrendReport, summarizeReport } from "@/lib/trend-report";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q") ?? "AI automation tools trends";
  const collected = await collectSignals(query);
  const report = buildTrendReport(collected.signals, {
    mode: collected.mode,
    sourceStatus: collected.sourceStatus,
  });

  return NextResponse.json({
    mode: collected.mode,
    warnings: collected.warnings,
    summary: summarizeReport(report),
    report,
  });
}
