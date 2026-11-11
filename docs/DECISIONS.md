# Decisions

One short paragraph per decision. Phase 0 decisions come first; entries whose heading says superseded were replaced by the Phase 1 design overhaul and are kept for history. Phase 1 decisions are at the bottom.

## Node 26 in `.nvmrc`

Node 26 became the active LTS on 2026-10-28, so `.nvmrc` and CI use `26`. `engines.node` stays at `>=20.9.0`, which is what Next.js 16 requires, so older installs still work. Phase 0 was verified locally on Node 23.3.0, which is not an LTS line. Upgrade it with `nvm use` when convenient.

## TypeScript 6.0.3, not 7

TypeScript 7.0.2 is the latest release, but `typescript-eslint` (which `eslint-config-next` relies on) declares support for `<6.1.0`. TypeScript 6.0.3 is the newest version the lint toolchain supports. Revisit when typescript-eslint adds TypeScript 7.

## ESLint 9.39.5, not 10

ESLint 10 exists, but `eslint-config-next` 16.4.6 is built and tested against ESLint 9. Staying on the last 9.x avoids plugin compatibility surprises.

## Tailwind through the documented PostCSS plugin

`create-next-app` generated a Turbopack loader rule for Tailwind. The Next.js and Tailwind docs describe `@tailwindcss/postcss` with a `postcss.config.mjs`, which also works with shadcn/ui, Prettier's Tailwind plugin and any bundler. The project uses that documented path. The generated `cacheComponents` and `partialPrefetching` flags are also off: Phase 0 has nothing to cache, and Cache Components adds rules about reading dynamic data such as the current time, which the health route does. Turn them on in a later phase if caching becomes useful.

## shadcn/ui on the Radix base, with our own `cn` and Button

`shadcn init` added an unpinned third-party package named `cn` and re-exported `cn` from it. That is a three-line helper, so `src/lib/utils.ts` implements it with `clsx` and `tailwind-merge`, which were already dependencies, and the `cn` package was removed. The generated Button was rewritten to match the design system (8px radius, yellow primary, physical press). `radix-ui` and `shadcn` are pinned to exact versions.

## Contrast adjustments to three light-theme colours (superseded in Phase 1)

The spec asked for every text and background pair to meet WCAG AA. Three light values failed, so they were darkened in lightness only: focus `#2F6FDB` to `#2362CB` (links reached 3.8:1, now above 4.5:1), fault `#D2463C` to `#BC352B` (error text reached 3.6:1), and led-ok `#3FA36B` to `#3D9D67` (LED against the panel was 2.9:1, needs 3:1). All dark values and the signal yellow are unchanged. Yellow on a light panel is only 1.5:1, so it is never used as the sole indicator there; text on yellow is always ink at 9.7:1. `src/design-tokens.test.ts` now checks all pairs on every test run.

## Extra tokens for text on the housing and for shadcn (superseded in Phase 1)

The spec has no colour for text on the machine-green housing, so `--housing-ink` (`#E8ECE6`) and `--housing-muted` were added and tested for contrast. shadcn's `bg-muted` needs a subtle fill, so `--muted-fill` exists. The spec's "muted" text token is exposed as `text-muted-foreground`, which is the name shadcn components already use.

## Environment validation rules

`src/env.ts` validates everything with zod and reports every problem at once, naming the variable and never printing a value. The spec says the database and Turnstile are required "only in production", but it also says the app must build and run on the `.env.example` defaults, and `next build` and `next start` both set `NODE_ENV=production`. So "production" means a real deployment: `NODE_ENV=production` with `LLM_MOCK=0`, or `VERCEL_ENV=production`. In production `LLM_MOCK` must be set explicitly, and `LLM_MOCK=1` is refused on a Vercel production deployment so fake answers cannot ship by accident. A real deployment also rejects Cloudflare's test keys and a salt shorter than 16 characters. `VOICE_MAX_SECONDS` is capped at 300. Validation runs at server start through `src/instrumentation.ts`, and `getServerEnv()` throws if called in the browser.

## Default model IDs

Groq's docs list `openai/gpt-oss-20b` (fastest, cheapest) and `openai/gpt-oss-120b` (flagship), and both support structured output, so they are the fast and quality defaults. For Gemini, `gemini-3.6-flash` is the only general model labelled stable. `gemini-4-carbon` is described as Google's strongest reasoning model but has no stability label, so it was not made the default for the judge. The judge still runs on a different vendor from Groq, which is what the spec requires. To try the stronger judge, change `GEMINI_MODEL_JUDGE` in `.env.local`.

