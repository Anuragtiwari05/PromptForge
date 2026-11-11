# PromptForge: project brief

This is the source of truth for what PromptForge is. If anything else in the repo disagrees with this file, this file wins.

## What PromptForge is

- A single page web app. No login, no signup, no accounts.
- A person types or speaks an idea in English or any Indian language (Hindi, Tamil, Telugu, Marathi, Bengali, Bhojpuri, Hinglish and so on). Typing accepts any language. Voice offers only the languages the browser's Web Speech API supports. Dictation is capped at 5 minutes per prompt.
- If details are missing, the app asks all its clarifying questions in one batch, in the user's language, with a maximum of 2 rounds. The final question is always which AI tool they will use: Claude, ChatGPT, Claude Code, Cursor, GitHub Copilot or Generic.
- Every prompt is built on the PET framework: Persona, Environment, Task. PET is shown as three editable cards, then formatted for the chosen tool.
- A quality score with up to 3 suggestions, each applied in one click. A Re-forge button switches the target tool without asking the questions again.
- History lives in the browser (localStorage). Each prompt can get a simple share link (stored in the database).
- Abuse protection: Cloudflare Turnstile, a daily limit per IP and a per-minute burst limit.
- AI providers: Groq is primary, Gemini is the fallback. The judge uses Gemini so a different model scores the output.
- The Eval Lab is a command line script only, with no admin pages. Its results are saved in the database and shown as a small report section on the page and in the README.
- Hosting on Vercel, database on Neon Postgres. The interface is English only.

## Stack

- Next.js (App Router), React, TypeScript in strict mode, pnpm
- Tailwind CSS, shadcn/ui, lucide-react icons
- `motion` (the package formerly called Framer Motion) for animation
- Drizzle ORM with Neon, and the Vercel AI SDK with Groq and Google providers (arrive in Phase 1)
- Vitest, Playwright, ESLint, Prettier
- GitHub Actions for CI

Exact versions are pinned in `package.json`. Check the current official docs for a tool before using it.

## Phases

| Phase | Scope                                                      |
| ----- | ---------------------------------------------------------- |
| 0     | Setup: project, environment, tooling, design system, shell |
| 1+    | Product features, built one phase at a time                |

Phase 0 builds no product features. See `docs/DECISIONS.md` for what was left out and why.

## Working rules

- No placeholder features, fake data or TODO stubs. If something cannot work yet, leave it out.
- Ask before changing the stack or adding any paid service. Record every other decision in `docs/DECISIONS.md`.
- Strict TypeScript, zod for all external input, small modules and clear names.
- Server secrets never reach the browser. Only `NEXT_PUBLIC_` variables may be used on the client.
