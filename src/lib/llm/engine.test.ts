import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  generateStructured,
  streamText,
  type EngineDeps,
} from "@/lib/llm/engine";
import { LlmError } from "@/lib/llm/errors";
import { createMockAdapters } from "@/lib/llm/mock";
import type { CallOptions, LlmCallRecord, Message } from "@/lib/llm/types";
import { fakeAdapter } from "@/test/fake-adapter";

const schema = z.object({ answer: z.string() });
const messages: Message[] = [{ role: "user", content: "Say hi." }];
const options: CallOptions = { purpose: "connection_check", ipHash: "hash" };

const serverError = () => new LlmError("server_error", "boom", { status: 503 });
const rateLimited = () =>
  new LlmError("rate_limited", "slow down", { status: 429 });
const authError = () => new LlmError("auth", "bad key", { status: 401 });

/** Deps that never really sleep and record the backoff delays. */
function fastDeps(extra: EngineDeps = {}) {
  const delays: number[] = [];
  const records: LlmCallRecord[] = [];
  const deps: EngineDeps = {
    sleep: async (ms) => {
      delays.push(ms);
    },
    random: () => 0,
    log: (record) => {
      records.push(record);
    },
    ...extra,
  };
  return { deps, delays, records };
}

describe("generateStructured: fallback chain", () => {
  it("uses the primary provider when it works", async () => {
    const groq = fakeAdapter("groq", [{ object: { answer: "from groq" } }]);
    const gemini = fakeAdapter("gemini", [
      { object: { answer: "from gemini" } },
    ]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({ answer: "from groq" });
    expect(result.meta).toMatchObject({
      provider: "groq",
      usedFallback: false,
    });
    expect(gemini.calls).toHaveLength(0);
  });

  it("falls back to Gemini after Groq fails and exhausts its retries", async () => {
    const groq = fakeAdapter("groq", [{ fail: serverError() }]);
    const gemini = fakeAdapter("gemini", [
      { object: { answer: "from gemini" } },
    ]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({ answer: "from gemini" });
    expect(result.meta).toMatchObject({
      provider: "gemini",
      usedFallback: true,
    });
    // One attempt plus two retries, then the fallback.
    expect(groq.calls).toHaveLength(3);
    expect(gemini.calls).toHaveLength(1);
  });

  it("tries providers strictly in order and reports every failure when all fail", async () => {
    const groq = fakeAdapter("groq", [{ fail: serverError() }]);
    const gemini = fakeAdapter("gemini", [{ fail: rateLimited() }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBeInstanceOf(LlmError);
    expect(result.error.code).toBe("rate_limited");
    expect(result.failures).toEqual([
      { provider: "groq", model: "groq-test-model", code: "server_error" },
      { provider: "gemini", model: "gemini-test-model", code: "rate_limited" },
    ]);
  });

  it("does not retry an auth error but still tries the fallback", async () => {
    const groq = fakeAdapter("groq", [{ fail: authError() }]);
    const gemini = fakeAdapter("gemini", [{ object: { answer: "ok" } }]);
    const { deps, delays } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(groq.calls).toHaveLength(1);
    expect(delays).toEqual([]);
    expect(result.ok && result.meta.usedFallback).toBe(true);
  });

  it("falls back when the primary times out, without retrying the timeout", async () => {
    const groq = fakeAdapter("groq", [{ hang: true }]);
    const gemini = fakeAdapter("gemini", [{ object: { answer: "ok" } }]);
    const { deps } = fastDeps({ chain: [groq, gemini], timeoutMs: 20 });

    const result = await generateStructured(schema, messages, options, deps);

    expect(groq.calls).toHaveLength(1);
    expect(result.ok && result.meta.provider).toBe("gemini");
  });

  it("never falls back when the caller cancels", async () => {
    const controller = new AbortController();
    const groq = fakeAdapter("groq", [{ hang: true }]);
    const gemini = fakeAdapter("gemini", [{ object: { answer: "ok" } }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const pending = generateStructured(
      schema,
      messages,
      { ...options, signal: controller.signal },
      deps,
    );
    controller.abort();
    const result = await pending;

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("aborted");
    expect(gemini.calls).toHaveLength(0);
  });

  it("returns a typed error when there is no provider at all", async () => {
    const { deps } = fastDeps({ chain: [] });
    const result = await generateStructured(schema, messages, options, deps);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toBeInstanceOf(LlmError);
  });
});

describe("generateStructured: retry and backoff", () => {
  it("retries a 429 with exponential backoff and then succeeds", async () => {
    const groq = fakeAdapter("groq", [
      { fail: rateLimited() },
      { fail: rateLimited() },
      { object: { answer: "third time" } },
    ]);
    const { deps, delays } = fastDeps({ chain: [groq] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(result.ok && result.data.answer).toBe("third time");
    expect(delays).toEqual([500, 1000]);
    expect(result.ok && result.meta.usedFallback).toBe(false);
  });

  it("gives up after 2 retries per provider", async () => {
    const groq = fakeAdapter("groq", [{ fail: serverError() }]);
    const { deps, delays } = fastDeps({ chain: [groq] });

    await generateStructured(schema, messages, options, deps);

    expect(groq.calls).toHaveLength(3);
    expect(delays).toEqual([500, 1000]);
  });

  it("does not wait at all for errors that cannot be retried", async () => {
    const groq = fakeAdapter("groq", [
      { fail: new LlmError("bad_request", "nope", { status: 400 }) },
    ]);
    const { deps, delays } = fastDeps({ chain: [groq] });

    await generateStructured(schema, messages, options, deps);

    expect(groq.calls).toHaveLength(1);
    expect(delays).toEqual([]);
  });
});

describe("generateStructured: structured output repair", () => {
  it("retries once with the validation error included, then succeeds", async () => {
    const groq = fakeAdapter("groq", [
      { object: { wrong: 1 } },
      { object: { answer: "fixed" } },
    ]);
    const gemini = fakeAdapter("gemini", [{ object: { answer: "unused" } }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(result.ok && result.data.answer).toBe("fixed");
    expect(result.ok && result.meta.usedFallback).toBe(false);
    expect(groq.calls).toHaveLength(2);

    const repair = groq.calls[1].messages;
    // Original messages, then the rejected answer, then what was wrong.
    expect(repair.slice(0, messages.length)).toEqual(messages);
    expect(repair).toHaveLength(messages.length + 2);
    expect(repair.at(-2)).toMatchObject({ role: "assistant" });
    expect(repair.at(-2)?.content).toContain("wrong");
    expect(repair.at(-1)).toMatchObject({ role: "user" });
    expect(repair.at(-1)?.content).toContain("answer");
  });

  it("falls back to the next provider if the repair also fails", async () => {
    const groq = fakeAdapter("groq", [{ object: { wrong: 1 } }]);
    const gemini = fakeAdapter("gemini", [{ object: { answer: "valid" } }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(groq.calls).toHaveLength(2); // the answer and exactly one repair
    expect(result.ok && result.meta).toMatchObject({
      provider: "gemini",
      usedFallback: true,
    });
  });

  it("returns a typed invalid_output error when every provider keeps failing validation", async () => {
    const groq = fakeAdapter("groq", [{ object: { wrong: 1 } }]);
    const gemini = fakeAdapter("gemini", [{ object: "still wrong" }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(schema, messages, options, deps);

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe("invalid_output");
  });

  it("validates answers even if an adapter claims they are fine", async () => {
    const groq = fakeAdapter("groq", [{ object: { answer: 42 } }]);
    const { deps } = fastDeps({ chain: [groq] });
    const result = await generateStructured(schema, messages, options, deps);
    expect(result.ok).toBe(false);
  });
});

describe("generateStructured: logging", () => {
  it("logs one row per call with the answering provider and fallback flag", async () => {
    const groq = fakeAdapter("groq", [{ fail: serverError() }]);
    const gemini = fakeAdapter("gemini", [
      { object: { answer: "x" }, usage: { tokensIn: 7, tokensOut: 3 } },
    ]);
    const { deps, records } = fastDeps({ chain: [groq, gemini] });

    await generateStructured(schema, messages, options, deps);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      ipHash: "hash",
      purpose: "connection_check",
      provider: "gemini",
      model: "gemini-test-model",
      tokensIn: 7,
      tokensOut: 3,
      status: "ok",
      usedFallback: true,
    });
  });

  it("never puts prompt or answer content in a log record", async () => {
    const secretPrompt = "my secret prompt text";
    const groq = fakeAdapter("groq", [
      { object: { answer: "secret answer text" } },
    ]);
    const { deps, records } = fastDeps({ chain: [groq] });

    await generateStructured(
      schema,
      [{ role: "user", content: secretPrompt }],
      options,
      deps,
    );

    const logged = JSON.stringify(records);
    expect(logged).not.toContain(secretPrompt);
    expect(logged).not.toContain("secret answer text");
  });

  it("logs a failed call with its error code", async () => {
    const groq = fakeAdapter("groq", [{ fail: authError() }]);
    const { deps, records } = fastDeps({ chain: [groq] });

    await generateStructured(schema, messages, options, deps);

    expect(records[0]).toMatchObject({ status: "error", errorCode: "auth" });
  });

  it("is not broken by a logger that throws", async () => {
    const groq = fakeAdapter("groq", [{ object: { answer: "x" } }]);
    const { deps } = fastDeps({
      chain: [groq],
      log: () => {
        throw new Error("log failure");
      },
    });
    const result = await generateStructured(schema, messages, options, deps);
    expect(result.ok).toBe(true);
  });
});

describe("generateStructured with mock fixtures", () => {
  const mockSchema = z.object({ status: z.string(), reply: z.string() });

  it("answers from fixtures/llm without any network", async () => {
    const { groq, gemini } = createMockAdapters();
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(
      mockSchema,
      messages,
      options,
      deps,
    );

    expect(result.ok && result.data).toEqual({ status: "ok", reply: "pong" });
    expect(result.ok && result.meta.provider).toBe("groq");
  });

  it("fails over to Gemini when the failing-primary fixture is on", async () => {
    const { groq, gemini } = createMockAdapters({ failPrimary: true });
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(
      mockSchema,
      messages,
      options,
      deps,
    );

    expect(result.ok && result.meta).toMatchObject({
      provider: "gemini",
      usedFallback: true,
    });
  });

  it("returns a typed error for a purpose with no fixture", async () => {
    const { groq, gemini } = createMockAdapters();
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const result = await generateStructured(
      mockSchema,
      messages,
      { purpose: "clarify" },
      deps,
    );

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe("mock_fixture_missing");
  });
});

describe("streamText", () => {
  async function collect(stream: ReturnType<typeof streamText>) {
    let text = "";
    for await (const chunk of stream.textStream) text += chunk;
    return text;
  }

  it("streams chunks and reports the final result", async () => {
    const groq = fakeAdapter("groq", [{ chunks: ["Hel", "lo ", "there"] }]);
    const { deps, records } = fastDeps({ chain: [groq] });

    const stream = streamText(messages, options, deps);
    const text = await collect(stream);
    const result = await stream.result;

    expect(text).toBe("Hello there");
    expect(result).toMatchObject({ ok: true, text: "Hello there" });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ provider: "groq", status: "ok" });
  });

  it("retries and falls back before any text was sent", async () => {
    const groq = fakeAdapter("groq", [{ fail: serverError() }]);
    const gemini = fakeAdapter("gemini", [{ chunks: ["from gemini"] }]);
    const { deps, delays } = fastDeps({ chain: [groq, gemini] });

    const stream = streamText(messages, options, deps);
    const text = await collect(stream);
    const result = await stream.result;

    expect(text).toBe("from gemini");
    expect(delays).toEqual([500, 1000]);
    expect(groq.calls).toHaveLength(3);
    expect(result.ok && result.meta.usedFallback).toBe(true);
  });

  it("does not fall back once text has been sent", async () => {
    const groq = fakeAdapter("groq", [
      { chunks: ["partial "], thenFail: serverError() },
    ]);
    const gemini = fakeAdapter("gemini", [{ chunks: ["unused"] }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const stream = streamText(messages, options, deps);
    const seen: string[] = [];
    await expect(
      (async () => {
        for await (const chunk of stream.textStream) seen.push(chunk);
      })(),
    ).rejects.toBeInstanceOf(LlmError);

    expect(seen).toEqual(["partial "]);
    expect(gemini.calls).toHaveLength(0);
    const result = await stream.result;
    expect(result.ok).toBe(false);
    expect(result.text).toBe("partial ");
  });

  it("throws a typed error when every provider fails before any text", async () => {
    const groq = fakeAdapter("groq", [{ fail: authError() }]);
    const gemini = fakeAdapter("gemini", [{ fail: authError() }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const stream = streamText(messages, options, deps);
    await expect(collect(stream)).rejects.toMatchObject({ code: "auth" });
    expect((await stream.result).ok).toBe(false);
  });

  it("cancels the provider request when the reader stops early", async () => {
    const groq = fakeAdapter("groq", [{ chunks: ["a", "b", "c", "d", "e"] }]);
    const { deps } = fastDeps({ chain: [groq] });

    const stream = streamText(messages, options, deps);
    for await (const chunk of stream.textStream) {
      expect(chunk).toBe("a");
      break;
    }

    const result = await stream.result;
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe("aborted");
    expect(groq.calls[0].signal.aborted).toBe(true);
  });

  it("cancels through the caller's AbortSignal", async () => {
    const controller = new AbortController();
    const groq = fakeAdapter("groq", [{ hang: true }]);
    const gemini = fakeAdapter("gemini", [{ chunks: ["unused"] }]);
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const stream = streamText(
      messages,
      { ...options, signal: controller.signal },
      deps,
    );
    const reading = collect(stream);
    controller.abort();

    await expect(reading).rejects.toMatchObject({ code: "aborted" });
    expect(gemini.calls).toHaveLength(0);
  });

  it("streams mock fixtures, and falls back in mock mode", async () => {
    const { groq, gemini } = createMockAdapters({ failPrimary: true });
    const { deps } = fastDeps({ chain: [groq, gemini] });

    const stream = streamText(messages, options, deps);
    expect(await collect(stream)).toBe("pong");
    expect((await stream.result).ok).toBe(true);
  });

  it("logs the stream once, with the provider that answered", async () => {
    const groq = fakeAdapter("groq", [{ chunks: ["x"] }]);
    const log = vi.fn();
    const stream = streamText(messages, options, { chain: [groq], log });
    await collect(stream);
    await stream.result;
    expect(log).toHaveBeenCalledTimes(1);
  });
});
