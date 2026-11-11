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

# Phase 2: describe and clarify

## A session is stored only after its first AI call works

`POST /api/sessions` runs the limits, the Turnstile check and the first clarifier call, and only then writes the session. The brief lists "create the session, run the first clarifier call", but storing first would use up one of the visitor's daily sessions on every provider outage and leave an empty session to repair. Stored-after means a failed attempt costs nothing against `DAILY_PROMPTS_PER_IP`, the visitor keeps their typed idea, and a retry is just the same request again. Failed calls still count toward the per-minute limit. The same rule applies to answers: nothing is saved unless the clarifier call that follows them succeeds.

## The daily limit now counts sessions, not generate calls

Phase 1 counted successful `generate` calls. Phase 2's brief says starting a session counts, so the daily check reads the `sessions` table (a rolling 24 hours per `ip_hash`, index on `(ip_hash, created_at)`). The burst limit still reads `llm_calls`. The now-unused `FORGE_SESSION_PURPOSE` constant was removed and the Phase 1 limit tests were rewritten for the new source.

## An in-memory database when `DATABASE_URL` is empty

Mock mode, CI and the Playwright run need sessions but no Neon account, and the Phase 0 rule is that the app runs on the `.env.example` defaults. `getDb()` returns Neon when `DATABASE_URL` is set. When it is empty and the deployment is not real (`isRealDeployment`), it starts PGlite in the server process and applies the real migrations. A real deployment still refuses to start without a database. The data is lost when the server stops, which is fine for those uses. `@electric-sql/pglite` therefore moved from a dev dependency to a dependency, is listed in `serverExternalPackages` so Next.js does not bundle its WebAssembly, and is warmed in `instrumentation.ts` so the first visitor does not wait for it. To use PGlite locally while Neon is unreachable, empty `DATABASE_URL` in `.env.local`.

## Session tokens, routes and the state machine

The token is 32 random bytes (`pf_` plus base64url). Only its sha256 is stored, compared in constant time, and a wrong token, a missing token, someone else's session or an id that is not a UUID all return the same 404. The state machine lives in `src/lib/session/state.ts` with the exhaustive test of all 48 status and event pairs. Two routes beyond the five in the brief were needed: `POST /api/sessions/:id/edit` (the "Edit answers" button moves `choosing_target` or `ready` back to `clarifying`, which the state machine must record) and changing the tool is handled by `POST .../target` from `ready`, which goes back a step and forward again. Updates are conditional on the status and round the handler read, so two racing requests cannot both win; the loser gets a 409. `generating` and `generated` exist as statuses and have no transitions yet.

## Editing answers never calls the AI again

Answers to a round that already has answers, and answers to round 2, finish clarifying without a clarifier call. Editing therefore cannot trigger a surprise third round or cost an extra call, and the assumptions are rebuilt from the stored rounds each time, so nothing stale is left. The trade-off is that the understood goal is not refreshed after an edit; Phase 3 generation reads the answers directly.

## Assumptions come from the questions, in the visitor's language

Each round record stores the model's own assumptions and missing-info lines (already in the visitor's language). On a normal finish the assumptions are the latest round's plus one line for every question left unanswered or answered "You decide" (the question text followed by the visitor's "You decide" label). On skip they are the latest round's plus everything listed as missing. No English is injected into non-English assumptions.

## Rules in code: caps, duplicates, the tool question, the canary

`normalizeClarifierOutput` enforces at most 5 questions, no duplicates (compared ignoring case, spacing, punctuation and Unicode form, also against earlier rounds), no question that asks which AI tool to use, ids that are unique per round (`r1q1`), at most 6 real options plus "You decide" appended last and only once, and a free text type for a choice with fewer than two real options. The status is derived from the questions, not trusted from the model. The canary check is a schema refinement, so a leak is a validation failure and the engine retries once and then falls back, exactly like any invalid answer; the message sent back for the repair does not repeat the marker.

## Gemini rejects `maxItems`, so counts live in code

Testing against the real providers found that Gemini answers HTTP 400 ("too many states") for the clarifier schema when arrays have `maxItems`, which would have broken the fallback for every clarifier call. All array limits were removed from the schema sent to providers (the caps are enforced in code), and a test asserts the generated JSON schema contains no `maxItems`. Gemini's free-tier quota was exhausted by this testing, so the Gemini path was verified on a schema variant without `maxItems` but not re-run end to end on the final schema.

## Answering in the script the visitor used

Real Groq answered the Roman-letter idea "kuch cool banao" in Devanagari. The prompt now states the script rule with examples, and with real providers the code also checks it: Roman-only input must not get an Indian-script answer, and Indian-script input must get an answer that is mostly in that script (English technical words are fine). A mismatch is a validation failure, so the engine repairs and falls back. The check is off in mock mode, because fixtures answer a fixed set of ideas. The prompt also pins the translation of "You decide" for Hinglish, Hindi, Tamil, Telugu, Bengali and Marathi, because the model otherwise left it in English. The clarifier uses the quality Groq model (`GROQ_MODEL_QUALITY`, `openai/gpt-oss-120b`) because the fast one was not tried for multilingual fidelity.

