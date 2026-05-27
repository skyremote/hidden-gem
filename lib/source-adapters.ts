import { XMLParser } from "fast-xml-parser";
import type { SignalSource, TrendSignal } from "./gem-score";
import type { SourceStatus } from "./trend-report";

type AdapterResult = {
  mode: "live";
  signals: TrendSignal[];
  sourceStatus: SourceStatus[];
  warnings: string[];
};

type SourceAdapter = {
  credentialError?: (message: string) => boolean;
  detail: string;
  missingKeyDetail?: string;
  label: string;
  source: SignalSource;
  isConfigured?: () => boolean;
  run: () => Promise<TrendSignal[]>;
};

function metricFrom(value: number, floor = 12) {
  return Math.max(floor, Math.min(96, Math.round(value)));
}

function queryTokens(query: string) {
  const ignored = new Set([
    "about",
    "after",
    "alternative",
    "alternatives",
    "and",
    "for",
    "from",
    "github",
    "hugging",
    "into",
    "model",
    "models",
    "new",
    "package",
    "packages",
    "paper",
    "papers",
    "open",
    "problem",
    "reddit",
    "repo",
    "source",
    "stack",
    "stackoverflow",
    "the",
    "this",
    "tool",
    "tools",
    "trend",
    "trends",
    "with",
    "arxiv",
    "face",
    "npm",
  ]);

  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !ignored.has(token));
}

function trendExploreUrl(query: string) {
  return `https://trends.google.com/trends/explore?date=now%207-d&geo=US&q=${encodeURIComponent(query)}`;
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (!value) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

function toText(value: unknown) {
  return String(value ?? "").trim();
}

function trafficNumber(value: unknown) {
  const match = toText(value).replace(/,/g, "").match(/\d+/);

  return match ? Number.parseInt(match[0], 10) : 0;
}

function htmlToText(value: unknown) {
  let text = toText(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&#32;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  text = text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\b(?:href|src)=["'][^"']*["']/gi, " ")
    .replace(/<\/?[a-z][^>\s]*(?:\s[^>]*)?$/i, " ");

  return text
    .replace(/\s+/g, " ")
    .trim();
}

function trendMatchesQuery(query: string, values: string[]) {
  const tokens = queryTokens(query);

  if (tokens.length === 0) {
    return false;
  }

  const haystack = values.join(" ").toLowerCase();

  return tokens.some((token) => haystack.includes(token));
}

function googleTrendsWatchSignal({
  exactWatchMatches,
  query,
  rssAvailable,
}: {
  exactWatchMatches: number;
  query: string;
  rssAvailable: boolean;
}): TrendSignal {
  return {
    id: `google-trends-watch-${query.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`,
    title: `Google Trends watch: ${query}`,
    source: "google-trends",
    url: trendExploreUrl(query),
    discoveredAt: new Date().toISOString(),
    creator: "Google Trends query watch",
    summary:
      exactWatchMatches > 0
        ? `${exactWatchMatches} daily Google Trends items matched this search. Open the Trends view to compare interest over time.`
        : "No exact daily Google Trends breakout yet; this keeps the query on the monitor so search demand can be checked directly.",
    metrics: {
      velocity: exactWatchMatches > 0 ? 64 : 36,
      engagement: exactWatchMatches > 0 ? 52 : 28,
      freshness: 88,
      authority: 68,
      novelty: exactWatchMatches > 0 ? 58 : 42,
      saturation: exactWatchMatches > 0 ? 58 : 64,
    },
    evidence: [
      rssAvailable
        ? exactWatchMatches > 0
          ? `${exactWatchMatches} current Google Trends daily item(s) matched the topic tokens.`
          : "No current daily breakout matched the topic tokens."
        : "Google Trends RSS was unavailable, so this is a direct Explore watch link only.",
      "Use the linked Google Trends Explore page for normalized interest over time and regional demand.",
    ],
    tags: ["google-trends", "search-demand", "watchlist"],
  };
}

function uniqueSignals(signals: TrendSignal[]) {
  const seen = new Set<string>();

  return signals.filter((signal) => {
    if (seen.has(signal.id)) {
      return false;
    }

    seen.add(signal.id);
    return true;
  });
}

function isUsefulToolLink(sourceUrl: string, link: string) {
  try {
    const source = new URL(sourceUrl);
    const target = new URL(link, sourceUrl);
    const host = target.hostname.replace(/^www\./, "");
    const sourceHost = source.hostname.replace(/^www\./, "");
    const blockedHosts = [
      "facebook.com",
      "instagram.com",
      "linkedin.com",
      "reddit.com",
      "twitter.com",
      "x.com",
      "youtube.com",
      "youtu.be",
    ];

    return (
      target.protocol.startsWith("http") &&
      host !== sourceHost &&
      !blockedHosts.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))
    );
  } catch {
    return false;
  }
}

