import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { generateText, Output, streamText as sdkStreamText } from "ai";
import type { LanguageModel } from "ai";
import { classifyError, LlmError } from "@/lib/llm/errors";
import type {
  Message,
  ProviderAdapter,
  ProviderName,
  Usage,
} from "@/lib/llm/types";

/**
 * Adapters over the Vercel AI SDK. This is the only file that talks to a
 * provider. The engine owns retries and fallback, so the SDK's own retries
 * are switched off (maxRetries: 0).
 */

function toUsage(usage: {
  inputTokens: number | undefined;
  outputTokens: number | undefined;
}): Usage {
  return {
    tokensIn: usage.inputTokens ?? 0,
    tokensOut: usage.outputTokens ?? 0,
  };
}

/**
 * AI SDK v7 does not accept system messages inside `messages`. System text
 * goes in the separate `instructions` option, so split them out here.
 */
function splitMessages(messages: Message[]): {
  instructions: string | undefined;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
} {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content);
  const rest = messages.flatMap((message) =>
    message.role === "system"
      ? []
      : [{ role: message.role, content: message.content }],
  );
  return {
    instructions: system.length > 0 ? system.join("\n\n") : undefined,
    messages: rest,
  };
}

function sdkAdapter(
  name: ProviderName,
  modelId: string,
  model: LanguageModel,
): ProviderAdapter {
  return {
    name,
    model: modelId,

    async generateObject({
      schema,
      messages,
      signal,
      temperature,
      maxOutputTokens,
    }) {
      try {
        const split = splitMessages(messages);
        const result = await generateText({
          model,
          instructions: split.instructions,
          messages: split.messages,
          output: Output.object({ schema }),
          temperature,
          maxOutputTokens,
          maxRetries: 0,
          abortSignal: signal,
        });
        return { object: result.output, usage: toUsage(result.usage) };
      } catch (error) {
        throw classifyError(error, name);
      }
    },

    streamText({ messages, signal, temperature, maxOutputTokens }) {
      let captured: unknown;
      const split = splitMessages(messages);
      const result = sdkStreamText({
        model,
        instructions: split.instructions,
        messages: split.messages,
        temperature,
        maxOutputTokens,
        maxRetries: 0,
        abortSignal: signal,
        onError: ({ error }) => {
          captured = error;
        },
      });

      // Errors arrive as parts in the stream, so turn them into thrown errors.
      async function* textStream(): AsyncGenerator<string> {
        try {
          for await (const part of result.stream) {
            if (part.type === "text-delta") yield part.text;
            else if (part.type === "error") throw part.error;
            else if (part.type === "abort") {
              throw new DOMException("Aborted", "AbortError");
            }
          }
          if (captured !== undefined) throw captured;
        } catch (error) {
          throw classifyError(error, name);
        }
      }

      const usage = Promise.resolve(result.usage).then(toUsage);
      usage.catch(() => undefined);
      return { textStream: textStream(), usage };
    },
  };
}

function requireValue(value: string | undefined, variable: string): string {
  if (!value) {
    throw new LlmError("unknown", `${variable} is not set.`);
  }
  return value;
}

export function createGroqAdapter(
  apiKey: string | undefined,
  modelId: string | undefined,
): ProviderAdapter {
  const model = requireValue(modelId, "GROQ_MODEL_FAST or GROQ_MODEL_QUALITY");
  const provider = createGroq({ apiKey: requireValue(apiKey, "GROQ_API_KEY") });
  return sdkAdapter("groq", model, provider(model));
}

export function createGeminiAdapter(
  apiKey: string | undefined,
  modelId: string | undefined,
): ProviderAdapter {
  const model = requireValue(modelId, "GEMINI_MODEL or GEMINI_MODEL_JUDGE");
  const provider = createGoogleGenerativeAI({
    apiKey: requireValue(apiKey, "GEMINI_API_KEY"),
  });
  return sdkAdapter("gemini", model, provider(model));
}
