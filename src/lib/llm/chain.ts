import type { ServerEnv } from "@/env";
import { createMockAdapters, type MockOptions } from "@/lib/llm/mock";
import { createGeminiAdapter, createGroqAdapter } from "@/lib/llm/providers";
import type { ModelTier, ProviderAdapter } from "@/lib/llm/types";

/**
 * The providers to try, in order. Model names come only from env variables.
 *
 *  - Normal calls: Groq first (fast or quality model), Gemini as the fallback.
 *  - Judge calls: Gemini first, so a different model scores the output, and
 *    Groq only if Gemini is down.
 *
 * With LLM_MOCK=1 the same order is built from the mock adapters.
 */
export function buildProviderChain(
  env: ServerEnv,
  options: { tier?: ModelTier; judge?: boolean; mock?: MockOptions } = {},
): ProviderAdapter[] {
  const tier = options.tier ?? "fast";

  if (env.LLM_MOCK) {
    const { groq, gemini } = createMockAdapters(options.mock);
    return options.judge ? [gemini, groq] : [groq, gemini];
  }

  const groqModel =
    options.judge || tier === "quality"
      ? env.GROQ_MODEL_QUALITY
      : env.GROQ_MODEL_FAST;
  const groq = createGroqAdapter(env.GROQ_API_KEY, groqModel);

  if (options.judge) {
    return [
      createGeminiAdapter(env.GEMINI_API_KEY, env.GEMINI_MODEL_JUDGE),
      groq,
    ];
  }
  return [groq, createGeminiAdapter(env.GEMINI_API_KEY, env.GEMINI_MODEL)];
}
