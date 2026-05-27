"use client";

import Image from "next/image";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Bot,
  Box,
  Brain,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  CircleDot,
  Code2,
  Copy,
  Database,
  Download,
  FileText,
  Flame,
  Gauge,
  Globe2,
  Hash,
  ImageIcon,
  MessageSquareText,
  Moon,
  Newspaper,
  Package,
  PanelRight,
  Radio,
  RefreshCw,
  Rocket,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  Type,
  WandSparkles,
  Video,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { createSkoolPost, createThumbnailPrompt, type ThumbnailFormat } from "@/lib/content";
import { GEM_SCORE_WEIGHTS, type ScoredSignal, type SignalSource } from "@/lib/gem-score";
import { productCopy } from "@/lib/product-copy";
import { sourceColors } from "@/lib/source-meta";
import type { TrendReport } from "@/lib/trend-report";
import { summarizeReport } from "@/lib/trend-report";
import { cn } from "@/lib/utils";

type DashboardProps = {
  initialReport: TrendReport;
};

type ChatMessage = {
  role: "assistant" | "user";
  content: string;
};

const DEFAULT_QUERY = "AI automation tools trends";
const DEFAULT_CHAT_MODEL = "gpt-5.4-mini";
const DEFAULT_IMAGE_MODEL = "gpt-image-2";

type WorkspaceTarget = "command" | "sources" | "gem-lab" | "trendbot-chat" | "monitor" | "settings";
type MonitorRange = "24h" | "7d" | "30d";
type SourceFilter = "all" | SignalSource;
type ThemeMode = "light" | "dark";
type DashboardSection = "how" | "hunt" | "monitor" | "signals" | "chat" | "settings";
type MonitorBucket = {
  avgScore: number;
  crowding: number;
  end: number;
  gems: number;
  id: string;
  label: string;
  signalIds: string[];
  signals: number;
  start: number;
  topTitles: string[];
};
type GemHuntAttempt = {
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
type GemHuntResult = {
  attempts: GemHuntAttempt[];
  foundGem: boolean;
  originalQuery: string;
  round: number;
  searchedAt: string;
  winningQuery: string;
};

const thumbnailFormats: Array<{
  label: string;
  size: string;
  value: ThumbnailFormat;
}> = [
  { label: "16:9", size: "1536 x 864", value: "landscape" },
  { label: "Portrait", size: "1024 x 1536", value: "portrait" },
  { label: "Square", size: "1024 x 1024", value: "square" },
];

const sourceFilterOptions = [
  "all",
  "reddit",
  "x",
  "youtube",
  "github",
  "hacker-news",
  "hugging-face",
  "arxiv",
  "stackoverflow",
  "npm",
  "firecrawl",
  "google-trends",
] as const;

const workspaceDashboardSections: Partial<Record<WorkspaceTarget, DashboardSection>> = {
  monitor: "monitor",
  settings: "settings",
  sources: "monitor",
  "trendbot-chat": "chat",
};

const sourceIcons: Record<SignalSource, React.ComponentType<{ className?: string }>> = {
  reddit: Radio,
  x: Hash,
  youtube: Video,
  github: Code2,
  "hacker-news": Newspaper,
  "hugging-face": Box,
  arxiv: BookOpen,
  stackoverflow: BadgeCheck,
  npm: Package,
  firecrawl: Globe2,
  "google-trends": TrendingUp,
  manual: CircleDot,
};

const sourceMethodRows = [
  {
    detail: "Searches recent repositories for the topic seed, then reads stars, forks, issues, topics, and creation date.",
    label: "GitHub",
    source: "github" as const,
  },
  {
    detail: "Searches fresh weekly Reddit discussions and scores upvotes, comments, subreddit context, and recency.",
    label: "Reddit",
    source: "reddit" as const,
  },
  {
    detail: "Uses X recent search when X_BEARER_TOKEN is configured. Without that token, X is shown as needs key instead of silently failing.",
    label: "X",
    source: "x" as const,
  },
  {
    detail: "Searches public Hacker News stories for builder chatter, launch posts, and early technical discussion.",
    label: "Hacker News",
    source: "hacker-news" as const,
  },
  {
    detail: "Searches Hugging Face models for fresh AI model, space, and tooling momentum.",
    label: "Hugging Face",
    source: "hugging-face" as const,
  },
  {
    detail: "Searches arXiv papers by submitted date to catch research ideas before they hit mainstream feeds.",
    label: "arXiv",
    source: "arxiv" as const,
  },
  {
    detail: "Searches Stack Overflow questions to find developer pain, confusion, and adoption signals.",
    label: "Stack Overflow",
    source: "stackoverflow" as const,
  },
  {
    detail: "Searches npm package metadata for fresh JavaScript tooling and package-level adoption.",
    label: "npm",
    source: "npm" as const,
  },
  {
    detail: "Uses the YouTube API when configured to pull recent videos. If unavailable, YouTube simply contributes no rows.",
    label: "YouTube",
    source: "youtube" as const,
  },
  {
    detail: "Runs Firecrawl web search with markdown and link extraction, so source articles can also expose direct tool links.",
    label: "Firecrawl",
    source: "firecrawl" as const,
  },
  {
    detail: "Reads the public Google Trends daily RSS feed and adds an exact query watch signal for the current search.",
    label: "Google Trends",
    source: "google-trends" as const,
  },
];

const scoringRows = [
  ["Velocity", GEM_SCORE_WEIGHTS.velocity, "How fast the signal is picking up relative attention."],
  ["Novelty", GEM_SCORE_WEIGHTS.novelty, "Whether the angle feels early and under-covered."],
  ["Freshness", GEM_SCORE_WEIGHTS.freshness, "How recent the source is, so the content can land before the crowd."],
  ["Scarcity", GEM_SCORE_WEIGHTS.scarcity, "The inverse of saturation; low crowding gets rewarded."],
  ["Engagement", GEM_SCORE_WEIGHTS.engagement, "Comments, forks, discussion volume, and other proof that people care."],
  ["Authority", GEM_SCORE_WEIGHTS.authority, "Source credibility and traction without letting big brands dominate."],
] as const;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function sourceLabel(source: SignalSource) {
  if (source === "x") {
    return "X";
  }

  if (source === "firecrawl") {
    return "Firecrawl";
  }

  if (source === "hacker-news") {
    return "Hacker News";
  }

  if (source === "hugging-face") {
    return "Hugging Face";
  }

  if (source === "arxiv") {
    return "arXiv";
  }

  if (source === "stackoverflow") {
    return "Stack Overflow";
  }

  if (source === "npm") {
    return "npm";
  }

  if (source === "google-trends") {
    return "Google Trends";
  }

  if (source === "github") {
    return "GitHub";
  }

  if (source === "youtube") {
    return "YouTube";
  }

  return source.charAt(0).toUpperCase() + source.slice(1);
}

function cleanDisplayText(value: string | undefined) {
  let text = String(value ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  text = text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\b(?:href|src)=["'][^"']*["']/gi, " ")
    .replace(/<\/?[a-z][^>\s]*(?:\s[^>]*)?$/i, " ");

  return text.replace(/\s+/g, " ").trim();
}

function classificationTone(classification: ScoredSignal["classification"]) {
  if (classification === "hidden-gem") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800";
  }

  if (classification === "emerging") {
    return "border-amber-300 bg-amber-50 text-amber-900";
  }

  if (classification === "mainstream") {
    return "border-rose-300 bg-rose-50 text-rose-800";
  }

  return "border-zinc-300 bg-zinc-50 text-zinc-700";
}

function sourceStatusTone(status: TrendReport["sourceStatus"][number]["status"]) {
  if (status === "active") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }

  if (status === "needs-key") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }

  if (status === "error") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }

  return "border-zinc-200 bg-zinc-50 text-zinc-700";
}

function defaultThumbnailHeadline(signal: ScoredSignal) {
  return signal.title.length > 58 ? `${signal.title.slice(0, 55)}...` : signal.title;
}

function defaultThumbnailCta(signal: ScoredSignal) {
  const tag = signal.tags[0] ? signal.tags[0].replaceAll("-", " ") : "AI trend";
  return `Watch this ${tag} before it breaks out`;
}

function slugifyFilename(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 72);
}

function averageNumber(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

function formatBucketLabel(start: number, end: number, range: MonitorRange, index: number) {
  if (range === "24h") {
    const startHour = new Date(start).getUTCHours().toString().padStart(2, "0");
    const endHour = new Date(end).getUTCHours().toString().padStart(2, "0");

    return `${startHour}-${endHour}`;
  }

  if (range === "7d") {
    return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(end));
  }

  return index === 3 ? "Now" : `W${index + 1}`;
}

function monitorBucketsFor(range: MonitorRange, report: TrendReport): MonitorBucket[] {
  const spanHours = {
    "24h": 24,
    "7d": 24 * 7,
    "30d": 24 * 30,
  }[range];
  const bucketCount = range === "30d" ? 4 : range === "7d" ? 7 : 6;
  const generatedAt = new Date(report.generatedAt).getTime();
  const latestSignalAt = Math.max(
    generatedAt,
    ...report.signals.map((signal) => new Date(signal.discoveredAt).getTime()).filter(Number.isFinite),
  );
  const bucketMs = (spanHours * 60 * 60 * 1000) / bucketCount;
  const startAt = latestSignalAt - bucketMs * bucketCount;
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const start = startAt + index * bucketMs;
    const end = start + bucketMs;

    return {
      end,
      index,
      signals: report.signals.filter((signal) => {
        const discoveredAt = new Date(signal.discoveredAt).getTime();

        if (!Number.isFinite(discoveredAt)) {
          return false;
        }

        return index === bucketCount - 1
          ? discoveredAt >= start && discoveredAt <= end + 1000
          : discoveredAt >= start && discoveredAt < end;
      }),
      start,
    };
  });
  const maxBucketSize = Math.max(...buckets.map((bucket) => bucket.signals.length), 0);
  const shouldNormalizeCluster = report.signals.length > 0 && maxBucketSize / report.signals.length > 0.65;
  const normalizedBuckets = shouldNormalizeCluster
    ? Array.from({ length: bucketCount }, (_, index) => {
        const start = startAt + index * bucketMs;
        const end = start + bucketMs;
        const sortedSignals = [...report.signals].sort(
          (left, right) => new Date(left.discoveredAt).getTime() - new Date(right.discoveredAt).getTime(),
        );
        const startIndex = Math.floor((index / bucketCount) * sortedSignals.length);
        const endIndex = Math.floor(((index + 1) / bucketCount) * sortedSignals.length);

        return {
          end,
          index,
          signals: sortedSignals.slice(startIndex, endIndex),
          start,
        };
      })
    : buckets;

  return normalizedBuckets.map((bucket) => {
    const bucketSignals = bucket.signals;
    const gemSignals = bucketSignals.filter((signal) => signal.classification === "hidden-gem");

    return {
      avgScore: averageNumber(bucketSignals.map((signal) => signal.score)),
      crowding: averageNumber(bucketSignals.map((signal) => signal.metrics.saturation)),
      end: bucket.end,
      gems: gemSignals.length,
      id: `${range}-${bucket.index}`,
      label: formatBucketLabel(bucket.start, bucket.end, range, bucket.index),
      signalIds: bucketSignals.map((signal) => signal.id),
      signals: bucketSignals.length,
      start: bucket.start,
      topTitles: bucketSignals.slice(0, 3).map((signal) => signal.title),
    };
  });
}

