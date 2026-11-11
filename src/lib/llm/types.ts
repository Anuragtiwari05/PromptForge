import type { ZodType } from "zod";

/**
 * Why an AI call is made. Stored in llm_calls.purpose. "clarify" is used by
 * the describe and clarify flow; the other purposes arrive with their feature
 * functions in later phases.
 */
export const LLM_PURPOSES = [
  "connection_check",
  "clarify",
  "generate",
  "judge",
  "refine",
  /** Eval Lab: a simulated person answering the clarifier's questions. */
  "simulate",
  /** Eval Lab: checks a finished prompt against a list of facts. */
  "eval_check",
] as const;
export type LlmPurpose = (typeof LLM_PURPOSES)[number];

export type ProviderName = "groq" | "gemini";

/** Which Groq model a call wants. Gemini has a single general model. */
export type ModelTier = "fast" | "quality";

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface Usage {
  tokensIn: number;
  tokensOut: number;
}

export type LlmErrorCode =
  | "rate_limited"
  | "server_error"
  | "timeout"
  | "network"
  | "auth"
  | "bad_request"
  | "invalid_output"
  | "aborted"
  | "mock_fixture_missing"
  | "unknown";

/** What a provider adapter must do. The engine owns retries and fallback. */
export interface ProviderAdapter {
  readonly name: ProviderName;
  readonly model: string;
  /** Returns the parsed object. The engine validates it against the schema. */
  generateObject(request: {
    purpose: LlmPurpose;
    schema: ZodType;
    messages: Message[];
    signal: AbortSignal;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<{ object: unknown; usage: Usage }>;
  /** Yields text chunks. The usage promise settles when the stream ends. */
  streamText(request: {
    purpose: LlmPurpose;
    messages: Message[];
    signal: AbortSignal;
    temperature?: number;
    maxOutputTokens?: number;
  }): { textStream: AsyncIterable<string>; usage: Promise<Usage> };
}

export interface CallOptions {
  purpose: LlmPurpose;
  /** Groq model to prefer. Default "fast". */
  tier?: ModelTier;
  /** Use the judge chain: Gemini first, Groq only if Gemini is down. */
  judge?: boolean;
  /** Cancels the call. A cancelled call is never retried or sent to the fallback. */
  signal?: AbortSignal;
  temperature?: number;
  maxOutputTokens?: number;
  /** Hashed client IP, recorded in llm_calls. Never the raw IP. */
  ipHash?: string;
}

/** What gets logged for each call. Never contains prompt or answer content. */
export interface LlmCallRecord {
  ipHash: string | undefined;
  purpose: LlmPurpose;
  provider: ProviderName;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  status: "ok" | "error";
  errorCode: LlmErrorCode | undefined;
  usedFallback: boolean;
}

export type CallLogger = (record: LlmCallRecord) => void | Promise<void>;

export interface CallMeta {
  provider: ProviderName;
  model: string;
  usedFallback: boolean;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}
