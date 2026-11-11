import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Session tokens. A token is 32 random bytes, so it cannot be guessed and a
 * plain sha256 is enough to store it. Only the hash is kept in the database.
 */

export const SESSION_TOKEN_HEADER = "x-session-token";

export function generateSessionToken(): string {
  return `pf_${randomBytes(32).toString("base64url")}`;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Constant-time check of a presented token against a stored hash. */
export function tokenMatches(
  token: string | null | undefined,
  storedHash: string,
): boolean {
  if (!token) return false;
  const presented = Buffer.from(hashToken(token), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return (
    presented.length === stored.length && timingSafeEqual(presented, stored)
  );
}
