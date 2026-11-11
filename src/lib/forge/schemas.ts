import { z } from "zod";

/**
 * Shapes for the PET engine: the PET object, hard checks, the score and the
 * saved versions. Shared by the server, the database and the browser.
 * Note: no `.max()` on arrays that providers fill in. Gemini rejects maxItems.
 */

export const TARGETS = [
  "claude",
  "chatgpt",
  "claude_code",
  "cursor",
  "github_copilot",
  "generic",
] as const;
export type Target = (typeof TARGETS)[number];

// ---------------------------------------------------------------------------
// PET
// ---------------------------------------------------------------------------

export const petSchema = z.object({
  persona: z.object({
    role: z.string().min(1),
    expertise: z.array(z.string()),
    tone: z.string(),
  }),
  environment: z.object({
    project: z.string().min(1),
    stack: z.array(z.string()),
    existing_code: z.string(),
    users: z.string(),
    constraints: z.array(z.string()),
    assumptions: z.array(z.string()),
  }),
  task: z.object({
    goal: z.string().min(1),
    requirements: z.array(z.string()),
    steps: z.array(z.string()),
    acceptance_criteria: z.array(z.string()),
    out_of_scope: z.array(z.string()),
    output_format: z.string(),
  }),
});
export type Pet = z.infer<typeof petSchema>;

// ---------------------------------------------------------------------------
// Hard checks and the score
// ---------------------------------------------------------------------------

export const checkSchema = z.object({
  id: z.enum(["words", "placeholders", "structure", "canary"]),
  label: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});
export type HardCheck = z.infer<typeof checkSchema>;

export const CRITERIA = [
  { key: "goal_clarity", label: "Goal clarity", weight: 15 },
  { key: "context_sufficiency", label: "Context sufficiency", weight: 15 },
  {
    key: "requirements_completeness",
    label: "Requirements completeness",
    weight: 20,
  },
  { key: "constraints_scope", label: "Constraints and scope", weight: 10 },
  {
    key: "acceptance_criteria",
    label: "Testable acceptance criteria",
    weight: 15,
  },
  { key: "edge_cases", label: "Edge cases and errors", weight: 10 },
  { key: "structure_fit", label: "Structure fit for the tool", weight: 5 },
  { key: "faithfulness", label: "Faithfulness (nothing invented)", weight: 10 },
] as const;
export type CriterionKey = (typeof CRITERIA)[number]["key"];

export const suggestionSchema = z.object({
  title: z.string().min(1),
  instruction: z.string().min(1),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

/** The score as stored and shown. `overall` is calculated in code. */
export const scoreSchema = z.object({
  overall: z.number().min(0).max(100),
  criteria: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      weight: z.number(),
      score: z.number().min(0).max(10),
      evidence: z.string(),
    }),
  ),
  suggestions: z.array(suggestionSchema),
});
export type Score = z.infer<typeof scoreSchema>;

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

export const VERSION_SOURCES = [
  "generated",
  "refined",
  "edited",
  "reforged",
] as const;
export const MAX_VERSIONS = 20;

export const versionSchema = z.object({
  number: z.number().int().min(1),
  target: z.enum(TARGETS),
  content: z.string(),
  source: z.enum(VERSION_SOURCES),
  /** What the visitor asked for, when source is "refined". */
  instruction: z.string().optional(),
  createdAt: z.string(),
  checks: z.array(checkSchema),
  score: scoreSchema.nullable(),
});
export type Version = z.infer<typeof versionSchema>;

// ---------------------------------------------------------------------------
// Requests and stream events
// ---------------------------------------------------------------------------

export const refineRequestSchema = z
  .object({
    /** The version to start from. Defaults to the latest. */
    baseVersion: z.number().int().min(1).optional(),
    instruction: z.string().trim().min(1).max(500).optional(),
    /** An edited PET: rebuild the prompt from it, with no new questions. */
    pet: petSchema.optional(),
  })
  .refine((body) => Boolean(body.instruction) !== Boolean(body.pet), {
    message: "Send either an instruction or an edited PET, not both.",
  });
export type RefineRequest = z.infer<typeof refineRequestSchema>;

export const reforgeRequestSchema = z.object({
  target: z.enum(TARGETS),
  baseVersion: z.number().int().min(1).optional(),
});

export const scoreRequestSchema = z.object({
  version: z.number().int().min(1),
});

export const streamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("stage"),
    stage: z.enum(["pet", "prompt", "score"]),
  }),
  z.object({ type: z.literal("pet"), pet: petSchema }),
  z.object({ type: z.literal("text"), delta: z.string() }),
  z.object({ type: z.literal("version"), version: versionSchema }),
  z.object({
    type: z.literal("score"),
    version: z.number(),
    score: scoreSchema,
  }),
  z.object({
    type: z.literal("score_error"),
    version: z.number(),
    message: z.string(),
  }),
  z.object({
    type: z.literal("error"),
    message: z.string(),
    retryable: z.boolean(),
  }),
  z.object({ type: z.literal("done") }),
]);
export type StreamEvent = z.infer<typeof streamEventSchema>;
