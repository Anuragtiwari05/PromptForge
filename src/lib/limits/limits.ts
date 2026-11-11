import { and, asc, eq, gt } from "drizzle-orm";
import type { Database } from "@/db/client";
import { llmCalls, sessions } from "@/db/schema";

/**
 * Per-IP limits, counted from the database so they work on serverless with no
 * extra store.
 *
 *  - Daily: DAILY_PROMPTS_PER_IP sessions started in a rolling 24 hours,
 *    counted from the sessions table. A session is only stored once its first
 *    AI call succeeded, so a provider outage does not use up anyone's day.
 *  - Burst: LLM_CALLS_PER_MINUTE AI calls in a rolling minute, counted from
 *    llm_calls. Every call counts, successful or not, because a failed call
 *    still costs provider capacity.
 *
 * Checking and recording are separate steps, so a burst of simultaneous
 * requests can slightly overshoot a limit. That is acceptable for abuse
 * protection and keeps the code simple.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

export interface LimitConfig {
  dailyPrompts: number;
  callsPerMinute: number;
}

export type LimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: "daily" | "burst";
      retryAfterSeconds: number;
      message: string;
    };

/**
 * Given the timestamps (oldest first) of calls inside a rolling window, how
 * many seconds until one more call is allowed. Returns 0 when under the limit.
 * A slot frees when the (count - limit + 1)th oldest call leaves the window.
 */
export function secondsUntilAllowed(
  timestamps: Date[],
  limit: number,
  windowMs: number,
  now: Date,
): number {
  if (timestamps.length < limit) return 0;
  const blocking = timestamps[timestamps.length - limit];
  const freesAt = blocking.getTime() + windowMs;
  return Math.max(1, Math.ceil((freesAt - now.getTime()) / 1000));
}

/** A friendly length of time: "20 seconds", "5 minutes", "about 3 hours". */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 90) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(seconds / 3600);
  return `about ${hours} hour${hours === 1 ? "" : "s"}`;
}

export function dailyMessage(limit: number, seconds: number): string {
  return `You've used today's ${limit} prompt${limit === 1 ? "" : "s"}. Come back in ${formatWait(seconds)}.`;
}

export function burstMessage(seconds: number): string {
  return `You're going a little fast. Try again in ${formatWait(seconds)}.`;
}

/**
 * Check both limits for one hashed IP.
 * `startsSession` says whether this call begins a new session, which is the
 * only kind of call the daily limit applies to.
 */
export async function checkLimits(
  db: Database,
  ipHash: string,
  config: LimitConfig,
  options: { startsSession: boolean; now?: Date },
): Promise<LimitDecision> {
  const now = options.now ?? new Date();

  if (options.startsSession) {
    const rows = await db
      .select({ createdAt: sessions.createdAt })
      .from(sessions)
      .where(
        and(
          eq(sessions.ipHash, ipHash),
          gt(sessions.createdAt, new Date(now.getTime() - DAY_MS)),
        ),
      )
      .orderBy(asc(sessions.createdAt));
    const wait = secondsUntilAllowed(
      rows.map((row) => row.createdAt),
      config.dailyPrompts,
      DAY_MS,
      now,
    );
    if (wait > 0) {
      return {
        allowed: false,
        reason: "daily",
        retryAfterSeconds: wait,
        message: dailyMessage(config.dailyPrompts, wait),
      };
    }
  }

  const recent = await db
    .select({ createdAt: llmCalls.createdAt })
    .from(llmCalls)
    .where(
      and(
        eq(llmCalls.ipHash, ipHash),
        gt(llmCalls.createdAt, new Date(now.getTime() - MINUTE_MS)),
      ),
    )
    .orderBy(asc(llmCalls.createdAt));
  const wait = secondsUntilAllowed(
    recent.map((row) => row.createdAt),
    config.callsPerMinute,
    MINUTE_MS,
    now,
  );
  if (wait > 0) {
    return {
      allowed: false,
      reason: "burst",
      retryAfterSeconds: wait,
      message: burstMessage(wait),
    };
  }

  return { allowed: true };
}