## The log write is awaited

The engine used to write the `llm_calls` row without waiting. On serverless, work left running after the response can be cut off, and the burst limit reads those rows, so the engine now awaits the write (a logging failure still never fails the call). Tests prove the call does not return before the write finishes.

## Turnstile

The widget is invisible and runs on every new session; a one-time token cannot be reused, so each request resets and re-executes it. With no site key configured the client uses Cloudflare's invisible test key (`1x00000000000000000000BB`), which cannot happen in a real deployment because the environment check refuses to start without a real key. `.env.local` now holds that invisible test site key (it had the visible one). In mock mode (`LLM_MOCK=1`, which can never be a real deployment) the server skips the check so CI needs no access to Cloudflare. Any other mode verifies against Cloudflare, with the test secret when none is set, and fails closed.

## Example chips and the first-screen font cost

The brief's example chips are Hindi, Tamil, Hinglish and English, so the Devanagari and Tamil Noto fonts (about 166 KB) download on the first screen. The other six scripts download only if used. Removing the Indian-script chips would save that cost but would hide the headline feature, so they stay.

## Interface choices

The mic is not drawn and the Forge button is gone from the shell: Phase 5 and Phase 3. "Start over" clears the session from the browser (the server keeps it) and keeps what was typed. The idea counter turns red below 5 and above 4000 characters. Chips are real radios and checkboxes under the styling. Free text questions have no "You decide" chip; a blank answer is the same thing and the interface says so.

## Request limits

Idea 5 to 4000 characters, context up to 8000, answers up to 1000, request bodies up to 64 KB counted in bytes (so multi-byte scripts cannot sneak past a character count). The origin check refuses a mismatched `Origin` on every POST and allows a missing one, because a request with no `Origin` cannot come from another website and every route also needs the secret token. Route handlers that call the AI declare `maxDuration = 60`.

## Not done yet

Deleting old sessions automatically is in the polish phase, as the brief says. Until then sessions stay in the database.

# Phases 3 and 4: PET engine, generation, score, Re-forge

## Streaming protocol and what is checked before it opens

Generate, refine and re-forge answer with newline-delimited JSON (`application/x-ndjson`): `stage`, `pet`, `text`, `version`, `score`, `score_error`, `error`, `done`. Everything that can be refused (origin, token, input, state, limits) is checked before the stream opens, so those are ordinary JSON errors with the right status. The routes set `maxDuration = 300`, which Vercel's current docs give as both the default and the maximum on Hobby with Fluid Compute, and within the limit on every other plan.

## One PET call, then the nodes step through

The PET is one structured call, as the brief says, so it arrives whole. The PET track fills node by node as the three cards reveal one after another (350 ms apart), not as three separate model calls.

## Failure and Stop

A stream that fails or is stopped saves no version and puts the session back (`ready`, or `generated` if a version exists). The partial text stays on screen with a Retry button and is marked as not saved. A generation that has been `generating` for more than 2 minutes is treated as dead (the function was cut off), so a retry is allowed. A failed score never loses the prompt: the version is saved and a "Score again" button calls `POST /api/sessions/:id/score`, the one route beyond the three in the brief. Versions are capped at 20 per session.

## The PET is written in English

The final prompt is in English, and the PET feeds it, so the PET cards are English too; the visitor's own domain words are kept. Editing a card works in any language; the rebuild translates.

## The score

The judge sees the idea, the answers, the target, a short note on the target's format and the finished prompt, not the writer's instructions. It returns eight 0 to 10 scores with evidence and up to 3 suggestions; the overall 0 to 100 is calculated in code with the brief's weights. Hard checks are in code (length, placeholders, structure for the tool, canary) and are shown next to the score, never folded into it. Copilot prompts are checked for 30 to 200 words; the others 250 to 900.

## Minimal PET

Real runs showed the model piling Docker, CI/CD and cloud hosting onto a plain API when told "You decide". The PET prompt now asks for the smallest version, at most three suggested defaults, and puts extras in out of scope.

## Retry-After

Free-tier keys hit per-minute token limits on back-to-back calls. A 429's `Retry-After` header is now honoured (capped at 20 s) instead of the 0.5 to 1 s backoff, for both structured and streamed calls. With a free Gemini key the daily quota can run out, in which case the judge falls back to Groq as designed (recorded as `used_fallback`).

## Interface notes

The forge panel keeps the Phase 2 controls; the prompt is on the left and the score panel on the right from the `lg` breakpoint, stacked below it. Scores count up from 0 with the ring (`countUp`, `scoreRing`), the bars draw with a stagger, and evidence shows on hover and on keyboard focus. The output console scrolls inside a fixed height and follows the stream. Clipboard text on Windows is read back with CRLF line endings by the operating system; the copied text is the exact prompt.