## Turnstile test keys in `.env.local`

Cloudflare publishes dummy keys that always pass. They are in `.env.local` only, with a comment, and `.env.example` leaves both Turnstile values empty. Validation refuses them in a real deployment, so they cannot reach production unnoticed.

## Health endpoint

`GET /api/health` returns `status`, `time`, `llmMock` and a `services` object with a boolean each for `groq`, `gemini`, `database` and `turnstile`. A service counts as configured when its key and model names (or connection string) are present. If the environment is invalid it returns 503 with the names of the broken variables only. It sends `Cache-Control: no-store`.

## Theme handling (changed in Phase 1: dark is now the default, no system following)

The theme is stored as `light` or `dark` under `pf-theme` in `localStorage`, and the inline `<head>` script follows the pattern from the Next.js "preventing flash before hydration" guide. With nothing stored it follows the system setting live. The toggle flips between the two themes and always saves an explicit choice. There is no third "back to system" control in Phase 0, to keep the header to one button; add one if it proves needed.

## What the idle shell leaves out (updated in Phase 1)

The layout sketch shows a mic button and a language selector. Neither can work until voice input exists, and the working rules say to leave out anything that cannot work, so they are not drawn. The Forge prompt button is present but disabled, with a line beside it saying generation is not connected. That line should be deleted in Phase 1 when the button works. The quality report strip is Phase 7. No sample prompts, scores or numbers appear anywhere.

## The one plain line is the page heading (superseded in Phase 1: the wordmark is the h1)

The sentence explaining what the app does is the page's `h1`, set at a modest size, so the page has a proper heading for screen readers without a marketing headline.

## Fonts (superseded in Phase 1: Geist Sans and Geist Mono)

Archivo is loaded with its width axis and used at 118% width for the wordmark and headings. IBM Plex Sans is the body font. IBM Plex Mono is loaded but not preloaded because it appears only in the output console, which arrives later.

## Testing approach

Unit tests cover the env schema, the service flags, the motion tokens and the colour contrast pairs. The Playwright smoke test runs against the production build at 1280px (Desktop Chrome) and on a phone viewport (Pixel 7, also Chromium, so only one browser is installed). It checks the page loads without console errors, the theme toggle works both ways and survives a reload, the system theme applies with no flash, and the health endpoint returns booleans only.

## CI

The workflow runs install, a Prettier check, lint, typecheck, unit tests, build, then Playwright, all with `LLM_MOCK=1`. The Prettier check is one addition to the requested list because it costs seconds. Actions are pinned to major version tags, not commit hashes. Pin hashes if the repo's supply-chain requirements tighten.

## pnpm 12 settings

pnpm 12's release-age protection held back `lucide-react@1.72.0` as too new, so it is listed in `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`. Remove that line once the release is old enough. The scaffold also disabled install scripts for `sharp` and `unrs-resolver`. Nothing in Phase 0 needs them.

## Not installed yet

Drizzle, the Neon driver, the Vercel AI SDK and its Groq and Google providers arrive in Phase 1, as the brief says. No paid service was added.

## Icon (updated in Phase 1)

`src/app/icon.svg` replaces the default favicon with a yellow indicator square on a green housing.

# Phase 1, Part A: design overhaul

## Monochrome palette replaces the factory floor

The black and white direction replaces the Phase 0 colours, fonts and shell completely. Every old token (signal, housing, led-ok, focus and the helper text tokens) is gone, `led.tsx` and `step-rail.tsx` were deleted, and a test fails if an old token name reappears or if any token other than `fault` is not pure grey.

## Contrast adjustments in the monochrome palette

Three values from the brief failed WCAG AA where they are used and were changed in lightness only. Dark `dim` `#737373` is 4.4:1 on black and 3.9:1 on `raised`, where placeholders sit, so it is now `#808080` (4.7:1 on `raised`). Light `dim` `#737373` is 4.2:1 on `raised`, so it is now `#6B6B6B`. Light `fault` `#DC2626` is 4.3:1 on `raised`, so it is now `#D52222`. Everything else in the table passes unchanged. Borders (`line`, `line-strong`) are subtle on purpose and are not held to a ratio; each bordered control also has a label and a distinct fill.

