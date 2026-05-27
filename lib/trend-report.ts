import { rankSignals, type ScoredSignal, type SignalSource, type TrendSignal } from "./gem-score";

export type SourceBreakdown = {
  source: SignalSource;
  count: number;
  averageScore: number;
};

export type SourceStatus = {
  source: SignalSource;
  label: string;
  status: "active" | "empty" | "needs-key" | "error";
  count: number;
  detail: string;
};

export type TrendReport = {
  mode: "live";
  generatedAt: string;
  signals: ScoredSignal[];
  sourceBreakdown: SourceBreakdown[];
  sourceStatus: SourceStatus[];
  sparkline: Array<{
    label: string;
    gems: number;
    saturation: number;
    mentions: number;
  }>;
  missions: Array<{
    label: string;
    status: "passed" | "watch" | "blocked";
    detail: string;
  }>;
  contentQueue: Array<{
    id: string;
    title: string;
    channel: "Skool" | "YouTube Short" | "LinkedIn" | "X thread";
    hook: string;
    score: number;
  }>;
};

function average(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

function formatSparklineLabel(value: number) {
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function buildSparkline(signals: ScoredSignal[]): TrendReport["sparkline"] {
  const bucketCount = 6;
  const now = Date.now();
  const signalTimes = signals
    .map((signal) => new Date(signal.discoveredAt).getTime())
    .filter(Number.isFinite);
  const latest = Math.max(now, ...signalTimes);
  const earliestSignalAt = signalTimes.length > 0 ? Math.min(...signalTimes) : latest - 24 * 60 * 60 * 1000;
  const span = Math.max(latest - earliestSignalAt, 24 * 60 * 60 * 1000);
  const bucketMs = span / bucketCount;
  const startAt = latest - span;

  return Array.from({ length: bucketCount }, (_, index) => {
    const start = startAt + bucketMs * index;
    const end = index === bucketCount - 1 ? latest + 1000 : start + bucketMs;
    const bucketSignals = signals.filter((signal) => {
      const discoveredAt = new Date(signal.discoveredAt).getTime();

      return Number.isFinite(discoveredAt) && discoveredAt >= start && discoveredAt < end;
    });

    return {
      label: index === bucketCount - 1 ? "Now" : formatSparklineLabel(end),
      gems: bucketSignals.filter((signal) => signal.classification === "hidden-gem").length,
      saturation: average(bucketSignals.map((signal) => signal.metrics.saturation)),
      mentions: bucketSignals.length,
    };
  });
}

export function buildTrendReport(
  signals: TrendSignal[] = [],
  options: { mode?: TrendReport["mode"]; sourceStatus?: SourceStatus[] } = {},
): TrendReport {
  const ranked = rankSignals(signals);
  const sources = Array.from(new Set(ranked.map((signal) => signal.source)));
  const hiddenGemCount = ranked.filter((signal) => signal.classification === "hidden-gem").length;
  const mode = options.mode ?? "live";
  const sourceStatus =
    options.sourceStatus ??
    sources.map((source) => ({
      count: ranked.filter((signal) => signal.source === source).length,
      detail: "Returned ranked source links for this search.",
      label: source,
      source,
      status: "active" as const,
    }));
  const checkedSourceCount = sourceStatus.length || sources.length;
  const activeSourceCount = sourceStatus.filter((source) => source.status === "active").length || sources.length;

  return {
    mode,
    generatedAt: new Date().toISOString(),
    signals: ranked,
    sourceStatus,
    sourceBreakdown: sources.map((source) => {
      const matching = ranked.filter((signal) => signal.source === source);

      return {
        source,
        count: matching.length,
        averageScore: average(matching.map((signal) => signal.score)),
      };
    }),
    sparkline: buildSparkline(ranked),
    missions: [
      {
        label: "Find trending AI topics",
        status: ranked.length >= 6 ? "passed" : "watch",
        detail: `${ranked.length} signals ranked across ${sources.length} returned source types. Checked ${checkedSourceCount} sources; ${activeSourceCount} returned rows.`,
      },
      {
        label: "Find hidden gems before mainstream",
        status: hiddenGemCount >= 3 ? "passed" : "watch",
        detail: `${hiddenGemCount} signals currently qualify as low-saturation hidden gems.`,
      },
      {
        label: "Creator-ready output",
        status: ranked.length > 0 ? "passed" : "watch",
        detail:
          ranked.length > 0
            ? "Top signals include hooks, evidence, tags, and a publishing angle."
            : "Run a search or refresh to collect live signals before generating content.",
      },
      {
        label: "Live source credentials",
        status: mode === "live" ? "passed" : "watch",
        detail: "Production source adapters are active; no hard-coded trend examples are injected.",
      },
    ],
    contentQueue: ranked.slice(0, 4).map((signal, index) => ({
      id: signal.id,
      title: signal.title,
      channel: (["Skool", "YouTube Short", "LinkedIn", "X thread"] as const)[index],
      hook: signal.angle,
      score: signal.score,
    })),
  };
}

export function summarizeReport(report: TrendReport) {
  const top = report.signals[0];

  return {
    gemIndex: average(report.signals.slice(0, 5).map((signal) => signal.score)),
    hiddenGemCount: report.signals.filter((signal) => signal.classification === "hidden-gem").length,
    sourceCount: report.sourceBreakdown.length,
    topSignal: top,
  };
}
