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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("shared_prompts_slug_idx").on(table.slug)],
);

export type LlmCallRow = typeof llmCalls.$inferSelect;
export type NewLlmCallRow = typeof llmCalls.$inferInsert;
export type SharedPromptRow = typeof sharedPrompts.$inferSelect;
