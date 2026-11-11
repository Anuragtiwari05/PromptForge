/**
 * The only way the rest of the app talks to an AI provider.
 *
 *   import { generateStructured, streamText, wrapUserInput } from "@/lib/llm";
 */
export { generateStructured, streamText } from "@/lib/llm/engine";
export type {
  EngineDeps,
  LlmStream,
  ProviderFailure,
  StreamResult,
  StructuredResult,
} from "@/lib/llm/engine";
export { LlmError } from "@/lib/llm/errors";
export {
  UNTRUSTED_INPUT_NOTICE,
  wrapUserContext,
  wrapUserInput,
} from "@/lib/llm/safety";
export { FORGE_SESSION_PURPOSE, LLM_PURPOSES } from "@/lib/llm/types";
export type {
  CallMeta,
  CallOptions,
  LlmErrorCode,
  LlmPurpose,
  Message,
  ModelTier,
  ProviderName,
} from "@/lib/llm/types";
