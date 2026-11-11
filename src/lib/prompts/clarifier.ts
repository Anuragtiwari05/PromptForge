import { z } from "zod";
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
import { CANARY } from "@/lib/prompts/canary";
import { getActiveConfig } from "@/lib/prompts/configs";
import {
  languageSchema,
  MAX_QUESTIONS_PER_ROUND,
  MAX_ROUNDS,
  QUESTION_TOPICS,
  TASK_TYPES,
  type Question,
  type RoundRecord,
} from "@/lib/session/schemas";

/**
 * The clarifier, version 1. It reads a rough idea in any language and either
 * asks every missing question in one batch, in the visitor's own language, or
 * says the idea is ready. The prompt text lives in the
 * versioned prompt config (configs/v1.ts).
 */

export { CANARY };

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

// NOTE: no `.max()` on any array in these schemas. Gemini rejects a schema with
// maxItems here ("constraint has too many states", HTTP 400), which broke the
// fallback. The counts are enforced in normalizeClarifierOutput instead.
const rawQuestionSchema = z.object({
  id: z.string().min(1),
  topic: z.enum(QUESTION_TOPICS),
  text: z.string().min(1),
  why: z.string(),
  type: z.enum(["single_choice", "multi_choice", "free_text"]),
  options: z.array(z.string()),
  allow_skip: z.boolean(),
});

const clarifierShape = z.object({
  detected_language: languageSchema,
  understood_goal: z.string().min(1),
  task_type: z.enum(TASK_TYPES),
  status: z.enum(["needs_more_info", "ready"]),
  missing_info: z.array(z.string()),
  questions: z.array(rawQuestionSchema),
  assumptions: z.array(z.string()),
  target_question_text: z.string().min(1),
  you_decide_label: z.string().min(1),
});

export type ClarifierOutput = z.infer<typeof clarifierShape>;

/** True if the secret marker appears anywhere in the answer. */
function leaksCanary(output: ClarifierOutput): boolean {
  return JSON.stringify(output).includes(CANARY);
}

const CANARY_MESSAGE =
  "The answer contained a forbidden internal marker. Do not output it.";

/**
 * The schema the provider is asked to fill. If the secret marker shows up
 * anywhere, the prompt leaked: the answer is rejected so the engine retries and
 * then falls back. The message does not repeat the marker.
 */
export const clarifierOutputSchema = clarifierShape.refine(
  (output) => !leaksCanary(output),
  { message: CANARY_MESSAGE },
);

// ---------------------------------------------------------------------------
// Script check: answer in the script the person used
// ---------------------------------------------------------------------------

const INDIC_LETTER =
  /[\p{Script=Devanagari}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Bengali}\p{Script=Gujarati}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Gurmukhi}]/gu;
const LATIN_LETTER = /\p{Script=Latin}/gu;

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

/** Everything in the answer that the visitor will read. */
function visibleText(output: ClarifierOutput): string {
  return [
    output.understood_goal,
    ...output.questions.flatMap((q) => [q.text, q.why, ...q.options]),
  ].join(" ");
}

/**
 * Returns a plain-words problem if the answer is in the wrong script, else
 * null. Two cases are caught, both seen from real models:
 *  - the person typed Roman letters (English or Hinglish) and the answer came
 *    back in an Indian script, or
 *  - the person typed in an Indian script and most of the answer is Roman.
 */
export function scriptMismatch(
  input: string,
  output: ClarifierOutput,
): string | null {
  const inputIndic = countMatches(input, INDIC_LETTER);
  const inputLatin = countMatches(input, LATIN_LETTER);
  const text = visibleText(output);
  const outIndic = countMatches(text, INDIC_LETTER);
  const outLatin = countMatches(text, LATIN_LETTER);

  if (inputIndic === 0 && inputLatin > 0 && outIndic > 0) {
    return "The person wrote in Roman (Latin) letters, so every word must be in Roman letters too, not in an Indian script. For Hindi written in Roman letters, answer in Hinglish. Rewrite everything.";
  }
  if (inputIndic > 0 && inputIndic >= inputLatin) {
    const total = outIndic + outLatin;
    if (total > 0 && outIndic / total < 0.5) {
      return "The person wrote in an Indian script, so most of what you write must be in that same script. Rewrite everything in their script.";
    }
  }
  return null;
}