## Dark is the default, the system setting is no longer followed

The brief says dark is the default, so the theme script falls back to dark, not to the system setting, and the live "follow the system" listener was removed. A saved choice still wins and persists. With scripts disabled the page is dark.

## Geist through next/font/google

The Next.js fonts guide loads Geist with `next/font/google`, so that is used for both Geist Sans and Geist Mono; there is no extra `geist` package. The wordmark gets its weight and tight tracking from a `text-display` type token, not a second font.

## Page load sequence is decided before first paint

The intro needs the animated items hidden before React hydrates, or the real text would flash and then disappear. A second inline script in `<head>` sets `data-intro="play"` on `<html>` only when the sequence will run (not with reduced motion, not after a reload in the same tab), and CSS start states key off that attribute. With scripts off or reduced motion nothing is ever hidden. Components animate themselves in with a small hook, and a controller clears the attribute and records `pf-intro` in `sessionStorage` after about 1.2 seconds. Once per visit is interpreted as once per tab session.

## Dot grid spotlight

The grid and its spotlight are two fixed CSS layers. Both use radial gradients, the spotlight through a mask that follows the pointer through two CSS variables updated in `requestAnimationFrame`, with no React state and no blur. The brief bans colour gradients, gradient text and blur; a radial mask drawing dots is not any of those. No listener is attached on touch devices, with a coarse pointer, or with reduced motion.

## Light beam is an SVG stroke

The beam is a dashed SVG rectangle stroke whose dash offset animates around the console border. It is a single white streak, not a gradient. It renders only while forging and not under reduced motion.

## Block cursor

The idea console uses `caret-shape: block` with an ink caret colour. Browsers without support show a normal ink caret. A true block caret in a textarea otherwise needs a mirrored overlay, which was not worth the accessibility and IME risk. The streamed output shows a real block span at the end of the text.

## Mic and language controls

The brief's layout lists a language and mic control. Voice input is a later phase, so the mic is drawn but disabled, with the same note as the Forge button, and the language selector is not drawn because its options are whatever the browser's speech recognition supports. Both arrive with voice.

## PET track replaces the three-step rail

The Describe, Clarify, Prompt rail from Phase 0 is gone; the brief's layout has only the PET track. The step slide transition exists as a preset (`stepSlide`) for when steps return.

## Development-only forging preview

The preview strip is rendered only when `process.env.NODE_ENV !== "production"`, which Next.js replaces at build time so the branch is removed from production bundles. The preview streams a plainly labelled line that says no prompt was generated, so no fake prompt content exists anywhere. A Playwright test against the production build asserts the control and the beam are absent.

## Motion presets

`src/lib/motion.ts` now holds durations (150, 250, 400 ms), easings, two springs, the page load timeline (totalling 1.15 s), the press scales, `stepSlide`, `scoreRing`, `countUp` and `meterBarHeights`. The last four are unit tested but not used by any screen yet; they are what the brief asked to have ready for later phases.

# Phase 1, Part B: AI layer, database and limits

## Versions pinned

`ai` 7.0.169, `@ai-sdk/groq` 4.0.81, `@ai-sdk/google` 4.0.117, `drizzle-orm` 0.45.4, `drizzle-kit` 0.31.11, `@neondatabase/serverless` 1.2.0, `@electric-sql/pglite` 0.5.16 (tests), `tsx` 4.23.15 (scripts) and `@next/env` 16.4.6 (so `drizzle.config.ts` and scripts read `.env.local` the way Next.js does). pnpm's release-age protection held back the newest AI SDK packages, so it added them to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`; they are Vercel's official packages. Remove those lines once the releases are old enough. `esbuild` (pulled in by drizzle-kit and tsx) is set to `false` under `allowBuilds`: its install script is not needed because the binary ships as a platform package.

## One module talks to the providers

