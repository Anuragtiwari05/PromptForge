import { describe, expect, it } from "vitest";
import { classifyError, LlmError, retryAfterMs } from "@/lib/llm/errors";
import {
  backoffDelay,
  DEFAULT_RETRY,
  DEFAULT_TIMEOUT_MS,
  MAX_RETRY_AFTER_MS,
  waitBeforeRetry,
  withRetry,
} from "@/lib/llm/retry";

describe("backoffDelay", () => {
  it("doubles each retry: 500, 1000, 2000 ms", () => {
    expect([0, 1, 2].map((n) => backoffDelay(n))).toEqual([500, 1000, 2000]);
  });

  it("is capped at the maximum delay", () => {
    expect(backoffDelay(10)).toBe(DEFAULT_RETRY.maxDelayMs);
  });

  it("adds at most 25% jitter", () => {
    expect(backoffDelay(0, DEFAULT_RETRY, 0.999)).toBeLessThanOrEqual(625);
    expect(backoffDelay(0, DEFAULT_RETRY, 0.999)).toBeGreaterThan(600);
  });
});

describe("Retry-After", () => {
  it("reads seconds and dates from the provider's header", () => {
    expect(retryAfterMs({ responseHeaders: { "retry-after": "7" } })).toBe(
      7000,
    );
    expect(retryAfterMs({ responseHeaders: { "retry-after": "0.5" } })).toBe(
      500,
    );
    const inTenSeconds = new Date(Date.now() + 10_000).toUTCString();
    const fromDate = retryAfterMs({
      responseHeaders: { "retry-after": inTenSeconds },
    })!;
    expect(fromDate).toBeGreaterThan(8000);
    expect(fromDate).toBeLessThanOrEqual(10_000);
    expect(retryAfterMs({ responseHeaders: {} })).toBeUndefined();
    expect(retryAfterMs(new Error("x"))).toBeUndefined();
    expect(
      retryAfterMs({ responseHeaders: { "retry-after": "soon" } }),
    ).toBeUndefined();
  });

  it("is carried on the typed error", () => {
    const error = classifyError(
      { statusCode: 429, responseHeaders: { "retry-after": "12" } },
      "groq",
    );
    expect(error.code).toBe("rate_limited");
    expect(error.retryAfterMs).toBe(12_000);
  });

  it("waits for whichever is longer: the backoff or the provider's request, capped", () => {
    const asked = (ms?: number) =>
      new LlmError("rate_limited", "x", { retryAfterMs: ms });
    expect(waitBeforeRetry(asked(undefined), 0)).toBe(500);
    expect(waitBeforeRetry(asked(100), 0)).toBe(500);
    expect(waitBeforeRetry(asked(9000), 0)).toBe(9000);
    expect(waitBeforeRetry(asked(120_000), 0)).toBe(MAX_RETRY_AFTER_MS);
  });

  it("is used by the retry loop", async () => {
    const delays: number[] = [];
    let calls = 0;
    await withRetry(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw new LlmError("rate_limited", "x", {
            status: 429,
            retryAfterMs: 6000,
          });
        }
        return "ok";
      },
      {
        toError: (e) => classifyError(e, "groq"),
        random: () => 0,
        sleep: async (ms) => void delays.push(ms),
      },
    );
    expect(delays).toEqual([6000]);
  });
});

describe("defaults", () => {
  it("allows 2 retries per provider and a 45 second timeout", () => {
    expect(DEFAULT_RETRY.retries).toBe(2);
    expect(DEFAULT_TIMEOUT_MS).toBe(45_000);
  });
});

describe("withRetry", () => {
  const toError = (error: unknown) => classifyError(error, "groq");

  it("retries only retryable errors", async () => {
    let calls = 0;
    const delays: number[] = [];
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw new LlmError("auth", "bad key", { status: 401 });
        },
        { toError, sleep: async (ms) => void delays.push(ms) },
      ),
    ).rejects.toMatchObject({ code: "auth" });
    expect(calls).toBe(1);
    expect(delays).toEqual([]);
  });

  it("calls onRetry with the attempt number and delay", async () => {
    const seen: Array<[number, number]> = [];
    let calls = 0;
    const value = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw new LlmError("server_error", "x", { status: 500 });
        return "done";
      },
      {
        toError,
        random: () => 0,
        sleep: async () => undefined,
        onRetry: (_error, attempt, delay) => seen.push([attempt, delay]),
      },
    );
    expect(value).toBe("done");
    expect(seen).toEqual([
      [1, 500],
      [2, 1000],
    ]);
  });

  it("respects a custom retry count", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw new LlmError("rate_limited", "x", { status: 429 });
        },
        { toError, config: { retries: 0 }, sleep: async () => undefined },
      ),
    ).rejects.toBeInstanceOf(LlmError);
    expect(calls).toBe(1);
  });
});