function linkTitleFromUrl(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host
      .split(".")[0]
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  } catch {
    return "Tool link";
  }
}

function normalizeToolLinks(sourceUrl: string, links?: string[]) {
  const seen = new Set<string>();

  return (links ?? [])
    .filter((link) => isUsefulToolLink(sourceUrl, link))
    .map((link) => {
      const url = new URL(link, sourceUrl).toString();

      return {
        title: linkTitleFromUrl(url),
        url,
      };
    })
    .filter((link) => {
      if (seen.has(link.url)) {
        return false;
      }

      seen.add(link.url);
      return true;
    })
    .slice(0, 5);
}

function githubCreatedAfter() {
  const date = new Date();
  date.setDate(date.getDate() - 14);
  return date.toISOString().slice(0, 10);
}

function hasRedditCredentials() {
  return Boolean(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET);
}

async function fetchGithubSignals(query: string): Promise<TrendSignal[]> {
  const token = process.env.GITHUB_TOKEN;
  const response = await fetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(
      `${query} created:>${githubCreatedAfter()}`,
    )}&sort=stars&order=desc&per_page=8`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      next: { revalidate: 900 },
    },
  );

  if (!response.ok) {
    throw new Error(`GitHub search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    items?: Array<{
      id: number;
      full_name: string;
      html_url: string;
      stargazers_count: number;
      forks_count: number;
      open_issues_count: number;
      description?: string | null;
      created_at: string;
      topics?: string[];
    }>;
  };

  return (payload.items ?? []).map((repo) => ({
    id: `github-${repo.id}`,
    title: repo.full_name,
    source: "github",
    url: repo.html_url,
    discoveredAt: repo.created_at,
    summary: repo.description ?? "Fresh GitHub project with AI-adjacent traction.",
    creator: "GitHub",
    metrics: {
      velocity: metricFrom(repo.stargazers_count / 12),
      engagement: metricFrom(repo.forks_count * 3 + repo.open_issues_count),
      freshness: 84,
      authority: metricFrom(repo.stargazers_count / 20),
      novelty: 66,
      saturation: metricFrom(55 - (repo.topics?.length ?? 0), 18),
    },
    evidence: [
      `${repo.stargazers_count} stars and ${repo.forks_count} forks in a recent repository window.`,
      repo.description ?? "Repository description not provided.",
    ],
    tags: repo.topics?.slice(0, 4) ?? ["github"],
  }));
}

