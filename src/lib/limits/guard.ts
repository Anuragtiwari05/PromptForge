import type { Database } from "@/db/client";
import type { ServerEnv } from "@/env";
import { getClientIp, hashIp } from "@/lib/limits/ip";
import { checkLimits } from "@/lib/limits/limits";

export type GuardResult =
  { ok: true; ipHash: string } | { ok: false; response: Response };

/**
 * Hash the caller's IP and enforce the limits. Route handlers that call an AI
 * provider start with this and pass `ipHash` to the AI layer so the call is
 * recorded. Over the limit it returns HTTP 429 with a Retry-After header and a
 * plain message.
 */
export async function guardRequest(
  request: Request,
  deps: { db: Database; env: ServerEnv },
  options: { startsForgeSession: boolean },
): Promise<GuardResult> {
  const { db, env } = deps;
  const salt = env.IP_HASH_SALT;
  if (!salt) {
    throw new Error(
      "IP_HASH_SALT is not set. Generate one (see .env.example) and add it to .env.local.",
    );
  }

  const ipHash = hashIp(getClientIp(request.headers), salt);
  const decision = await checkLimits(
    db,
    ipHash,
    {
      dailyPrompts: env.DAILY_PROMPTS_PER_IP,
      callsPerMinute: env.LLM_CALLS_PER_MINUTE,
    },
    options,
  );

  if (decision.allowed) return { ok: true, ipHash };

  return {
    ok: false,
    response: Response.json(
      {
        error: "rate_limited",
        reason: decision.reason,
        message: decision.message,
        retryAfterSeconds: decision.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(decision.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    ),
  };
}
