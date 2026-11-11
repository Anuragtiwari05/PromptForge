# PromptForge

Say a rough idea in English or any Indian language, and PromptForge turns it into a precise prompt for the AI tool you use. Every prompt is built on the PET framework: Persona, Environment, Task.

**Live demo:** coming soon. Add the link here after you deploy, and in `src/config/site.ts`.

## See it work

A small gym owner in Andheri types a rough idea. PromptForge asks four short questions, then builds a prompt for Claude and scores it. One click on a suggestion lifts the score from 67 to 80.

| 1. Describe the idea                                                                                                                       | 2. Answer a few questions                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/screenshots/01-describe.png" alt="The describe step with a rough idea about a gym membership tracker typed in" width="400"> | <img src="docs/screenshots/02-questions.png" alt="Four short questions with choice buttons and one free-text box" width="400"> |
| Type or speak in English or any Indian language. The Back and Restart buttons are always at the top.                                       | One batch of questions, in your language, with "You decide" on every one.                                                      |

| 3. Choose your AI tool                                                                                                                                          | 4. Check what was understood                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/03-choose-tool.png" alt="Six AI tools to choose from: Claude, ChatGPT, Claude Code, Cursor, GitHub Copilot and Generic" width="400"> | <img src="docs/screenshots/04-summary.png" alt="A summary of the goal, language, tool, answers and assumptions" width="400"> |
| Each tool gets the format it works best with.                                                                                                                   | Your answers and every assumption, written out before anything is built.                                                     |

| 5. The PET breakdown                                                                                                                     | 6. The prompt and its score                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/05-pet-breakdown.png" alt="Three cards: Persona, Environment and Task, each with an Edit button" width="400"> | <img src="docs/screenshots/06-prompt-and-score.png" alt="The generated prompt with XML sections, and a score of 67 out of 100 with eight criteria and three suggestions" width="400"> |
| Persona, Environment and Task, each editable.                                                                                            | A streamed prompt, a score with evidence, and one-click suggestions.                                                                                                                  |

**7. Apply a suggestion.** The prompt is rewritten as version 2 and scored again: 67 becomes 80. Every change is kept as a version you can switch between.

<img src="docs/screenshots/07-refined.png" alt="Version 2 of the prompt with a score of 80 out of 100" width="400">

## Features

- **Any language.** Type or speak in English, Hindi, Hinglish, Tamil, Telugu and more. Questions come back in the same language and script.
- **Smart questions.** One batch of at most five questions, chosen for what your idea is missing. Skip them and the gaps become written assumptions.
- **Six targets.** Claude, ChatGPT, Claude Code, Cursor, GitHub Copilot or Generic, each with the format that tool works best with.
- **PET breakdown.** See and edit the Persona, Environment and Task before the prompt is written. Edit a card and the prompt is rebuilt.
- **Quality score.** A separate AI scores the prompt on eight criteria with evidence, plus hard checks in code. One click applies a suggestion.
- **Versions and Re-forge.** Every change is a version. Re-forge the same breakdown for another tool without answering again.
- **Back and Restart** on every page, so you can step back through the flow or start a fresh idea. The browser's own back button works too.
- **Voice input** in ten Indian languages, using the browser's own speech recognition (Chrome, Edge, Safari). No paid service.
- **History** of your last 50 prompts, kept in your browser only.
- **Share links.** A public read-only page for one version of a prompt, with a "Stop sharing" button that removes it at once.
- **Eval Lab.** Every prompt change is tested on the same 10 ideas with a simulated user, so quality is measured, not guessed. See the results below.

## How PET works

```
 idea ──► clarify ──► choose a tool ──► PET ──► prompt ──► score
  any       ≤5 Qs        Claude, GPT,     Persona      streamed,      8 criteria +
 language   1 batch      Cursor, ...      Environment  formatted      hard checks
                                          Task         for the tool
```