async function fetchRedditRssSignals(query: string): Promise<TrendSignal[]> {
  const response = await fetch(
    `https://www.reddit.com/search.rss?q=${encodeURIComponent(query)}&sort=new&t=week&limit=8`,
    {
      headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
      next: { revalidate: 900 },
    },
  );

  if (!response.ok) {
    throw new Error(`Reddit RSS search failed: ${response.status}`);
  }

  const xml = await response.text();
  const parser = new XMLParser({
    attributeNamePrefix: "@_",
    ignoreAttributes: false,
  });
  const payload = parser.parse(xml) as {
    feed?: {
      entry?:
        | Array<{
            author?: { name?: string };
            category?: { "@_label"?: string; "@_term"?: string };
            content?: { "#text"?: string } | string;
            id?: string;
            link?: { "@_href"?: string };
            published?: string;
            title?: string;
            updated?: string;
          }>
        | {
            author?: { name?: string };
            category?: { "@_label"?: string; "@_term"?: string };
            content?: { "#text"?: string } | string;
            id?: string;
            link?: { "@_href"?: string };
            published?: string;
            title?: string;
            updated?: string;
          };
    };
  };

  return asArray(payload.feed?.entry)
    .filter((entry) => {
      const content = typeof entry.content === "string" ? entry.content : entry.content?.["#text"];

      return trendMatchesQuery(query, [entry.title ?? "", htmlToText(content), entry.category?.["@_label"] ?? ""]);
    })
    .map((entry) => {
      const content = typeof entry.content === "string" ? entry.content : entry.content?.["#text"];
      const subreddit = entry.category?.["@_label"] ?? entry.category?.["@_term"] ?? "reddit";

      return {
        id: `reddit-rss-${entry.id ?? entry.link?.["@_href"] ?? entry.title}`,
        title: entry.title ?? "Untitled Reddit discussion",
        source: "reddit",
        url: entry.link?.["@_href"] ?? "https://www.reddit.com/search/",
        discoveredAt: entry.published ?? entry.updated ?? new Date().toISOString(),
        summary: htmlToText(content).slice(0, 180) || `New discussion in ${subreddit}.`,
        creator: subreddit,
        metrics: {
          velocity: 28,
          engagement: 20,
          freshness: 86,
          authority: 36,
          novelty: 62,
          saturation: 58,
        },
        evidence: ["Reddit RSS fallback returned this discussion.", `Discussion source: ${subreddit}.`],
        tags: ["reddit", subreddit.replace(/^r\//, "")],
      };
    });
}

async function fetchRedditOAuthSignals(query: string): Promise<TrendSignal[]> {
  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return [];
  }

  const tokenResponse = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": process.env.REDDIT_USER_AGENT ?? "hidden-gem-trend-finder/1.0",
    },
    body: "grant_type=client_credentials",
    next: { revalidate: 3300 },
  });

  if (!tokenResponse.ok) {
    throw new Error(`Reddit OAuth token failed: ${tokenResponse.status}`);
  }

  const tokenPayload = (await tokenResponse.json()) as { access_token?: string };

  if (!tokenPayload.access_token) {
    throw new Error("Reddit OAuth token missing access_token");
  }

  const response = await fetch(
    `https://oauth.reddit.com/search?q=${encodeURIComponent(query)}&sort=new&t=week&limit=8&type=link`,
    {
      headers: {
        Authorization: `Bearer ${tokenPayload.access_token}`,
        "User-Agent": process.env.REDDIT_USER_AGENT ?? "hidden-gem-trend-finder/1.0",
      },
      next: { revalidate: 900 },
    },
  );

  if (!response.ok) {
    throw new Error(`Reddit OAuth search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    data?: {
      children?: Array<{
        data: {
          created_utc: number;
          id: string;
          num_comments: number;
          permalink: string;
          selftext?: string;
          subreddit: string;
          title: string;
          ups: number;
        };
      }>;
    };
  };

  return (payload.data?.children ?? [])
    .map(({ data }) => data)
    .filter((data) => trendMatchesQuery(query, [data.title, data.selftext ?? "", data.subreddit]))
    .map(
      (data): TrendSignal => ({
        id: `reddit-oauth-${data.id}`,
        title: data.title,
        source: "reddit",
        url: `https://www.reddit.com${data.permalink}`,
        discoveredAt: new Date(data.created_utc * 1000).toISOString(),
        summary: data.selftext?.slice(0, 180) || `New discussion in r/${data.subreddit}.`,
        creator: `r/${data.subreddit}`,
        metrics: {
          velocity: metricFrom(data.ups + data.num_comments * 2),
          engagement: metricFrom(data.num_comments * 4),
          freshness: 86,
          authority: 40,
          novelty: 64,
          saturation: metricFrom(70 - data.num_comments, 16),
        },
        evidence: [
          `${data.ups} upvotes and ${data.num_comments} comments from Reddit OAuth search.`,
          `Discussion source: r/${data.subreddit}.`,
        ],
        tags: ["reddit", data.subreddit],
      }),
    );
}

async function fetchRedditSignals(query: string): Promise<TrendSignal[]> {
  if (hasRedditCredentials()) {
    const oauthSignals = await fetchRedditOAuthSignals(query);

    if (oauthSignals.length > 0) {
      return oauthSignals;
    }
  }

  const response = await fetch(
    `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=new&t=week&limit=8`,
    {
      headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
      next: { revalidate: 900 },
    },
  );

  if (!response.ok) {
    try {
      return await fetchRedditRssSignals(query);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Reddit public endpoints failed";
      throw new Error(`${message}. Add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET if public Reddit blocks this host.`);
    }
  }

  const payload = (await response.json()) as {
    data?: {
      children?: Array<{
        data: {
          id: string;
          title: string;
          permalink: string;
          selftext?: string;
          ups: number;
          num_comments: number;
          created_utc: number;
          subreddit: string;
        };
      }>;
    };
  };

  const jsonSignals = (payload.data?.children ?? [])
    .map(({ data }) => data)
    .filter((data) => trendMatchesQuery(query, [data.title, data.selftext ?? "", data.subreddit]))
    .map((data): TrendSignal => ({
      id: `reddit-${data.id}`,
      title: data.title,
      source: "reddit",
      url: `https://www.reddit.com${data.permalink}`,
      discoveredAt: new Date(data.created_utc * 1000).toISOString(),
      summary: data.selftext?.slice(0, 180) || `New discussion in r/${data.subreddit}.`,
      creator: `r/${data.subreddit}`,
      metrics: {
        velocity: metricFrom(data.ups + data.num_comments * 2),
        engagement: metricFrom(data.num_comments * 4),
        freshness: 86,
        authority: 36,
        novelty: 64,
        saturation: metricFrom(70 - data.num_comments, 16),
      },
      evidence: [
        `${data.ups} upvotes and ${data.num_comments} comments.`,
        `Discussion source: r/${data.subreddit}.`,
      ],
      tags: ["reddit", data.subreddit],
    }));

  if (jsonSignals.length > 0) {
    return jsonSignals;
  }

  try {
    return await fetchRedditRssSignals(query);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reddit public endpoints failed";
    throw new Error(`${message}. Add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET if public Reddit blocks this host.`);
  }
}

