import { describe, expect, it } from "vitest";
import { EnvError, parseServerEnv } from "@/env";
import { getServiceStatus } from "@/lib/health";

type Source = Record<string, string | undefined>;

/** Mirrors the defaults in .env.example. */
const exampleDefaults: Source = {
  APP_URL: "http://localhost:3000",
  LLM_MOCK: "1",
  GROQ_API_KEY: "",
  GROQ_MODEL_FAST: "openai/gpt-oss-20b",
  GROQ_MODEL_QUALITY: "openai/gpt-oss-120b",
  GEMINI_API_KEY: "",
  GEMINI_MODEL: "gemini-3.6-flash",
  GEMINI_MODEL_JUDGE: "gemini-3.6-flash",
  DATABASE_URL: "",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  TURNSTILE_SECRET_KEY: "",
  DAILY_PROMPTS_PER_IP: "5",
  LLM_CALLS_PER_MINUTE: "10",
  VOICE_MAX_SECONDS: "300",
  IP_HASH_SALT: "",
  CRON_SECRET: "",
};

const realKeys: Source = {
  LLM_MOCK: "0",
  GROQ_API_KEY: "gsk_test",
  GEMINI_API_KEY: "AIza_test",
  DATABASE_URL: "postgresql://user:pass@host.neon.tech/db",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAAreal",
  TURNSTILE_SECRET_KEY: "0x4AAAAAAAsecret",
  IP_HASH_SALT: "0123456789abcdef0123456789abcdef",
  CRON_SECRET: "fedcba9876543210fedcba9876543210",
};

function variablesIn(source: Source): string[] {
  try {
    parseServerEnv(source);
  } catch (error) {
    if (error instanceof EnvError) return error.issues.map((i) => i.variable);
    throw error;
  }
  return [];
}