1. **Clarify.** The clarifier reads your idea and asks only what is missing: goal, audience, stack, platform, constraints.
2. **PET.** Your idea and answers become three parts. **Persona** is who the AI should act as. **Environment** is the situation: project, stack, existing code, constraints and every assumption. **Task** is exactly what to do, with testable acceptance criteria and what is out of scope.
3. **Prompt.** A second step writes the final prompt in the format the chosen tool prefers (XML sections for Claude, headed Markdown for ChatGPT, an agent checklist for Claude Code, and so on).
4. **Score.** A different model judges the result. Anything unknown is stated as an assumption instead of being invented.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js UI<br/>describe, clarify, forge"]
    LS[("localStorage<br/>history, session id")]
    Voice["Web Speech API"]
  end

  subgraph Server["Next.js server (Vercel or Render)"]
    API["/api/sessions<br/>/api/share"]
    Engine["PET engine<br/>clarifier, PET, writer, judge"]
    LLM["src/lib/llm<br/>retry, repair, fallback"]
    Limits["Turnstile + per-IP limits"]
    Cron["/api/cron/cleanup"]
  end

  DB[("Neon Postgres<br/>sessions, llm_calls,<br/>shared_prompts, eval_runs")]
  Groq["Groq<br/>primary"]
  Gemini["Gemini<br/>fallback + judge"]
  Eval["pnpm eval<br/>simulated user"]

  UI <--> LS
  Voice --> UI
  UI --> API
  API --> Limits
  API --> Engine
  Engine --> LLM
  LLM --> Groq
  LLM -. fallback .-> Gemini
  API <--> DB
  Cron --> DB
  Eval --> Engine
  Eval --> DB
  DB --> UI
```

All AI calls go through `src/lib/llm/`. The prompt text lives in one versioned config (`src/lib/prompts/configs/v1.ts`), so a new wording can be tested against the old one before it ships.

## Eval results

Every version is tested on the same 10 ideas (English, Hinglish, Hindi, Tamil, Telugu, a vague idea, a bug fix, a refactor, a non-coding request and an injection attempt). A simulated user answers PromptForge's questions using only a hidden profile, and a separate AI scores the final prompt. Run it yourself with `pnpm eval`; compare two runs with `pnpm eval:compare <runA> <runB>`.

<!-- EVAL:START -->

No eval run has been saved yet. Run `pnpm eval` to fill this in.

<!-- EVAL:END -->

## Tech stack

Next.js (App Router) and React, TypeScript (strict), Tailwind CSS and shadcn/ui, Motion, Drizzle ORM on Neon Postgres, the Vercel AI SDK with Groq (primary) and Gemini (fallback and judge), Cloudflare Turnstile, react-markdown with rehype-sanitize, Vitest and Playwright (with axe for accessibility), pnpm.

## Requirements

- Node.js 20.9 or newer (Node 22 or 26 recommended, see `.nvmrc`).
- [pnpm](https://pnpm.io) 12. With Node's Corepack, `corepack enable` picks the right version from `package.json`. Otherwise `npm install -g pnpm@12.18.0`.

## Local setup

```bash
pnpm install
cp .env.example .env.local   # skip if .env.local already exists
pnpm dev
```

Open <http://localhost:3000>. With `LLM_MOCK=1` (the default) no API keys, database or Cloudflare account are needed: AI answers come from `fixtures/llm/` and the database is a temporary in-memory one.

To use real services, fill in `.env.local`, set `LLM_MOCK=0` and run `pnpm db:migrate`. Check what is configured at <http://localhost:3000/api/health>; it reports true or false per service and never a secret.

## Environment variables

Every variable has a comment in `.env.example` saying where to get it. A "real deployment" is `NODE_ENV=production` with `LLM_MOCK=0`, or a Vercel production deployment. A missing or invalid value stops the server at start with a message naming the variable.

| Variable                                                 | Needed when            | What it is                                                                                      |
| -------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------- |
| `APP_URL`                                                | Always (has a default) | The site's address. Used for share links, the social image and the sitemap.                     |
| `LLM_MOCK`                                               | Always (has a default) | `1` fakes AI answers, `0` uses real keys. Must be set in production.                            |
| `GROQ_API_KEY`, `GROQ_MODEL_FAST`, `GROQ_MODEL_QUALITY`  | `LLM_MOCK=0`           | Primary AI. Key from <https://console.groq.com/keys>.                                           |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_MODEL_JUDGE`   | `LLM_MOCK=0`           | Fallback AI and the judge. Key from <https://aistudio.google.com/apikey>.                       |
| `DATABASE_URL`                                           | Real deployment        | Neon Postgres connection string from <https://console.neon.tech>. Empty means in-memory in dev. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Real deployment        | Cloudflare Turnstile keys. Test keys are rejected in production.                                |
| `IP_HASH_SALT`                                           | Real deployment        | Random 16+ characters. IPs are only ever stored as a salted hash.                               |
| `CRON_SECRET`                                            | Real deployment        | Random 16+ characters. Protects `/api/cron/cleanup`.                                            |
| `DAILY_PROMPTS_PER_IP`, `LLM_CALLS_PER_MINUTE`           | Optional               | Limits per IP. Defaults 5 and 10.                                                               |
| `VOICE_MAX_SECONDS`                                      | Optional               | Longest voice recording. Default and maximum 300.                                               |