async function fetchXSignals(query: string): Promise<TrendSignal[]> {
  const token = process.env.X_BEARER_TOKEN;

  if (!token) {
    return [];
  }

  const params = new URLSearchParams({
    expansions: "author_id",
    max_results: "10",
    query: `${query} lang:en -is:retweet`,
    "tweet.fields": "author_id,created_at,public_metrics,text",
    "user.fields": "name,username",
  });
  const response = await fetch(`https://api.x.com/2/tweets/search/recent?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    next: { revalidate: 900 },
  });

  if (!response.ok) {
    throw new Error(`X recent search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    data?: Array<{
      author_id?: string;
      created_at?: string;
      id: string;
      public_metrics?: {
        like_count?: number;
        quote_count?: number;
        reply_count?: number;
        retweet_count?: number;
      };
      text: string;
    }>;
    includes?: {
      users?: Array<{
        id: string;
        name?: string;
        username?: string;
      }>;
    };
  };
  const usersById = new Map((payload.includes?.users ?? []).map((user) => [user.id, user]));

  return (payload.data ?? [])
    .filter((post) => trendMatchesQuery(query, [post.text]))
    .map((post) => {
      const metrics = post.public_metrics ?? {};
      const engagement =
        (metrics.like_count ?? 0) +
        (metrics.reply_count ?? 0) * 3 +
        (metrics.retweet_count ?? 0) * 2 +
        (metrics.quote_count ?? 0) * 2;
      const user = post.author_id ? usersById.get(post.author_id) : null;

      return {
        id: `x-${post.id}`,
        title: post.text.replace(/\s+/g, " ").slice(0, 110),
        source: "x",
        url: `https://x.com/i/web/status/${post.id}`,
        discoveredAt: post.created_at ?? new Date().toISOString(),
        summary: post.text.slice(0, 220),
        creator: user?.username ? `@${user.username}` : "X recent search",
        metrics: {
          velocity: metricFrom(engagement, 18),
          engagement: metricFrom(engagement / 2, 12),
          freshness: 88,
          authority: 42,
          novelty: 62,
          saturation: metricFrom(68 - (metrics.reply_count ?? 0), 22),
        },
        evidence: [
          `${metrics.like_count ?? 0} likes, ${metrics.reply_count ?? 0} replies, ${metrics.retweet_count ?? 0} reposts.`,
          "Recent X post matched the active query.",
        ],
        tags: ["x", "social"],
      };
    });
}

async function fetchHackerNewsSignals(query: string): Promise<TrendSignal[]> {
  const response = await fetch(
    `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=8`,
    {
      headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
      next: { revalidate: 900 },
    },
  );

  if (!response.ok) {
    throw new Error(`Hacker News search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    hits?: Array<{
      author?: string;
      created_at?: string;
      num_comments?: number;
      objectID: string;
      points?: number;
      story_text?: string | null;
      title?: string;
      url?: string | null;
    }>;
  };

  return (payload.hits ?? [])
    .filter((story) => trendMatchesQuery(query, [story.title ?? "", htmlToText(story.story_text), story.url ?? ""]))
    .map((story) => {
      const points = story.points ?? 0;
      const comments = story.num_comments ?? 0;
      const storySummary = htmlToText(story.story_text);

      return {
        id: `hacker-news-${story.objectID}`,
        title: htmlToText(story.title) || "Untitled Hacker News story",
        source: "hacker-news",
        url: story.url || `https://news.ycombinator.com/item?id=${story.objectID}`,
        discoveredAt: story.created_at ?? new Date().toISOString(),
        summary: storySummary.slice(0, 220) || "Recent Hacker News story matching the active query.",
        creator: story.author ? `HN: ${story.author}` : "Hacker News",
        metrics: {
          velocity: metricFrom(points + comments * 2, 18),
          engagement: metricFrom(comments * 3 + points / 2, 12),
          freshness: 84,
          authority: 52,
          novelty: 64,
          saturation: metricFrom(66 - comments, 20),
        },
        evidence: [
          `${points} points and ${comments} comments on Hacker News.`,
          "Public Hacker News Algolia search matched the active query.",
        ],
        tags: ["hacker-news", "builders"],
      };
    });
}

function arxivSearchQuery(query: string) {
  const tokens = queryTokens(query).slice(0, 5);

  if (tokens.length === 0) {
    return `all:${encodeURIComponent(query)}`;
  }

  return tokens.map((token) => `all:${encodeURIComponent(token)}`).join("+AND+");
}

