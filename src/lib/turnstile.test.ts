import { describe, expect, it, vi } from "vitest";
import { parseServerEnv } from "@/env";
import {
  resolveTurnstileSecret,
  TURNSTILE_TEST_SECRET,
  verifyRequestTurnstile,
  verifyTurnstile,
} from "@/lib/turnstile";

const json = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    ...init,
  });

describe("verifyTurnstile", () => {
  it("posts the secret, token and ip to Cloudflare and reports success", async () => {
    const fetchImpl = vi.fn(async () =>
      json({ success: true, "error-codes": [] }),
    );

    const result = await verifyTurnstile("token-123", {
      secret: "secret-abc",
      ip: "198.51.100.9",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({ success: true, errorCodes: [] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    );
    expect(init.method).toBe("POST");
    const body = init.body as URLSearchParams;
    expect(body.get("secret")).toBe("secret-abc");
    expect(body.get("response")).toBe("token-123");
    expect(body.get("remoteip")).toBe("198.51.100.9");
  });

  it("does not send an unknown ip", async () => {
    const fetchImpl = vi.fn(async () => json({ success: true }));
    await verifyTurnstile("t", {
      secret: "s",
      ip: "unknown",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect((init.body as URLSearchParams).has("remoteip")).toBe(false);
  });

  it("reports Cloudflare's error codes on a failed check", async () => {
    const fetchImpl = async () =>
      json({ success: false, "error-codes": ["invalid-input-response"] });
    expect(
      await verifyTurnstile("bad", {
        secret: "s",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).toEqual({ success: false, errorCodes: ["invalid-input-response"] });
  });

  it("fails without calling Cloudflare when there is no token", async () => {
    const fetchImpl = vi.fn();
    const result = await verifyTurnstile(undefined, {
      secret: "s",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result).toEqual({
      success: false,
      errorCodes: ["missing-input-response"],
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails closed on a network error, an HTTP error or a malformed reply", async () => {
    const cases: Array<() => Promise<Response>> = [
      async () => {
        throw new TypeError("fetch failed");
      },
      async () => json({}, { status: 500 }),
      async () => json({ nonsense: true }),
    ];
    for (const makeResponse of cases) {
      const result = await verifyTurnstile("t", {
        secret: "s",
        fetchImpl: makeResponse as unknown as typeof fetch,
      });
      expect(result).toEqual({
        success: false,
        errorCodes: ["internal-error"],
      });
    }
  });
});

describe("resolveTurnstileSecret", () => {
  it("uses the configured secret", () => {
    const env = parseServerEnv({
      NODE_ENV: "development",
      LLM_MOCK: "1",
      TURNSTILE_SECRET_KEY: "real-secret",
    });
    expect(resolveTurnstileSecret(env)).toBe("real-secret");
  });

  it("uses Cloudflare's test secret in development when none is set", () => {
    const env = parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "1" });
    expect(resolveTurnstileSecret(env)).toBe(TURNSTILE_TEST_SECRET);
  });

  it("uses the test secret for a mock-mode production build with no key", () => {
    const env = parseServerEnv({ NODE_ENV: "production", LLM_MOCK: "1" });
    expect(resolveTurnstileSecret(env)).toBe(TURNSTILE_TEST_SECRET);
  });

  it("throws in a real deployment with no secret", () => {
    // Environment validation already refuses to start; this is the last line of defence.
    const env = parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "1" });
    expect(() =>
      resolveTurnstileSecret({
        ...env,
        NODE_ENV: "production",
        LLM_MOCK: false,
      }),
    ).toThrow("TURNSTILE_SECRET_KEY");
  });
});

describe("verifyRequestTurnstile", () => {
  it("skips the check in mock mode, so CI needs no Cloudflare access", async () => {
    const env = parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "1" });
    const fetchImpl = vi.fn();
    const result = await verifyRequestTurnstile(
      env,
      undefined,
      "198.51.100.1",
      fetchImpl as unknown as typeof fetch,
    );
    expect(result).toEqual({ success: true, errorCodes: [] });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("verifies for real outside mock mode, with the configured secret", async () => {
    const env = parseServerEnv({
      NODE_ENV: "development",
      LLM_MOCK: "0",
      GROQ_API_KEY: "g",
      GROQ_MODEL_FAST: "m",
      GROQ_MODEL_QUALITY: "m",
      GEMINI_API_KEY: "g",
      GEMINI_MODEL: "m",
      GEMINI_MODEL_JUDGE: "m",
      TURNSTILE_SECRET_KEY: "real-secret",
    });
    const fetchImpl = vi.fn(async () => json({ success: true }));
    const result = await verifyRequestTurnstile(
      env,
      "token",
      "198.51.100.1",
      fetchImpl as unknown as typeof fetch,
    );
    expect(result.success).toBe(true);
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect((init.body as URLSearchParams).get("secret")).toBe("real-secret");
  });

  it("fails when a real check is missing its token", async () => {
    const env = parseServerEnv({
      NODE_ENV: "development",
      LLM_MOCK: "0",
      GROQ_API_KEY: "g",
      GROQ_MODEL_FAST: "m",
      GROQ_MODEL_QUALITY: "m",
      GEMINI_API_KEY: "g",
      GEMINI_MODEL: "m",
      GEMINI_MODEL_JUDGE: "m",
    });
    const result = await verifyRequestTurnstile(env, undefined, "198.51.100.1");
    expect(result.success).toBe(false);
  });
});
