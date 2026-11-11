# Deploying PromptForge

Two ways to go live. **Vercel is the main path** (it is what the app is built for: cron, analytics and previews work with no extra setup). **Render** works too and is described at the end.

Do the "Before you deploy" part once, whichever host you pick.

---

## Before you deploy

Everything here is free. You need five accounts or keys:

| What                 | Where                              | You get                                                     |
| -------------------- | ---------------------------------- | ----------------------------------------------------------- |
| Groq                 | https://console.groq.com/keys      | `GROQ_API_KEY`                                              |
| Google AI Studio     | https://aistudio.google.com/apikey | `GEMINI_API_KEY`                                            |
| Neon (Postgres)      | https://console.neon.tech          | `DATABASE_URL`                                              |
| Cloudflare Turnstile | Cloudflare dashboard, Turnstile    | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` |
| Two random secrets   | your terminal                      | `IP_HASH_SALT` and `CRON_SECRET`                            |

Make each random secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run it twice. Use a different value for each, and different from your local ones.

### 1. Create the production database

1. In Neon, create a project (or a new branch just for production).
2. Copy its connection string. It starts with `postgresql://`.
3. Apply the migrations to it from your computer:

   ```bash
   # macOS / Linux / Git Bash
   DATABASE_URL="postgresql://..." pnpm db:migrate

   # Windows PowerShell
   $env:DATABASE_URL = "postgresql://..."; pnpm db:migrate
   ```

   You should see `migrations applied successfully`. Run it again after any future `pnpm db:generate`.

### 2. Create the Turnstile widget

1. Cloudflare dashboard, Turnstile, **Add widget**.
2. Under **Hostname management** add your real domain (for Vercel, `your-app.vercel.app` and any custom domain). A widget that does not list the domain fails on the live site.
3. Widget mode **Managed** (or Invisible). Copy the **Site key** and **Secret key**.
4. Do not use Cloudflare's test keys (`1x0000...`). The app refuses to start in production with them.

---

## Vercel (recommended)

### 3. Import the repo

1. https://vercel.com/new, **Import Git Repository**, pick `PromptForge`.
2. Framework preset: **Next.js** (detected). Leave build and output settings alone. Install command and build command use the defaults; Vercel reads `packageManager` from `package.json` and uses pnpm.
3. Do **not** deploy yet. Open **Environment Variables** first.

### 4. Set the environment variables (Production)

| Variable                         | Value                                                                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                        | The final address, for example `https://promptforge.vercel.app` (no trailing slash). Used for share links, the social image and the sitemap. |
| `LLM_MOCK`                       | `0`                                                                                                                                          |
| `GROQ_API_KEY`                   | your Groq key                                                                                                                                |
| `GROQ_MODEL_FAST`                | `openai/gpt-oss-20b`                                                                                                                         |
| `GROQ_MODEL_QUALITY`             | `openai/gpt-oss-120b`                                                                                                                        |
| `GEMINI_API_KEY`                 | your Gemini key                                                                                                                              |
| `GEMINI_MODEL`                   | `gemini-3.6-flash`                                                                                                                           |
| `GEMINI_MODEL_JUDGE`             | `gemini-3.6-flash`                                                                                                                           |
| `DATABASE_URL`                   | the production Neon connection string                                                                                                        |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | real Turnstile site key (must be set **before** the build)                                                                                   |
| `TURNSTILE_SECRET_KEY`           | real Turnstile secret key                                                                                                                    |
| `IP_HASH_SALT`                   | random 64-character value                                                                                                                    |
| `CRON_SECRET`                    | another random 64-character value. Vercel Cron sends it automatically as `Authorization: Bearer ...`.                                        |
| `DAILY_PROMPTS_PER_IP`           | `5` (optional)                                                                                                                               |
| `LLM_CALLS_PER_MINUTE`           | `10` (optional)                                                                                                                              |
| `VOICE_MAX_SECONDS`              | `300` (optional, 300 is the maximum)                                                                                                         |

If `APP_URL` is not known yet, deploy once, copy the address Vercel gives you, set `APP_URL`, and redeploy.

A production build fails on purpose, with a list of the variable names, if one is missing, if `LLM_MOCK` is `1`, or if a Turnstile test key is used.

### 5. Deploy

Press **Deploy**. `vercel.json` registers the daily cleanup job (`/api/cron/cleanup`, 03:00 UTC): it deletes sessions older than 7 days and AI call records older than 30 days. Check it under **Settings, Cron Jobs**.

### 6. Turn on analytics (free on the Hobby plan)

In the project: **Analytics, Enable** and **Speed Insights, Enable**. Hobby includes 50,000 analytics events a month and 10,000 Speed Insights events; collection pauses past that and you are never billed. The code already loads them, only on Vercel.

### 7. Check it

```bash
pnpm smoke https://your-app.vercel.app
```

It checks `/api/health` (and that mock mode is off and every service is set), the home page, a real 404 and the security headers. All four lines must say `PASS`.

Then open the site and forge one prompt end to end, and share it, to be sure Turnstile, the AI keys and the database all work together.

### 8. Fill in the last details

- `src/config/site.ts`: `LIVE_DEMO_URL`.
- README: the live demo link, and a screenshot of the quality report (`docs/screenshots/08-quality-report.png`, see `docs/screenshots/README.md`).
- Optional: run `pnpm eval` with the production `DATABASE_URL` so the "How PromptForge is tested" section on the live site shows your numbers. The page refreshes that section once an hour.

---

## Render (alternative)

Render runs the app as a normal Node server, which suits it fine. A blueprint is in `render.yaml`.

1. https://dashboard.render.com, **New, Blueprint**, pick the repo. Render reads `render.yaml` and creates a web service (`promptforge`) and a daily cron job (`promptforge-cleanup`).
2. Fill in the variables it asks for. They are the same as in the Vercel table above, plus `NODE_VERSION` (already in the file). Set `APP_URL` to your `https://<name>.onrender.com` address.
3. Run the migrations against the production database (step 1 above).
4. Wait for the first deploy. Health check path is `/api/health`.
5. Run `pnpm smoke https://<name>.onrender.com`.

Notes for Render:

- On the free web plan the service sleeps after 15 minutes without traffic, so the first visit afterwards is slow. A paid instance does not sleep.
- Vercel Analytics and Speed Insights do not load outside Vercel. That is expected.
- The cleanup job is a separate Render cron service that calls the same route with your `CRON_SECRET`, so give both services the same `CRON_SECRET` value.

---

## If something fails

| Symptom                                              | Cause and fix                                                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Build fails with `Invalid environment configuration` | The message lists the variables. Set them in the host's dashboard and redeploy.                                                        |
| `/api/health` says `llmMock: true`                   | `LLM_MOCK` is `1`. Set it to `0`.                                                                                                      |
| The idea form says the check failed                  | The Turnstile widget does not list your domain, or the site key was added after the build. Fix the widget, then redeploy.              |
| Every request says the AI is unavailable             | The Groq and Gemini keys are wrong, or both free quotas are used up for now. `pnpm llm:check` (with the same keys locally) says which. |
| Database errors                                      | `pnpm db:migrate` was not run against the production database.                                                                         |
| Cleanup job returns 401                              | `CRON_SECRET` is not set on the project, or the Render cron service has a different value.                                             |
