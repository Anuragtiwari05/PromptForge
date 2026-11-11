import { describe, expect, it } from "vitest";
import { classifyError, LlmError } from "@/lib/llm/errors";

describe("classifyError", () => {
  it.each([
    [429, "rate_limited", true],
    [500, "server_error", true],
    [503, "server_error", true],
    [401, "auth", false],
    [403, "auth", false],
    [400, "bad_request", false],
    [404, "bad_request", false],
  ])("maps HTTP %i to %s (retryable: %s)", (status, code, retryable) => {
    const error = classifyError({ statusCode: status }, "groq");
    expect(error.code).toBe(code);
    expect(error.retryable).toBe(retryable);
    expect(error.status).toBe(status);
    expect(error.provider).toBe("groq");
  });

  it("treats a cancelled caller as aborted, never retryable", () => {
    const controller = new AbortController();
    controller.abort();
    const error = classifyError(new Error("whatever"), "groq", {
      userSignal: controller.signal,
    });
    expect(error.code).toBe("aborted");
    expect(error.retryable).toBe(false);
  });

  it("tells our timeout apart from a caller cancel", () => {
    const timeout = AbortSignal.abort();
    expect(
      classifyError(new Error("x"), "gemini", { timeoutSignal: timeout }).code,
    ).toBe("timeout");
  });

  it("treats network failures as retryable", () => {
    const error = classifyError(new TypeError("fetch failed"), "groq");
    expect(error.code).toBe("network");
    expect(error.retryable).toBe(true);
  });

  it("maps an unexpected error to unknown, without leaking its message", () => {
    const error = classifyError(new Error("api key sk-123 rejected"), "groq");
    expect(error.code).toBe("unknown");
    expect(error.message).not.toContain("sk-123");
  });

  it("keeps an existing LlmError and fills in the provider", () => {
    const original = new LlmError("invalid_output", "bad shape", {
      rawText: "{}",
    });
    const error = classifyError(original, "gemini");
    expect(error.code).toBe("invalid_output");
    expect(error.rawText).toBe("{}");
    expect(error.provider).toBe("gemini");
  });
});
