# 60-Second Loom Script

Hey Jack, this is Hidden Gem: an AI trend finder for the May competition.

The mission was to find trending AI topics before they become mainstream, so I built a shadcn-powered dashboard that scores signals from Reddit, YouTube, GitHub, Firecrawl, and manual research.

The key piece is the hidden-gem algorithm. It rewards velocity, freshness, novelty, and low saturation, while penalizing topics that are already overcrowded. So instead of showing generic AI news, it surfaces ideas a creator could own early.

On the dashboard, the top cards show the gem index, hidden-gem count, source coverage, and publishing queue. The monitor chart tracks rising mentions against saturation pressure. The ranked table shows every signal with score, source, tags, velocity, and classification.

When I click a signal, the inspector opens with evidence, radar metrics, the source link, a Skool-ready post draft, and an image-generation action. With an OpenAI key, the image endpoint generates a publishable asset from the trend. Without keys, it still works in demo mode for testing.

There is also Trendbot Chat, powered by the OpenAI Responses API. It can turn any signal into a hook, validation plan, or 60-second content brief.

The repo includes tests for the scoring logic, a health endpoint, Railway config, Vercel-ready Next.js setup, and env examples so the build can be tested straight away.
