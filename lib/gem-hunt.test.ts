import { describe, expect, it } from "vitest";
import type { GemHuntAttempt } from "./gem-hunt";
import { buildGemHuntQueries, isBetterGemHuntAttempt } from "./gem-hunt";

function attempt(overrides: Partial<GemHuntAttempt>): GemHuntAttempt {
  return {
    angle: "Baseline",
    foundGem: false,
    gemIndex: 0,
    hiddenGemCount: 0,
    id: "test",
    query: "test",
    signalCount: 0,
    sourceCount: 0,
    topScore: 0,
    topTitle: null,
    warnings: [],
    ...overrides,
  };
}

describe("gem hunt", () => {
  it("builds unique live-search attempts from the current topic seed", () => {
    const queries = buildGemHuntQueries("voice agent debugger", 4);

    expect(queries).toHaveLength(4);
    expect(queries[0]).toEqual({ angle: "Baseline demand", query: "voice agent debugger" });
    expect(new Set(queries.map((item) => item.query.toLowerCase())).size).toBe(queries.length);
  });

  it("advances to the next discovery angles when a hunt is pushed again", () => {
    const firstRound = buildGemHuntQueries("voice agent debugger", 4, 0);
    const secondRound = buildGemHuntQueries("voice agent debugger", 4, 4);

    expect(secondRound).toHaveLength(4);
    expect(secondRound.map((item) => item.query)).not.toEqual(firstRound.map((item) => item.query));
  });

  it("prioritizes hidden gems before softer emerging scores", () => {
    const current = attempt({ gemIndex: 83, hiddenGemCount: 0, topScore: 88 });
    const candidate = attempt({ gemIndex: 70, hiddenGemCount: 1, topScore: 72 });

    expect(isBetterGemHuntAttempt(candidate, current)).toBe(true);
  });
});