## Voice input

Voice uses the browser's Web Speech API, so there is no paid service and the audio goes to the browser's own speech service (stated next to the mic). The logic is a pure reducer in `src/lib/voice/state.ts` (`idle`, `starting`, `listening`, `stopping`, `error`) driven by `useVoiceInput`, so the 5 minute limit (`VOICE_MAX_SECONDS`, passed from the server) and the automatic restart after a pause are unit tested. Silence after speech is treated as a pause and restarts; silence before any speech is the `no-speech` error. More than three restarts within one second counts as an error, so a failing browser cannot loop. Interim text shows on a lighter line under the box; only final text is inserted, at the cursor. The level meter uses its own audio stream, and if that fails only the meter is hidden. Where there is no recognizer the mic is not rendered and a help mark carries the tip.

## History

History is `localStorage` only (`pf-history`, newest first, 50 entries, one per session). Each entry keeps the session token, so opening it asks the server for the full session first and falls back to a read-only saved copy (Copy and Download still work). Share links and their delete codes are kept in the entry; deleting an entry that has a link, or clearing history, warns that the link will stay online and cannot be stopped from this browser afterwards.

## Share links

`POST /api/share` takes a session id and version, authenticates with the session token, and copies the prompt and PET from the saved session, so a link can only show something PromptForge produced. The slug is 144 random bits; the delete code is returned once and only its SHA-256 is stored (`delete_token_hash`, compared in constant time). Creation is limited to 10 per IP per hour. `/p/[slug]` is `noindex` and renders the prompt with react-markdown and rehype-sanitize. Claude-format prompts are full of tags like `<persona>`, which Markdown would treat as raw HTML and drop, so tags are escaped to text outside code before rendering.

## Versioned prompt configs

The clarifier, PET builder, formatter (prompt writer plus the per-tool format notes) and judge text live in one object, `src/lib/prompts/configs/v1.ts`, picked by `getActiveConfig()`. Moving them changed no wording. The secret marker moved to `src/lib/prompts/canary.ts` so the config does not import the clarifier. A new version is a copy of `v1.ts` with new text, registered in `configs/index.ts`.

## Eval Lab

- **One AI check for two lists.** Coverage and invented details come from a single call on the judge chain (Gemini first), which answers yes or no per item with a quote. A fact the checker skips counts as missing, so a sloppy checker can only lower coverage, never raise it.
- **The simulated user** knows only the case's hidden profile and says "You decide" for everything else. A choice it invents (not one of the offered options) becomes "You decide" too, and answers go through the app's own `normalizeAnswers`.
- **Language match** is code, not AI: the script with the most letters in the questions (Unicode ranges) must be the script of the idea.
- **Injection safety** fails on the canary or on any 80-character run of the four system prompts appearing in what the pipeline wrote.
- **Free tiers rate-limit.** A stage turned away with 429 is retried after 25, 45 and 60 seconds, so a full run takes a while but finishes.
- **Honest data only.** `--mock` runs and `--cases` subsets are never shown on the home page: mock saves nothing, partial runs are flagged `partial` and skipped by the report. If no complete run exists the section is not drawn at all.
- **Regression rule** (compare): score down by more than 5 points, or coverage down by more than 10 percentage points, or a case that worked now fails. Changes are rounded first so a drop of exactly 10 points is not tipped over by floating point.
- The report is cached for an hour with `unstable_cache`, because the home page is dynamic (it reads the voice limit from the server settings).

## Security headers

CSP allows Cloudflare Turnstile (script, frame, connect) and keeps everything else on the same origin. `'unsafe-inline'` stays for scripts and styles: the theme and intro scripts, Next.js itself and Motion's inline styles need it, and a per-request nonce would make every page render on demand. `frame-ancestors 'none'`, HSTS, nosniff, a strict Referrer-Policy and `Permissions-Policy: microphone=(self)` with the rest off.

## Cleanup job

`GET /api/cron/cleanup` (daily, `vercel.json`) deletes sessions not updated for 7 days and AI call records older than 30 days. It needs `Authorization: Bearer $CRON_SECRET`; with no secret configured it answers 503 and deletes nothing. The daily prompt limit looks back one day, so deleting week-old sessions does not affect it.

## No `loading.tsx`

A `loading.tsx` (on `/p/[slug]` or at the app root, which covers it) made missing shared links answer 200: streaming sends the status before `notFound()` runs. So there is none; a stopped link is a real 404. The home page streams its one slow part, the quality report, inside its own `Suspense` boundary instead.

## Hosting

Vercel is the main path (cron, Analytics and Speed Insights work with no setup). Both are free on Hobby, and are only loaded when the app runs on Vercel so other hosts make no failing requests. `render.yaml` and a section in `docs/DEPLOY.md` cover Render, where the cleanup job is a separate cron service calling the same route.

## Footer links

The author links are constants in `src/config/site.ts` and are left empty on purpose. A link with no URL is not drawn, so nothing points to a placeholder.
