import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/env";
import { buildProviderChain } from "@/lib/llm/chain";

const realEnv = parseServerEnv({
  NODE_ENV: "development",
  LLM_MOCK: "0",
  GROQ_API_KEY: "gsk_test_key",
  GROQ_MODEL_FAST: "groq-fast-model",
  GROQ_MODEL_QUALITY: "groq-quality-model",
  GEMINI_API_KEY: "gemini_test_key",
  GEMINI_MODEL: "gemini-general-model",
  GEMINI_MODEL_JUDGE: "gemini-judge-model",
});

const mockEnv = parseServerEnv({ NODE_ENV: "development", LLM_MOCK: "1" });

const summary = (chain: ReturnType<typeof buildProviderChain>) =>
  chain.map((adapter) => `${adapter.name}:${adapter.model}`);

describe("buildProviderChain", () => {
  it("puts Groq first and Gemini second, with model names from env only", () => {
    expect(summary(buildProviderChain(realEnv))).toEqual([
      "groq:groq-fast-model",
      "gemini:gemini-general-model",
    ]);
  });

  it("uses the quality Groq model when asked", () => {
    expect(summary(buildProviderChain(realEnv, { tier: "quality" }))).toEqual([
      "groq:groq-quality-model",
      "gemini:gemini-general-model",
    ]);
  });

  it("puts Gemini first for the judge, with Groq only as the fallback", () => {
    expect(summary(buildProviderChain(realEnv, { judge: true }))).toEqual([
      "gemini:gemini-judge-model",
      "groq:groq-quality-model",
    ]);
  });

  it("builds the same order from mock adapters in mock mode", () => {
    expect(buildProviderChain(mockEnv).map((a) => a.name)).toEqual([
      "groq",
      "gemini",
    ]);
    expect(
      buildProviderChain(mockEnv, { judge: true }).map((a) => a.name),
    ).toEqual(["gemini", "groq"]);
  });

  it("makes no real provider when mock mode is on, even if keys are present", () => {
    const env = parseServerEnv({
      NODE_ENV: "development",
      LLM_MOCK: "1",
      GROQ_API_KEY: "gsk_test_key",
    });
    expect(
      buildProviderChain(env).every((a) => a.model.startsWith("mock-")),
    ).toBe(true);
  });
});
