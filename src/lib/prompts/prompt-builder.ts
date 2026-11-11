import {
  streamText,
  UNTRUSTED_INPUT_NOTICE,
  wrapUserInput,
  type EngineDeps,
  type LlmStream,
  type Message,
} from "@/lib/llm";
import type { Pet, Target } from "@/lib/forge/schemas";
import { getActiveConfig } from "@/lib/prompts/configs";

/**
 * Step B: turn the PET object into one prompt for the chosen tool, streamed.
 * Also used to refine a prompt, rebuild it from an edited PET, and re-forge it
 * for another tool. The prompt text lives in the versioned prompt config.
 */

/** A short description of the format used to judge structure fit. */
export function buildPromptMessages(args: {
  pet: Pet;
  target: Target;
  /** When refining: the prompt to change and the change to make. */
  refine?: { currentPrompt: string; instruction: string };
}): Message[] {
  const parts = [
    `Target: ${args.target}`,
    "",
    "Required format for this target:",
    getActiveConfig().targetFormats[args.target],
    "",
    "PET:",
    `<pet>\n${JSON.stringify(args.pet, null, 2)}\n</pet>`,
  ];
  if (args.refine) {
    parts.push(
      "",
      "Current prompt:",
      `<current_prompt>\n${args.refine.currentPrompt}\n</current_prompt>`,
      "",
      "Refine instruction:",
      wrapUserInput(args.refine.instruction),
    );
  } else {
    parts.push("", "Write the prompt now.");
  }
  return [
    {
      role: "system",
      content: `${getActiveConfig().formatter}\n\n${UNTRUSTED_INPUT_NOTICE}`,
    },
    { role: "user", content: parts.join("\n") },
  ];
}

/** Stream the final prompt through the AI layer. */
export function streamPrompt(
  args: Parameters<typeof buildPromptMessages>[0] & {
    ipHash?: string;
    signal?: AbortSignal;
  },
  deps?: EngineDeps,
): LlmStream {
  return streamText(
    buildPromptMessages(args),
    {
      purpose: "generate",
      tier: "quality",
      temperature: 0.4,
      maxOutputTokens: 3000,
      ipHash: args.ipHash,
      signal: args.signal,
    },
    deps,
  );
}
