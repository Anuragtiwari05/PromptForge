import type { ZodError, ZodType } from "zod";
import { getServerEnv } from "@/env";
import { buildProviderChain } from "@/lib/llm/chain";
import { defaultCallLogger } from "@/lib/llm/call-log";
import { classifyError, LlmError } from "@/lib/llm/errors";
import {
  waitBeforeRetry,
  DEFAULT_RETRY,
  DEFAULT_TIMEOUT_MS,
  realSleep,
  withRetry,
  type RetryConfig,
  type Sleep,
} from "@/lib/llm/retry";
import type {
  CallLogger,
  CallMeta,
  CallOptions,
  LlmCallRecord,
  Message,
  ProviderAdapter,
  Usage,
} from "@/lib/llm/types";

/**
 * The fallback chain, retries, repair and timeouts. Nothing else in the app
 * calls a provider. Tests inject `deps` to control the chain and the clock.
 */

export interface EngineDeps {
  /** Providers to try in order. Defaults to the chain built from env. */
  chain?: ProviderAdapter[];
  retry?: Partial<RetryConfig>;
  /** Timeout for one provider attempt. Default 45 seconds. */
  timeoutMs?: number;
  sleep?: Sleep;
  random?: () => number;
  now?: () => number;
  log?: CallLogger;
}

export interface ProviderFailure {
  provider: string;
  model: string;
  code: LlmError["code"];
}

export type StructuredResult<T> =
  | { ok: true; data: T; meta: CallMeta }
  | {
      ok: false;
      error: LlmError;
      /** Every provider that was tried and why it failed. */
      failures: ProviderFailure[];
      latencyMs: number;
    };

export type StreamResult =
  | { ok: true; text: string; meta: CallMeta }
  | { ok: false; error: LlmError; text: string };

export interface LlmStream {
  /** Text chunks. Throws an LlmError if every provider fails before any text. */
  textStream: AsyncGenerator<string, void, undefined>;
  /** Settles when the stream ends, fails or is cancelled. Never rejects. */
  result: Promise<StreamResult>;
}

function resolveChain(
  options: CallOptions,
  deps: EngineDeps,
): ProviderAdapter[] {
  return (
    deps.chain ??
    buildProviderChain(getServerEnv(), {
      tier: options.tier,
      judge: options.judge,
    })
  );
}

/**
 * Write the call record and wait for it. The wait matters on serverless: work
 * left running after the response can be cut off, and the burst limit reads
 * these records. A logging failure never breaks an AI call.
 */
async function safeLog(log: CallLogger, record: LlmCallRecord): Promise<void> {
  try {
    await log(record);
  } catch {
    // Logging must never break an AI call.
  }
}

/** A per-attempt timeout combined with the caller's signal. */
function attemptSignals(
  userSignal: AbortSignal | undefined,
  timeoutMs: number,
) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = userSignal
    ? AbortSignal.any([userSignal, timeoutSignal])
    : timeoutSignal;
  return { signal, timeoutSignal };
}

function describeZodError(error: ZodError): string {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ")
    .slice(0, 600);
}

function repairMessages(original: Message[], error: LlmError): Message[] {
  return [
    ...original,
    { role: "assistant", content: error.rawText ?? "" },
    {
      role: "user",
      content:
        "Your previous reply was rejected because it did not match the required format:\n" +
        `${error.message}\n` +
        "Reply again with only a valid JSON object in the required format. No explanations.",
    },
  ];
}

// ---------------------------------------------------------------------------
// Structured output
// ---------------------------------------------------------------------------

/**
 * Ask for a zod-validated object. Per provider: retry 429 and 5xx with
 * exponential backoff (up to 2 retries), and if the answer fails validation
 * retry once with the validation error included. If a provider still fails,
 * the same request goes to the next one. If all fail, a typed error returns.
 */
