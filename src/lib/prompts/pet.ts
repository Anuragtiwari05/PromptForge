import {
  generateStructured,
  UNTRUSTED_INPUT_NOTICE,
  wrapUserContext,
  wrapUserInput,
  type CallMeta,
  type EngineDeps,
  type LlmError,
  type Message,
} from "@/lib/llm";
import { petSchema, type Pet, type Target } from "@/lib/forge/schemas";
import { CANARY } from "@/lib/prompts/canary";
import { getActiveConfig } from "@/lib/prompts/configs";
import type { RoundRecord, SessionView } from "@/lib/session/schemas";

/**
 * Step A: turn the idea, the answers and the assumptions into the PET object
 * (Persona, Environment, Task). The prompt text lives in the
 * versioned prompt config (configs/v1.ts).
 */

export interface PetInput {
  originalInput: string;
  contextText: string | null;
  understoodGoal: string | null;
  taskType: string | null;
  languageName: string | null;
  target: Target;
  rounds: RoundRecord[];
  assumptions: string[];
}

export function petInputFromSession(
  session: SessionView,
  target: Target,
): PetInput {
  return {
    originalInput: session.originalInput,
    contextText: session.contextText,
    understoodGoal: session.understoodGoal,
    taskType: session.taskType,
    languageName: session.detectedLanguage
      ? `${session.detectedLanguage.name} (${session.detectedLanguage.script})`
      : null,
    target,
    rounds: session.rounds,
    assumptions: session.assumptions,
  };
}

function describeRound(round: RoundRecord): string {
  const answers = new Map((round.answers ?? []).map((a) => [a.questionId, a]));
  const lines = round.questions.map((question) => {
    const answer = answers.get(question.id);
    const given = answer?.youDecide
      ? "You decide (the person left this to PromptForge)"
      : !answer || answer.values.length === 0
        ? "(no answer, skipped)"
        : wrapUserInput(answer.values.join("; "));
    return `(${question.id}) ${question.text}\nAnswer: ${given}`;
  });
  return `Round ${round.round}:\n${lines.join("\n")}`;
}

export function buildPetMessages(input: PetInput): Message[] {
  const parts = [
    `Target tool: ${input.target}`,
    `Detected language of the person: ${input.languageName ?? "unknown"}`,
    `Task type: ${input.taskType ?? "unknown"}`,
    `Understood goal: ${input.understoodGoal ?? "(none)"}`,
    "",
    "Idea:",
    wrapUserInput(input.originalInput),
  ];
  if (input.contextText?.trim()) {
    parts.push(
      "",
      "Extra context the person pasted:",
      wrapUserContext(input.contextText),
    );
  }
  const asked = input.rounds.filter((round) => round.questions.length > 0);
  if (asked.length > 0) {
    parts.push(
      "",
      "Questions and answers:",
      asked.map(describeRound).join("\n\n"),
    );
  } else {
    parts.push("", "No questions were asked, or all were skipped.");
  }
  if (input.assumptions.length > 0) {
    parts.push(
      "",
      "Assumptions so far (keep them, and add every skipped or left-to-you item):",
      input.assumptions.map((a) => `- ${a}`).join("\n"),
    );
  }
  return [
    {
      role: "system",
      content: `${getActiveConfig().pet}\n\n${UNTRUSTED_INPUT_NOTICE}`,
    },
    { role: "user", content: parts.join("\n") },
  ];
}

/** Marker of the secret appearing anywhere in the PET. */
const petWithoutCanary = petSchema.refine(
  (pet) => !JSON.stringify(pet).includes(CANARY),
  {
    message:
      "The answer contained a forbidden internal marker. Do not output it.",
  },
);

export type BuildPetResult =
  { ok: true; pet: Pet; meta: CallMeta } | { ok: false; error: LlmError };

/** Build the PET through the AI layer. Never throws. */
export async function buildPet(
  input: PetInput,
  options: { ipHash?: string; signal?: AbortSignal },
  deps?: EngineDeps,
): Promise<BuildPetResult> {
  const outcome = await generateStructured(
    petWithoutCanary,
    buildPetMessages(input),
    {
      purpose: "generate",
      tier: "quality",
      temperature: 0.3,
      maxOutputTokens: 4000,
      ipHash: options.ipHash,
      signal: options.signal,
    },
    deps,
  );
  if (!outcome.ok) return { ok: false, error: outcome.error };
  return { ok: true, pet: outcome.data, meta: outcome.meta };
}
