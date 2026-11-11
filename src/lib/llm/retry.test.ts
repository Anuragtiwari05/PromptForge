import { describe, expect, it } from "vitest";
import { classifyError, LlmError } from "@/lib/llm/errors";
import {
  backoffDelay,
  DEFAULT_RETRY,
  DEFAULT_TIMEOUT_MS,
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
