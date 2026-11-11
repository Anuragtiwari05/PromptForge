/**
 * pnpm smoke <url>
 *
 * Checks a deployed PromptForge from the outside:
 *   1. /api/health answers 200 and reports status "ok"
 *   2. the home page answers 200 and is PromptForge
 *   3. a page that does not exist answers 404
 *   4. the security headers are on
 *
 * Exits with 1 if anything fails, so it can gate a deploy.
 *
 *   pnpm smoke http://localhost:3000
 *   pnpm smoke https://your-app.vercel.app
 */

interface Check {
  name: string;
  run: (base: string) => Promise<string>;
}

const TIMEOUT_MS = 20_000;

async function get(url: string): Promise<Response> {
  return fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "user-agent": "promptforge-smoke" },
  });
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const checks: Check[] = [
  {
    name: "GET /api/health",
    async run(base) {
      const response = await get(`${base}/api/health`);
      expect(response.status === 200, `expected 200, got ${response.status}`);
      const body = (await response.json()) as {
        status?: string;
        llmMock?: boolean;
        services?: Record<string, boolean>;
      };
      expect(body.status === "ok", `status was "${body.status}", not "ok"`);
      const local = new URL(base).hostname.match(/^(localhost|127\.0\.0\.1)$/);
      if (!local) {
        expect(
          body.llmMock === false,
          "LLM_MOCK is on: the site is giving fake AI answers",
        );
        const down = Object.entries(body.services ?? {})
          .filter(([, ok]) => !ok)
          .map(([name]) => name);
        expect(down.length === 0, `not configured: ${down.join(", ")}`);
      }
      return local
        ? "200, status ok"
        : "200, status ok, real AI, all services set";
    },
  },
  {
    name: "GET /",
    async run(base) {
      const response = await get(base);
      expect(response.status === 200, `expected 200, got ${response.status}`);
      const html = await response.text();
      expect(
        html.includes("PromptForge"),
        "the page does not mention PromptForge",
      );
      expect(
        html.includes("Get a prompt your AI tool understands"),
        "the home page text is missing",
      );
      return "200, home page present";
    },
  },
  {
    name: "GET /does-not-exist (404)",
    async run(base) {
      const response = await get(
        `${base}/this-page-does-not-exist-${Date.now().toString(36)}`,
      );
      expect(response.status === 404, `expected 404, got ${response.status}`);
      return "404";
    },
  },
  {
    name: "Security headers",
    async run(base) {
      const response = await get(base);
      const missing = [
        "content-security-policy",
        "x-content-type-options",
        "referrer-policy",
        "permissions-policy",
      ].filter((name) => !response.headers.get(name));
      expect(missing.length === 0, `missing: ${missing.join(", ")}`);
      const isHttps = base.startsWith("https://");
      if (isHttps) {
        expect(
          Boolean(response.headers.get("strict-transport-security")),
          "missing: strict-transport-security",
        );
      }
      return "present";
    },
  },
];

async function main(): Promise<number> {
  const input = process.argv[2];
  if (!input) {
    console.log(
      "Usage: pnpm smoke <url>   for example: pnpm smoke https://your-app.vercel.app",
    );
    return 1;
  }
  let base: string;
  try {
    const url = new URL(input);
    base = url.origin;
  } catch {
    console.log(`"${input}" is not a full URL. Include http:// or https://.`);
    return 1;
  }

  console.log(`Smoke test: ${base}\n`);
  let failed = 0;
  for (const check of checks) {
    try {
      const detail = await check.run(base);
      console.log(`PASS  ${check.name.padEnd(28)} ${detail}`);
    } catch (error) {
      failed += 1;
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? `no answer within ${TIMEOUT_MS / 1000} seconds`
          : error instanceof Error
            ? error.message
            : "unknown error";
      console.log(`FAIL  ${check.name.padEnd(28)} ${message}`);
    }
  }
  console.log(
    failed === 0
      ? "\nAll checks passed."
      : `\n${failed} check${failed === 1 ? "" : "s"} failed.`,
  );
  return failed === 0 ? 0 : 1;
}

// Set the exit code and let Node finish by itself: calling process.exit() with a
// request still closing crashes Node on Windows.
main().then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(error);
    process.exitCode = 1;
  },
);
