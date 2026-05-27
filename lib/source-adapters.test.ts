import { afterEach, describe, expect, it, vi } from "vitest";
import { collectSignals } from "./source-adapters";

const okJson = (payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

const okXml = (payload: string) =>
  new Response(payload, {
    status: 200,
    headers: { "Content-Type": "application/rss+xml" },
  });

describe("source adapters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not backfill blocked sources with preset signals", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string | URL | Request) => {
        const href = String(url);

        if (href.includes("api.github.com")) {
          return Promise.resolve(
            okJson({
              items: [
                {
                  id: 123,
                  full_name: "example/agent-evals",
                  html_url: "https://github.com/example/agent-evals",
                  stargazers_count: 240,
                  forks_count: 12,
                  open_issues_count: 5,
                  description: "Fresh agent evaluation toolkit",
                  created_at: "2026-05-24T08:00:00.000Z",
                  topics: ["agents", "evals"],
                },
              ],
            }),
          );
        }

        if (href.includes("reddit.com")) {
          return Promise.resolve(new Response("blocked", { status: 403 }));
        }

        return Promise.resolve(okJson({ data: [] }));
      }),
    );

    const result = await collectSignals("AI agent evals");

    expect(result.mode).toBe("live");
    expect(result.signals.some((signal) => signal.source === "reddit")).toBe(false);
    expect(result.warnings.join(" ")).toContain("Reddit RSS search failed");
  });

  it("does not inject unrelated preset signals into live searches", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string | URL | Request) => {
        const href = String(url);

        if (href.includes("trends.google.com")) {
          return Promise.resolve(
            okXml(`<?xml version="1.0" encoding="UTF-8"?>
              <rss xmlns:ht="https://trends.google.com/trending/rss">
                <channel>
                  <item>
                    <title>French Open schedule</title>
                    <ht:approx_traffic>200+</ht:approx_traffic>
                    <pubDate>Tue, 26 May 2026 03:41:00 -0700</pubDate>
                    <ht:news_item>
                      <ht:news_item_title>Tennis fans watch the French Open</ht:news_item_title>
                      <ht:news_item_url>https://example.com/french-open</ht:news_item_url>
                    </ht:news_item>
                  </item>
                  <item>
                    <title>AI marketing automation</title>
                    <ht:approx_traffic>500+</ht:approx_traffic>
                    <pubDate>Tue, 26 May 2026 03:40:00 -0700</pubDate>
                    <ht:news_item>
                      <ht:news_item_title>Marketing teams test AI automation</ht:news_item_title>
                      <ht:news_item_url>https://example.com/ai-marketing</ht:news_item_url>
                    </ht:news_item>
                  </item>
                </channel>
              </rss>`),
          );
        }

        if (href.includes("api.github.com")) {
          return Promise.resolve(okJson({ items: [] }));
        }

        if (href.includes("reddit.com")) {
          return Promise.resolve(
            okJson({
              data: {
                children: [
                  {
                    data: {
                      id: "relevant",
                      title: "LinkedIn marketing workflow question",
                      permalink: "/r/marketing/comments/relevant/linkedin_marketing_workflow_question/",
                      selftext: "How are people using AI in LinkedIn marketing?",
                      ups: 4,
                      num_comments: 2,
                      created_utc: 1779800000,
                      subreddit: "marketing",
                    },
                  },
                  {
                    data: {
                      id: "irrelevant",
                      title: "French Open schedule",
                      permalink: "/r/tennis/comments/irrelevant/french_open_schedule/",
                      selftext: "Tennis schedule for the week.",
                      ups: 10,
                      num_comments: 3,
                      created_utc: 1779800000,
                      subreddit: "tennis",
                    },
                  },
                ],
              },
            }),
          );
        }

        return Promise.resolve(okJson({ data: [] }));
      }),
    );

    const result = await collectSignals("LinkedIn marketing");

    expect(result.mode).toBe("live");
    expect(result.signals.some((signal) => signal.source === "google-trends")).toBe(true);
    expect(result.signals.some((signal) => signal.title.includes("French Open"))).toBe(false);
    expect(result.signals.some((signal) => signal.id === "reddit-relevant")).toBe(true);
    expect(result.signals.some((signal) => signal.id === "reddit-irrelevant")).toBe(false);
    expect(result.signals.some((signal) => signal.id === "github-voice-agent-debugger")).toBe(false);
  });

  it("cleans escaped Hacker News story text before ranking", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string | URL | Request) => {
        const href = String(url);

        if (href.includes("hn.algolia.com")) {
          return Promise.resolve(
            okJson({
              hits: [
                {
                  author: "chris",
                  created_at: "2026-05-26T08:00:00.000Z",
                  num_comments: 93,
                  objectID: "indy",
                  points: 85,
                  story_text:
                    'Hi I’m Chris, one of the co-founders of Shimmer, and today we’re launching Indy (&lt;a href=&quot;https:&#x2F;&#x2F;www.shimmer.care&#x2F;indy&quot;&gt;https:&#x2F;&#x2F;www.shimmer.care&#x2F;indy&lt;&#x2F;a&gt;).',
                  title: "Launch HN: Indy for ADHD brains",
                  url: "https://www.shimmer.care/indy",
                },
              ],
            }),
          );
        }

        if (href.includes("api.github.com")) {
          return Promise.resolve(okJson({ items: [] }));
        }

        if (href.includes("reddit.com")) {
          return Promise.resolve(new Response("blocked", { status: 403 }));
        }

        return Promise.resolve(okJson({ data: [] }));
      }),
    );

    const result = await collectSignals("Indy ADHD");
    const signal = result.signals.find((item) => item.id === "hacker-news-indy");

    expect(signal?.summary).toContain("Hi I’m Chris");
    expect(signal?.summary).not.toContain("<a");
    expect(signal?.summary).not.toContain("href=");
    expect(signal?.summary).not.toContain("&#x2F;");
  });
});