Everything goes through `src/lib/llm/`. Only `providers.ts` imports the AI SDK providers, and it uses `generateText` with `Output.object` for structured answers and `streamText` for streams (AI SDK 7's current API). AI SDK 7 refuses `system` messages inside `messages`, so the adapter moves them to the separate `instructions` option; this was a real bug caught by `pnpm llm:check`. The SDK's own retries are switched off (`maxRetries: 0`) so the engine controls backoff and fallback.

## Fallback, retry and repair rules

Per provider: a 429, 5xx or network error is retried with exponential backoff (500 ms, 1 s, then give up; at most 2 retries). Auth and bad request errors are not retried. A timeout (45 seconds per attempt) is not retried either, so one slow provider cannot cost three times 45 seconds. An answer that fails the zod schema gets exactly one repair retry that shows the model its own answer and the validation error. If a provider still fails, for any reason except the caller cancelling, the same request goes to the next one. A cancelled call is never sent to the fallback. If every provider fails, the caller gets a typed `LlmError` (never a thrown exception) listing what was tried. The engine validates every answer itself even though the SDK already does, so any adapter, including fakes in tests, gets the same guarantees.

## Streaming falls back only before the first chunk

Text already shown to the visitor cannot be taken back, so retries and the Gemini fallback happen only while nothing has been sent. After the first chunk an error ends the stream with a typed error. Stopping reading, or aborting the signal, cancels the provider request; this was checked against live Groq.

## The judge chain

`judge: true` builds Gemini (`GEMINI_MODEL_JUDGE`) first and Groq's quality model only as the fallback, so a different vendor scores the output whenever Gemini is up.

## One llm_calls row per call

A call that tried Groq three times and then succeeded on Gemini is one row: provider `gemini`, `used_fallback` true. Failed calls are recorded with their error code. Rows are written only when the caller passes an `ipHash`, and a logging failure never fails the AI call. The console log line and the row never contain prompt or answer content, and tests assert that. Purposes are a fixed list (`connection_check`, `clarify`, `generate`, `judge`, `refine`); the feature functions that use the last four arrive in later phases and no empty stubs were created for them.

## Limits

One `generate` call is one forge session. The daily limit counts a visitor's successful `generate` calls in a rolling 24 hours, so a provider outage does not use up anyone's day, and `Retry-After` is the exact time the oldest session leaves the window. The burst limit counts every call in a rolling minute, including failures, because a failed call still costs provider capacity. Both read `llm_calls`, so nothing else is stored. Checking and recording are separate steps, so simultaneous requests can overshoot a limit slightly; for abuse protection that is acceptable. A visitor with no IP header (local development) shares one bucket.

## IP hashing

`ip_hash` is the hex sha256 of `IP_HASH_SALT:ip`. The IP comes from `x-vercel-forwarded-for`, then `x-real-ip`, then the first `x-forwarded-for` entry. On Vercel the platform sets these itself, so visitors cannot spoof them.

## Turnstile

`verifyTurnstile` posts to Cloudflare's siteverify endpoint, validates the reply with zod and fails closed on any network, HTTP or format problem. Outside a real deployment with no secret set it uses Cloudflare's official always-pass test secret, so development works without a Turnstile account. The Phase 0 rule still decides what "production" means: a real deployment (`NODE_ENV=production` with `LLM_MOCK=0`, or Vercel production) refuses to start without both Turnstile keys, and refuses the test keys. A mock-mode production build, which CI uses, may start without them.

## Database driver and tests

The app uses Drizzle over Neon's HTTP driver (`neon-http`), which needs no connection pool on serverless. The `Database` type is the generic Drizzle Postgres type, so the limits code runs unchanged on PGlite. PGlite works with Drizzle's current docs, so the integration tests run the real generated migration against an in-process Postgres with no external database, and CI needs none. `shared_prompts.slug` has a unique index, which is also its lookup index.

## Mock mode and the failing-primary fixture

With `LLM_MOCK=1` the chain is built from mock adapters that read `fixtures/llm/<purpose>.json`. `fixtures/llm/primary-failure.json` describes a Groq outage. It is switched on through the `failPrimary` option of `createMockAdapters`, used by tests, and not through an environment variable, because the brief fixed the list of variables. A purpose with no fixture returns a typed `mock_fixture_missing` error.

## Connection check

`pnpm llm:check` always makes real calls, even if `.env.local` says `LLM_MOCK=1`, by overriding the flag in memory only; it never edits the file. It redacts every secret and any connection string from what it prints, and shows the underlying cause of a failure. The fallback check wraps the real Groq adapter so it fails like a 503 and confirms Gemini answers. Scripts are CommonJS because the project is not `"type": "module"`, so they use an `async main()` and not top-level await.

## What is not wired yet

No route handler calls the AI layer, `guardRequest` or `verifyTurnstile` yet. They are built, tested and ready for Phase 2, and nothing in the running app changes in this part.
