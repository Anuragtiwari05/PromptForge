import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * One row per AI call. This table is also what the limits count, so it works
 * on serverless with no extra store. It never stores prompt or answer content,
 * and never a raw IP: ip_hash is sha256(IP + IP_HASH_SALT).
 */
export const llmCalls = pgTable(
  "llm_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ipHash: text("ip_hash").notNull(),
    /** clarify, generate, judge, refine, connection_check. See LLM_PURPOSES. */
    purpose: text("purpose").notNull(),
    /** groq or gemini: the provider that answered, or the last one tried on failure. */
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    latencyMs: integer("latency_ms").notNull(),
    /** ok or error. */
    status: text("status").notNull(),
    errorCode: text("error_code"),
    usedFallback: boolean("used_fallback").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("llm_calls_ip_hash_created_at_idx").on(table.ipHash, table.createdAt),
  ],
);

/** A prompt shared by link. The slug is random and unguessable. */
export const sharedPrompts = pgTable(
  "shared_prompts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    /** The AI tool the prompt was formatted for. */
    target: text("target").notNull(),
    content: text("content").notNull(),
    /** The Persona, Environment and Task cards. */
    pet: jsonb("pet").notNull(),
    /** sha256 of the delete token. The token is shown once and kept by the sharer. */
    deleteTokenHash: text("delete_token_hash").notNull().default(""),
    /** Hash of the sharer's IP, used only to limit how many links one IP makes. */
    ipHash: text("ip_hash").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("shared_prompts_slug_idx").on(table.slug),
    index("shared_prompts_ip_hash_created_at_idx").on(
      table.ipHash,
      table.createdAt,
    ),
  ],
);

/**
 * One run of the describe, clarify and choose-a-tool flow. There are no
 * accounts: the browser holds a secret token and the table keeps only its hash.
 * The shapes inside the jsonb columns are defined in src/lib/session/schemas.ts.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** sha256 of the session token. The token itself is never stored. */
    tokenHash: text("token_hash").notNull(),
    ipHash: text("ip_hash").notNull(),
    /** collecting, clarifying, choosing_target, ready, generating, generated. */
    status: text("status").notNull().default("collecting"),
    originalInput: text("original_input").notNull(),
    contextText: text("context_text"),
    /** { code, name, script } */
    detectedLanguage: jsonb("detected_language"),
    understoodGoal: text("understood_goal"),
    taskType: text("task_type"),
    /** The AI tool the visitor chose. */
    target: text("target"),
    /** How many clarifier rounds have run (0, 1 or 2). */
    clarifyRound: integer("clarify_round").notNull().default(0),
    /** One record per clarifier round: its questions and the visitor's answers. */
    messages: jsonb("messages").notNull().default([]),
    /** What PromptForge will assume for anything left unknown. */
    assumptions: jsonb("assumptions").notNull().default([]),
    /** The Persona, Environment, Task breakdown, once generated. */
    pet: jsonb("pet"),
    /** Every generated prompt with its checks and score, oldest first. */
    versions: jsonb("versions").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("sessions_ip_hash_created_at_idx").on(table.ipHash, table.createdAt),
  ],
);

export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
/** One run of the Eval Lab: the same test cases through one prompt config. */
export const evalRuns = pgTable("eval_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  configVersion: text("config_version").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /** Averages and counts for the run. See src/lib/eval/types.ts. */
  summary: jsonb("summary"),
});

/** The result of one test case in a run. */
export const evalResults = pgTable(
  "eval_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    caseId: text("case_id").notNull(),
    /** The metrics for the case. See src/lib/eval/types.ts. */
    metrics: jsonb("metrics").notNull(),
    finalPrompt: text("final_prompt").notNull().default(""),
  },
  (table) => [index("eval_results_run_id_idx").on(table.runId)],
);

export type LlmCallRow = typeof llmCalls.$inferSelect;
export type NewLlmCallRow = typeof llmCalls.$inferInsert;
export type EvalRunRow = typeof evalRuns.$inferSelect;
export type EvalResultRow = typeof evalResults.$inferSelect;
export type SharedPromptRow = typeof sharedPrompts.$inferSelect;
