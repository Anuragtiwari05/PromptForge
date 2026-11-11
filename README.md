# PromptForge

Describe a rough idea in English or any Indian language and get a precise prompt for the AI tool you use. Every prompt is built on the PET framework: Persona, Environment, Task.

**Status: Phase 0 (setup).** The app shell, design system, environment handling, tooling and CI are in place. Prompt generation is not built yet. See [`docs/PROJECT.md`](docs/PROJECT.md) for the full brief.

## Requirements

- Node.js 26 (the current LTS, see `.nvmrc`). Node 20.9 or newer runs the app.
- [pnpm](https://pnpm.io) 12. If you have Node's Corepack, `corepack enable` picks the right version from `package.json`. Otherwise `npm install -g pnpm@12.18.0`.

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # skip if .env.local already exists
pnpm dev
```

Open <http://localhost:3000>. With `LLM_MOCK=1` (the default) no API keys, database or Cloudflare account are needed.

To use real services later, fill in `.env.local` and set `LLM_MOCK=0`. Every variable has a comment saying where to get it.

## Environment variables

| Variable                                                            | Needed when            | Where to get it                                                    |
| ------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------ |
| `APP_URL`, `LLM_MOCK`                                               | Always (have defaults) | Set by you. `LLM_MOCK=1` fakes AI answers.                         |
| `GROQ_API_KEY`, `GROQ_MODEL_FAST`, `GROQ_MODEL_QUALITY`             | `LLM_MOCK=0`           | <https://console.groq.com/keys>                                    |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MODEL_JUDGE`              | `LLM_MOCK=0`           | <https://aistudio.google.com/apikey>                               |
| `DATABASE_URL`                                                      | Real deployment        | <https://console.neon.tech>                                        |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`            | Real deployment        | Cloudflare dashboard, Turnstile section                            |
| `DAILY_PROMPTS_PER_IP`, `LLM_CALLS_PER_MINUTE`, `VOICE_MAX_SECONDS` | Always (have defaults) | Set by you. Voice is capped at 300 seconds.                        |
| `IP_HASH_SALT`                                                      | Real deployment        | Any random 16+ character string. The command is in `.env.example`. |

A "real deployment" is `NODE_ENV=production` with `LLM_MOCK=0`, or a Vercel production deployment. A missing or invalid value stops the server at start with a message naming the variable. Server secrets are never sent to the browser; only `NEXT_PUBLIC_` variables are. `.env.local` is git-ignored and the Turnstile values in it are Cloudflare's test keys, which must be replaced before going live.

Check what is configured at any time with <http://localhost:3000/api/health>. It reports true or false per service and never a secret.

## Scripts

| Script           | What it does                                      |
| ---------------- | ------------------------------------------------- |
| `pnpm dev`       | Start the dev server                              |
| `pnpm build`     | Production build                                  |
| `pnpm start`     | Serve the production build                        |
| `pnpm lint`      | ESLint                                            |
| `pnpm typecheck` | Generate Next.js route types, then `tsc --noEmit` |
| `pnpm test`      | Unit tests (Vitest)                               |
| `pnpm test:e2e`  | Playwright smoke tests against a production build |
| `pnpm format`    | Format with Prettier (`format:check` only checks) |

The first time you run the end-to-end tests, install the browser with `pnpm exec playwright install chromium`.

## Docs

- [`docs/PROJECT.md`](docs/PROJECT.md): what PromptForge is and the rules for building it
- [`docs/DESIGN.md`](docs/DESIGN.md): the design system, "the factory floor"
- [`docs/DECISIONS.md`](docs/DECISIONS.md): why things are the way they are

## Deploying

Hosting is Vercel with Neon Postgres. Deployment steps arrive with the features that need them.
