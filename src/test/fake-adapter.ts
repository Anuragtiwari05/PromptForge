import type { ZodType } from "zod";
import type { LlmError } from "@/lib/llm/errors";
import type {
  Message,
  ProviderAdapter,
  ProviderName,
  Usage,
} from "@/lib/llm/types";

/** Test helpers: scripted provider adapters. Not used by production code. */

export type Step =
  | { object: unknown; usage?: Usage }
  | { chunks: string[]; usage?: Usage; thenFail?: LlmError }
  | { fail: LlmError }
  /** Wait until the signal aborts, then reject like a real aborted request. */
  | { hang: true };

export interface FakeAdapter extends ProviderAdapter {
  calls: Array<{ messages: Message[]; signal: AbortSignal; schema?: ZodType }>;
}

const USAGE: Usage = { tokensIn: 10, tokensOut: 5 };

function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

function waitForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    if (signal.aborted) reject(abortError());
    signal.addEventListener("abort", () => reject(abortError()), {
      once: true,
    });
  });
}

/**
 * An adapter that plays back `script`, one step per call. When the script runs
 * out, the last step repeats, so one `{ fail }` step means "always fails".
 */
export function fakeAdapter(
  name: ProviderName,
  script: Step[],
  model = `${name}-test-model`,
): FakeAdapter {
  const calls: FakeAdapter["calls"] = [];
  const next = (): Step =>
    script[Math.min(calls.length - 1, script.length - 1)];

  return {
    name,
    model,
    calls,

    async generateObject({ schema, messages, signal }) {
      calls.push({ messages, signal, schema });
      const step = next();
      if ("hang" in step) return waitForAbort(signal);
      if ("fail" in step) throw step.fail;
      if ("object" in step)
        return { object: step.object, usage: step.usage ?? USAGE };
      throw new Error("fakeAdapter: stream step used for generateObject");
    },

    streamText({ messages, signal }) {
      calls.push({ messages, signal });
      const step = next();
      let resolveUsage!: (usage: Usage) => void;
      const usage = new Promise<Usage>((resolve) => {
        resolveUsage = resolve;
      });

      async function* textStream(): AsyncGenerator<string> {
        if ("fail" in step) throw step.fail;
        if ("hang" in step) {
          await waitForAbort(signal);
          return;
        }
        if ("chunks" in step) {
          for (const chunk of step.chunks) {
            if (signal.aborted) throw abortError();
            yield chunk;
            await Promise.resolve();
          }
          if (step.thenFail) throw step.thenFail;
          resolveUsage(step.usage ?? USAGE);
          return;
        }
        throw new Error("fakeAdapter: object step used for streamText");
      }

      return { textStream: textStream(), usage };
    },
  };
}
