import { z } from "zod";

/**
 * Environment validation.
 *
 * Rules (see docs/DECISIONS.md):
 *  - AI keys and model names are required only when LLM_MOCK=0.
 *  - Database and Turnstile values are required only in a real deployment:
 *    NODE_ENV=production with LLM_MOCK=0, or VERCEL_ENV=production.
 *  - With the defaults in .env.example (LLM_MOCK=1) the app builds and runs.
 *  - Errors name the exact variable and never print its value.
 *  - Server secrets are only readable through getServerEnv(), which refuses
 *    to run in the browser. Browser code may only use getClientEnv().
 */

export interface EnvIssue {
  variable: string;
  message: string;
}

export class EnvError extends Error {
  readonly issues: EnvIssue[];

  constructor(issues: EnvIssue[]) {
    super(formatIssues(issues));
    this.name = "EnvError";
    this.issues = issues;
  }
}

function formatIssues(issues: EnvIssue[]): string {
  const lines = issues.map((i) => `  - ${i.variable}: ${i.message}`);
  return [
    "Invalid environment configuration:",
    ...lines,
    "Fix these in .env.local (copy .env.example if you have not yet), then restart.",
  ].join("\n");
}

const WHERE = {
  GROQ_API_KEY: "Create one at https://console.groq.com/keys.",
  GEMINI_API_KEY: "Create one at https://aistudio.google.com/apikey.",
  DATABASE_URL: "Copy the connection string from https://console.neon.tech.",
  TURNSTILE:
    "Create a widget in the Cloudflare dashboard, Turnstile section, and copy its keys.",
  IP_HASH_SALT:
    "Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\".",
} as const;

/** Treat empty strings (`FOO=`) the same as an unset variable. */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalText = z.preprocess(
  emptyToUndefined,
  z.string().trim().min(1).optional(),
);

const optionalFlag = z.preprocess(
  emptyToUndefined,
  z.enum(["0", "1"], { error: "must be 0 or 1" }).optional(),
);

const positiveInt = (fallback: number, max?: number) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "must be a whole number" })
      .int({ error: "must be a whole number" })
      .min(1, { error: "must be at least 1" })
      .max(max ?? Number.MAX_SAFE_INTEGER, {
        error: `must be at most ${max}`,
      })
      .default(fallback),
  );

const rawServerSchema = z.object({
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "test", "production"]).default("development"),
  ),
  VERCEL_ENV: z.preprocess(
    emptyToUndefined,
    z.enum(["development", "preview", "production"]).optional(),
  ),

  APP_URL: z.preprocess(
    emptyToUndefined,
    z
      .url({ protocol: /^https?$/, error: "must be a full http(s) URL" })
      .default("http://localhost:3000"),
  ),
  LLM_MOCK: optionalFlag,

  GROQ_API_KEY: optionalText,
  GROQ_MODEL_FAST: optionalText,
  GROQ_MODEL_QUALITY: optionalText,

  GEMINI_API_KEY: optionalText,
  GEMINI_MODEL: optionalText,
  GEMINI_MODEL_JUDGE: optionalText,

  DATABASE_URL: optionalText,

  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalText,
  TURNSTILE_SECRET_KEY: optionalText,

  DAILY_PROMPTS_PER_IP: positiveInt(5),
  LLM_CALLS_PER_MINUTE: positiveInt(10),
  VOICE_MAX_SECONDS: positiveInt(300, 300),
  IP_HASH_SALT: optionalText,
  /** Protects /api/cron/cleanup. Vercel Cron sends it as a Bearer token. */
  CRON_SECRET: optionalText,
});

type RawServerEnv = z.infer<typeof rawServerSchema>;

/** Cloudflare's published dummy keys start with 1x/2x/3x followed by zeros. */
const TURNSTILE_TEST_KEY = /^[123]x0{5,}/;

