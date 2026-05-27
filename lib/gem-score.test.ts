import { describe, expect, it } from "vitest";
import { rankSignals, scoreSignal } from "./gem-score";

const baseSignal = {
  id: "signal-1",
  title: "Open source voice agent debugger",
  source: "github" as const,
  url: "https://github.com/example/voice-debugger",
  discoveredAt: "2026-05-25T09:00:00.000Z",
  metrics: {
    velocity: 64,
    engagement: 46,
    freshness: 88,
    authority: 35,
    novelty: 82,
    saturation: 18,
  },
  evidence: ["New repo gained 900 stars in 48 hours"],
  tags: ["voice-ai", "debugging"],
};

describe("hidden gem scoring", () => {
  it("rewards fresh high-velocity signals while penalizing saturation", () => {
    const hiddenGem = scoreSignal(baseSignal);
    const saturatedTrend = scoreSignal({
      ...baseSignal,
      id: "signal-2",
      metrics: {
        velocity: 66,
        engagement: 52,
        freshness: 88,
        authority: 76,
        novelty: 18,
        saturation: 91,
      },
    });

    expect(hiddenGem.score).toBeGreaterThan(saturatedTrend.score);
    expect(hiddenGem.score).toBeGreaterThanOrEqual(70);
    expect(hiddenGem.classification).toBe("hidden-gem");
  });

  it("ranks signals by score and adds an actionable content angle", () => {
    const ranked = rankSignals([
      {
        ...baseSignal,
        id: "mainstream",
        title: "Generic ChatGPT prompts",
        metrics: {
          velocity: 32,
          engagement: 28,
          freshness: 52,
          authority: 64,
          novelty: 12,
          saturation: 94,
        },
      },
      baseSignal,
    ]);

    expect(ranked[0].id).toBe("signal-1");
    expect(ranked[0].angle).toContain("Open source voice agent debugger");
    expect(ranked[0].whyNow.length).toBeGreaterThan(0);
  });
});