function SourceMark({ source }: { source: SignalSource }) {
  const Icon = sourceIcons[source];

  return (
    <span
      className="inline-flex size-6 items-center justify-center rounded-md text-white"
      style={{ backgroundColor: sourceColors[source] }}
    >
      <Icon className="size-3.5" />
    </span>
  );
}

function HelpTip({ content }: { content: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          aria-label={content}
          className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <CircleHelp className="size-3.5" />
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-72 text-xs leading-5">{content}</TooltipContent>
    </Tooltip>
  );
}

function MeasuredChart({
  children,
}: {
  children: (size: { height: number; width: number }) => React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ height: 0, width: 0 });

  useEffect(() => {
    const element = containerRef.current;

    if (!element) {
      return;
    }

    const chartElement = element;

    function updateSize() {
      const rect = chartElement.getBoundingClientRect();
      const nextSize = {
        height: Math.max(1, Math.round(rect.height)),
        width: Math.max(1, Math.round(rect.width)),
      };

      setSize((current) =>
        current.height === nextSize.height && current.width === nextSize.width ? current : nextSize,
      );
    }

    updateSize();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);

      return () => window.removeEventListener("resize", updateSize);
    }

    const observer = new ResizeObserver(updateSize);
    observer.observe(chartElement);

    return () => observer.disconnect();
  }, []);

  return (
    <div className="h-full min-h-0 min-w-0" ref={containerRef}>
      {size.width > 1 && size.height > 1 ? children(size) : <div className="h-full rounded-lg bg-muted/60" />}
    </div>
  );
}

function StatTile({
  label,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}) {
  return (
    <Card className="rounded-lg border border-foreground/10 bg-white/88 shadow-sm dark:bg-[#151b17]/95">
      <CardHeader className="gap-2 px-4 pb-0">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            {label}
            <HelpTip content={detail} />
          </span>
          <span className={cn("inline-flex size-8 items-center justify-center rounded-md", tone)}>
            <Icon className="size-4" />
          </span>
        </div>
        <CardTitle className="font-mono text-3xl font-semibold tracking-normal">{value}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 pt-0 text-xs text-muted-foreground">{detail}</CardContent>
    </Card>
  );
}

function CollapsiblePanel({
  actions,
  badge,
  children,
  description,
  help,
  icon: Icon,
  id,
  isOpen,
  onToggle,
  title,
}: {
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  children: React.ReactNode;
  description: string;
  help?: string;
  icon: React.ComponentType<{ className?: string }>;
  id?: string;
  isOpen: boolean;
  onToggle: () => void;
  title: string;
}) {
  return (
    <section className="scroll-mt-32 rounded-lg border border-foreground/10 bg-white/88 shadow-sm dark:bg-[#151b17]/95" id={id}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <button
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left transition focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onToggle}
          type="button"
        >
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#17231f] text-white">
            <Icon className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-2 text-base font-semibold">
              {title}
              {help ? <HelpTip content={help} /> : null}
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{description}</span>
          </span>
        </button>
        {badge}
        {actions}
        <Button aria-label={isOpen ? `Collapse ${title}` : `Expand ${title}`} className="rounded-md" onClick={onToggle} size="icon" type="button" variant="outline">
          <ChevronDown className={cn("size-4 transition-transform", !isOpen && "-rotate-90")} />
        </Button>
      </div>
      {isOpen ? <div className="border-t border-border p-4">{children}</div> : null}
    </section>
  );
}

function MissionRow({ mission }: { mission: TrendReport["missions"][number] }) {
  const tone =
    mission.status === "passed"
      ? "text-emerald-700"
      : mission.status === "watch"
        ? "text-amber-700"
        : "text-rose-700";

  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-white/65 p-3 dark:bg-[#151b17]/80">
      <CheckCircle2 className={cn("mt-0.5 size-4", tone)} />
      <div className="min-w-0">
        <div className="text-sm font-semibold">{mission.label}</div>
        <div className="mt-1 text-xs leading-5 text-muted-foreground">{mission.detail}</div>
      </div>
    </div>
  );
}

function ThemeToggle({
  themeMode,
  onToggle,
}: {
  themeMode: ThemeMode;
  onToggle: () => void;
}) {
  const isDark = themeMode === "dark";
  const Icon = isDark ? Sun : Moon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          className="rounded-lg"
          onClick={onToggle}
          type="button"
          variant="outline"
        >
          <Icon className="size-4" />
          <span className="max-sm:hidden">{isDark ? "Light" : "Dark"}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{isDark ? "Switch to light mode" : "Switch to dark mode"}</TooltipContent>
    </Tooltip>
  );
}

