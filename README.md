# PromptForge

Describe a rough idea in English or any Indian language and get a precise prompt for the AI tool you use. Every prompt is built on the PET framework: Persona, Environment, Task.

**Status: Phases 3 and 4.** Describe your idea in any language, answer PromptForge's questions, pick your AI tool, then forge: a PET breakdown (Persona, Environment, Task), a streamed prompt formatted for your tool, a quality score with suggestions, and Re-forge for another tool. See [`docs/PROJECT.md`](docs/PROJECT.md) for the full brief.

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

A "real deployment" is `NODE_ENV=production` with `LLM_MOCK=0`, or a Vercel production deployment. A missing or invalid value stops the server at start with a message naming the variable. Server secrets are never sent to the browser; only `NEXT_PUBLIC_` variables are. `.env.local` is git-ignored and the Turnstile values in it should be Cloudflare's test keys until you create real ones, and must be replaced before going live.

Check what is configured at any time with <http://localhost:3000/api/health>. It reports true or false per service and never a secret.

## Scripts

| Script                                    | What it does                                                         |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                                | Start the dev server                                                 |
| `pnpm build`                              | Production build                                                     |
| `pnpm start`                              | Serve the production build                                           |
| `pnpm lint`                               | ESLint                                                               |
| `pnpm typecheck`                          | Generate Next.js route types, then `tsc --noEmit`                    |
| `pnpm test`                               | Unit and integration tests (Vitest)                                  |
| `pnpm test:e2e`                           | Playwright smoke tests against a production build                    |
| `pnpm format`                             | Format with Prettier (`format:check` only checks)                    |
| `pnpm llm:check`                          | Real calls to Groq and Gemini, the fallback, and the database        |
| `pnpm clarify:try "<idea>"`               | Run the real clarifier on one idea and print the questions           |
| `pnpm forge:try "<idea>" --target claude` | Run the whole pipeline with real keys: PET, prompt, checks and score |
| `pnpm db:generate`                        | Create a migration from `src/db/schema.ts`                           |
| `pnpm db:migrate`                         | Apply migrations to the database in `DATABASE_URL`                   |
| `pnpm db:studio`                          | Browse the database in Drizzle Studio                                |

The first time you run the end-to-end tests, install the browser with `pnpm exec playwright install chromium`.

## AI layer, database and limits

- **AI layer** (`src/lib/llm/`): the only code that talks to an AI provider. Groq is primary and Gemini is the fallback; the judge uses Gemini first. It gives you `generateStructured` (a zod-validated object, with one repair retry) and `streamText` (cancellable). With `LLM_MOCK=1` it answers from `fixtures/llm/` and needs no keys. Wrap anything a visitor typed with `wrapUserInput` and `wrapUserContext`.
- **Database** (`src/db`): Drizzle on Neon Postgres. Two tables, `llm_calls` (one row per AI call, never any prompt content) and `shared_prompts`. Migrations live in `drizzle/`.
- **Limits** (`src/lib/limits`): `DAILY_PROMPTS_PER_IP` forge sessions per IP per rolling day and `LLM_CALLS_PER_MINUTE` AI calls per IP per minute, counted from `llm_calls`. IPs are stored only as a salted sha256 hash. Over the limit gives HTTP 429 with a `Retry-After` header.
- **Turnstile** (`src/lib/turnstile.ts`): server-side verification, using Cloudflare's test secret in development.

### The flow

1. **Describe.** Type an idea in any language, optionally paste context (a `package.json`, a folder tree, an error message).
2. **Clarify.** PromptForge asks every missing question in one batch, in your language and script, at most 5 questions and 2 rounds. "Skip questions" jumps ahead and turns the gaps into assumptions.
3. **Choose your AI.** Claude, ChatGPT, Claude Code, Cursor, GitHub Copilot or Generic.
4. **Ready.** A summary of what was understood, your answers and the assumptions. Generation arrives in Phase 3.

Each run is a session with no login. The browser keeps the session id and a secret token in `localStorage`, so a refresh resumes where you were. The server stores only a hash of the token. Routes are under `/api/sessions` and are documented in `src/lib/api/sessions.ts`.

In `pnpm dev`, a "Development only" strip under the panel plays the forging animation. It is not in production builds.

With `DATABASE_URL` empty the app keeps sessions in a temporary in-memory database, so mock mode needs no account. Set it to your Neon string (and run `pnpm db:migrate`) to keep sessions.

### Try the clarifier from the terminal

```bash
pnpm clarify:try "mujhe ek expense tracker banana hai"
pnpm clarify:try "मुझे एक टू-डू ऐप बनाना है"
pnpm clarify:try "எனக்கு ஒரு ரெசிபி ஆப் வேண்டும்" --json
```

It makes real calls with your Groq key (and Gemini as the fallback), prints the detected language, the questions and the assumptions, and touches no database. On Windows, run `chcp 65001` first if Indian scripts look garbled in your terminal.

### Check your connections

```bash
pnpm db:migrate    # creates the tables in your Neon database
pnpm llm:check     # four checks, each prints PASS or FAIL, no keys are shown
```

`llm:check` uses your real keys even when `LLM_MOCK=1`. If the database check says it cannot reach the host, see Troubleshooting.

### Troubleshooting

- **`fetch failed` or "No such host is known" for the Neon host.** Your network's DNS server cannot resolve Neon's `*.aws.neon.tech` names. Test with `nslookup <your-host> 8.8.8.8`; if that works, point your network adapter's DNS at `8.8.8.8` and `1.1.1.1` (or switch networks) and run the command again.

## Docs

- [`docs/PROJECT.md`](docs/PROJECT.md): what PromptForge is and the rules for building it
- [`docs/DESIGN.md`](docs/DESIGN.md): the design system, "monochrome precision"
- [`docs/DECISIONS.md`](docs/DECISIONS.md): why things are the way they are

## Deploying

Hosting is Vercel with Neon Postgres. Deployment steps arrive with the features that need them.

## Voice, history and share links

- **Voice** needs a browser with the Web Speech API (Chrome, Edge or Safari). It is capped at `VOICE_MAX_SECONDS` (300).
- **History** is kept in your browser only (last 50 prompts). Clearing site data removes it.
- **Share** makes a public read-only link at `/p/<slug>`. "Stop sharing" removes it at once. The delete code lives in your browser's history, so clearing history means you can no longer stop a link from there.
- After pulling, run `pnpm db:migrate` to add the share columns (migration 0003).
