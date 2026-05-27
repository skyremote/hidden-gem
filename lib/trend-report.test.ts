import { describe, expect, it } from "vitest";
import type { TrendSignal } from "./gem-score";
import { buildTrendReport } from "./trend-report";

const liveSignals: TrendSignal[] = [
  {
    id: "github-live-agent-evals",
    title: "Live agent eval toolkit",
    source: "github",
    url: "https://github.com/example/live-agent-evals",
    discoveredAt: "2026-05-26T09:00:00.000Z",
    metrics: {
      authority: 40,
      engagement: 42,
      freshness: 82,
      novelty: 74,
      saturation: 32,
      velocity: 71,
    },
    evidence: ["Live GitHub adapter result."],
    tags: ["agents", "evals"],
  },
];

describe("trend report", () => {
  it("marks live credentials as passed for live source reports", () => {
    const report = buildTrendReport(liveSignals, { mode: "live" });
    const credentialsMission = report.missions.find((mission) => mission.label === "Live source credentials");

    expect(credentialsMission?.status).toBe("passed");
    expect(credentialsMission?.detail).toContain("no hard-coded trend examples");
  });
});