function MethodologyPanel({
  monitorRange,
  query,
  report,
}: {
  monitorRange: MonitorRange;
  query: string;
  report: TrendReport;
}) {
  return (
    <section className="grid gap-3 xl:grid-cols-[1.05fr_1fr_0.95fr]">
      <Card className="rounded-lg border border-foreground/10 bg-white/88 shadow-sm dark:bg-[#151b17]/95">
        <CardHeader className="px-4 pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Database className="size-4 text-teal-700 dark:text-teal-300" />
            How Search Works
          </CardTitle>
          <p className="text-xs leading-5 text-muted-foreground">
            Search uses <span className="font-medium text-foreground">&ldquo;{query}&rdquo;</span> as the topic seed, calls the live source
            adapters, then merges and dedupes the results into one ranked list.
          </p>
        </CardHeader>
        <CardContent className="grid gap-2 px-4 pb-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {sourceMethodRows.map((row) => (
            <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]" key={row.source}>
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <SourceMark source={row.source} />
                {row.label}
              </div>
              <p className="text-xs leading-5 text-muted-foreground">{row.detail}</p>
            </div>
          ))}
          <div className="rounded-lg border border-dashed border-border bg-[#f7f5ef] p-3 text-xs leading-5 text-muted-foreground dark:bg-[#101411]">
            Current mode: <span className="font-semibold text-foreground">{report.mode}</span>. No hard-coded trend examples are injected;
            empty or unconfigured adapters contribute no rows.
          </div>
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411] sm:col-span-2 xl:col-span-1 2xl:col-span-2">
            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Source Health</div>
            <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {report.sourceStatus.map((source) => (
                <div className="rounded-md border border-border bg-white/70 p-2 dark:bg-[#151b17]" key={source.source}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-xs font-semibold">
                      <SourceMark source={source.source} />
                      {source.label}
                    </span>
                    <Badge className={cn("rounded-md border text-[10px]", sourceStatusTone(source.status))} variant="outline">
                      {source.status === "needs-key" ? "needs key" : source.status}
                    </Badge>
                  </div>
                  <div className="mt-2 text-xs leading-5 text-muted-foreground">
                    {source.count} rows. {source.detail}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-lg border border-foreground/10 bg-white/88 shadow-sm dark:bg-[#151b17]/95">
        <CardHeader className="px-4 pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="size-4 text-amber-700 dark:text-amber-300" />
            How Scoring Works
          </CardTitle>
          <p className="text-xs leading-5 text-muted-foreground">
            Every signal gets a normalized 0-100 gem rating. The model rewards early, useful, low-crowding ideas.
          </p>
        </CardHeader>
        <CardContent className="space-y-2 px-4 pb-4">
          {scoringRows.map(([label, weight, detail]) => (
            <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]" key={label}>
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold">{label}</span>
                <span className="font-mono text-muted-foreground">{weight}%</span>
              </div>
              <Progress className="h-1.5 rounded-sm" value={weight} />
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{detail}</p>
            </div>
          ))}
          <div className="rounded-lg border border-border bg-emerald-50 p-3 text-xs leading-5 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
            Hidden gem = score 70+ and saturation 45 or lower. Emerging = score 58+ but not low-crowding enough yet.
            Mainstream = saturation 72+ when the source looks crowded. Noise = below the useful score threshold.
          </div>
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 text-xs leading-5 text-muted-foreground dark:bg-[#101411]">
            Crowding is the signal&apos;s saturation score. The monitor&apos;s red line averages that score for every source link in the
            bucket, so 34/100 means the bucket is relatively uncrowded, while 80/100 means the topic is already busy.
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-lg border border-foreground/10 bg-white/88 shadow-sm dark:bg-[#151b17]/95">
        <CardHeader className="px-4 pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="size-4 text-rose-700 dark:text-rose-300" />
            How Monitor Works
          </CardTitle>
          <p className="text-xs leading-5 text-muted-foreground">
            The monitor is a lens over the current search, not a mystery second report.
          </p>
        </CardHeader>
        <CardContent className="space-y-2 px-4 pb-4 text-xs leading-5 text-muted-foreground">
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
            The <span className="font-semibold text-foreground">{monitorRange}</span> buttons rebucket the same search and source filter
            by discovered time. They do not pull the page down and they do not fetch new data by themselves.
          </div>
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
            Click a chart point or bucket card to open the exact source links behind that bucket and filter Ranked Signals to the same time
            window.
          </div>
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
            Source Mix works the same way: click GitHub, Reddit, YouTube, Firecrawl, or Google Trends and the monitor narrows too.
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function GemHuntPanel({
  isHunting,
  onHunt,
  query,
  result,
}: {
  isHunting: boolean;
  onHunt: () => void;
  query: string;
  result: GemHuntResult | null;
}) {
  const attempts = result?.attempts ?? [];
  const winningQuery = result?.winningQuery ?? "";
  const winningAttempt = result?.attempts.find((attempt) => attempt.query === result.winningQuery) ?? result?.attempts[0] ?? null;

  return (
    <Card className="rounded-lg border border-foreground/10 bg-white/88 shadow-sm dark:bg-[#151b17]/95">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4 pb-2">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="size-4 text-emerald-700 dark:text-emerald-300" />
            Gem Hunt Loop
          </CardTitle>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
            When the table is mostly emerging noise, Hunt Gems tries related live searches from the current seed and stops when a signal
            crosses the hidden-gem rule: score 70+ with saturation 45 or lower.
          </p>
        </div>
        <Button
          className="rounded-lg bg-[#17231f] text-white hover:bg-[#253b35]"
          disabled={isHunting}
          onClick={onHunt}
          type="button"
        >
          {isHunting ? <RefreshCw className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {isHunting ? "Hunting" : "Hunt Gems"}
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3 px-4 pb-4 xl:grid-cols-[0.8fr_1.2fr]">
        <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Current Push</div>
          {result ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge className={cn("rounded-md", result.foundGem ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900")}>
                  {result.foundGem ? "Gem found" : "Best angle so far"}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  Round {result.round + 1} · {result.attempts.length} live attempts
                </span>
              </div>
              <div className="mt-3 text-sm font-semibold">{result.winningQuery}</div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {winningAttempt
                  ? `${winningAttempt.hiddenGemCount} hidden gems, ${winningAttempt.signalCount} signals, ${winningAttempt.sourceCount} source types.`
                  : "No live attempts returned enough signal yet."}
              </p>
            </>
          ) : (
            <>
              <div className="mt-2 text-sm font-semibold">{query}</div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                This does not inject preset trends. It changes the search angle with generic discovery modifiers such as source, pain, and
                builder intent, then re-ranks the live results.
              </p>
            </>
          )}
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {attempts.length > 0 ? (
            attempts.map((attempt) => (
              <div
                className={cn(
                  "rounded-lg border p-3 text-xs",
                  attempt.query === winningQuery
                    ? "border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-500/10"
                    : "border-border bg-[#f7f5ef] dark:bg-[#101411]",
                )}
                key={attempt.id}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold">{attempt.angle}</div>
                    <div className="mt-1 truncate text-muted-foreground" title={attempt.query}>
                      {attempt.query}
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold">{attempt.gemIndex}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge className="rounded-md bg-white text-foreground dark:bg-[#151b17]" variant="secondary">
                    {attempt.hiddenGemCount} gems
                  </Badge>
                  <Badge className="rounded-md bg-white text-foreground dark:bg-[#151b17]" variant="secondary">
                    {attempt.signalCount} signals
                  </Badge>
                  <Badge className="rounded-md bg-white text-foreground dark:bg-[#151b17]" variant="secondary">
                    top {attempt.topScore}
                  </Badge>
                </div>
                {attempt.topTitle ? <div className="mt-2 line-clamp-2 text-muted-foreground">{attempt.topTitle}</div> : null}
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-[#f7f5ef] p-3 text-xs leading-5 text-muted-foreground dark:bg-[#101411] md:col-span-2">
              Press Hunt Gems when Ranked Signals is full of emerging ideas. The app will push through a small live search sequence and
              replace the dashboard with the strongest angle it finds.
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function DashboardNav({
  activeSection,
  layout = "desktop",
  onNavigate,
}: {
  activeSection: WorkspaceTarget;
  layout?: "desktop" | "mobile";
  onNavigate: (target: WorkspaceTarget) => void;
}) {
  const isMobile = layout === "mobile";

  return (
    <nav
      aria-label="Dashboard sections"
      className={cn(isMobile ? "flex gap-2 overflow-x-auto pb-1" : "space-y-1")}
    >
      {productCopy.navigation.map((item) => {
        const isActive = activeSection === item.target;

        return (
          <button
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 text-left text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-ring",
              isMobile
                ? "h-9 shrink-0 rounded-lg border border-border bg-white/80 px-3 shadow-sm dark:bg-[#151b17]"
                : "h-10 w-full rounded-lg px-3",
              isActive
                ? "border-teal-300 bg-white text-foreground shadow-sm dark:bg-[#101411]"
                : "text-muted-foreground hover:bg-white/70 hover:text-foreground dark:hover:bg-[#101411]",
            )}
            data-section={item.target}
            key={item.target}
            onClick={() => onNavigate(item.target as WorkspaceTarget)}
            type="button"
          >
            <item.icon className="size-4 shrink-0" />
            <span className="whitespace-nowrap">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function SourceFilterTabs({
  onChange,
  sourceFilter,
}: {
  onChange: (source: SourceFilter) => void;
  sourceFilter: SourceFilter;
}) {
  return (
    <Tabs className="max-w-full" onValueChange={(value) => onChange(value as SourceFilter)} value={sourceFilter}>
      <div className="max-w-full overflow-x-auto pb-1">
        <TabsList className="w-max rounded-lg">
          {sourceFilterOptions.map((source) => (
            <TabsTrigger className="rounded-md" key={source} value={source}>
              {source === "all" ? "All" : sourceLabel(source)}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}

function SignalTable({
  signals,
  selectedId,
  onSelect,
}: {
  signals: ScoredSignal[];
  selectedId: string;
  onSelect: (signal: ScoredSignal) => void;
}) {
  const [contextMenu, setContextMenu] = useState<{
    signal: ScoredSignal;
    x: number;
    y: number;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!contextMenu) {
      return;
    }

    function closeMenu() {
      setContextMenu(null);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
      }
    }

    window.addEventListener("click", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [contextMenu]);

  function openSource(signal: ScoredSignal) {
    setContextMenu(null);
    const opened = window.open(signal.url, "_blank");

    if (opened) {
      opened.opener = null;
      return;
    }

    window.location.assign(signal.url);
  }

  async function copySourceLink(signal: ScoredSignal) {
    await navigator.clipboard?.writeText(signal.url);
    setCopiedId(signal.id);
    window.setTimeout(() => setCopiedId(null), 1400);
  }

  function openContextMenu(event: React.MouseEvent<HTMLButtonElement>, signal: ScoredSignal) {
    event.preventDefault();
    onSelect(signal);

    setContextMenu({
      signal,
      x: Math.min(event.clientX, window.innerWidth - 224),
      y: Math.min(event.clientY, window.innerHeight - 132),
    });
  }

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-border bg-white/86 dark:bg-[#151b17]/95">
        <div className="grid grid-cols-[64px_1.4fr_0.7fr_0.7fr_0.7fr_88px] border-b bg-muted/45 px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground max-xl:grid-cols-[60px_1fr_92px]">
          <div>Score</div>
          <div>Signal</div>
          <div className="max-xl:hidden">Source</div>
          <div className="max-xl:hidden">Velocity</div>
          <div className="max-xl:hidden">Saturation</div>
          <div>Class</div>
        </div>
        {signals.length > 0 ? (
          signals.map((signal) => (
            <button
              aria-label={`${signal.title}. Double click to open source, right click for source actions.`}
              data-signal-id={signal.id}
              key={signal.id}
              className={cn(
                "grid w-full grid-cols-[64px_1.4fr_0.7fr_0.7fr_0.7fr_88px] items-center gap-0 border-b px-4 py-3 text-left transition hover:bg-amber-50/55 dark:hover:bg-amber-300/10 max-xl:grid-cols-[60px_1fr_92px]",
                selectedId === signal.id && "bg-teal-50/85 dark:bg-teal-400/10",
              )}
              onClick={() => onSelect(signal)}
              onContextMenu={(event) => openContextMenu(event, signal)}
              onDoubleClick={() => openSource(signal)}
              title="Double click to open source. Right click for source actions."
              type="button"
            >
              <div className="font-mono text-lg font-semibold">{signal.score}</div>
              <div className="min-w-0 pr-4">
                <div className="truncate text-sm font-semibold">{signal.title}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {signal.tags.slice(0, 3).map((tag) => (
                    <Badge key={tag} className="rounded-md bg-zinc-100 text-[11px] text-zinc-700" variant="secondary">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm max-xl:hidden">
                <SourceMark source={signal.source} />
                {sourceLabel(signal.source)}
              </div>
              <div className="max-xl:hidden">
                <Progress value={signal.metrics.velocity} className="h-2 rounded-sm" />
              </div>
              <div className="max-xl:hidden">
                <Progress value={signal.metrics.saturation} className="h-2 rounded-sm" />
              </div>
              <Badge className={cn("rounded-md border text-[11px]", classificationTone(signal.classification))} variant="outline">
                {signal.classification}
              </Badge>
            </button>
          ))
        ) : (
          <div className="px-4 py-8 text-sm text-muted-foreground">
            No ranked signals in this monitor slice. Pick a different time bucket or clear the monitor filter.
          </div>
        )}
      </div>

      {contextMenu ? (
        <div
          aria-label="Signal source actions"
          className="fixed z-[70] w-56 overflow-hidden rounded-lg border border-border bg-white p-1 text-sm shadow-xl dark:bg-[#151b17]"
          data-signal-context-menu
          onClick={(event) => event.stopPropagation()}
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <div className="border-b px-3 py-2">
            <div className="truncate font-semibold">{contextMenu.signal.title}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{sourceLabel(contextMenu.signal.source)}</div>
          </div>
          <button
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-muted"
            onClick={() => openSource(contextMenu.signal)}
            role="menuitem"
            type="button"
          >
            <ArrowUpRight className="size-4" />
            Open source
          </button>
          <button
            className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-muted"
            onClick={() => void copySourceLink(contextMenu.signal)}
            role="menuitem"
            type="button"
          >
            <Copy className="size-4" />
            {copiedId === contextMenu.signal.id ? "Copied" : "Copy link"}
          </button>
        </div>
      ) : null}
    </>
  );
}

function RelatedToolLinks({ links }: { links?: ScoredSignal["relatedLinks"] }) {
  if (!links?.length) {
    return null;
  }

  return (
    <section className="rounded-lg border border-border bg-white/88 p-4 dark:bg-[#151b17]/95">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Direct Tool Links</h3>
        <Badge className="rounded-md bg-teal-100 text-teal-900" variant="secondary">
          {links.length} found
        </Badge>
      </div>
      <div className="grid gap-2">
        {links.map((link) => (
          <Button asChild className="h-auto justify-between rounded-lg py-2" key={link.url} variant="outline">
            <a href={link.url} rel="noreferrer" target="_blank">
              <span className="truncate">{link.title}</span>
              <ArrowUpRight className="size-4 shrink-0" />
            </a>
          </Button>
        ))}
      </div>
    </section>
  );
}

function ThumbnailStudio({
  imageUrl,
  isGeneratingImage,
  onCtaChange,
  onFormatChange,
  onGenerateImage,
  onHeadlineChange,
  selected,
  thumbnailCta,
  thumbnailFormat,
  thumbnailHeadline,
}: {
  imageUrl: string | null;
  isGeneratingImage: boolean;
  onCtaChange: (value: string) => void;
  onFormatChange: (format: ThumbnailFormat) => void;
  onGenerateImage: () => void;
  onHeadlineChange: (value: string) => void;
  selected: ScoredSignal;
  thumbnailCta: string;
  thumbnailFormat: ThumbnailFormat;
  thumbnailHeadline: string;
}) {
  const previewShape = {
    landscape: "aspect-[16/9]",
    portrait: "aspect-[9/16] max-w-[220px]",
    square: "aspect-square max-w-[260px]",
  }[thumbnailFormat];
  const promptPreview = createThumbnailPrompt(selected, {
    cta: thumbnailCta,
    format: thumbnailFormat,
    headline: thumbnailHeadline,
  });

  function downloadImage() {
    if (!imageUrl) {
      return;
    }

    const extension = imageUrl.startsWith("data:image/svg") ? "svg" : "png";
    const link = document.createElement("a");
    link.href = imageUrl;
    link.download = `${slugifyFilename(selected.title) || "hidden-gem"}-${thumbnailFormat}.${extension}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-white/88 p-4 dark:bg-[#151b17]/95">
      <div className="mb-4 min-w-0">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ImageIcon className="size-4 text-teal-700" />
            Thumbnail Studio
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Create the post or video cover for this trend, then download it.
          </p>
        </div>
      </div>

      <div className="grid gap-4">
        <Button
          className="h-10 w-full justify-center rounded-md bg-[#17231f] text-white hover:bg-[#253b35]"
          disabled={isGeneratingImage}
          onClick={onGenerateImage}
          type="button"
        >
          <WandSparkles className={cn("size-4", isGeneratingImage && "animate-pulse")} />
          {isGeneratingImage ? "Generating" : "Generate"}
        </Button>

        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            <Type className="size-3.5" />
            Format
          </div>
          <div className="grid grid-cols-1 gap-2">
            {thumbnailFormats.map((format) => (
              <button
                className={cn(
                  "min-w-0 rounded-lg border p-2 text-left text-xs transition hover:border-teal-300 hover:bg-teal-50",
                  thumbnailFormat === format.value ? "border-teal-400 bg-teal-50 dark:bg-teal-400/10" : "border-border bg-[#f7f5ef] dark:bg-[#101411]",
                )}
                key={format.value}
                onClick={() => onFormatChange(format.value)}
                type="button"
              >
                <span className="block truncate font-semibold">{format.label}</span>
                <span className="mt-1 block text-[11px] text-muted-foreground">{format.size}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="grid gap-2 text-sm font-medium">
          Headline
          <Textarea
            className="min-h-20 rounded-lg bg-white text-sm dark:bg-[#101411]"
            maxLength={120}
            onChange={(event) => onHeadlineChange(event.target.value)}
            value={thumbnailHeadline}
          />
        </label>

        <label className="grid gap-2 text-sm font-medium">
          CTA
          <Input
            className="rounded-lg bg-white dark:bg-[#101411]"
            maxLength={80}
            onChange={(event) => onCtaChange(event.target.value)}
            value={thumbnailCta}
          />
        </label>

        {imageUrl ? (
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Generated thumbnail</span>
              <Button className="rounded-md" onClick={downloadImage} size="sm" type="button">
                <Download className="size-3.5" />
                Download
              </Button>
            </div>
            <div className={cn("relative mx-auto w-full overflow-hidden rounded-lg border bg-white dark:bg-[#151b17]", previewShape)}>
              <Image
                alt={`Generated thumbnail for ${selected.title}`}
                className="object-cover"
                fill
                sizes="(max-width: 768px) 100vw, 360px"
                src={imageUrl}
                unoptimized
              />
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-border bg-[#f7f5ef] p-3 text-xs leading-5 text-muted-foreground dark:bg-[#101411]">
            No thumbnail yet. Pick a format, tweak the headline/CTA, then generate.
          </div>
        )}

        <details className="rounded-lg border border-border bg-[#16231f] text-emerald-50">
          <summary className="cursor-pointer px-3 py-2 text-xs font-semibold">Image prompt</summary>
          <p className="border-t border-white/10 px-3 py-3 text-xs leading-5 text-emerald-50/86">{promptPreview}</p>
        </details>

        <div>
          <div className="mb-2 text-sm font-semibold">Post Copy</div>
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded-md bg-[#16231f] p-3 text-xs leading-5 text-emerald-50 [overflow-wrap:anywhere]">
            {createSkoolPost(selected)}
          </pre>
        </div>
      </div>
    </section>
  );
}

function SourceMixPanel({
  id,
  isChartReady,
  onSourceSelect,
  report,
  sourceFilter,
}: {
  id?: string;
  isChartReady: boolean;
  onSourceSelect: (source: SignalSource) => void;
  report: TrendReport;
  sourceFilter: SourceFilter;
}) {
  return (
    <Card id={id} className="scroll-mt-32 rounded-lg border border-foreground/10 bg-white/90 shadow-sm dark:bg-[#151b17]/95">
      <CardHeader className="px-4 pb-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Globe2 className="size-4" />
          Source Mix
        </CardTitle>
        <p className="text-xs text-muted-foreground">Click a source to filter Ranked Signals to that channel.</p>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="h-48">
          {isChartReady ? (
            <MeasuredChart>
              {({ height, width }) => (
                <BarChart
                  data={report.sourceBreakdown}
                  height={height}
                  onClick={(state: unknown) => {
                    const payload = state as { activePayload?: Array<{ payload?: { source?: SignalSource } }> };
                    const source = payload.activePayload?.[0]?.payload?.source;

                    if (source) {
                      onSourceSelect(source);
                    }
                  }}
                  width={width}
                >
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="source" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickFormatter={sourceLabel} />
                  <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} width={34} />
                  <ChartTooltip />
                  <Bar cursor="pointer" dataKey="averageScore" radius={[6, 6, 0, 0]}>
                    {report.sourceBreakdown.map((entry) => (
                      <Cell fill={sourceColors[entry.source]} key={entry.source} />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </MeasuredChart>
          ) : (
            <div className="h-full rounded-lg bg-muted/60" />
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
          {report.sourceBreakdown.map((entry) => (
            <button
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-lg border p-2 text-left text-xs transition hover:border-teal-300 hover:bg-teal-50",
                sourceFilter === entry.source ? "border-teal-400 bg-teal-50 dark:bg-teal-400/10" : "border-border bg-[#f7f5ef] dark:bg-[#101411]",
              )}
              key={entry.source}
              onClick={() => onSourceSelect(entry.source)}
              type="button"
            >
              <SourceMark source={entry.source} />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{sourceLabel(entry.source)}</span>
                <span className="block text-muted-foreground">{entry.count} signals</span>
              </span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function VelocityMonitorPanel({
  id,
  isChartReady,
  monitorData,
  onBucketSelect,
  onRangeChange,
  query,
  range,
  selectedBucketId,
  sourceFilter,
  signals,
  totalHiddenGemCount,
}: {
  id?: string;
  isChartReady: boolean;
  monitorData: MonitorBucket[];
  onBucketSelect: (bucket: MonitorBucket) => void;
  onRangeChange: (range: MonitorRange) => void;
  query: string;
  selectedBucketId: string | null;
  sourceFilter: SourceFilter;
  signals: ScoredSignal[];
  totalHiddenGemCount: number;
  range: MonitorRange;
}) {
  const [detailsBucketId, setDetailsBucketId] = useState<string | null>(null);
  const selectedBucket = monitorData.find((bucket) => bucket.id === selectedBucketId) ?? null;
  const detailsBucket = monitorData.find((bucket) => bucket.id === detailsBucketId) ?? null;
  const sourceScope = sourceFilter === "all" ? "all sources" : `${sourceLabel(sourceFilter)} only`;
  const detailsSignals = detailsBucket
    ? signals.filter((signal) => detailsBucket.signalIds.includes(signal.id))
    : [];
  const detailsSourceCounts = detailsSignals.reduce<Array<{ count: number; source: SignalSource }>>((counts, signal) => {
    const existing = counts.find((item) => item.source === signal.source);

    if (existing) {
      existing.count += 1;
      return counts;
    }

    return [...counts, { count: 1, source: signal.source }];
  }, []);

  function openBucketDetails(bucket: MonitorBucket) {
    onBucketSelect(bucket);
    setDetailsBucketId(bucket.id);
  }

  return (
    <>
      <Card id={id} className="scroll-mt-32 rounded-lg border border-foreground/10 bg-white/90 shadow-sm dark:bg-[#151b17]/95">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4 pb-0">
          <div className="min-w-0 flex-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="size-4" />
              Velocity Monitor
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              Represents collected source links for the active search. Click a chart point or bucket card to inspect the exact sources.
            </p>
          </div>
          <Tabs onValueChange={(value) => onRangeChange(value as MonitorRange)} value={range}>
            <TabsList className="rounded-lg">
              {(["24h", "7d", "30d"] as const).map((value) => (
                <TabsTrigger className="rounded-md" key={value} value={value}>
                  {value}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="mb-3 grid gap-2 text-xs md:grid-cols-3">
            <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
              <div className="font-semibold text-foreground">Watching</div>
              <div className="mt-1 truncate text-muted-foreground" title={query}>
                &ldquo;{query}&rdquo;
              </div>
            </div>
            <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
              <div className="font-semibold text-foreground">Scope</div>
              <div className="mt-1 text-muted-foreground">{sourceScope}</div>
            </div>
            <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
              <div className="font-semibold text-foreground">Crowding</div>
              <div className="mt-1 text-muted-foreground">
                Average saturation of source links in the bucket. 0 = uncrowded, 100 = mainstream.
              </div>
            </div>
          </div>
          <div className="h-64">
            {isChartReady ? (
              <MeasuredChart>
                {({ height, width }) => (
                  <ComposedChart
                    data={monitorData}
                    height={height}
                    onClick={(state: unknown) => {
                      const payload = state as { activePayload?: Array<{ payload?: MonitorBucket }> };
                      const bucket = payload.activePayload?.[0]?.payload;

                      if (bucket) {
                        openBucketDetails(bucket);
                      }
                    }}
                    width={width}
                  >
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} />
                    <YAxis yAxisId="count" allowDecimals={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickLine={false} width={34} />
                    <YAxis
                      yAxisId="score"
                      domain={[0, 100]}
                      hide
                      orientation="right"
                      tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                      tickLine={false}
                    />
                    <ChartTooltip content={<MonitorTooltip query={query} sourceScope={sourceScope} />} />
                    <Area
                      cursor="pointer"
                      dataKey="signals"
                      fill="#f59e0b"
                      fillOpacity={0.13}
                      name="Source links"
                      stroke="#f59e0b"
                      strokeWidth={2}
                      yAxisId="count"
                    />
                    <Line
                      cursor="pointer"
                      dataKey="gems"
                      name="Hidden gems"
                      stroke="#0d9488"
                      strokeWidth={3}
                      type="monotone"
                      yAxisId="count"
                    />
                    <Line
                      cursor="pointer"
                      dataKey="crowding"
                      name="Average crowding"
                      stroke="#e11d48"
                      strokeDasharray="6 5"
                      strokeWidth={2}
                      type="monotone"
                      yAxisId="score"
                    />
                  </ComposedChart>
                )}
              </MeasuredChart>
            ) : (
              <div className="h-full rounded-lg bg-muted/60" />
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge className="rounded-md bg-teal-100 text-teal-900" variant="secondary">
              {totalHiddenGemCount} hidden gems in this monitor filter
            </Badge>
            <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-900">Orange = source links collected</span>
            <span className="rounded-md bg-teal-50 px-2 py-1 text-teal-900">Teal = hidden gems</span>
            <span className="rounded-md bg-rose-50 px-2 py-1 text-rose-800">Red = average saturation/crowding</span>
            {selectedBucket ? (
              <span className="rounded-md bg-white px-2 py-1 text-foreground dark:bg-[#101411]">
                Showing {selectedBucket.signalIds.length} source links from {selectedBucket.label}
              </span>
            ) : null}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {monitorData.map((bucket) => (
              <button
                className={cn(
                  "rounded-lg border p-2 text-left text-xs transition hover:border-teal-300 hover:bg-teal-50",
                  selectedBucketId === bucket.id ? "border-teal-400 bg-teal-50 dark:bg-teal-400/10" : "border-border bg-[#f7f5ef] dark:bg-[#101411]",
                )}
                key={bucket.id}
                onClick={() => openBucketDetails(bucket)}
                type="button"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{bucket.label}</span>
                  <span className="font-mono text-muted-foreground">{bucket.signals} links</span>
                </div>
                <div className="mt-1 text-muted-foreground">
                  {bucket.gems} hidden gems · {bucket.crowding || 0}/100 crowding
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(detailsBucket)} onOpenChange={(open) => !open && setDetailsBucketId(null)}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-3xl overflow-hidden p-0">
          <DialogHeader className="border-b bg-[#ebe7db] px-4 py-4 pr-12 dark:bg-[#151b17]">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <TrendingUp className="size-4" />
              {detailsBucket?.label ?? "Bucket"} Sources
            </DialogTitle>
            <DialogDescription>
              {detailsBucket
                ? `${detailsBucket.signals} source links from "${query}" in ${sourceScope}. Average crowding is ${detailsBucket.crowding || 0}/100.`
                : "Collected source links for this monitor bucket."}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[calc(100dvh-9rem)] bg-[#f7f5ef] dark:bg-[#101411]">
            <div className="space-y-3 p-4">
              <div className="grid gap-2 text-xs sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-white/80 p-3 dark:bg-[#151b17]">
                  <div className="font-semibold text-foreground">{detailsBucket?.signals ?? 0} source links</div>
                  <div className="mt-1 text-muted-foreground">Each link is one collected source row.</div>
                </div>
                <div className="rounded-lg border border-border bg-white/80 p-3 dark:bg-[#151b17]">
                  <div className="font-semibold text-foreground">{detailsBucket?.gems ?? 0} hidden gems</div>
                  <div className="mt-1 text-muted-foreground">Score 70+ and saturation 45 or lower.</div>
                </div>
                <div className="rounded-lg border border-border bg-white/80 p-3 dark:bg-[#151b17]">
                  <div className="font-semibold text-foreground">{detailsBucket?.crowding ?? 0}/100 crowding</div>
                  <div className="mt-1 text-muted-foreground">Average saturation across this bucket.</div>
                </div>
              </div>
              {detailsSourceCounts.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {detailsSourceCounts.map((item) => (
                    <Badge className="rounded-md bg-white text-foreground dark:bg-[#151b17]" key={item.source} variant="secondary">
                      {sourceLabel(item.source)} · {item.count}
                    </Badge>
                  ))}
                </div>
              ) : null}
              <div className="space-y-2">
                {detailsSignals.length > 0 ? (
                  detailsSignals.map((signal) => (
                    <div className="rounded-lg border border-border bg-white/88 p-3 dark:bg-[#151b17]" key={signal.id}>
                      <div className="flex flex-wrap items-start gap-3">
                        <SourceMark source={signal.source} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold leading-tight">{signal.title}</h3>
                            <Badge className={cn("rounded-md border text-[11px]", classificationTone(signal.classification))} variant="outline">
                              {signal.classification}
                            </Badge>
                          </div>
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{cleanDisplayText(signal.summary)}</p>
                          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                            <span>Score {signal.score}/100</span>
                            <span>Velocity {signal.metrics.velocity}</span>
                            <span>Saturation {signal.metrics.saturation}</span>
                            <span>{sourceLabel(signal.source)}</span>
                          </div>
                        </div>
                        <Button asChild className="rounded-md" size="sm" variant="outline">
                          <a href={signal.url} rel="noreferrer" target="_blank">
                            Open source
                            <ArrowUpRight className="size-3.5" />
                          </a>
                        </Button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-border bg-white/80 p-4 text-sm text-muted-foreground dark:bg-[#151b17]">
                    No source links landed in this bucket.
                  </div>
                )}
              </div>
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </>
  );
}

function MonitorTooltip({
  active,
  payload,
  query,
  sourceScope,
}: {
  active?: boolean;
  payload?: Array<{ payload?: MonitorBucket }>;
  query: string;
  sourceScope: string;
}) {
  const bucket = payload?.[0]?.payload;

  if (!active || !bucket) {
    return null;
  }

  return (
    <div className="max-w-72 rounded-lg border border-border bg-white p-3 text-xs shadow-xl dark:bg-[#151b17]">
      <div className="font-semibold">{bucket.label}</div>
      <div className="mt-1 text-muted-foreground">
        &ldquo;{query}&rdquo; · {sourceScope}
      </div>
      <div className="mt-2 grid gap-1 text-muted-foreground">
        <span>
          <strong className="text-teal-700">{bucket.gems}</strong> hidden gems
        </span>
        <span>
          <strong className="text-amber-700">{bucket.signals}</strong> source links
        </span>
        <span>
          <strong className="text-rose-700">{bucket.crowding || 0}/100</strong> average saturation
        </span>
      </div>
      {bucket.topTitles.length > 0 ? (
        <div className="mt-2 border-t pt-2">
          {bucket.topTitles.map((title) => (
            <div className="truncate text-foreground" key={title}>
              {title}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2 text-muted-foreground">No signals landed in this bucket.</div>
      )}
    </div>
  );
}

function Inspector({
  selected,
  imageUrl,
  isGeneratingImage,
  onGenerateImage,
  onThumbnailCtaChange,
  onThumbnailFormatChange,
  onThumbnailHeadlineChange,
  thumbnailCta,
  thumbnailFormat,
  thumbnailHeadline,
}: {
  selected: ScoredSignal;
  imageUrl: string | null;
  isGeneratingImage: boolean;
  onGenerateImage: () => void;
  onThumbnailCtaChange: (value: string) => void;
  onThumbnailFormatChange: (format: ThumbnailFormat) => void;
  onThumbnailHeadlineChange: (value: string) => void;
  thumbnailCta: string;
  thumbnailFormat: ThumbnailFormat;
  thumbnailHeadline: string;
}) {
  const [isChartReady, setIsChartReady] = useState(false);
  const radar = [
    { metric: "Velocity", value: selected.metrics.velocity },
    { metric: "Fresh", value: selected.metrics.freshness },
    { metric: "Novel", value: selected.metrics.novelty },
    { metric: "Engage", value: selected.metrics.engagement },
    { metric: "Authority", value: selected.metrics.authority },
    { metric: "Scarce", value: 100 - selected.metrics.saturation },
  ];

  useEffect(() => {
    const timer = window.setTimeout(() => setIsChartReady(true), 120);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <aside className="flex min-h-0 flex-col overflow-x-hidden border-l border-border bg-[#f7f5ef]/96 dark:bg-[#101411]/96 xl:h-screen max-lg:border-l-0 max-lg:border-t">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <PanelRight className="size-4" />
          <span className="text-sm font-semibold">Signal Inspector</span>
        </div>
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                aria-label="Generate thumbnail for selected signal"
                className="h-8 rounded-md"
                disabled={isGeneratingImage}
                onClick={onGenerateImage}
                size="sm"
                type="button"
                variant="outline"
              >
                <WandSparkles className={cn("size-3.5", isGeneratingImage && "animate-pulse")} />
                <span>{isGeneratingImage ? "Generating" : "Generate"}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Generate thumbnail</TooltipContent>
          </Tooltip>
          <Badge className="rounded-md border-emerald-300 bg-emerald-50 text-emerald-800" variant="outline">
            {selected.score}/100
          </Badge>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1 overflow-x-hidden">
        <div className="w-full max-w-full space-y-4 overflow-x-hidden p-4">
          <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-white/88 p-4 dark:bg-[#151b17]/95">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-3 flex items-center gap-2">
                  <SourceMark source={selected.source} />
                  <span className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                    {sourceLabel(selected.source)}
                  </span>
                </div>
                <h2 className="break-words text-xl font-semibold leading-tight [overflow-wrap:anywhere]">
                  {cleanDisplayText(selected.title)}
                </h2>
                <p className="mt-3 break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
                  {cleanDisplayText(selected.summary)}
                </p>
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button asChild size="icon" variant="outline">
                    <a href={selected.url} rel="noreferrer" target="_blank">
                      <ArrowUpRight className="size-4" />
                    </a>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Open source</TooltipContent>
              </Tooltip>
            </div>
          </section>

          <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-white/88 p-4 dark:bg-[#151b17]/95">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Gem Radar</h3>
              <span className="font-mono text-xs text-muted-foreground">{formatDate(selected.discoveredAt)}</span>
            </div>
            <div className="h-56">
              {isChartReady ? (
                <MeasuredChart>
                  {({ height, width }) => (
                    <RadarChart data={radar} height={height} outerRadius="68%" width={width}>
                      <PolarGrid stroke="var(--border)" />
                      <PolarAngleAxis dataKey="metric" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                      <Radar dataKey="value" fill="#0d9488" fillOpacity={0.23} stroke="#0d9488" strokeWidth={2} />
                    </RadarChart>
                  )}
                </MeasuredChart>
              ) : (
                <div className="h-full rounded-lg bg-muted/60" />
              )}
            </div>
          </section>

          <section className="rounded-lg border border-border bg-white/88 p-4 dark:bg-[#151b17]/95">
            <h3 className="mb-3 text-sm font-semibold">Evidence</h3>
            <div className="space-y-3">
              {selected.evidence.map((item) => (
                <div key={item} className="flex gap-2 text-sm leading-5 text-muted-foreground">
                  <BadgeCheck className="mt-0.5 size-4 shrink-0 text-teal-700" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>

          <RelatedToolLinks links={selected.relatedLinks} />

          <ThumbnailStudio
            imageUrl={imageUrl}
            isGeneratingImage={isGeneratingImage}
            onCtaChange={onThumbnailCtaChange}
            onFormatChange={onThumbnailFormatChange}
            onGenerateImage={onGenerateImage}
            onHeadlineChange={onThumbnailHeadlineChange}
            selected={selected}
            thumbnailCta={thumbnailCta}
            thumbnailFormat={thumbnailFormat}
            thumbnailHeadline={thumbnailHeadline}
          />
        </div>
      </ScrollArea>
    </aside>
  );
}

function RichChatMessage({ content, role }: ChatMessage) {
  const isUser = role === "user";

  return (
    <div
      className={cn(
        "rounded-lg px-3 py-2 text-sm leading-6",
        isUser ? "ml-8 bg-[#17231f] text-white" : "mr-8 border border-border bg-white text-foreground dark:bg-[#151b17]",
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
            <a className={cn("font-medium underline underline-offset-4", isUser ? "text-white" : "text-teal-800")} href={href} rel="noreferrer" target="_blank">
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className={cn("my-2 border-l-2 pl-3 italic", isUser ? "border-white/40" : "border-teal-500 text-muted-foreground")}>
              {children}
            </blockquote>
          ),
          code: ({ children }) => (
            <code className={cn("rounded px-1 py-0.5 font-mono text-[0.85em]", isUser ? "bg-white/12 text-white" : "bg-muted text-foreground")}>
              {children}
            </code>
          ),
          h1: ({ children }) => <h1 className="mb-2 mt-1 text-lg font-semibold leading-tight">{children}</h1>,
          h2: ({ children }) => <h2 className="mb-2 mt-1 text-base font-semibold leading-tight">{children}</h2>,
          h3: ({ children }) => <h3 className="mb-1.5 mt-2 text-sm font-semibold leading-tight">{children}</h3>,
          li: ({ children }) => <li className="pl-1">{children}</li>,
          ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
          p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
          pre: ({ children }) => (
            <pre className={cn("my-2 overflow-auto rounded-lg p-3 text-xs leading-5", isUser ? "bg-white/12" : "bg-[#16231f] text-emerald-50")}>
              {children}
            </pre>
          ),
          strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
          ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

function TrendbotChat({ selected }: { selected: ScoredSignal }) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: `Trendbot is watching ${selected.title}. Ask for a hook, validation plan, or publish brief.`,
    },
  ]);
  const [input, setInput] = useState("Give me the best 60-second Loom story for this signal.");
  const [isSending, setIsSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function sendMessage() {
    const trimmed = input.trim();

    if (!trimmed || isSending) {
      return;
    }

    setInput("");
    setMessages((current) => [...current, { role: "user", content: trimmed }]);
    setIsSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: `${trimmed}\n\nSelected signal: ${JSON.stringify(selected)}`,
        }),
      });
      const payload = (await response.json()) as { answer?: string; error?: string };

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: payload.answer ?? payload.error ?? "No answer returned.",
        },
      ]);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Card className="rounded-lg border border-foreground/10 bg-white/90 shadow-sm dark:bg-[#151b17]/95">
      <CardHeader className="flex-row items-center justify-between px-4 pb-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bot className="size-4" />
            {productCopy.chatName}
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">{productCopy.chatDescription}</p>
        </div>
        <Badge className="rounded-md bg-teal-100 text-teal-900" variant="secondary">
          ready
        </Badge>
      </CardHeader>
      <CardContent className="px-4">
        <ScrollArea className="h-64 rounded-lg border bg-[#f7f5ef] p-3 dark:bg-[#101411]">
          <div className="space-y-3 pr-3">
            {messages.map((message, index) => (
              <RichChatMessage content={message.content} key={`${message.role}-${index}`} role={message.role} />
            ))}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>
        <div className="mt-3 flex gap-2">
          <Textarea
            className="min-h-20 rounded-lg bg-white dark:bg-[#101411]"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                void sendMessage();
              }
            }}
            value={input}
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button aria-label="Send chat message" className="h-20 rounded-lg" disabled={isSending} onClick={sendMessage} size="icon">
                <MessageSquareText className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Send</TooltipContent>
          </Tooltip>
        </div>
      </CardContent>
    </Card>
  );
}

function ProductionSettings({ report, framed = true }: { report: TrendReport; framed?: boolean }) {
  const content = (
    <>
      <CardHeader className="px-4 pb-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="size-4" />
          Production Settings
        </CardTitle>
        <p className="text-xs text-muted-foreground">Models and source mode for the public competition build.</p>
      </CardHeader>
      <CardContent className="grid gap-3 px-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Chat model", DEFAULT_CHAT_MODEL],
          ["Image model", DEFAULT_IMAGE_MODEL],
          ["Report mode", report.mode],
          ["Deploy target", "Vercel production"],
        ].map(([label, value]) => (
          <div className="rounded-lg border border-border bg-[#f7f5ef] p-3 dark:bg-[#101411]" key={label}>
            <div className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
            <div className="mt-2 break-words font-mono text-sm font-semibold">{value}</div>
          </div>
        ))}
      </CardContent>
    </>
  );

  if (!framed) {
    return <div className="rounded-lg border border-border bg-white/90 dark:bg-[#151b17]/95">{content}</div>;
  }

  return <Card className="rounded-lg border border-foreground/10 bg-white/90 shadow-sm dark:bg-[#151b17]/95">{content}</Card>;
}

function WorkspaceWindow({
  activeWorkspace,
  filteredSignals,
  imageUrl,
  isChartReady,
  isGeneratingImage,
  monitorData,
  monitorRange,
  monitorSignals,
  onClose,
  onMonitorBucketSelect,
  onGenerateImage,
  onJumpToDashboard,
  onMonitorRangeChange,
  onSelect,
  onSourceSelect,
  onThumbnailCtaChange,
  onThumbnailFormatChange,
  onThumbnailHeadlineChange,
  query,
  report,
  selected,
  selectedId,
  selectedMonitorBucketId,
  setSourceFilter,
  sourceFilter,
  thumbnailCta,
  thumbnailFormat,
  thumbnailHeadline,
}: {
  activeWorkspace: WorkspaceTarget | null;
  filteredSignals: ScoredSignal[];
  imageUrl: string | null;
  isChartReady: boolean;
  isGeneratingImage: boolean;
  monitorData: MonitorBucket[];
  monitorRange: MonitorRange;
  monitorSignals: ScoredSignal[];
  onClose: () => void;
  onGenerateImage: () => void;
  onJumpToDashboard: (target: WorkspaceTarget) => void;
  onMonitorBucketSelect: (bucket: MonitorBucket) => void;
  onMonitorRangeChange: (range: MonitorRange) => void;
  onSelect: (signal: ScoredSignal) => void;
  onSourceSelect: (source: SignalSource) => void;
  onThumbnailCtaChange: (value: string) => void;
  onThumbnailFormatChange: (format: ThumbnailFormat) => void;
  onThumbnailHeadlineChange: (value: string) => void;
  query: string;
  report: TrendReport;
  selected: ScoredSignal;
  selectedId: string;
  selectedMonitorBucketId: string | null;
  setSourceFilter: (source: SourceFilter) => void;
  sourceFilter: SourceFilter;
  thumbnailCta: string;
  thumbnailFormat: ThumbnailFormat;
  thumbnailHeadline: string;
}) {
  if (!activeWorkspace || activeWorkspace === "command") {
    return null;
  }

  const navItem = productCopy.navigation.find((item) => item.target === activeWorkspace);
  const title = navItem?.label ?? "Workspace";
  const Icon = navItem?.icon ?? Sparkles;
  const sourceRows = report.sourceBreakdown.map((entry) => ({
    ...entry,
    label: sourceLabel(entry.source),
  }));
  const monitorHiddenGemCount = monitorData.reduce((total, bucket) => total + bucket.gems, 0);

  function contentForWorkspace() {
    if (activeWorkspace === "sources") {
      return (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
            <SourceMixPanel
              isChartReady={isChartReady}
              onSourceSelect={onSourceSelect}
              report={report}
              sourceFilter={sourceFilter}
            />
            <section className="rounded-lg border border-border bg-white/90 p-4 dark:bg-[#151b17]/95">
              <h3 className="text-sm font-semibold">Source Windows</h3>
              <p className="mb-3 text-xs text-muted-foreground">Each channel contributes signals, then the algorithm penalizes saturation.</p>
              <div className="space-y-2">
                {sourceRows.map((entry) => (
                  <button
                    className="flex w-full items-center gap-3 rounded-lg border border-border bg-[#f7f5ef] p-3 text-left transition hover:border-teal-300 hover:bg-teal-50 dark:bg-[#101411] dark:hover:bg-teal-400/10"
                    key={entry.source}
                    onClick={() => onSourceSelect(entry.source)}
                    type="button"
                  >
                    <SourceMark source={entry.source} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{entry.label}</div>
                      <div className="text-xs text-muted-foreground">{entry.count} signals collected</div>
                    </div>
                    <Badge className="rounded-md bg-white font-mono text-foreground dark:bg-[#151b17]" variant="secondary">
                      {entry.averageScore}
                    </Badge>
                  </button>
                ))}
              </div>
            </section>
          </div>
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="mr-auto">
                <h3 className="text-sm font-semibold">Signals By Source</h3>
                <p className="text-xs text-muted-foreground">Same ranked table, filtered inside the source window.</p>
              </div>
              <SourceFilterTabs onChange={setSourceFilter} sourceFilter={sourceFilter} />
            </div>
            <SignalTable onSelect={onSelect} selectedId={selectedId} signals={filteredSignals} />
          </section>
        </div>
      );
    }

    if (activeWorkspace === "monitor") {
      return (
        <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
          <VelocityMonitorPanel
            isChartReady={isChartReady}
            monitorData={monitorData}
            onBucketSelect={onMonitorBucketSelect}
            onRangeChange={onMonitorRangeChange}
            query={query}
            range={monitorRange}
            selectedBucketId={selectedMonitorBucketId}
            sourceFilter={sourceFilter}
            signals={monitorSignals}
            totalHiddenGemCount={monitorHiddenGemCount}
          />
          <section className="space-y-2">
            {report.missions.map((mission) => (
              <MissionRow key={mission.label} mission={mission} />
            ))}
          </section>
        </div>
      );
    }

    if (activeWorkspace === "gem-lab") {
      return (
        <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
          <section className="rounded-lg border border-border bg-white/90 p-4 dark:bg-[#151b17]/95">
            <div className="mb-3 flex items-center gap-2">
              <SourceMark source={selected.source} />
              <span className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {sourceLabel(selected.source)}
              </span>
            </div>
            <h3 className="break-words text-xl font-semibold leading-tight [overflow-wrap:anywhere]">
              {cleanDisplayText(selected.title)}
            </h3>
            <p className="mt-3 break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
              {cleanDisplayText(selected.summary)}
            </p>
            <div className="mt-4 space-y-2">
              {selected.evidence.map((item) => (
                <div key={item} className="flex gap-2 text-sm leading-5 text-muted-foreground">
                  <BadgeCheck className="mt-0.5 size-4 shrink-0 text-teal-700" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
            <div className="mt-4">
              <RelatedToolLinks links={selected.relatedLinks} />
            </div>
          </section>
          <ThumbnailStudio
            imageUrl={imageUrl}
            isGeneratingImage={isGeneratingImage}
            onCtaChange={onThumbnailCtaChange}
            onFormatChange={onThumbnailFormatChange}
            onGenerateImage={onGenerateImage}
            onHeadlineChange={onThumbnailHeadlineChange}
            selected={selected}
            thumbnailCta={thumbnailCta}
            thumbnailFormat={thumbnailFormat}
            thumbnailHeadline={thumbnailHeadline}
          />
        </div>
      );
    }

    if (activeWorkspace === "trendbot-chat") {
      return <TrendbotChat selected={selected} />;
    }

    if (activeWorkspace === "settings") {
      return <ProductionSettings framed={false} report={report} />;
    }

    return null;
  }

  return (
    <Dialog open={Boolean(activeWorkspace)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-1.25rem)] w-[calc(100vw-1.25rem)] max-w-none gap-0 overflow-hidden p-0 sm:w-[min(1120px,calc(100vw-1.25rem))] sm:max-w-none">
        <DialogHeader className="border-b bg-[#ebe7db] px-4 py-4 pr-12 dark:bg-[#151b17]">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Icon className="size-4" />
            {title} Window
          </DialogTitle>
          <DialogDescription>
            Focused workspace for this area. The full command dashboard stays available underneath.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[calc(100dvh-8.5rem)] bg-[#f7f5ef] dark:bg-[#101411]">
          <div className="p-4">{contentForWorkspace()}</div>
        </ScrollArea>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-white/90 px-4 py-3 dark:bg-[#151b17]">
          <span className="text-xs text-muted-foreground">Window view keeps navigation from pushing the dashboard down.</span>
          <div className="flex gap-2">
            <Button className="rounded-md" onClick={() => onJumpToDashboard(activeWorkspace)} size="sm" variant="outline">
              Jump to dashboard section
            </Button>
            <Button className="rounded-md bg-[#17231f] text-white hover:bg-[#253b35]" onClick={onClose} size="sm">
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TrendDashboard({ initialReport }: DashboardProps) {
  const initialSignal = initialReport.signals[0];
  const [report, setReport] = useState(initialReport);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [activeSection, setActiveSection] = useState<WorkspaceTarget>("command");
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceTarget | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>("light");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isHuntingGems, setIsHuntingGems] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [gemHuntResult, setGemHuntResult] = useState<GemHuntResult | null>(null);
  const [gemHuntRound, setGemHuntRound] = useState(0);
  const [selected, setSelected] = useState<ScoredSignal>(initialSignal);
  const [openSections, setOpenSections] = useState<Record<DashboardSection, boolean>>({
    chat: false,
    how: false,
    hunt: true,
    monitor: true,
    settings: false,
    signals: true,
  });
  const [thumbnailFormat, setThumbnailFormat] = useState<ThumbnailFormat>("landscape");
  const [thumbnailHeadline, setThumbnailHeadline] = useState(defaultThumbnailHeadline(initialSignal));
  const [thumbnailCta, setThumbnailCta] = useState(defaultThumbnailCta(initialSignal));
  const [monitorRange, setMonitorRange] = useState<MonitorRange>("24h");
  const [selectedMonitorBucketId, setSelectedMonitorBucketId] = useState<string | null>(null);
  const [isChartReady, setIsChartReady] = useState(false);
  const summary = summarizeReport(report);
  const monitorReport = useMemo(
    () =>
      sourceFilter === "all"
        ? report
        : {
            ...report,
            signals: report.signals.filter((signal) => signal.source === sourceFilter),
          },
    [report, sourceFilter],
  );
  const monitorData = useMemo(() => monitorBucketsFor(monitorRange, monitorReport), [monitorRange, monitorReport]);
  const monitorHiddenGemCount = useMemo(
    () => monitorData.reduce((total, bucket) => total + bucket.gems, 0),
    [monitorData],
  );
  const selectedMonitorBucket = useMemo(
    () => monitorData.find((bucket) => bucket.id === selectedMonitorBucketId) ?? null,
    [monitorData, selectedMonitorBucketId],
  );

  const selectSignal = useCallback((signal: ScoredSignal) => {
    setSelected(signal);
    setImageUrl(null);
  }, []);

  const resetThumbnailCopy = useCallback((signal: ScoredSignal) => {
    setThumbnailHeadline(defaultThumbnailHeadline(signal));
    setThumbnailCta(defaultThumbnailCta(signal));
  }, []);

  const selectSignalWithCopy = useCallback(
    (signal: ScoredSignal) => {
      selectSignal(signal);
      resetThumbnailCopy(signal);
    },
    [resetThumbnailCopy, selectSignal],
  );

  const applyReport = useCallback(
    (nextReport: TrendReport) => {
      const nextSignal = nextReport.signals[0];

      setReport(nextReport);
      setSourceFilter("all");
      setSelectedMonitorBucketId(null);

      if (nextSignal) {
        selectSignalWithCopy(nextSignal);
      }
    },
    [selectSignalWithCopy],
  );

  const changeSourceFilter = useCallback(
    (filter: SourceFilter) => {
      const nextSignal =
        filter === "all" ? report.signals[0] : report.signals.find((signal) => signal.source === filter);

      setSourceFilter(filter);
      setSelectedMonitorBucketId(null);

      if (nextSignal) {
        selectSignalWithCopy(nextSignal);
      }
    },
    [report.signals, selectSignalWithCopy],
  );

  const selectSource = useCallback(
    (source: SignalSource) => {
      changeSourceFilter(source);
      setOpenSections((current) => ({ ...current, signals: true }));

      requestAnimationFrame(() => {
        document.getElementById("ranked-signals")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    },
    [changeSourceFilter],
  );

  const selectMonitorBucket = useCallback(
    (bucket: MonitorBucket) => {
      setSelectedMonitorBucketId(bucket.id);
      const firstSignal = report.signals.find((signal) => bucket.signalIds.includes(signal.id));

      if (firstSignal) {
        selectSignalWithCopy(firstSignal);
      }
    },
    [report.signals, selectSignalWithCopy],
  );

  const changeMonitorRange = useCallback(
    (nextRange: MonitorRange) => {
      setMonitorRange(nextRange);
      setSelectedMonitorBucketId(null);
    },
    [],
  );

  const fetchReport = useCallback(
    async (searchQuery: string) => {
      setIsRefreshing(true);

      try {
        const response = await fetch(`/api/trends?q=${encodeURIComponent(searchQuery)}`);

        if (!response.ok) {
          return;
        }

        const payload = (await response.json()) as { report?: TrendReport };

        if (payload.report) {
          setGemHuntResult(null);
          setGemHuntRound(0);
          applyReport(payload.report);
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [applyReport],
  );

  const jumpToSection = useCallback((target: WorkspaceTarget) => {
    setActiveSection(target);
    setActiveWorkspace(null);
    const sectionToOpen = workspaceDashboardSections[target];

    if (sectionToOpen) {
      setOpenSections((current) => ({ ...current, [sectionToOpen]: true }));
    }

    requestAnimationFrame(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  const openWorkspace = useCallback(
    (target: WorkspaceTarget) => {
      setActiveSection(target);

      if (target === "command") {
        jumpToSection(target);
        return;
      }

      setActiveWorkspace(target);
    },
    [jumpToSection],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setIsChartReady(true), 120);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", themeMode === "dark");
    root.style.colorScheme = themeMode;
  }, [themeMode]);

  const filteredSignals = useMemo(() => {
    const monitorIds = selectedMonitorBucket ? new Set(selectedMonitorBucket.signalIds) : null;

    return report.signals.filter((signal) => {
      const sourceMatches = sourceFilter === "all" || signal.source === sourceFilter;
      const monitorMatches = !monitorIds || monitorIds.has(signal.id);

      return sourceMatches && monitorMatches;
    });
  }, [report.signals, selectedMonitorBucket, sourceFilter]);

  const metricTiles = [
    {
      label: "Gem Index",
      value: `${summary.gemIndex}`,
      detail: "Average of top five ranked signals.",
      icon: Sparkles,
      tone: "bg-teal-100 text-teal-800",
    },
    {
      label: "Hidden Gems",
      value: `${summary.hiddenGemCount}`,
      detail: "Low-saturation signals with high creator value.",
      icon: Target,
      tone: "bg-emerald-100 text-emerald-800",
    },
    {
      label: "Sources",
      value: `${summary.sourceCount}`,
      detail: "Returned source types. Source Health shows checked, empty, and key-gated adapters.",
      icon: Radio,
      tone: "bg-amber-100 text-amber-900",
    },
    {
      label: "Publish Queue",
      value: `${report.contentQueue.length}`,
      detail: "Skool, short-form, LinkedIn, and X angles.",
      icon: Rocket,
      tone: "bg-rose-100 text-rose-800",
    },
  ];

  async function refreshReport() {
    await fetchReport(query);
  }

  function toggleSection(section: DashboardSection) {
    setOpenSections((current) => ({ ...current, [section]: !current[section] }));
  }

  function setAllSections(isOpen: boolean) {
    setOpenSections({
      chat: isOpen,
      how: isOpen,
      hunt: isOpen,
      monitor: isOpen,
      settings: isOpen,
      signals: isOpen,
    });
  }

  async function huntGems() {
    setIsHuntingGems(true);

    try {
      const response = await fetch(`/api/gem-hunt?q=${encodeURIComponent(query)}&maxAttempts=4&round=${gemHuntRound}`);

      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as GemHuntResult & { report?: TrendReport };
      setGemHuntResult({
        attempts: payload.attempts,
        foundGem: payload.foundGem,
        originalQuery: payload.originalQuery,
        round: payload.round,
        searchedAt: payload.searchedAt,
        winningQuery: payload.winningQuery,
      });
      setGemHuntRound(payload.foundGem ? payload.round : payload.round + 1);

      if (payload.winningQuery) {
        setQuery(payload.winningQuery);
      }

      if (payload.report) {
        applyReport(payload.report);
      }
    } finally {
      setIsHuntingGems(false);
    }
  }

  async function exportPdfReport() {
    setIsGeneratingReport(true);

    try {
      const response = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, report }),
      });

      if (!response.ok) {
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename = filenameMatch?.[1] ?? `${slugifyFilename(query) || "hidden-gem-report"}.pdf`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsGeneratingReport(false);
    }
  }

  async function generateImage() {
    setIsGeneratingImage(true);

    try {
      const prompt = createThumbnailPrompt(selected, {
        cta: thumbnailCta,
        format: thumbnailFormat,
        headline: thumbnailHeadline,
      });
      const response = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cta: thumbnailCta,
          format: thumbnailFormat,
          headline: thumbnailHeadline,
          prompt,
          title: selected.title,
        }),
      });
      const payload = (await response.json()) as { imageUrl?: string };
      setImageUrl(payload.imageUrl ?? null);
    } finally {
      setIsGeneratingImage(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f5ef]/88 text-foreground dark:bg-[#101411]">
      <div className="grid min-h-screen grid-cols-[256px_minmax(0,1fr)_440px] max-2xl:grid-cols-[220px_minmax(0,1fr)_420px] max-xl:grid-cols-[220px_minmax(0,1fr)] max-lg:grid-cols-1">
        <aside className="border-r border-border bg-[#ebe7db]/95 px-4 py-4 dark:bg-[#151b17]/95 max-lg:hidden">
          <div className="flex h-full flex-col">
            <div className="mb-8 flex items-center gap-3 px-2">
              <div className="flex size-10 items-center justify-center rounded-lg border border-[#17231f]/10 bg-[#f7f5ef] shadow-sm">
                <Image alt="" height={34} priority src="/hidden-gem-logo.svg?v=2" width={34} />
              </div>
              <div>
                <div className="font-semibold">Hidden Gem</div>
                <div className="text-xs text-muted-foreground">May Comp Command</div>
              </div>
            </div>
            <DashboardNav activeSection={activeSection} onNavigate={openWorkspace} />
            <div className="mt-auto rounded-lg border border-border bg-white/78 p-4 dark:bg-[#101411]/80">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Flame className="size-4 text-amber-600" />
                May Competition
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Dashboard report, hidden-gem scoring, Trendbot Chat, generated image flow, GitHub-ready files.
              </p>
              <Progress className="mt-4 h-2 rounded-sm" value={82} />
            </div>
          </div>
        </aside>

        <section className="min-w-0">
          <header className="sticky top-0 z-20 border-b border-border bg-[#f7f5ef]/92 px-5 py-3 backdrop-blur dark:bg-[#101411]/92 max-sm:px-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="mr-auto">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  <Brain className="size-4" />
                  Trend Finder
                </div>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight max-sm:text-xl">AI signal command center</h1>
              </div>
              <form
                className="min-w-0 basis-full sm:min-w-[360px] sm:max-w-2xl sm:flex-1 sm:basis-auto"
                onSubmit={(event) => {
                  event.preventDefault();
                  void refreshReport();
                }}
              >
                <div className="flex items-center gap-2 rounded-lg border border-border bg-white px-3 dark:bg-[#151b17]">
                  <Search className="size-4 text-muted-foreground" />
                  <Input
                    aria-label="Topic seed search"
                    className="border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setGemHuntResult(null);
                      setGemHuntRound(0);
                    }}
                    placeholder="Search a topic seed"
                    value={query}
                  />
                  <Button
                    className="h-8 rounded-md bg-[#17231f] px-3 text-white hover:bg-[#253b35]"
                    disabled={isRefreshing || isHuntingGems}
                    size="sm"
                    type="submit"
                  >
                    {isRefreshing ? <RefreshCw className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                    Search
                  </Button>
                </div>
                <p className="mt-1 text-[11px] leading-4 text-muted-foreground">
                  Search reruns every configured source adapter for this topic seed and only ranks rows that come back live.
                </p>
              </form>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button className="rounded-lg" disabled={isRefreshing || isHuntingGems} onClick={refreshReport} variant="outline">
                    <RefreshCw className={cn("size-4", isRefreshing && "animate-spin")} />
                    <span className="max-sm:hidden">Refresh</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Refresh current topic</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button className="rounded-lg" disabled={isRefreshing || isHuntingGems} onClick={huntGems} variant="outline">
                    {isHuntingGems ? <RefreshCw className="size-4 animate-spin" /> : <Target className="size-4" />}
                    <span className="max-sm:hidden">Hunt Gems</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Try related live searches until a hidden gem appears</TooltipContent>
              </Tooltip>
              <ThemeToggle
                onToggle={() => setThemeMode((current) => (current === "dark" ? "light" : "dark"))}
                themeMode={themeMode}
              />
              <Button className="rounded-lg bg-[#17231f] text-white hover:bg-[#253b35]" disabled={isGeneratingReport} onClick={exportPdfReport}>
                {isGeneratingReport ? <RefreshCw className="size-4 animate-spin" /> : <FileText className="size-4" />}
                PDF Report
              </Button>
              <div className="w-full lg:hidden">
                <DashboardNav activeSection={activeSection} layout="mobile" onNavigate={openWorkspace} />
              </div>
            </div>
          </header>

          <div className="space-y-5 p-5 max-sm:p-3">
            <div id="command" className="scroll-mt-32 grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1">
              {metricTiles.map((tile) => (
                <StatTile key={tile.label} {...tile} />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-white/75 p-2 text-xs dark:bg-[#151b17]/90">
              <span className="mr-auto px-2 text-muted-foreground">
                Keep the whole command center in one place, then open only the sections you need.
              </span>
              <Button className="rounded-md" onClick={() => setAllSections(true)} size="sm" type="button" variant="outline">
                Expand all
              </Button>
              <Button className="rounded-md" onClick={() => setAllSections(false)} size="sm" type="button" variant="outline">
                Collapse all
              </Button>
            </div>

            <CollapsiblePanel
              description="Sources, source health, scoring weights, and monitor rules in plain English."
              help="Use this when you want to understand how the app searches, why a signal has its score, and what source adapters returned rows."
              icon={Database}
              isOpen={openSections.how}
              onToggle={() => toggleSection("how")}
              title="How It Works"
            >
              <MethodologyPanel monitorRange={monitorRange} query={query} report={report} />
            </CollapsiblePanel>

            <CollapsiblePanel
              badge={
                gemHuntResult ? (
                  <Badge className={cn("rounded-md", gemHuntResult.foundGem ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900")}>
                    {gemHuntResult.foundGem ? "gem found" : "angle ready"}
                  </Badge>
                ) : null
              }
              description="Pushes the current seed through related live searches until a stronger hidden-gem angle appears."
              help="Hunt Gems does not use preset winners. It changes the search angle, calls the same live adapters, and updates the dashboard with the best result."
              icon={Target}
              isOpen={openSections.hunt}
              onToggle={() => toggleSection("hunt")}
              title="Gem Hunt"
            >
              <GemHuntPanel isHunting={isHuntingGems} onHunt={huntGems} query={query} result={gemHuntResult} />
            </CollapsiblePanel>

            <CollapsiblePanel
              badge={
                <Badge className="rounded-md bg-teal-100 text-teal-900" variant="secondary">
                  {monitorHiddenGemCount} gems
                </Badge>
              }
              description="Shows when collected links appeared and which channels are producing useful signal."
              help="The monitor is a view over the current search and source filter. Range buttons rebucket the same data; chart points and source bars filter Ranked Signals."
              icon={TrendingUp}
              id="monitor"
              isOpen={openSections.monitor}
              onToggle={() => toggleSection("monitor")}
              title="Monitor & Source Mix"
            >
              <div className="grid grid-cols-[1.2fr_0.8fr] gap-4 max-lg:grid-cols-1">
                <VelocityMonitorPanel
                  isChartReady={isChartReady}
                  monitorData={monitorData}
                  onBucketSelect={selectMonitorBucket}
                  onRangeChange={changeMonitorRange}
                  query={query}
                  range={monitorRange}
                  selectedBucketId={selectedMonitorBucketId}
                  sourceFilter={sourceFilter}
                  signals={monitorReport.signals}
                  totalHiddenGemCount={monitorHiddenGemCount}
                />

                <SourceMixPanel
                  id="sources"
                  isChartReady={isChartReady}
                  onSourceSelect={selectSource}
                  report={report}
                  sourceFilter={sourceFilter}
                />
              </div>
            </CollapsiblePanel>

            <CollapsiblePanel
              badge={
                <Badge className="rounded-md bg-white text-foreground dark:bg-[#101411]" variant="secondary">
                  {filteredSignals.length} showing
                </Badge>
              }
              description="The ranked list, source filters, mission checklist, and best publishing move."
              help="Ranked Signals is where the scoring lands. Right click a signal for source actions, double click to open it, or filter by source and monitor bucket."
              icon={Gauge}
              id="ranked-signals"
              isOpen={openSections.signals}
              onToggle={() => toggleSection("signals")}
              title="Ranked Signals & Missions"
            >
              <div className="grid grid-cols-[minmax(0,1fr)_330px] gap-4 max-xl:grid-cols-1">
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="mr-auto">
                      <h2 className="text-lg font-semibold">Ranked Signals</h2>
                      <p className="text-sm text-muted-foreground">
                        {selectedMonitorBucket
                          ? `Showing ${filteredSignals.length} signals from the ${selectedMonitorBucket.label} velocity bucket.`
                          : "Noise is penalized; freshness, novelty, and low saturation win."}
                      </p>
                    </div>
                    {selectedMonitorBucket ? (
                      <Button
                        className="rounded-md"
                        onClick={() => setSelectedMonitorBucketId(null)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Clear time bucket
                      </Button>
                    ) : null}
                    <SourceFilterTabs onChange={changeSourceFilter} sourceFilter={sourceFilter} />
                  </div>
                  <SignalTable onSelect={selectSignalWithCopy} selectedId={selected.id} signals={filteredSignals} />
                </section>

                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold">Mission Status</h2>
                    <Button className="rounded-md" size="sm" variant="outline">
                      <ChevronDown className="size-4" />
                      Audit
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {report.missions.map((mission) => (
                      <MissionRow key={mission.label} mission={mission} />
                    ))}
                  </div>
                  <Separator />
                  <div className="rounded-lg border border-border bg-[#17231f] p-4 text-white">
                    <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                      <WandSparkles className="size-4 text-amber-300" />
                      Top Publishing Move
                    </div>
                    <p className="text-sm leading-6 text-emerald-50">
                      {summary.topSignal?.angle ?? "Run Search or Hunt Gems to collect live signals before choosing a publishing move."}
                    </p>
                  </div>
                </section>
              </div>
            </CollapsiblePanel>

            <CollapsiblePanel
              description="Ask for hooks, briefs, validation plans, scripts, and publishing angles for the selected signal."
              help="Trendbot uses the currently selected signal as context, so click a ranked signal first when you want a more specific answer."
              icon={Bot}
              id="trendbot-chat"
              isOpen={openSections.chat}
              onToggle={() => toggleSection("chat")}
              title={productCopy.chatName}
            >
              <TrendbotChat selected={selected} />
            </CollapsiblePanel>

            <CollapsiblePanel
              description="Production model names, deploy target, and report mode."
              help="This confirms which models and mode the public competition build is using."
              icon={Sparkles}
              id="settings"
              isOpen={openSections.settings}
              onToggle={() => toggleSection("settings")}
              title="Production Settings"
            >
              <ProductionSettings report={report} />
            </CollapsiblePanel>
          </div>
        </section>

        <div id="gem-lab" className="scroll-mt-32 xl:sticky xl:top-0 xl:h-screen xl:self-start max-xl:col-span-2 max-lg:col-span-1">
          <Inspector
            imageUrl={imageUrl}
            isGeneratingImage={isGeneratingImage}
            onGenerateImage={generateImage}
            onThumbnailCtaChange={setThumbnailCta}
            onThumbnailFormatChange={setThumbnailFormat}
            onThumbnailHeadlineChange={setThumbnailHeadline}
            selected={selected}
            thumbnailCta={thumbnailCta}
            thumbnailFormat={thumbnailFormat}
            thumbnailHeadline={thumbnailHeadline}
          />
        </div>
      </div>
      <WorkspaceWindow
        activeWorkspace={activeWorkspace}
        filteredSignals={filteredSignals}
        imageUrl={imageUrl}
        isChartReady={isChartReady}
        isGeneratingImage={isGeneratingImage}
        monitorData={monitorData}
        monitorRange={monitorRange}
        monitorSignals={monitorReport.signals}
        onClose={() => setActiveWorkspace(null)}
        onGenerateImage={generateImage}
        onJumpToDashboard={jumpToSection}
        onMonitorBucketSelect={selectMonitorBucket}
        onMonitorRangeChange={changeMonitorRange}
        onSelect={selectSignalWithCopy}
        onSourceSelect={selectSource}
        onThumbnailCtaChange={setThumbnailCta}
        onThumbnailFormatChange={setThumbnailFormat}
        onThumbnailHeadlineChange={setThumbnailHeadline}
        query={query}
        report={report}
        selected={selected}
        selectedId={selected.id}
        selectedMonitorBucketId={selectedMonitorBucketId}
        setSourceFilter={changeSourceFilter}
        sourceFilter={sourceFilter}
        thumbnailCta={thumbnailCta}
        thumbnailFormat={thumbnailFormat}
        thumbnailHeadline={thumbnailHeadline}
      />
    </main>
  );
}