function validateRules(
  env: RawServerEnv,
  add: (variable: string, message: string) => void,
): void {
  const isProductionBuild = env.NODE_ENV === "production";
  const isVercelProduction = env.VERCEL_ENV === "production";

  // LLM_MOCK must be a deliberate choice in production so fake answers can
  // never ship by accident.
  if (env.LLM_MOCK === undefined && isProductionBuild) {
    add(
      "LLM_MOCK",
      "must be set to 0 or 1 in production. Use 1 for fake AI answers, 0 for real keys.",
    );
  }
  const mock = (env.LLM_MOCK ?? "1") === "1";

  if (mock && isVercelProduction) {
    add(
      "LLM_MOCK",
      "must be 0 on a Vercel production deployment. Set it to 0 and add your AI keys.",
    );
  }

  if (!mock) {
    const needed: Array<[keyof RawServerEnv, string]> = [
      ["GROQ_API_KEY", WHERE.GROQ_API_KEY],
      [
        "GROQ_MODEL_FAST",
        "Set a Groq model ID, for example openai/gpt-oss-20b.",
      ],
      [
        "GROQ_MODEL_QUALITY",
        "Set a Groq model ID, for example openai/gpt-oss-120b.",
      ],
      ["GEMINI_API_KEY", WHERE.GEMINI_API_KEY],
      ["GEMINI_MODEL", "Set a Gemini model ID, for example gemini-3.6-flash."],
      [
        "GEMINI_MODEL_JUDGE",
        "Set a Gemini model ID, for example gemini-3.6-flash.",
      ],
    ];
    for (const [name, hint] of needed) {
      if (env[name] === undefined) {
        add(name, `is required when LLM_MOCK=0. ${hint}`);
      }
    }
  }

  const realDeployment = (isProductionBuild && !mock) || isVercelProduction;
  if (realDeployment) {
    if (env.DATABASE_URL === undefined) {
      add("DATABASE_URL", `is required in production. ${WHERE.DATABASE_URL}`);
    } else if (!/^postgres(ql)?:\/\//.test(env.DATABASE_URL)) {
      add(
        "DATABASE_URL",
        "must be a Postgres connection string starting with postgres:// or postgresql://.",
      );
    }

    if (env.NEXT_PUBLIC_TURNSTILE_SITE_KEY === undefined) {
      add(
        "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
        `is required in production. ${WHERE.TURNSTILE}`,
      );
    } else if (TURNSTILE_TEST_KEY.test(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY)) {
      add(
        "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
        "is a Cloudflare test key. Replace it with your real site key before going live.",
      );
    }

    if (env.TURNSTILE_SECRET_KEY === undefined) {
      add(
        "TURNSTILE_SECRET_KEY",
        `is required in production. ${WHERE.TURNSTILE}`,
      );
    } else if (TURNSTILE_TEST_KEY.test(env.TURNSTILE_SECRET_KEY)) {
      add(
        "TURNSTILE_SECRET_KEY",
        "is a Cloudflare test key. Replace it with your real secret key before going live.",
      );
    }

    if (env.IP_HASH_SALT === undefined) {
      add("IP_HASH_SALT", `is required in production. ${WHERE.IP_HASH_SALT}`);
    } else if (env.IP_HASH_SALT.length < 16) {
      add("IP_HASH_SALT", "must be at least 16 characters long.");
    }

    if (env.CRON_SECRET === undefined) {
      add("CRON_SECRET", `is required in production. ${WHERE.IP_HASH_SALT}`);
    } else if (env.CRON_SECRET.length < 16) {
      add("CRON_SECRET", "must be at least 16 characters long.");
    }
  }
}

export interface ServerEnv extends Omit<RawServerEnv, "LLM_MOCK"> {
  /** True when AI calls return fake answers and no keys are needed. */
  LLM_MOCK: boolean;
}

/**
 * Validate an environment source. Pure, so it can be unit tested.
 * Throws EnvError listing every problem at once.
 */
export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = rawServerSchema.safeParse(source);
  const issues: EnvIssue[] = [];

  if (!result.success) {
    for (const issue of result.error.issues) {
      issues.push({
        variable: String(issue.path[0] ?? "environment"),
        message: issue.message,
      });
    }
    throw new EnvError(issues);
  }

  validateRules(result.data, (variable, message) =>
    issues.push({ variable, message }),
  );
  if (issues.length > 0) throw new EnvError(issues);

  return {
    ...result.data,
    LLM_MOCK: (result.data.LLM_MOCK ?? "1") === "1",
  };
}

/**
 * Whether this is a real deployment: production with real AI keys, or Vercel
 * production. Real deployments must have a database, Turnstile and a salt.
 */
export function isRealDeployment(
  env: Pick<ServerEnv, "NODE_ENV" | "VERCEL_ENV" | "LLM_MOCK">,
): boolean {
  return (
    (env.NODE_ENV === "production" && !env.LLM_MOCK) ||
    env.VERCEL_ENV === "production"
  );
}

let cachedServerEnv: ServerEnv | undefined;

/** Forget the cached environment. Tests use this after changing process.env. */
export function resetServerEnvCache(): void {
  cachedServerEnv = undefined;
}

/** Validated server environment. Throws in the browser. */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error(
      "getServerEnv() was called in the browser. Server secrets must never reach client code; use getClientEnv() instead.",
    );
  }
  cachedServerEnv ??= parseServerEnv(process.env);
  return cachedServerEnv;
}

const clientSchema = z.object({
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalText,
});

export type ClientEnv = z.infer<typeof clientSchema>;

/** The only environment values browser code may read. */
export function getClientEnv(): ClientEnv {
  // Each NEXT_PUBLIC_ variable must be referenced literally so Next.js can
  // inline it into the browser bundle at build time.
  return clientSchema.parse({
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  });
}
