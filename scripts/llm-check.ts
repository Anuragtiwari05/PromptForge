/**
 * pnpm llm:check
 *
 * Proves the AI layer and the database work with your real keys:
 *   1. one tiny real call to Groq
 *   2. one tiny real call to Gemini
 *   3. Groq forced to fail, and the fallback to Gemini takes over
 *   4. insert and delete a test row in llm_calls
 *
 * Prints PASS or FAIL for each check and never prints a key value.
 * Real calls are made even if LLM_MOCK=1 in .env.local.
 */
import { loadEnvConfig } from "@next/env";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { llmCalls, sharedPrompts } from "@/db/schema";
import { EnvError, parseServerEnv, type ServerEnv } from "@/env";
import { generateStructured } from "@/lib/llm/engine";
import { LlmError } from "@/lib/llm/errors";
import { createGeminiAdapter, createGroqAdapter } from "@/lib/llm/providers";
import type { ProviderAdapter } from "@/lib/llm/types";

loadEnvConfig(process.cwd());

const CHECK_IP_HASH = "llm-check";
const pingSchema = z.object({ reply: z.string().min(1) });
const pingMessages = [
  { role: "system", content: "You reply with a JSON object and nothing else." },
  { role: "user", content: 'Reply with {"reply":"pong"}.' },
] as const;

let failed = 0;
let secrets: string[] = [];

/** Remove anything secret-looking from text before it is printed. */
function redact(text: string): string {
  let out = text.replace(/postgres(ql)?:\/\/\S+/gi, "postgres://***");
  for (const secret of secrets) out = out.split(secret).join("***");
  return out.slice(0, 300);
}

function pass(name: string, detail: string): void {
  console.log(`PASS  ${name.padEnd(34)} ${detail}`);
}

function fail(name: string, reason: unknown): void {
  failed += 1;
  const text =
    reason instanceof Error
      ? `${reason.name}: ${describeCause(reason)}`
      : String(reason);
  console.log(`FAIL  ${name.padEnd(34)} ${redact(text)}`);
}

/** The error message plus the underlying cause, so a failure is diagnosable. */
function describeCause(error: Error): string {
  const parts: string[] = [error.message];
  let cause: unknown = error.cause;
  for (let depth = 0; depth < 3 && cause; depth += 1) {
    if (cause instanceof Error) {
      parts.push(`${cause.name}: ${cause.message}`);
      cause = cause.cause;
    } else {
      parts.push(String(cause));
      break;
    }
  }
  return parts.join(" <- ");
}

async function checkProvider(
  name: string,
  adapter: ProviderAdapter,
): Promise<void> {
  const result = await generateStructured(
    pingSchema,
    [...pingMessages],
    { purpose: "connection_check", maxOutputTokens: 512 },
    { chain: [adapter], retry: { retries: 1, baseDelayMs: 500 } },
  );
  if (!result.ok) {
    fail(name, `${result.error.code}: ${describeCause(result.error)}`);
    return;
  }
  pass(name, `${result.meta.model}  ${result.meta.latencyMs} ms`);
}

/** Wrap an adapter so every call fails the way a Groq outage would. */
function forcedFailure(adapter: ProviderAdapter): ProviderAdapter {
  const outage = () =>
    new LlmError("server_error", "Forced failure for llm:check.", {
      status: 503,
      provider: adapter.name,
    });
  return {
    name: adapter.name,
    model: adapter.model,
    generateObject: () => Promise.reject(outage()),
    streamText: () => {
      throw outage();
    },
  };
}

async function checkFallback(
  groq: ProviderAdapter,
  gemini: ProviderAdapter,
): Promise<void> {
  const name = "Fallback to Gemini when Groq fails";
  const result = await generateStructured(
    pingSchema,
    [...pingMessages],
    { purpose: "connection_check", maxOutputTokens: 512 },
    {
      chain: [forcedFailure(groq), gemini],
      retry: { retries: 2, baseDelayMs: 20 },
      log: () => undefined,
    },
  );
  if (!result.ok) {
    fail(name, `${result.error.code}: ${result.error.message}`);
  } else if (result.meta.provider !== "gemini" || !result.meta.usedFallback) {
    fail(
      name,
      `answered by ${result.meta.provider}, usedFallback=${result.meta.usedFallback}`,
    );
  } else {
    pass(
      name,
      `${result.meta.model}  ${result.meta.latencyMs} ms  (used_fallback)`,
    );
  }
}

async function checkDatabase(env: ServerEnv): Promise<void> {
  const name = "Database: insert and delete a row";
  if (!env.DATABASE_URL) {
    fail(name, "DATABASE_URL is not set in .env.local");
    return;
  }
  const { getDb } = await import("@/db/client");
  const db = await getDb();

  // Both tables must exist, which proves the migration was applied.
  await db.select({ id: sharedPrompts.id }).from(sharedPrompts).limit(1);

  const [row] = await db
    .insert(llmCalls)
    .values({
      ipHash: CHECK_IP_HASH,
      purpose: "connection_check",
      provider: "groq",
      model: "llm-check",
      latencyMs: 0,
      status: "ok",
    })
    .returning({ id: llmCalls.id });
  const found = await db
    .select({ id: llmCalls.id })
    .from(llmCalls)
    .where(eq(llmCalls.id, row.id));
  await db.delete(llmCalls).where(eq(llmCalls.id, row.id));
  const remaining = await db
    .select({ id: llmCalls.id })
    .from(llmCalls)
    .where(eq(llmCalls.id, row.id));

  if (found.length !== 1 || remaining.length !== 0) {
    fail(name, "the test row was not inserted and removed cleanly");
    return;
  }
  pass(name, "llm_calls and shared_prompts exist");
}

async function step(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    fail(name, error);
  }
}

async function main(): Promise<void> {
  // Always run against the real providers, whatever LLM_MOCK is set to.
  const source = { ...process.env, LLM_MOCK: "0" };
  let env: ServerEnv;
  try {
    env = parseServerEnv(source);
  } catch (error) {
    if (error instanceof EnvError) {
      console.log(error.message);
      process.exit(1);
    }
    throw error;
  }
  secrets = [
    env.GROQ_API_KEY,
    env.GEMINI_API_KEY,
    env.DATABASE_URL,
    env.TURNSTILE_SECRET_KEY,
    env.IP_HASH_SALT,
  ].filter((value): value is string => Boolean(value));

  console.log("PromptForge connection check (real calls, no keys printed)\n");

  const groq = createGroqAdapter(env.GROQ_API_KEY, env.GROQ_MODEL_FAST);
  const gemini = createGeminiAdapter(env.GEMINI_API_KEY, env.GEMINI_MODEL);

  await step("Groq responds", () => checkProvider("Groq responds", groq));
  await step("Gemini responds", () => checkProvider("Gemini responds", gemini));
  await step("Fallback to Gemini when Groq fails", () =>
    checkFallback(groq, gemini),
  );
  await step("Database: insert and delete a row", () => checkDatabase(env));

  console.log(
    failed === 0 ? "\nAll 4 checks passed." : `\n${failed} of 4 checks failed.`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

void main();