export async function generateStructured<T>(
  schema: ZodType<T>,
  messages: Message[],
  options: CallOptions,
  deps: EngineDeps = {},
): Promise<StructuredResult<T>> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? defaultCallLogger;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const started = now();
  const failures: ProviderFailure[] = [];
  let lastError: LlmError | undefined;
  let lastAdapter: ProviderAdapter | undefined;

  let chain: ProviderAdapter[];
  try {
    chain = resolveChain(options, deps);
  } catch (error) {
    return {
      ok: false,
      error: classifyError(error),
      failures,
      latencyMs: now() - started,
    };
  }

  for (const [index, adapter] of chain.entries()) {
    lastAdapter = adapter;

    const attempt = (request: Message[]) =>
      withRetry(
        async () => {
          const { signal, timeoutSignal } = attemptSignals(
            options.signal,
            timeoutMs,
          );
          try {
            const output = await adapter.generateObject({
              purpose: options.purpose,
              schema,
              messages: request,
              signal,
              temperature: options.temperature,
              maxOutputTokens: options.maxOutputTokens,
            });
            const parsed = schema.safeParse(output.object);
            if (!parsed.success) {
              throw new LlmError(
                "invalid_output",
                `The answer did not match the expected format: ${describeZodError(parsed.error)}`,
                {
                  provider: adapter.name,
                  rawText: JSON.stringify(output.object)?.slice(0, 4000),
                },
              );
            }
            return { data: parsed.data, usage: output.usage };
          } catch (error) {
            throw classifyError(error, adapter.name, {
              userSignal: options.signal,
              timeoutSignal,
            });
          }
        },
        {
          config: deps.retry,
          sleep: deps.sleep,
          random: deps.random,
          signal: options.signal,
          toError: (error) => classifyError(error, adapter.name),
        },
      );

    try {
      let outcome: { data: T; usage: Usage };
      try {
        outcome = await attempt(messages);
      } catch (error) {
        const typed = classifyError(error, adapter.name);
        // The answer was not valid: show the model the problem and ask once more.
        if (typed.code !== "invalid_output") throw typed;
        outcome = await attempt(repairMessages(messages, typed));
      }

      const meta: CallMeta = {
        provider: adapter.name,
        model: adapter.model,
        usedFallback: index > 0,
        tokensIn: outcome.usage.tokensIn,
        tokensOut: outcome.usage.tokensOut,
        latencyMs: now() - started,
      };
      await safeLog(log, {
        ipHash: options.ipHash,
        purpose: options.purpose,
        provider: meta.provider,
        model: meta.model,
        tokensIn: meta.tokensIn,
        tokensOut: meta.tokensOut,
        latencyMs: meta.latencyMs,
        status: "ok",
        errorCode: undefined,
        usedFallback: meta.usedFallback,
      });
      return { ok: true, data: outcome.data, meta };
    } catch (error) {
      const typed = classifyError(error, adapter.name, {
        userSignal: options.signal,
      });
      lastError = typed;
      failures.push({
        provider: adapter.name,
        model: adapter.model,
        code: typed.code,
      });
      // A cancelled call is never sent to the fallback.
      if (typed.code === "aborted") break;
    }
  }

  const error =
    lastError ?? new LlmError("unknown", "No AI provider is configured.");
  const latencyMs = now() - started;
  if (lastAdapter) {
    await safeLog(log, {
      ipHash: options.ipHash,
      purpose: options.purpose,
      provider: lastAdapter.name,
      model: lastAdapter.model,
      tokensIn: 0,
      tokensOut: 0,
      latencyMs,
      status: "error",
      errorCode: error.code,
      usedFallback: failures.length > 1,
    });
  }
  return { ok: false, error, failures, latencyMs };
}

// ---------------------------------------------------------------------------
// Streaming text
// ---------------------------------------------------------------------------

/**
 * Stream text. Retries and fallback only happen before the first chunk is
 * sent, because text already shown to the user cannot be taken back. Stop
 * reading (or abort the signal) to cancel the provider request.
 */