async function fetchArxivSignals(query: string): Promise<TrendSignal[]> {
  const response = await fetch(
    `https://export.arxiv.org/api/query?search_query=${arxivSearchQuery(query)}&start=0&max_results=8&sortBy=submittedDate&sortOrder=descending`,
    {
      headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
      next: { revalidate: 1800 },
    },
  );

  if (!response.ok) {
    throw new Error(`arXiv search failed: ${response.status}`);
  }

  const xml = await response.text();
  const parser = new XMLParser({
    attributeNamePrefix: "@_",
    ignoreAttributes: false,
  });
  const payload = parser.parse(xml) as {
    feed?: {
      entry?:
        | Array<{
            author?: Array<{ name?: string }> | { name?: string };
            category?: Array<{ "@_term"?: string }> | { "@_term"?: string };
            id?: string;
            published?: string;
            summary?: string;
            title?: string;
            updated?: string;
          }>
        | {
            author?: Array<{ name?: string }> | { name?: string };
            category?: Array<{ "@_term"?: string }> | { "@_term"?: string };
            id?: string;
            published?: string;
            summary?: string;
            title?: string;
            updated?: string;
          };
    };
  };

  return asArray(payload.feed?.entry)
    .filter((entry) => trendMatchesQuery(query, [entry.title ?? "", entry.summary ?? ""]))
    .map((entry): TrendSignal => {
      const categories = asArray(entry.category).map((category) => category["@_term"]).filter(Boolean) as string[];
      const authors = asArray(entry.author).map((author) => author.name).filter(Boolean) as string[];

      return {
        id: `arxiv-${entry.id ?? entry.title}`,
        title: htmlToText(entry.title),
        source: "arxiv",
        url: entry.id ?? "https://arxiv.org/",
        discoveredAt: entry.published ?? entry.updated ?? new Date().toISOString(),
        summary: htmlToText(entry.summary).slice(0, 220) || "Recent arXiv paper matching the active query.",
        creator: authors.slice(0, 2).join(", ") || "arXiv",
        metrics: {
          velocity: 48,
          engagement: 24,
          freshness: 90,
          authority: 74,
          novelty: 78,
          saturation: 32,
        },
        evidence: [
          `Submitted to ${categories.slice(0, 3).join(", ") || "arXiv"}.`,
          "Recent arXiv result sorted by submission date.",
        ],
        tags: ["arxiv", ...categories.slice(0, 3)],
      };
    });
}

async function fetchHuggingFaceSignals(query: string): Promise<TrendSignal[]> {
  const response = await fetch(
    `https://huggingface.co/api/models?search=${encodeURIComponent(query)}&sort=lastModified&direction=-1&limit=8&full=false`,
    {
      headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
      next: { revalidate: 1800 },
    },
  );

  if (!response.ok) {
    throw new Error(`Hugging Face search failed: ${response.status}`);
  }

  const models = (await response.json()) as Array<{
    downloads?: number;
    id?: string;
    lastModified?: string;
    likes?: number;
    modelId?: string;
    pipeline_tag?: string;
    tags?: string[];
  }>;

  return models
    .filter((model) => trendMatchesQuery(query, [model.id ?? "", model.modelId ?? "", ...(model.tags ?? [])]))
    .map((model): TrendSignal => {
      const modelId = model.modelId ?? model.id ?? "unknown-model";
      const likes = model.likes ?? 0;
      const downloads = model.downloads ?? 0;

      return {
        id: `hugging-face-${modelId}`,
        title: modelId,
        source: "hugging-face",
        url: `https://huggingface.co/${modelId}`,
        discoveredAt: model.lastModified ?? new Date().toISOString(),
        summary: `${model.pipeline_tag ?? "AI"} model on Hugging Face with ${downloads} downloads and ${likes} likes.`,
        creator: "Hugging Face",
        metrics: {
          velocity: metricFrom(likes * 4 + downloads / 200, 18),
          engagement: metricFrom(likes * 3 + downloads / 500, 12),
          freshness: 82,
          authority: metricFrom(downloads / 1000 + likes * 2, 28),
          novelty: 68,
          saturation: metricFrom(62 - likes / 3, 22),
        },
        evidence: [`${downloads} downloads and ${likes} likes on Hugging Face.`, `Pipeline: ${model.pipeline_tag ?? "not tagged"}.`],
        tags: ["hugging-face", model.pipeline_tag ?? "model", ...(model.tags ?? []).slice(0, 2)],
      };
    });
}