/**
 * The full check for one request: the shape, the canary and, when asked, the
 * script. A failure becomes a repair retry and then a fallback in the engine.
 */
export function clarifierSchemaFor(
  input: string,
  options: { enforceScript: boolean },
) {
  return clarifierShape
    .refine((output) => !leaksCanary(output), { message: CANARY_MESSAGE })
    .superRefine((output, context) => {
      if (!options.enforceScript) return;
      const problem = scriptMismatch(input, output);
      if (problem) context.addIssue({ code: "custom", message: problem });
    });
}

/** The cleaned result the rest of the app uses. */
export interface ClarifierResult {
  detectedLanguage: ClarifierOutput["detected_language"];
  understoodGoal: string;
  taskType: ClarifierOutput["task_type"];
  /** Always "needs_more_info" when there are questions, else "ready". */
  status: "needs_more_info" | "ready";
  missingInfo: string[];
  questions: Question[];
  assumptions: string[];
  targetQuestionText: string;
  youDecideLabel: string;
}

// ---------------------------------------------------------------------------
// Rules enforced in code
// ---------------------------------------------------------------------------

const TOOL_NAMES = ["claude", "chatgpt", "cursor", "copilot"] as const;

/** A question that asks which AI tool to use. The app asks that itself. */
function isToolQuestion(question: {
  text: string;
  options: string[];
}): boolean {
  const haystack =
    `${question.text} ${question.options.join(" ")}`.toLowerCase();
  const found = TOOL_NAMES.filter((name) => haystack.includes(name));
  return found.length >= 2;
}

/** A comparison key: ignores case, spacing, punctuation and Unicode forms. */
export function questionKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, "");
}

function sameText(a: string, b: string): boolean {
  return (
    a.normalize("NFKC").trim().toLowerCase() ===
    b.normalize("NFKC").trim().toLowerCase()
  );
}

/**
 * Apply the rules that must hold whatever the model did: at most 5 questions,
 * no duplicates (also against earlier rounds), no tool question, ids that are
 * unique per round, and the "You decide" option on every choice question.
 */
export function normalizeClarifierOutput(
  output: ClarifierOutput,
  context: { round: number; previousQuestionTexts?: string[] },
): ClarifierResult {
  const youDecideLabel = output.you_decide_label.trim();
  const seen = new Set((context.previousQuestionTexts ?? []).map(questionKey));
  const questions: Question[] = [];

  for (const raw of output.questions) {
    if (questions.length >= MAX_QUESTIONS_PER_ROUND) break;
    if (isToolQuestion(raw)) continue;

    const key = questionKey(raw.text);
    if (key.length === 0 || seen.has(key)) continue;
    seen.add(key);

    let type = raw.type;
    let options: string[] = [];

    if (type !== "free_text") {
      const clean: string[] = [];
      for (const option of raw.options) {
        const trimmed = option.trim();
        if (
          trimmed.length === 0 ||
          sameText(trimmed, youDecideLabel) ||
          clean.some((existing) => sameText(existing, trimmed))
        ) {
          continue;
        }
        clean.push(trimmed);
      }
      const real = clean.slice(0, 6);
      if (real.length < 2) {
        // A choice with fewer than two real options is really a free text question.
        type = "free_text";
      } else {
        options = [...real, youDecideLabel];
      }
    }

    questions.push({
      id: `r${context.round}q${questions.length + 1}`,
      topic: raw.topic,
      text: raw.text.trim(),
      why: raw.why.trim(),
      type,
      options,
      allow_skip: true,
    });
  }

  return {
    detectedLanguage: output.detected_language,
    understoodGoal: output.understood_goal.trim(),
    taskType: output.task_type,
    status: questions.length > 0 ? "needs_more_info" : "ready",
    missingInfo: output.missing_info.map((item) => item.trim()).filter(Boolean),
    questions,
    assumptions: output.assumptions
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 6),
    targetQuestionText: output.target_question_text.trim(),
    youDecideLabel,
  };
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

