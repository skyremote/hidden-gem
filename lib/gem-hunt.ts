import { collectSignals } from "./source-adapters";
import { buildTrendReport, summarizeReport, type TrendReport } from "./trend-report";

const DEFAULT_GEM_HUNT_QUERY = "AI automation tools trends";

const gemHuntAngles = [
  {
    angle: "Baseline demand",
    modifier: "",
  },
  {
    angle: "Builder artifacts",
    modifier: "open source",
  },
  {
    angle: "Repository momentum",
    modifier: "github repo",
  },
  {
    angle: "Unmet pain",
    modifier: "reddit problem",
  },
  {
    angle: "Switching intent",
    modifier: "alternatives new tool",
  },
  {
    angle: "Operational use case",
    modifier: "workflow automation",
  },
  {
    angle: "Launch trail",
    modifier: "beta launch",
  },
  {
    angle: "Early adopter proof",
    modifier: "early access waitlist",
  },
  {
    angle: "Integration pull",
    modifier: "api integration",
  },
  {
    angle: "Comparison demand",
    modifier: "vs review",
  },
  {
    angle: "Implementation detail",
    modifier: "tutorial demo",
  },
  {
    angle: "Buying signal",
    modifier: "pricing use case",
  },
] as const;

export type GemHuntAttempt = {
  angle: string;
  foundGem: boolean;
  gemIndex: number;
  hiddenGemCount: number;
  id: string;
  query: string;
  signalCount: number;
  sourceCount: number;
  topScore: number;
  topTitle: string | null;
  warnings: string[];
};

export type GemHuntResult = {
  attempts: GemHuntAttempt[];
  foundGem: boolean;
  originalQuery: string;
  round: number;
  report: TrendReport;
  searchedAt: string;
  summary: ReturnType<typeof summarizeReport>;
  warnings: string[];
  winningQuery: string;
};

function normalizeQuery(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function appendModifier(query: string, modifier: string) {
  if (!modifier) {
    return query;
  }

  const queryTokens = new Set(query.toLowerCase().split(/\s+/));
  const missingTokens = modifier.split(/\s+/).filter((token) => !queryTokens.has(token.toLowerCase()));

  return normalizeQuery([query, ...missingTokens].join(" "));
}

export function buildGemHuntQueries(seedQuery: string, maxAttempts = 4, offset = 0) {
  const query = normalizeQuery(seedQuery) || DEFAULT_GEM_HUNT_QUERY;
  const limit = Math.max(2, Math.min(6, Math.round(maxAttempts)));
  const start = Math.max(0, Math.round(offset));
  const seen = new Set<string>();
  const queries: Array<{ angle: string; query: string }> = [];

  for (const { angle, modifier } of gemHuntAngles) {
    const nextQuery = appendModifier(query, modifier);
    const key = nextQuery.toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      queries.push({ angle, query: nextQuery });
    }

    if (queries.length >= start + limit) {
      break;
    }
  }

  const window = queries.slice(start, start + limit);

  return window.length > 0 ? window : queries.slice(0, limit);
}

function attemptScore(attempt: GemHuntAttempt) {
  return [
    attempt.hiddenGemCount,
    attempt.gemIndex,
    attempt.topScore,
    attempt.sourceCount,
    attempt.signalCount,
    -attempt.warnings.length,
  ];
}

export function isBetterGemHuntAttempt(candidate: GemHuntAttempt, current: GemHuntAttempt | null) {
  if (!current) {
    return true;
  }

  const candidateScore = attemptScore(candidate);
  const currentScore = attemptScore(current);

  for (let index = 0; index < candidateScore.length; index += 1) {
    if (candidateScore[index] !== currentScore[index]) {
      return candidateScore[index] > currentScore[index];
    }
  }

  return false;
}

function buildAttempt({
  angle,
  query,
  report,
  warnings,
}: {
  angle: string;
  query: string;
  report: TrendReport;
  warnings: string[];
}): GemHuntAttempt {
  const summary = summarizeReport(report);
  const topSignal = report.signals[0] ?? null;

  return {
    angle,
    foundGem: summary.hiddenGemCount > 0,
    gemIndex: summary.gemIndex,
    hiddenGemCount: summary.hiddenGemCount,
    id: query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 80),
    query,
    signalCount: report.signals.length,
    sourceCount: summary.sourceCount,
    topScore: topSignal?.score ?? 0,
    topTitle: topSignal?.title ?? null,
    warnings,
  };
}

export async function runGemHunt(
  seedQuery: string,
  options: { maxAttempts?: number; round?: number } = {},
): Promise<GemHuntResult> {
  const originalQuery = normalizeQuery(seedQuery) || DEFAULT_GEM_HUNT_QUERY;
  const maxAttempts = options.maxAttempts ?? 4;
  const round = Math.max(0, Math.round(options.round ?? 0));
  const offset = round * Math.max(2, Math.min(6, Math.round(maxAttempts)));
  const queries = buildGemHuntQueries(originalQuery, maxAttempts, offset);
  const attempts: GemHuntAttempt[] = [];
  const warnings: string[] = [];
  let winningAttempt: GemHuntAttempt | null = null;
  let winningReport: TrendReport | null = null;

  for (const { angle, query } of queries) {
    const collected = await collectSignals(query);
    const report = buildTrendReport(collected.signals, {
      mode: collected.mode,
      sourceStatus: collected.sourceStatus,
    });
    const attempt = buildAttempt({ angle, query, report, warnings: collected.warnings });

    attempts.push(attempt);
    warnings.push(...collected.warnings.map((warning) => `${query}: ${warning}`));

    if (isBetterGemHuntAttempt(attempt, winningAttempt)) {
      winningAttempt = attempt;
      winningReport = report;
    }

    if (attempt.foundGem) {
      break;
    }
  }

  const report = winningReport ?? buildTrendReport([]);
  const summary = summarizeReport(report);

  return {
    attempts,
    foundGem: attempts.some((attempt) => attempt.foundGem),
    originalQuery,
    round,
    report,
    searchedAt: new Date().toISOString(),
    summary,
    warnings,
    winningQuery: winningAttempt?.query ?? originalQuery,
  };
}
