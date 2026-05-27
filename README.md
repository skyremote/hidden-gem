# Hidden Gem

AI trend finder for the May competition: a shadcn-style dashboard that ranks Reddit, YouTube, GitHub, Firecrawl, and manual signals to find creator-ready hidden gems before they go mainstream.

## Getting Started

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

Production: [https://hidden-gem-rose.vercel.app](https://hidden-gem-rose.vercel.app)

The app works without API keys using demo data. Add keys to enable live collection and generation:

```bash
cp .env.example .env.local
```

Environment variables:

- `OPENAI_API_KEY`
- `OPENAI_MODEL` defaults to `gpt-5.4-mini`
- `OPENAI_IMAGE_MODEL` defaults to `gpt-image-2`
- `FIRECRAWL_API_KEY`
- `YOUTUBE_API_KEY` optional, for live YouTube search instead of seeded YouTube signals
- `GITHUB_TOKEN` optional, for higher GitHub API limits

## What Is Built

- Dashboard: `components/trend-dashboard.tsx`
- Hidden-gem scoring: `lib/gem-score.ts`
- Source adapters: `lib/source-adapters.ts`
- Trend report API: `app/api/trends/route.ts`
- Trendbot Chat API: `app/api/chat/route.ts`
- OpenAI image API: `app/api/image/route.ts`
- Health check: `app/api/health/route.ts`
- Competition notes: `docs/competition-brief.md`
- Loom script: `docs/loom-script.md`

## Verification

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

## Deploy

### Vercel

Use `web` as the project root if deploying from the parent folder. Set the project framework to Next.js and add the env vars above in the Vercel dashboard.

### Railway

The repo includes `Dockerfile` and `railway.json`. Add the same env vars in Railway and deploy the `web` directory.

### Cloudflare

Use Cloudflare DNS in front of Vercel or Railway. Point the domain to the selected hosting provider, then keep app env vars in the hosting dashboard.
