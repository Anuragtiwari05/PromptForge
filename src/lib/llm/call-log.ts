import type { Database } from "@/db/client";
import { llmCalls } from "@/db/schema";
import type { CallLogger, LlmCallRecord } from "@/lib/llm/types";

/** Write one llm_calls row. Never includes prompt or answer content. */
export async function insertLlmCall(
  db: Database,
  record: LlmCallRecord & { ipHash: string },
): Promise<void> {
  await db.insert(llmCalls).values({
    ipHash: record.ipHash,
    purpose: record.purpose,
    provider: record.provider,
    model: record.model,
    tokensIn: record.tokensIn,
    tokensOut: record.tokensOut,
    latencyMs: record.latencyMs,
    status: record.status,
    errorCode: record.errorCode ?? null,
    usedFallback: record.usedFallback,
  });
}

/**
 * The default logger. Prints one JSON line per call (which provider answered
 * and whether it was the fallback) and, when the caller supplied an ip hash
 * and a database is configured, records the call in llm_calls. A logging
 * failure never fails the AI call.
 */
export const defaultCallLogger: CallLogger = async (record) => {
  const { ipHash, ...loggable } = record;
  console.info(JSON.stringify({ event: "llm_call", ...loggable }));

  if (!ipHash) return;
  try {
    const { getServerEnv } = await import("@/env");
    if (!getServerEnv().DATABASE_URL) return;
    const { getDb } = await import("@/db/client");
    await insertLlmCall(getDb(), { ...record, ipHash });
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "llm_call_log_failed",
        reason: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
};