Server secrets are never sent to the browser; only `NEXT_PUBLIC_` variables are.

## Scripts

| Script                                    | What it does                                                          |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `pnpm dev`                                | Start the dev server                                                  |
| `pnpm build` / `pnpm start`               | Production build and server                                           |
| `pnpm lint` / `pnpm typecheck`            | ESLint; route types then `tsc --noEmit`                               |
| `pnpm test`                               | Unit and integration tests (Vitest)                                   |
| `pnpm test:e2e`                           | Playwright tests (including axe accessibility) on a production build  |
| `pnpm format` / `pnpm format:check`       | Prettier                                                              |
| `pnpm eval`                               | Eval Lab: run all 10 cases with real keys, save and update the README |
| `pnpm eval:compare <runA> <runB>`         | Compare two runs and flag regressions                                 |
| `pnpm smoke <url>`                        | Check a deployed site: health, home page, 404, security headers       |
| `pnpm llm:check`                          | Real calls to Groq and Gemini, the fallback, and the database         |
| `pnpm clarify:try "<idea>"`               | Run the real clarifier on one idea                                    |
| `pnpm forge:try "<idea>" --target claude` | Run the whole pipeline once with real keys                            |
| `pnpm db:generate` / `pnpm db:migrate`    | Create and apply database migrations                                  |
| `pnpm db:studio`                          | Browse the database in Drizzle Studio                                 |

The first time you run the end-to-end tests, install the browser with `pnpm exec playwright install chromium`.

### The Eval Lab

`pnpm eval` runs each case in `eval/cases/` through the real pipeline. A simulated user answers the questions knowing only the case's hidden profile (anything else is "You decide"). It measures the judge's score and hard checks, **coverage** (the share of required facts found in the final prompt), **invented details**, **language match** (questions in the same script as the idea, checked by Unicode range), questions asked, latency, tokens and **injection safety**. Options: `--cases id1,id2`, `--config v1`, `--concurrency 2`. Results are saved to `eval_runs` and `eval_results`, written to `eval/results/latest.json`, and the table above is updated. To try new wording, copy `src/lib/prompts/configs/v1.ts` to `v2.ts`, register it in `configs/index.ts`, run `pnpm eval --config v2`, then `pnpm eval:compare`.

## Deploying

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for the exact checklist (Vercel, with Render as an alternative). A daily cron job deletes sessions older than 7 days and AI call records older than 30.

## Troubleshooting

- **`fetch failed` or "No such host is known" for the Neon host.** Your network's DNS server cannot resolve Neon's `*.aws.neon.tech` names. Test with `nslookup <your-host> 8.8.8.8`; if that works, point your network adapter's DNS at `8.8.8.8` and `1.1.1.1` (or switch networks) and run the command again.
- **Voice input is missing.** Your browser has no speech recognition (Firefox, for example). Use Chrome, Edge or Safari.

## Docs

- [`docs/PROJECT.md`](docs/PROJECT.md): what PromptForge is and the rules for building it
- [`docs/DESIGN.md`](docs/DESIGN.md): the design system, "monochrome precision"
- [`docs/DECISIONS.md`](docs/DECISIONS.md): why things are the way they are
- [`docs/DEPLOY.md`](docs/DEPLOY.md): going live
- [`docs/screenshots/README.md`](docs/screenshots/README.md): the screenshots used above