async function fetchStackOverflowSignals(query: string): Promise<TrendSignal[]> {
  const params = new URLSearchParams({
    order: "desc",
    pagesize: "8",
    q: query,
    site: "stackoverflow",
    sort: "creation",
  });
  const response = await fetch(`https://api.stackexchange.com/2.3/search/advanced?${params.toString()}`, {
    headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
    next: { revalidate: 1800 },
  });

  if (!response.ok) {
    throw new Error(`Stack Overflow search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    items?: Array<{
      answer_count?: number;
      creation_date?: number;
      is_answered?: boolean;
      link: string;
      owner?: { display_name?: string };
      question_id: number;
      score?: number;
      tags?: string[];
      title: string;
      view_count?: number;
    }>;
  };

  return (payload.items ?? [])
    .filter((item) => trendMatchesQuery(query, [item.title, ...(item.tags ?? [])]))
    .map((item): TrendSignal => {
      const answers = item.answer_count ?? 0;
      const score = item.score ?? 0;
      const views = item.view_count ?? 0;

      return {
        id: `stackoverflow-${item.question_id}`,
        title: htmlToText(item.title),
        source: "stackoverflow",
        url: item.link,
        discoveredAt: item.creation_date ? new Date(item.creation_date * 1000).toISOString() : new Date().toISOString(),
        summary: `Stack Overflow question with ${answers} answers, ${score} score, and ${views} views.`,
        creator: item.owner?.display_name ?? "Stack Overflow",
        metrics: {
          velocity: metricFrom(score * 5 + answers * 4 + views / 100, 16),
          engagement: metricFrom(answers * 8 + score * 4, 12),
          freshness: 84,
          authority: 58,
          novelty: item.is_answered ? 52 : 70,
          saturation: item.is_answered ? metricFrom(62 - answers, 24) : 28,
        },
        evidence: [`${answers} answers, ${score} score, ${views} views.`, item.is_answered ? "Question has accepted answer signal." : "Unanswered question suggests unresolved pain."],
        tags: ["stackoverflow", ...(item.tags ?? []).slice(0, 3)],
      };
    });
}

async function fetchNpmSignals(query: string): Promise<TrendSignal[]> {
  const response = await fetch(
    `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=8&quality=0.2&popularity=0.2&maintenance=0.6`,
    {
      headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
      next: { revalidate: 1800 },
    },
  );

  if (!response.ok) {
    throw new Error(`npm search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    objects?: Array<{
      package?: {
        date?: string;
        description?: string;
        keywords?: string[];
        links?: { npm?: string; repository?: string };
        name: string;
        publisher?: { username?: string };
        version?: string;
      };
      score?: {
        detail?: { maintenance?: number; popularity?: number; quality?: number };
        final?: number;
      };
    }>;
  };

  return (payload.objects ?? [])
    .filter((item) =>
      trendMatchesQuery(query, [
        item.package?.name ?? "",
        item.package?.description ?? "",
        ...(item.package?.keywords ?? []),
      ]),
    )
    .map((item): TrendSignal => {
      const pkg = item.package;
      const detail = item.score?.detail ?? {};
      const finalScore = item.score?.final ?? 0;

      return {
        id: `npm-${pkg?.name ?? "unknown"}`,
        title: pkg?.name ?? "Unknown npm package",
        source: "npm",
        url: pkg?.links?.npm ?? `https://www.npmjs.com/package/${pkg?.name ?? ""}`,
        relatedLinks: pkg?.links?.repository ? [{ title: "Repository", url: pkg.links.repository }] : undefined,
        discoveredAt: pkg?.date ?? new Date().toISOString(),
        summary: pkg?.description ?? "npm package matching the active query.",
        creator: pkg?.publisher?.username ? `npm: ${pkg.publisher.username}` : "npm registry",
        metrics: {
          velocity: metricFrom(finalScore * 100, 16),
          engagement: metricFrom((detail.popularity ?? 0) * 100, 12),
          freshness: metricFrom((detail.maintenance ?? 0.5) * 100, 40),
          authority: metricFrom((detail.quality ?? 0.4) * 100, 24),
          novelty: 60,
          saturation: metricFrom(72 - finalScore * 50, 20),
        },
        evidence: [
          `npm score ${Math.round(finalScore * 100)}/100; version ${pkg?.version ?? "unknown"}.`,
          pkg?.description ?? "Package metadata matched the active query.",
        ],
        tags: ["npm", ...(pkg?.keywords ?? []).slice(0, 3)],
      };
    });
}

async function fetchYouTubeSignals(query: string): Promise<TrendSignal[]> {
  const key = process.env.YOUTUBE_API_KEY;

  if (!key) {
    return [];
  }

  const response = await fetch(
    `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=date&maxResults=8&q=${encodeURIComponent(
      query,
    )}&key=${key}`,
    { next: { revalidate: 1800 } },
  );

  if (!response.ok) {
    throw new Error(`YouTube search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    items?: Array<{
      id: { videoId: string };
      snippet: {
        title: string;
        description: string;
        channelTitle: string;
        publishedAt: string;
      };
    }>;
  };

  return (payload.items ?? []).map((video) => ({
    id: `youtube-${video.id.videoId}`,
    title: video.snippet.title,
    source: "youtube",
    url: `https://www.youtube.com/watch?v=${video.id.videoId}`,
    discoveredAt: video.snippet.publishedAt,
    summary: video.snippet.description.slice(0, 180),
    creator: video.snippet.channelTitle,
    metrics: {
      velocity: 58,
      engagement: 52,
      freshness: 82,
      authority: 45,
      novelty: 59,
      saturation: 48,
    },
    evidence: [`Published by ${video.snippet.channelTitle}.`, "Fresh YouTube result for the active query."],
    tags: ["youtube", "video"],
  }));
}

