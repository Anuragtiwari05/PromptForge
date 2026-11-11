import { z } from "zod";
import {
  petSchema,
  TARGETS,
  versionSchema,
  type Target,
} from "@/lib/forge/schemas";

export { TARGETS, type Target } from "@/lib/forge/schemas";

/**
 * Shapes shared by the clarifier, the database (jsonb columns), the API and
 * the browser. The browser validates every response against these too.
 */

export const SESSION_STATUSES = [
  "collecting",
  "clarifying",
  "choosing_target",
  "ready",
  // Reserved for Phase 3 (generation).
  "generating",
  "generated",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const MAX_ROUNDS = 2;
export const MAX_QUESTIONS_PER_ROUND = 5;
export const MIN_INPUT_CHARS = 5;
export const MAX_INPUT_CHARS = 4000;
export const MAX_CONTEXT_CHARS = 8000;
export const MAX_ANSWER_CHARS = 1000;

export const TASK_TYPES = [
  "new_app",
  "feature",
  "bug_fix",
  "refactor",
  "script",
  "tests",
  "data",
  "devops",
  "non_coding",
  "other",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const QUESTION_TOPICS = [
  "goal",
  "audience",
  "stack",
  "platform",
  "features",
  "existing_code",
  "constraints",
  "design",
  "testing",
  "deployment",
  "other",
] as const;

export const languageSchema = z.object({
  /** BCP-47 code, for example "hi", "ta", "en" or "hi-Latn" for Hinglish. */
  code: z.string().min(2).max(20),
  /** The language's name in English. */
  name: z.string().min(2).max(60),
  /** The script, for example "Devanagari", "Latin" or "Tamil". */
  script: z.string().min(2).max(40),
});
export type DetectedLanguage = z.infer<typeof languageSchema>;

export const questionSchema = z.object({
  id: z.string().min(1).max(40),
  topic: z.enum(QUESTION_TOPICS),
  text: z.string().min(1).max(400),
  why: z.string().max(300),
  type: z.enum(["single_choice", "multi_choice", "free_text"]),
  options: z.array(z.string().min(1).max(200)).max(12),
  allow_skip: z.boolean(),
});
export type Question = z.infer<typeof questionSchema>;

/** One answer as stored. For free text, `values` has the text. */
export const storedAnswerSchema = z.object({
  questionId: z.string(),
  values: z.array(z.string().max(MAX_ANSWER_CHARS)).max(12),
  /** True when the visitor picked the "You decide" option. */
  youDecide: z.boolean(),
});
export type StoredAnswer = z.infer<typeof storedAnswerSchema>;

/** One clarifier round: what was asked and what the visitor answered. */
export const roundSchema = z.object({
  round: z.number().int().min(1).max(MAX_ROUNDS),
  questions: z.array(questionSchema),
  missingInfo: z.array(z.string()),
  /** The defaults the model would assume for what is still unknown. */
  assumptions: z.array(z.string()).default([]),
  /** "Which AI tool will you use to build this?" in the visitor's language. */
  targetQuestionText: z.string(),
  /** "You decide" in the visitor's language. */
  youDecideLabel: z.string(),
  answers: z.array(storedAnswerSchema).optional(),
});
export type RoundRecord = z.infer<typeof roundSchema>;

/** What the API returns for a session. Never contains hashes. */
export const sessionViewSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(SESSION_STATUSES),
  originalInput: z.string(),
  contextText: z.string().nullable(),
  detectedLanguage: languageSchema.nullable(),
  understoodGoal: z.string().nullable(),
  taskType: z.enum(TASK_TYPES).nullable(),
  target: z.enum(TARGETS).nullable(),
  clarifyRound: z.number().int().min(0).max(MAX_ROUNDS),
  rounds: z.array(roundSchema),
  assumptions: z.array(z.string()),
  /** The Persona, Environment, Task breakdown, once generated. */
  pet: petSchema.nullable(),
  /** Every generated prompt, oldest first. */
  versions: z.array(versionSchema),
});
export type SessionView = z.infer<typeof sessionViewSchema>;

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export const createSessionRequestSchema = z.object({
  input: z
    .string()
    .trim()
    .min(MIN_INPUT_CHARS, `Write at least ${MIN_INPUT_CHARS} characters.`)
    .max(MAX_INPUT_CHARS, `Keep it under ${MAX_INPUT_CHARS} characters.`),
  context: z
    .string()
    .max(
      MAX_CONTEXT_CHARS,
      `Keep the context under ${MAX_CONTEXT_CHARS} characters.`,
    )
    .optional(),
  turnstileToken: z.string().max(2048).optional(),
});
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

export const answersRequestSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(40),
        /** Selected option(s) for choice questions, the text for free text. */
        value: z.union([
          z.string().max(MAX_ANSWER_CHARS),
          z.array(z.string().max(MAX_ANSWER_CHARS)).max(12),
        ]),
      }),
    )
    .max(MAX_QUESTIONS_PER_ROUND),
});
export type AnswersRequest = z.infer<typeof answersRequestSchema>;

export const targetRequestSchema = z.object({ target: z.enum(TARGETS) });

export const sessionResponseSchema = z.object({
  session: sessionViewSchema,
  /** Only returned when a session is created. */
  token: z.string().optional(),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    retryAfterSeconds: z.number().optional(),
    reason: z.string().optional(),
    retryable: z.boolean().optional(),
  }),
});

// ---------------------------------------------------------------------------
// AI tools shown on the choose-a-tool step
// ---------------------------------------------------------------------------

export const TARGET_INFO: Record<
  Target,
  { name: string; description: string }
> = {
  claude: {
    name: "Claude",
    description: "Chat assistant. Prompts use XML-style sections.",
  },
  chatgpt: {
    name: "ChatGPT",
    description:
      "Chat assistant. Prompts use clear headings and numbered steps.",
  },
  claude_code: {
    name: "Claude Code",
    description: "Coding agent that works inside your project folder.",
  },
  cursor: {
    name: "Cursor",
    description: "AI code editor that follows your existing codebase.",
  },
  github_copilot: {
    name: "GitHub Copilot",
    description: "Short, focused prompts for one task at a time.",
  },
  generic: {
    name: "Generic",
    description: "Works with any AI tool.",
  },
};
