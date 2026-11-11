import {
  APICallError,
  JSONParseError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  TypeValidationError,
} from "ai";
import type { LlmErrorCode, ProviderName } from "@/lib/llm/types";

const RETRYABLE: ReadonlySet<LlmErrorCode> = new Set([
  "rate_limited",
  "server_error",
  "network",
]);

/** A typed failure from the AI layer. The message never contains secrets. */
export class LlmError extends Error {
  readonly code: LlmErrorCode;
  readonly status?: number;
  readonly provider?: ProviderName;
  /** Raw model text, kept only so a repair retry can show it back. */
  readonly rawText?: string;
  /** True for 429, 5xx and network errors: worth an exponential backoff retry. */
  readonly retryable: boolean;
  /** How long the provider asked us to wait (Retry-After), in milliseconds. */
  readonly retryAfterMs?: number;

  constructor(
    code: LlmErrorCode,
    message: string,
    options: {
      status?: number;
      provider?: ProviderName;
      rawText?: string;
      cause?: unknown;
      retryAfterMs?: number;
    } = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "LlmError";
    this.code = code;
    this.status = options.status;
    this.provider = options.provider;
    this.rawText = options.rawText;
    this.retryable = RETRYABLE.has(code);
    this.retryAfterMs = options.retryAfterMs;
  }
}

export interface AbortContext {
  /** The caller's signal, if any. */
  userSignal?: AbortSignal;
  /** The per-call timeout signal, if any. */
  timeoutSignal?: AbortSignal;
}

const NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
]);

function statusToCode(status: number): LlmErrorCode {
  if (status === 429) return "rate_limited";
  if (status >= 500) return "server_error";
  if (status === 401 || status === 403) return "auth";
  return "bad_request";
}

function numericStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const record = error as { status?: unknown; statusCode?: unknown };
  const value = record.statusCode ?? record.status;
  return typeof value === "number" ? value : undefined;
}

/**
 * The provider's Retry-After header, in milliseconds. Providers send either a
 * number of seconds or an HTTP date. Returns undefined if there is none.
 */
export function retryAfterMs(error: unknown): number | undefined {
  const headers = (error as { responseHeaders?: Record<string, string> } | null)
    ?.responseHeaders;
  const raw = headers?.["retry-after"] ?? headers?.["Retry-After"];
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0)
    return Math.round(seconds * 1000);
  const date = Date.parse(raw);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function causeMessage(error: unknown): string {
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause instanceof Error) return cause.message.slice(0, 600);
  return error instanceof Error ? error.message.slice(0, 600) : "";
}

/**
 * Turn anything thrown by a provider into a typed LlmError.
 * The abort context separates "the caller cancelled" from "we timed out".
 */
export function classifyError(
  error: unknown,
  provider?: ProviderName,
  context: AbortContext = {},
): LlmError {
  if (context.userSignal?.aborted) {
    return new LlmError("aborted", "The request was cancelled.", {
      provider,
      cause: error,
    });
  }
  if (context.timeoutSignal?.aborted) {
    return new LlmError("timeout", "The AI provider took too long to answer.", {
      provider,
      cause: error,
    });
  }

  if (error instanceof LlmError) {
    return error.provider || !provider
      ? error
      : new LlmError(error.code, error.message, {
          status: error.status,
          provider,
          rawText: error.rawText,
          cause: error.cause,
          retryAfterMs: error.retryAfterMs,
        });
  }

  if (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    JSONParseError.isInstance(error) ||
    TypeValidationError.isInstance(error)
  ) {
    return new LlmError(
      "invalid_output",
      `The model's answer did not match the expected format: ${causeMessage(error)}`,
      {
        provider,
        rawText: NoObjectGeneratedError.isInstance(error)
          ? error.text
          : undefined,
        cause: error,
      },
    );
  }

  const status = APICallError.isInstance(error)
    ? error.statusCode
    : numericStatus(error);
  if (status !== undefined) {
    return new LlmError(
      statusToCode(status),
      `The AI provider returned HTTP ${status}.`,
      {
        status,
        provider,
        cause: error,
        retryAfterMs: retryAfterMs(error),
      },
    );
  }

  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError") {
    return new LlmError("aborted", "The request was cancelled.", {
      provider,
      cause: error,
    });
  }
  if (name === "TimeoutError") {
    return new LlmError("timeout", "The AI provider took too long to answer.", {
      provider,
      cause: error,
    });
  }

  const code = (error as { code?: unknown } | null)?.code;
  const causeCode = (
    (error as { cause?: { code?: unknown } } | null)?.cause ?? {}
  ).code;
  if (
    (typeof code === "string" && NETWORK_CODES.has(code)) ||
    (typeof causeCode === "string" && NETWORK_CODES.has(causeCode)) ||
    (error instanceof TypeError && /fetch failed/i.test(error.message))
  ) {
    return new LlmError("network", "Could not reach the AI provider.", {
      provider,
      cause: error,
    });
  }

  return new LlmError(
    "unknown",
    "The AI provider failed in an unexpected way.",
    {
      provider,
      cause: error,
    },
  );
}
