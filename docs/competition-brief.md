# Hidden Gem Competition Brief

## Mission Coverage

- Build a dashboard or HTML report that finds trending AI topics: implemented as the main Next.js dashboard plus `/api/trends`.
- Powered by sources such as Reddit, YouTube, GitHub, and Firecrawl: source adapters live in `lib/source-adapters.ts`; demo data is used when keys are absent.
- Find hidden gems before mainstream: `lib/gem-score.ts` weights velocity, freshness, novelty, engagement, authority, and low saturation.
- Creator-ready output: each ranked signal produces a content angle, Skool post draft, and image prompt.
- AI-powered workflow: Trendbot Chat at `/api/chat` uses OpenAI Responses when `OPENAI_API_KEY` is set and demo mode otherwise.
- Image generation: `/api/image` is wired for OpenAI image generation using `OPENAI_IMAGE_MODEL`, defaulting to `gpt-image-2`.

## Hidden-Gem Algorithm

The score is creator-focused:

- velocity: how fast the topic is moving now
- freshness: how recently it appeared
- novelty: whether the angle is meaningfully new
- engagement: whether people are reacting
- authority: whether credible sources are involved
- scarcity: inverse of saturation, so over-covered trends are penalized

Signals scoring at least 70 with saturation at or below 45 are labeled `hidden-gem`.

## Submission Assets

- App: `app/page.tsx` and `components/trend-dashboard.tsx`
- API: `app/api/trends`, `app/api/chat`, `app/api/image`, `app/api/health`
- Scoring tests: `lib/gem-score.test.ts`
- Loom script: `docs/loom-script.md`
- Env template: `.env.example`
- Railway config: `railway.json` and `Dockerfile`

## Next Live-Data Step

Add keys in the hosting dashboard:

- `OPENAI_API_KEY`
- `FIRECRAWL_API_KEY`
- `YOUTUBE_API_KEY`
- optional `GITHUB_TOKEN`

Then refresh the dashboard. The source adapters will merge live signals with the strongest demo examples.
