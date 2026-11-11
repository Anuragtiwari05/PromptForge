import type { Database } from "@/db/client";
import { isRealDeployment, type ServerEnv } from "@/env";
import { apiError } from "@/lib/api/http";
import { getClientIp, hashIp } from "@/lib/limits/ip";
import { checkLimits } from "@/lib/limits/limits";

export type GuardResult =
  { ok: true; ipHash: string; ip: string } | { ok: false; response: Response };

/**
 * Used only outside real deployments, where IP_HASH_SALT may be unset. Real
 * deployments always have a real salt (src/env.ts refuses to start without).
 */
const DEV_SALT = "promptforge-development-salt";

/** The caller's hashed IP. Throws if a real deployment has no salt. */
export function resolveIp(
  request: Request,
  env: ServerEnv,
): { ip: string; ipHash: string } {
  const salt =
    env.IP_HASH_SALT ?? (isRealDeployment(env) ? undefined : DEV_SALT);
  if (!salt) {
    throw new Error(
      "IP_HASH_SALT is not set. Generate one (see .env.example) and add it to .env.local.",
    );
  }
  const ip = getClientIp(request.headers);
  return { ip, ipHash: hashIp(ip, salt) };
}

/**
 * Hash the caller's IP and enforce the limits. Route handlers that call an AI
 * provider start with this and pass `ipHash` to the AI layer so the call is
 * recorded. Over the limit it returns HTTP 429 with a Retry-After header and a
 * plain message.
 */
export async function guardRequest(
  request: Request,
  deps: { db: Database; env: ServerEnv },
  options: { startsSession: boolean },
): Promise<GuardResult> {
  const { db, env } = deps;
  const salt =
    env.IP_HASH_SALT ?? (isRealDeployment(env) ? undefined : DEV_SALT);
  if (!salt) {
    throw new Error(
      "IP_HASH_SALT is not set. Generate one (see .env.example) and add it to .env.local.",
    );
  }

  const ip = getClientIp(request.headers);
  const ipHash = hashIp(ip, salt);
  const decision = await checkLimits(
    db,
    ipHash,
    {
      dailyPrompts: env.DAILY_PROMPTS_PER_IP,
      callsPerMinute: env.LLM_CALLS_PER_MINUTE,
    },
    options,
  );

  if (decision.allowed) return { ok: true, ipHash, ip };

  return {
    ok: false,
    response: apiError(429, "rate_limited", decision.message, {
      retryAfterSeconds: decision.retryAfterSeconds,
      reason: decision.reason,
      headers: { "Retry-After": String(decision.retryAfterSeconds) },
    }),
  };
}
