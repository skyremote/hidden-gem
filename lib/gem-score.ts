export type SignalSource =
  | "reddit"
  | "x"
  | "youtube"
  | "github"
  | "hacker-news"
  | "hugging-face"
  | "arxiv"
  | "stackoverflow"
  | "npm"
  | "firecrawl"
  | "google-trends"
  | "manual";

export type SignalMetrics = {
  velocity: number;
  engagement: number;
  freshness: number;
  authority: number;
  novelty: number;
  saturation: number;
};

export type TrendSignal = {
  id: string;
  title: string;
  source: SignalSource;
  url: string;
  relatedLinks?: Array<{
    title: string;
    url: string;
  }>;
  discoveredAt: string;
  summary?: string;
  creator?: string;
  metrics: SignalMetrics;
  evidence: string[];
  tags: string[];
};

export type ScoredSignal = TrendSignal & {
  score: number;
  classification: "hidden-gem" | "emerging" | "mainstream" | "noise";
  angle: string;
  whyNow: string[];
};

export const GEM_SCORE_WEIGHTS = {
  authority: 8,
  engagement: 12,
  freshness: 18,
  novelty: 22,
  scarcity: 18,
  velocity: 22,
} as const;

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function classify(score: number, saturation: number): ScoredSignal["classification"] {
  if (score >= 70 && saturation <= 45) {
    return "hidden-gem";
  }

  if (score >= 58) {
    return "emerging";
  }

  if (saturation >= 72) {
    return "mainstream";
  }

  return "noise";
}

function buildWhyNow(metrics: SignalMetrics) {
  const reasons: string[] = [];

  if (metrics.velocity >= 60) {
    reasons.push("Velocity is rising faster than baseline discussion.");
  }

  if (metrics.freshness >= 70) {
    reasons.push("The signal is fresh enough to publish before it is crowded.");
  }

  if (metrics.novelty >= 65) {
    reasons.push("Novelty is high, so the angle can feel original instead of reactive.");
  }

  if (metrics.saturation <= 35) {
    reasons.push("Saturation is still low, which leaves room to own the topic early.");
  }

  return reasons.length > 0 ? reasons : ["Useful signal, but it needs stronger proof before publishing."];
}

export function scoreSignal(signal: TrendSignal): ScoredSignal {
  const { metrics } = signal;
  const scarcity = 100 - metrics.saturation;
  const weightedScore =
    metrics.velocity * (GEM_SCORE_WEIGHTS.velocity / 100) +
    metrics.novelty * (GEM_SCORE_WEIGHTS.novelty / 100) +
    metrics.freshness * (GEM_SCORE_WEIGHTS.freshness / 100) +
    scarcity * (GEM_SCORE_WEIGHTS.scarcity / 100) +
    metrics.engagement * (GEM_SCORE_WEIGHTS.engagement / 100) +
    metrics.authority * (GEM_SCORE_WEIGHTS.authority / 100);
  const score = clampScore(weightedScore);

  return {
    ...signal,
    score,
    classification: classify(score, metrics.saturation),
    angle: `Turn "${signal.title}" into an early-mover breakdown with proof, use cases, and a contrarian hook.`,
    whyNow: buildWhyNow(metrics),
  };
}

export function rankSignals(signals: TrendSignal[]): ScoredSignal[] {
  return signals.map(scoreSignal).sort((a, b) => b.score - a.score);
}
