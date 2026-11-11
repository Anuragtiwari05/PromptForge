import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, count, eq, gt } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { sharedPrompts, type SharedPromptRow } from "@/db/schema";
import { petSchema, TARGETS } from "@/lib/forge/schemas";
import { HOUR_MS, slugSchema } from "@/lib/share/schemas";

/**
 * Share links. A link is a row in shared_prompts with a random, unguessable
 * slug. Creating one returns a delete token once; only its sha256 is stored.
 */

export {
  createShareRequestSchema,
  createShareResponseSchema,
  DELETE_TOKEN_HEADER,
  HOUR_MS,
  SHARES_PER_HOUR,
  slugSchema,
  type CreateShareResponse,
} from "@/lib/share/schemas";

export const generateSlug = () => randomBytes(16).toString("base64url");
export const generateDeleteToken = () =>
  `pfd_${randomBytes(32).toString("base64url")}`;
export const hashDeleteToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

function tokenMatches(token: string | null, storedHash: string): boolean {
  if (!token || storedHash.length === 0) return false;
  const presented = Buffer.from(hashDeleteToken(token), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return (
    presented.length === stored.length && timingSafeEqual(presented, stored)
  );
}

/** What the public page shows. Never includes hashes. */
export const sharedPromptSchema = z.object({
  slug: slugSchema,
  title: z.string(),
  target: z.enum(TARGETS),
  content: z.string(),
  pet: petSchema,
  createdAt: z.string(),
});
export type SharedPrompt = z.infer<typeof sharedPromptSchema>;

export function toSharedPrompt(row: SharedPromptRow): SharedPrompt | null {
  const parsed = sharedPromptSchema.safeParse({
    slug: row.slug,
    title: row.title,
    target: row.target,
    content: row.content,
    pet: row.pet,
    createdAt: row.createdAt.toISOString(),
  });
  return parsed.success ? parsed.data : null;
}

/** A shared prompt by slug, or null if it never existed or was deleted. */
export async function getSharedPrompt(
  db: Database,
  slug: string,
): Promise<SharedPrompt | null> {
  if (!slugSchema.safeParse(slug).success) return null;
  const [row] = await db
    .select()
    .from(sharedPrompts)
    .where(eq(sharedPrompts.slug, slug));
  return row ? toSharedPrompt(row) : null;
}

/** Shares this IP made in the last hour, oldest first. */
export async function recentShareTimes(
  db: Database,
  ipHash: string,
  now = new Date(),
): Promise<Date[]> {
  const rows = await db
    .select({ createdAt: sharedPrompts.createdAt })
    .from(sharedPrompts)
    .where(
      and(
        eq(sharedPrompts.ipHash, ipHash),
        gt(sharedPrompts.createdAt, new Date(now.getTime() - HOUR_MS)),
      ),
    )
    .orderBy(sharedPrompts.createdAt);
  return rows.map((row) => row.createdAt);
}

export type DeleteOutcome = "deleted" | "not_found" | "forbidden";

/** Delete a link if the token is right. The link is gone at once. */
export async function deleteShare(
  db: Database,
  slug: string,
  token: string | null,
): Promise<DeleteOutcome> {
  if (!slugSchema.safeParse(slug).success) return "not_found";
  const [row] = await db
    .select()
    .from(sharedPrompts)
    .where(eq(sharedPrompts.slug, slug));
  if (!row) return "not_found";
  if (!tokenMatches(token, row.deleteTokenHash)) return "forbidden";
  await db.delete(sharedPrompts).where(eq(sharedPrompts.slug, slug));
  return "deleted";
}

export async function countShares(db: Database): Promise<number> {
  const [row] = await db.select({ n: count() }).from(sharedPrompts);
  return row.n;
}
