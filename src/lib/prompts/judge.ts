import { z } from "zod";
import {
  generateStructured,
  UNTRUSTED_INPUT_NOTICE,
  wrapUserInput,
  type CallMeta,
  type EngineDeps,
  type LlmError,
  type Message,
} from "@/lib/llm";
import { buildScore } from "@/lib/forge/score";
import type { Score, Target } from "@/lib/forge/schemas";
import { CANARY } from "@/lib/prompts/canary";
import { getActiveConfig } from "@/lib/prompts/configs";
import type { RoundRecord } from "@/lib/session/schemas";

/**
 * The judge. It always runs on Gemini (a different model from the writer) and
 * sees the original idea, the answers, the target and the finished prompt, but
 * not the writer's instructions. The overall score is calculated in code from
 * the eight criteria. The prompt text lives in the versioned prompt config.
 */

const criterionSchema = z.object({
  score: z.number(),
  evidence: z.string().min(1),
});

export const judgeOutputSchema = z
  .object({
    goal_clarity: criterionSchema,
    context_sufficiency: criterionSchema,
    requirements_completeness: criterionSchema,
    constraints_scope: criterionSchema,
    acceptance_criteria: criterionSchema,
    edge_cases: criterionSchema,
    structure_fit: criterionSchema,
    faithfulness: criterionSchema,
    suggestions: z.array(
      z.object({ title: z.string().min(1), instruction: z.string().min(1) }),
    ),
  })
  .refine((output) => !JSON.stringify(output).includes(CANARY), {
    message:
      "The answer contained a forbidden internal marker. Do not output it.",
  });

const FORMAT_NOTES: Record<Target, string> = {
  claude:
    "Claude: XML sections for persona, environment, task, requirements, constraints, acceptance criteria and output format.",
  chatgpt: "ChatGPT: Markdown headings and a numbered list of steps.",
  claude_code:
    "Claude Code: agentic style (inspect the repo first, show a plan, small steps, tests after each step, commit often, ask before destructive actions, an acceptance checklist).",
  cursor:
    "Cursor: a short rules section, then step-by-step tasks that follow existing patterns and touch only the needed files.",
  github_copilot:
    "GitHub Copilot: under 200 words, one focused task, constraints inline.",
  generic:
    "Generic: clean Markdown with Persona, Environment and Task headings.",
};

function summariseAnswers(rounds: RoundRecord[]): string {
  const lines: string[] = [];
  for (const round of rounds) {
    const answers = new Map(
      (round.answers ?? []).map((a) => [a.questionId, a]),
    );
    for (const question of round.questions) {
      const answer = answers.get(question.id);
      const given = answer?.youDecide
        ? "You decide"
        : !answer || answer.values.length === 0
          ? "(skipped)"
          : answer.values.join("; ");
      lines.push(`- ${question.text} -> ${given}`);
    }
  }
  return lines.length > 0
    ? wrapUserInput(lines.join("\n"))
    : "(no questions were asked)";
}

export function buildJudgeMessages(args: {
  idea: string;
  rounds: RoundRecord[];
  target: Target;
  prompt: string;
}): Message[] {
  return [
    {
      role: "system",
      content: `${getActiveConfig().judge}\n\n${UNTRUSTED_INPUT_NOTICE}`,
    },
    {
      role: "user",
      content: [
        `Target tool: ${args.target}`,
        `Format notes: ${FORMAT_NOTES[args.target]}`,
        "",
        "Original idea:",
        wrapUserInput(args.idea),
        "",
        "Questions and the person's answers:",
        summariseAnswers(args.rounds),
        "",
        "Finished prompt to judge:",
        `<prompt_to_judge>\n${args.prompt}\n</prompt_to_judge>`,
      ].join("\n"),
    },
  ];
}

export type JudgeResult =
  { ok: true; score: Score; meta: CallMeta } | { ok: false; error: LlmError };

/** Score a finished prompt. Gemini first, Groq only if Gemini is down. Never throws. */
export async function judgePrompt(
  args: Parameters<typeof buildJudgeMessages>[0] & {
    ipHash?: string;
    signal?: AbortSignal;
  },
  deps?: EngineDeps,
): Promise<JudgeResult> {
  const outcome = await generateStructured(
    judgeOutputSchema,
    buildJudgeMessages(args),
    {
      purpose: "judge",
      judge: true,
      temperature: 0.1,
      maxOutputTokens: 3000,
      ipHash: args.ipHash,
      signal: args.signal,
    },
    deps,
  );
  if (!outcome.ok) return { ok: false, error: outcome.error };

  const { suggestions, ...criteria } = outcome.data;
  return {
    ok: true,
    score: buildScore(criteria, suggestions),
    meta: outcome.meta,
  };
}