describe("parseServerEnv", () => {
  it("accepts the .env.example defaults in development", () => {
    const env = parseServerEnv({ ...exampleDefaults, NODE_ENV: "development" });
    expect(env.LLM_MOCK).toBe(true);
    expect(env.DAILY_PROMPTS_PER_IP).toBe(5);
    expect(env.LLM_CALLS_PER_MINUTE).toBe(10);
    expect(env.VOICE_MAX_SECONDS).toBe(300);
  });

  it("accepts the .env.example defaults in a production build (LLM_MOCK=1)", () => {
    expect(() =>
      parseServerEnv({ ...exampleDefaults, NODE_ENV: "production" }),
    ).not.toThrow();
  });

  it("works with nothing set outside production", () => {
    const env = parseServerEnv({ NODE_ENV: "development" });
    expect(env.LLM_MOCK).toBe(true);
    expect(env.APP_URL).toBe("http://localhost:3000");
    expect(env.DAILY_PROMPTS_PER_IP).toBe(5);
  });

  it("treats empty strings as unset", () => {
    const env = parseServerEnv({ ...exampleDefaults, GROQ_API_KEY: "   " });
    expect(env.GROQ_API_KEY).toBeUndefined();
  });

  describe("AI keys", () => {
    it("requires every AI variable when LLM_MOCK=0 and names each one", () => {
      const missing = variablesIn({ NODE_ENV: "development", LLM_MOCK: "0" });
      expect(missing).toEqual([
        "GROQ_API_KEY",
        "GROQ_MODEL_FAST",
        "GROQ_MODEL_QUALITY",
        "GEMINI_API_KEY",
        "GEMINI_MODEL",
        "GEMINI_MODEL_JUDGE",
      ]);
    });

    it("does not require AI keys when LLM_MOCK=1", () => {
      expect(variablesIn({ NODE_ENV: "development", LLM_MOCK: "1" })).toEqual(
        [],
      );
    });

    it("accepts a complete real-keys development setup", () => {
      const env = parseServerEnv({
        ...exampleDefaults,
        ...realKeys,
        NODE_ENV: "development",
      });
      expect(env.LLM_MOCK).toBe(false);
    });
  });

  describe("production", () => {
    it("requires LLM_MOCK to be chosen explicitly", () => {
      expect(variablesIn({ NODE_ENV: "production" })).toEqual(["LLM_MOCK"]);
    });

    it("requires database, Turnstile and salt when running for real", () => {
      const missing = variablesIn({
        ...exampleDefaults,
        NODE_ENV: "production",
        LLM_MOCK: "0",
        GROQ_API_KEY: "gsk_test",
        GEMINI_API_KEY: "AIza_test",
      });
      expect(missing).toEqual([
        "DATABASE_URL",
        "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
        "TURNSTILE_SECRET_KEY",
        "IP_HASH_SALT",
        "CRON_SECRET",
      ]);
    });

    it("accepts a complete production setup", () => {
      expect(() =>
        parseServerEnv({
          ...exampleDefaults,
          ...realKeys,
          NODE_ENV: "production",
        }),
      ).not.toThrow();
    });

    it("rejects Cloudflare test keys", () => {
      const problems = variablesIn({
        ...exampleDefaults,
        ...realKeys,
        NODE_ENV: "production",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
        TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
      });
      expect(problems).toEqual([
        "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
        "TURNSTILE_SECRET_KEY",
      ]);
    });

    it("rejects a database URL that is not Postgres", () => {
      expect(
        variablesIn({
          ...exampleDefaults,
          ...realKeys,
          NODE_ENV: "production",
          DATABASE_URL: "mysql://host/db",
        }),
      ).toEqual(["DATABASE_URL"]);
    });

    it("rejects a short IP hash salt", () => {
      expect(
        variablesIn({
          ...exampleDefaults,
          ...realKeys,
          NODE_ENV: "production",
          IP_HASH_SALT: "short",
        }),
      ).toEqual(["IP_HASH_SALT"]);
    });

    it("refuses mock mode on a Vercel production deployment", () => {
      const problems = variablesIn({
        ...exampleDefaults,
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        LLM_MOCK: "1",
      });
      expect(problems).toContain("LLM_MOCK");
    });
  });

  describe("limits and URLs", () => {
    it("caps voice dictation at 5 minutes", () => {
      expect(variablesIn({ VOICE_MAX_SECONDS: "301" })).toEqual([
        "VOICE_MAX_SECONDS",
      ]);
      expect(
        parseServerEnv({ VOICE_MAX_SECONDS: "120" }).VOICE_MAX_SECONDS,
      ).toBe(120);
    });

    it("rejects non-numeric and non-positive limits", () => {
      expect(variablesIn({ DAILY_PROMPTS_PER_IP: "lots" })).toEqual([
        "DAILY_PROMPTS_PER_IP",
      ]);
      expect(variablesIn({ LLM_CALLS_PER_MINUTE: "0" })).toEqual([
        "LLM_CALLS_PER_MINUTE",
      ]);
    });

    it("rejects an invalid LLM_MOCK flag", () => {
      expect(variablesIn({ LLM_MOCK: "yes" })).toEqual(["LLM_MOCK"]);
    });

    it("rejects APP_URL that is not an http(s) URL", () => {
      expect(variablesIn({ APP_URL: "not a url" })).toEqual(["APP_URL"]);
      expect(variablesIn({ APP_URL: "ftp://example.com" })).toEqual([
        "APP_URL",
      ]);
    });
  });

  describe("error messages", () => {
    it("names the exact variable and lists every problem at once", () => {
      let message = "";
      try {
        parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "0" });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain("GROQ_API_KEY");
      expect(message).toContain("https://console.groq.com/keys");
      expect(message).toContain("GEMINI_API_KEY");
      expect(message).toContain("https://aistudio.google.com/apikey");
    });

    it("never prints a secret value", () => {
      let message = "";
      try {
        parseServerEnv({
          ...realKeys,
          NODE_ENV: "production",
          IP_HASH_SALT: "tooshort",
          GROQ_MODEL_FAST: undefined,
        });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toContain("gsk_test");
      expect(message).not.toContain("AIza_test");
      expect(message).not.toContain("tooshort");
      expect(message).not.toContain("0x4AAAAAAAsecret");
    });
  });
});

describe("getServiceStatus", () => {
  it("reports only booleans and flags what is configured", () => {
    const status = getServiceStatus(
      parseServerEnv({ ...exampleDefaults, GROQ_API_KEY: "gsk_test" }),
    );
    expect(status).toEqual({
      groq: true,
      gemini: false,
      database: false,
      turnstile: false,
    });
  });

  it("reports everything configured with real keys", () => {
    const status = getServiceStatus(
      parseServerEnv({
        ...exampleDefaults,
        ...realKeys,
        NODE_ENV: "production",
      }),
    );
    expect(Object.values(status)).toEqual([true, true, true, true]);
  });

  it("never contains a secret value", () => {
    const status = getServiceStatus(
      parseServerEnv({ ...exampleDefaults, ...realKeys }),
    );
    expect(JSON.stringify(status)).not.toContain("gsk_test");
    for (const value of Object.values(status)) {
      expect(typeof value).toBe("boolean");
    }
  });
});
