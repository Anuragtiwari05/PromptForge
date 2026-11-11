import { createHash, timingSafeEqual } from "node:crypto";
import { lt } from "drizzle-orm";
import { getDb, type Database } from "@/db/client";
import { llmCalls, sessions } from "@/db/schema";
import { getServerEnv } from "@/env";
import { apiError } from "@/lib/api/http";

/** Sessions are kept for 7 days, AI call records for 30. */
export const SESSION_RETENTION_DAYS = 7;
export const LLM_CALL_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Delete old rows. Pure enough to test with an in-memory database. */
export async function cleanupOldRows(
  db: Database,
  now = new Date(),
): Promise<{ sessions: number; llmCalls: number }> {
  const sessionCutoff = new Date(
    now.getTime() - SESSION_RETENTION_DAYS * DAY_MS,
  );
  const callCutoff = new Date(now.getTime() - LLM_CALL_RETENTION_DAYS * DAY_MS);
  const oldSessions = await db
    .delete(sessions)
    .where(lt(sessions.updatedAt, sessionCutoff))
    .returning({ id: sessions.id });
  const oldCalls = await db
    .delete(llmCalls)
    .where(lt(llmCalls.createdAt, callCutoff))
    .returning({ id: llmCalls.id });
  return { sessions: oldSessions.length, llmCalls: oldCalls.length };
}

/** Compare two secrets without leaking where they differ. */
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * GET /api/cron/cleanup. Vercel Cron calls it daily with
 * `Authorization: Bearer <CRON_SECRET>`. Without the secret set, or with the
 * wrong one, nothing is deleted.
 */
export async function runCleanup(request: Request): Promise<Response> {
  const secret = getServerEnv().CRON_SECRET;
  if (!secret) {
    return apiError(
      503,
      "server_error",
      "The cleanup job is not configured. Set CRON_SECRET.",
    );
  }
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!given || !sameSecret(given, secret)) {
    return apiError(401, "unauthorized", "Missing or wrong cron secret.");
  }

  try {
    const deleted = await cleanupOldRows(await getDb());
    return Response.json(
      { ok: true, deleted },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "cron_error",
        name: error instanceof Error ? error.name : "unknown",
      }),
    );
    return apiError(500, "server_error", "The cleanup job failed.");
  }
}