async function fetchFirecrawlSignals(query: string): Promise<TrendSignal[]> {
  const key = process.env.FIRECRAWL_API_KEY;

  if (!key) {
    return [];
  }

  const searchBody = {
    query,
    limit: 8,
    scrapeOptions: {
      formats: ["markdown", "links"],
      onlyMainContent: true,
      timeout: 15000,
    },
  };
  let response = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(searchBody),
    next: { revalidate: 1800 },
  });

  if (!response.ok) {
    response = await fetch("https://api.firecrawl.dev/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, limit: 8 }),
      next: { revalidate: 1800 },
    });
  }

  if (!response.ok) {
    throw new Error(`Firecrawl search failed: ${response.status}`);
  }

  const payload = (await response.json()) as {
    data?:
      | Array<{
          title?: string;
          url?: string;
          description?: string;
          markdown?: string;
          links?: string[];
        }>
      | {
          web?: Array<{
            title?: string;
            url?: string;
            description?: string;
            markdown?: string;
            links?: string[];
          }>;
        };
  };
  const results = Array.isArray(payload.data) ? payload.data : (payload.data?.web ?? []);

  return results
    .filter((item) => item.url && item.title)
    .map((item, index) => {
      const relatedLinks = normalizeToolLinks(item.url ?? "", item.links);
      const summary = item.description || item.markdown?.replace(/\s+/g, " ").slice(0, 220);

      return {
        id: `firecrawl-${index}-${item.url}`,
        title: item.title ?? "Untitled web result",
        source: "firecrawl",
        url: item.url ?? "https://www.firecrawl.dev/",
        relatedLinks,
        discoveredAt: new Date().toISOString(),
        summary: summary ?? "Relevant web result discovered by Firecrawl.",
        creator: "Firecrawl web search",
        metrics: {
          velocity: 55,
          engagement: 38,
          freshness: 76,
          authority: 50,
          novelty: 72,
          saturation: 34,
        },
        evidence: [
          item.description ?? "Search result matched the query.",
          relatedLinks.length > 0
            ? `Found ${relatedLinks.length} direct tool links inside the crawled source.`
            : "Use the source article for context; direct tool links were not exposed by the crawl.",
        ],
        tags: ["firecrawl", "web"],
      };
    });
}

