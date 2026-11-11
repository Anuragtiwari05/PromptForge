import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { LlmError } from "@/lib/llm/errors";
import type {
  LlmErrorCode,
  LlmPurpose,
  ProviderAdapter,
  ProviderName,
  Usage,
} from "@/lib/llm/types";

/**
 * Mock mode (LLM_MOCK=1): deterministic answers from fixtures/llm/, no keys and
 * no network. A fixture named after a purpose holds the structured answer and
 * the streamed text for that purpose. primary-failure.json describes a Groq
 * outage so the fallback to Gemini can be tested without a network call.
 */

const fixtureSchema = z.object({
  purpose: z.string(),
  structured: z.unknown(),
  text: z.string(),
  usage: z.object({ tokensIn: z.number(), tokensOut: z.number() }),
});

const failureSchema = z.object({
  provider: z.enum(["groq", "gemini"]),
  error: z.object({
    code: z.enum([
      "rate_limited",
      "server_error",
      "timeout",
      "network",
      "auth",
      "bad_request",
      "unknown",
    ]),
    status: z.number().optional(),
    message: z.string(),
  }),
});

export function defaultFixturesDir(): string {
  return path.join(process.cwd(), "fixtures", "llm");
}

function readJson(dir: string, name: string): unknown {
  return JSON.parse(readFileSync(path.join(dir, `${name}.json`), "utf8"));
}

function loadFixture(dir: string, purpose: LlmPurpose, provider: ProviderName) {
  try {
    return fixtureSchema.parse(readJson(dir, purpose));
  } catch (error) {
    throw new LlmError(
      "mock_fixture_missing",
      `No valid mock fixture for "${purpose}". Add fixtures/llm/${purpose}.json.`,
      { provider, cause: error },
    );
  }
}

function loadPrimaryFailure(dir: string) {
  return failureSchema.parse(readJson(dir, "primary-failure"));
}

export interface MockOptions {
  /** Make the primary provider (Groq) fail, as in fixtures/llm/primary-failure.json. */
  failPrimary?: boolean;
  fixturesDir?: string;
}

function mockAdapter(
  name: ProviderName,
  options: MockOptions,
  model: string,
): ProviderAdapter {
  const dir = options.fixturesDir ?? defaultFixturesDir();

  function maybeFail(): void {
    if (!options.failPrimary || name !== "groq") return;
    const failure = loadPrimaryFailure(dir);
    throw new LlmError(
      failure.error.code as LlmErrorCode,
      failure.error.message,
      {
        status: failure.error.status,
        provider: name,
      },
    );
  }

  return {
    name,
    model,
    async generateObject({ purpose, signal }) {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      maybeFail();
      const fixture = loadFixture(dir, purpose, name);
      return { object: fixture.structured, usage: fixture.usage };
    },
    streamText({ purpose, signal }) {
      // The usage promise settles once the text has been read to the end.
      let resolveUsage!: (usage: Usage) => void;
      let rejectUsage!: (reason: unknown) => void;
      const usage = new Promise<Usage>((resolve, reject) => {
        resolveUsage = resolve;
        rejectUsage = reject;
      });
      usage.catch(() => undefined);

      async function* chunks(): AsyncGenerator<string> {
        try {
          maybeFail();
          const fixture = loadFixture(dir, purpose, name);
          for (let i = 0; i < fixture.text.length; i += 4) {
            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            yield fixture.text.slice(i, i + 4);
            await Promise.resolve();
          }
          resolveUsage(fixture.usage);
        } catch (error) {
          rejectUsage(error);
          throw error;
        }
      }

      return { textStream: chunks(), usage };
    },
  };
}

/** The mock chain in primary-first order: Groq, then Gemini. */
export function createMockAdapters(options: MockOptions = {}): {
  groq: ProviderAdapter;
  gemini: ProviderAdapter;
} {
  return {
    groq: mockAdapter("groq", options, "mock-groq"),
    gemini: mockAdapter("gemini", options, "mock-gemini"),
  };
}