export function streamText(
  messages: Message[],
  options: CallOptions,
  deps: EngineDeps = {},
): LlmStream {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? defaultCallLogger;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retry = { ...DEFAULT_RETRY, ...deps.retry };
  const sleep = deps.sleep ?? realSleep;
  const random = deps.random ?? Math.random;

  let settle!: (result: StreamResult) => void;
  const result = new Promise<StreamResult>((resolve) => {
    settle = resolve;
  });

  // Cancels the provider request when the reader stops early.
  const readerGone = new AbortController();
  const userSignal = options.signal
    ? AbortSignal.any([options.signal, readerGone.signal])
    : readerGone.signal;

  async function* generate(): AsyncGenerator<string, void, undefined> {
    const started = now();
    let text = "";
    let finished = false;
    let lastAdapter: ProviderAdapter | undefined;
    let failuresCount = 0;

    const fail = async (error: LlmError): Promise<LlmError> => {
      if (!finished) {
        finished = true;
        if (lastAdapter) {
          await safeLog(log, {
            ipHash: options.ipHash,
            purpose: options.purpose,
            provider: lastAdapter.name,
            model: lastAdapter.model,
            tokensIn: 0,
            tokensOut: 0,
            latencyMs: now() - started,
            status: "error",
            errorCode: error.code,
            usedFallback: failuresCount > 1,
          });
        }
        settle({ ok: false, error, text });
      }
      return error;
    };

    try {
      let chain: ProviderAdapter[];
      try {
        chain = resolveChain(options, deps);
      } catch (error) {
        throw await fail(classifyError(error));
      }

      let lastError: LlmError | undefined;

      for (const [index, adapter] of chain.entries()) {
        lastAdapter = adapter;
        let sentText = false;

        for (let attempt = 0; ; attempt += 1) {
          const { signal, timeoutSignal } = attemptSignals(
            userSignal,
            timeoutMs,
          );
          try {
            const stream = adapter.streamText({
              purpose: options.purpose,
              messages,
              signal,
              temperature: options.temperature,
              maxOutputTokens: options.maxOutputTokens,
            });
            for await (const chunk of stream.textStream) {
              sentText = true;
              text += chunk;
              yield chunk;
            }
            const usage = await stream.usage;
            finished = true;
            const meta: CallMeta = {
              provider: adapter.name,
              model: adapter.model,
              usedFallback: index > 0,
              tokensIn: usage.tokensIn,
              tokensOut: usage.tokensOut,
              latencyMs: now() - started,
            };
            await safeLog(log, {
              ipHash: options.ipHash,
              purpose: options.purpose,
              provider: meta.provider,
              model: meta.model,
              tokensIn: meta.tokensIn,
              tokensOut: meta.tokensOut,
              latencyMs: meta.latencyMs,
              status: "ok",
              errorCode: undefined,
              usedFallback: meta.usedFallback,
            });
            settle({ ok: true, text, meta });
            return;
          } catch (thrown) {
            const error = classifyError(thrown, adapter.name, {
              userSignal,
              timeoutSignal,
            });
            lastError = error;
            failuresCount += 1;

            if (error.code === "aborted" || sentText) throw await fail(error);
            if (error.retryable && attempt < retry.retries) {
              try {
                await sleep(
                  waitBeforeRetry(error, attempt, retry, random()),
                  userSignal,
                );
              } catch (sleepError) {
                throw await fail(
                  classifyError(sleepError, adapter.name, { userSignal }),
                );
              }
              continue;
            }
            break; // Give up on this provider and try the next one.
          }
        }
      }

      throw await fail(
        lastError ?? new LlmError("unknown", "No AI provider is configured."),
      );
    } finally {
      // If the reader walked away, stop the provider request and settle.
      if (!finished) {
        finished = true;
        settle({
          ok: false,
          error: new LlmError("aborted", "The request was cancelled."),
          text,
        });
      }
      readerGone.abort();
    }
  }

  return { textStream: generate(), result };
}