async function fetchGoogleTrendsSignals(query: string): Promise<TrendSignal[]> {
  const response = await fetch("https://trends.google.com/trending/rss?geo=US", {
    headers: { "User-Agent": "hidden-gem-trend-finder/1.0" },
    next: { revalidate: 1800 },
  });

  if (!response.ok) {
    return [googleTrendsWatchSignal({ exactWatchMatches: 0, query, rssAvailable: false })];
  }

  const xml = await response.text();
  const parser = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: false,
  });
  const payload = parser.parse(xml) as {
    rss?: {
      channel?: {
        item?: Array<{
          title?: string;
          link?: string;
          pubDate?: string;
          "ht:approx_traffic"?: string;
          "ht:news_item"?:
            | Array<{
                "ht:news_item_title"?: string;
                "ht:news_item_source"?: string;
                "ht:news_item_url"?: string;
              }>
            | {
                "ht:news_item_title"?: string;
                "ht:news_item_source"?: string;
                "ht:news_item_url"?: string;
              };
        }>;
      };
    };
  };
  const items = asArray(payload.rss?.channel?.item);
  const matchedTrendSignals = items
    .filter((item) => {
      const newsItems = asArray(item["ht:news_item"]);

      return trendMatchesQuery(query, [
        toText(item.title),
        ...newsItems.flatMap((newsItem) => [
          toText(newsItem["ht:news_item_title"]),
          toText(newsItem["ht:news_item_source"]),
        ]),
      ]);
    })
    .slice(0, 4)
    .map((item, index): TrendSignal => {
      const newsItems = asArray(item["ht:news_item"]);
      const traffic = trafficNumber(item["ht:approx_traffic"]);
      const topNews = newsItems[0];
      const url = topNews?.["ht:news_item_url"] ?? item.link ?? trendExploreUrl(toText(item.title));

      return {
        id: `google-trends-${index}-${toText(item.title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title: `Google Trends spike: ${toText(item.title)}`,
        source: "google-trends",
        url,
        discoveredAt: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
        creator: "Google Trends daily search feed",
        summary: `Daily Google Trends item with approximately ${toText(item["ht:approx_traffic"]) || "unknown"} searches in the US feed.`,
        metrics: {
          velocity: metricFrom(traffic / 4, 42),
          engagement: metricFrom(traffic / 8, 34),
          freshness: 92,
          authority: 70,
          novelty: trendMatchesQuery(query, [toText(item.title)]) ? 62 : 52,
          saturation: traffic > 5000 ? 68 : 46,
        },
        evidence: [
          `Google Trends approximate traffic: ${toText(item["ht:approx_traffic"]) || "not published"}.`,
          topNews?.["ht:news_item_title"]
            ? `Linked coverage: ${topNews["ht:news_item_title"]}.`
            : "Google Trends RSS did not include a linked news item.",
        ],
        tags: ["google-trends", "search-demand"],
      };
    });
  const watchSignal = googleTrendsWatchSignal({
    exactWatchMatches: matchedTrendSignals.length,
    query,
    rssAvailable: true,
  });

  return uniqueSignals([watchSignal, ...matchedTrendSignals]);
}

export async function collectSignals(query = "AI automation tools trends"): Promise<AdapterResult> {
  const warnings: string[] = [];
  const liveSignals: TrendSignal[] = [];
  const sourceStatus: SourceStatus[] = [];

  const adapters: SourceAdapter[] = [
    {
      detail: "GitHub repository search returned fresh projects.",
      label: "GitHub",
      source: "github",
      run: () => fetchGithubSignals(query),
    },
    {
      credentialError: (message) =>
        !hasRedditCredentials() &&
        message.includes("REDDIT_CLIENT_ID") &&
        message.includes("REDDIT_CLIENT_SECRET"),
      detail: "Reddit returned matching recent discussions.",
      label: "Reddit",
      missingKeyDetail:
        "Public Reddit endpoints are blocked from this host. Add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET for Reddit OAuth search.",
      source: "reddit",
      run: () => fetchRedditSignals(query),
    },
    {
      detail: "X recent search returned matching posts.",
      isConfigured: () => Boolean(process.env.X_BEARER_TOKEN),
      label: "X",
      missingKeyDetail: "Add X_BEARER_TOKEN to enable recent X/Twitter search.",
      source: "x",
      run: () => fetchXSignals(query),
    },
    {
      detail: "Hacker News returned matching builder stories.",
      label: "Hacker News",
      source: "hacker-news",
      run: () => fetchHackerNewsSignals(query),
    },
    {
      detail: "Hugging Face returned matching model and space signals.",
      label: "Hugging Face",
      source: "hugging-face",
      run: () => fetchHuggingFaceSignals(query),
    },
    {
      detail: "arXiv returned matching recent research papers.",
      label: "arXiv",
      source: "arxiv",
      run: () => fetchArxivSignals(query),
    },
    {
      detail: "Stack Overflow returned matching developer pain signals.",
      label: "Stack Overflow",
      source: "stackoverflow",
      run: () => fetchStackOverflowSignals(query),
    },
    {
      detail: "npm returned matching JavaScript package signals.",
      label: "npm",
      source: "npm",
      run: () => fetchNpmSignals(query),
    },
    {
      detail: "YouTube returned matching recent videos.",
      isConfigured: () => Boolean(process.env.YOUTUBE_API_KEY),
      label: "YouTube",
      missingKeyDetail: "Add YOUTUBE_API_KEY to enable recent YouTube videos.",
      source: "youtube",
      run: () => fetchYouTubeSignals(query),
    },
    {
      detail: "Firecrawl returned matching web results.",
      isConfigured: () => Boolean(process.env.FIRECRAWL_API_KEY),
      label: "Firecrawl",
      missingKeyDetail: "Add FIRECRAWL_API_KEY to enable Firecrawl web search.",
      source: "firecrawl",
      run: () => fetchFirecrawlSignals(query),
    },
    {
      detail: "Google Trends returned matching search-demand signals.",
      label: "Google Trends",
      source: "google-trends",
      run: () => fetchGoogleTrendsSignals(query),
    },
  ];

  await Promise.all(
    adapters.map(async (adapter) => {
      if (adapter.isConfigured && !adapter.isConfigured()) {
        sourceStatus.push({
          count: 0,
          detail: adapter.missingKeyDetail ?? `${adapter.label} needs credentials before it can return rows.`,
          label: adapter.label,
          source: adapter.source,
          status: "needs-key",
        });
        return;
      }

      try {
        const signals = await adapter.run();
        liveSignals.push(...signals);
        sourceStatus.push({
          count: signals.length,
          detail: signals.length > 0 ? adapter.detail : `${adapter.label} was checked but returned no matching rows for this search.`,
          label: adapter.label,
          source: adapter.source,
          status: signals.length > 0 ? "active" : "empty",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : `${adapter.label} source adapter failed`;
        warnings.push(message);
        sourceStatus.push({
          count: 0,
          detail: adapter.credentialError?.(message) ? (adapter.missingKeyDetail ?? message) : message,
          label: adapter.label,
          source: adapter.source,
          status: adapter.credentialError?.(message) ? "needs-key" : "error",
        });
      }
    }),
  );

  return {
    mode: "live",
    sourceStatus: sourceStatus.sort((left, right) => adapters.findIndex((adapter) => adapter.source === left.source) - adapters.findIndex((adapter) => adapter.source === right.source)),
    signals: uniqueSignals(liveSignals),
    warnings,
  };
}