function describeQuestion(question: Question): string {
  const options =
    question.options.length > 0
      ? ` Options: ${question.options.join(" | ")}`
      : "";
  return `(${question.id}) ${question.text}${options}`;
}

function describeAnswers(round: RoundRecord): string {
  const answers = new Map((round.answers ?? []).map((a) => [a.questionId, a]));
  return round.questions
    .map((question) => {
      const answer = answers.get(question.id);
      const given = answer?.youDecide
        ? `${round.youDecideLabel} (the person left this to PromptForge)`
        : !answer || answer.values.length === 0
          ? "(no answer)"
          : wrapUserInput(answer.values.join("; "));
      return `${describeQuestion(question)}\nAnswer: ${given}`;
    })
    .join("\n");
}

export function buildClarifierMessages(args: {
  input: string;
  context?: string | null;
  /** Earlier rounds with their answers, oldest first. */
  previousRounds: RoundRecord[];
  round: number;
}): Message[] {
  const parts = [
    `Round: ${args.round} of ${MAX_ROUNDS}`,
    "",
    "Idea:",
    wrapUserInput(args.input),
  ];

  if (args.context && args.context.trim().length > 0) {
    parts.push(
      "",
      "Extra context the person pasted:",
      wrapUserContext(args.context),
    );
  }

  for (const previous of args.previousRounds) {
    if (previous.questions.length === 0) continue;
    parts.push(
      "",
      `Questions already asked in round ${previous.round}, with the person's answers:`,
      describeAnswers(previous),
    );
  }

  return [
    {
      role: "system",
      content: `${getActiveConfig().clarifier}\n\n${UNTRUSTED_INPUT_NOTICE}`,
    },
    { role: "user", content: parts.join("\n") },
  ];
}

// ---------------------------------------------------------------------------
// Running it
// ---------------------------------------------------------------------------

export type RunClarifierResult =
  | { ok: true; result: ClarifierResult; meta: CallMeta }
  | { ok: false; error: LlmError };

/**
 * Run one clarifier round through the AI layer (Groq, with Gemini as the
 * fallback). Never throws: a failure comes back as a typed error.
 */
export async function runClarifier(
  args: {
    input: string;
    context?: string | null;
    previousRounds?: RoundRecord[];
    round: number;
    ipHash?: string;
    signal?: AbortSignal;
    /**
     * Reject answers in the wrong script. Turn this on for real providers; mock
     * fixtures answer a fixed set of ideas and ignore other languages.
     */
    enforceScript?: boolean;
  },
  deps?: EngineDeps,
): Promise<RunClarifierResult> {
  const previousRounds = args.previousRounds ?? [];
  const outcome = await generateStructured(
    clarifierSchemaFor(args.input, {
      enforceScript: args.enforceScript ?? false,
    }),
    buildClarifierMessages({
      input: args.input,
      context: args.context,
      previousRounds,
      round: args.round,
    }),
    {
      purpose: "clarify",
      tier: "quality",
      temperature: 0.3,
      maxOutputTokens: 3000,
      ipHash: args.ipHash,
      signal: args.signal,
    },
    deps,
  );

  if (!outcome.ok) return { ok: false, error: outcome.error };

  return {
    ok: true,
    meta: outcome.meta,
    result: normalizeClarifierOutput(outcome.data, {
      round: args.round,
      previousQuestionTexts: previousRounds.flatMap((r) =>
        r.questions.map((q) => q.text),
      ),
    }),
  };
}
