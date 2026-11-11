import { LlmError } from "@/lib/llm/errors";

export interface RetryConfig {
  /** Retries after the first attempt. */
  retries: number;
  /** Delay before the first retry. Doubles each time. */
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_RETRY: RetryConfig = {
  retries: 2,
  baseDelayMs: 500,
  maxDelayMs: 8000,
};

/** Per-call timeout for one provider attempt. */
export const DEFAULT_TIMEOUT_MS = 45_000;

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;

export const realSleep: Sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/**
 * Exponential backoff: base, 2x base, 4x base ... capped. `attempt` is the
 * zero-based retry number. `jitter` is a value in [0, 1) that adds up to 25%.
 */
export function backoffDelay(
  attempt: number,
  config: RetryConfig = DEFAULT_RETRY,
  jitter = 0,
): number {
  const raw = config.baseDelayMs * 2 ** attempt;
  return Math.min(config.maxDelayMs, Math.round(raw * (1 + 0.25 * jitter)));
}

/** The longest we will wait because a provider said "retry after". */
export const MAX_RETRY_AFTER_MS = 20_000;

/**
 * How long to wait before a retry: the exponential backoff, or the provider's
 * own Retry-After if that is longer (capped), so a rate limit that clears in
 * ten seconds is not retried after one.
 */
export function waitBeforeRetry(
  error: LlmError,
  attempt: number,
  config: RetryConfig = DEFAULT_RETRY,
  jitter = 0,
): number {
  const backoff = backoffDelay(attempt, config, jitter);
  const asked = Math.min(error.retryAfterMs ?? 0, MAX_RETRY_AFTER_MS);
  return Math.max(backoff, asked);
}

/**
 * Run `run`, retrying only errors marked retryable (429, 5xx, network) with
 * exponential backoff. Any other error is thrown at once.
 */
export async function withRetry<T>(
  run: (attempt: number) => Promise<T>,
  options: {
    config?: Partial<RetryConfig>;
    sleep?: Sleep;
    signal?: AbortSignal;
    random?: () => number;
    onRetry?: (error: LlmError, attempt: number, delayMs: number) => void;
    /** Convert a thrown value to a typed error for the retry decision. */
    toError: (error: unknown) => LlmError;
  },
): Promise<T> {
  const config = { ...DEFAULT_RETRY, ...options.config };
  const sleep = options.sleep ?? realSleep;
  const random = options.random ?? Math.random;

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run(attempt);
    } catch (thrown) {
      const error = options.toError(thrown);
      if (!error.retryable || attempt >= config.retries) throw error;
      const delay = waitBeforeRetry(error, attempt, config, random());
      options.onRetry?.(error, attempt + 1, delay);
      await sleep(delay, options.signal);
    }
  }
}
