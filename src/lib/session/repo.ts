import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { sessions, type SessionRow } from "@/db/schema";
import {
  languageSchema,
  roundSchema,
  SESSION_STATUSES,
  TARGETS,
  TASK_TYPES,
  type SessionStatus,
  type SessionView,
} from "@/lib/session/schemas";
import { petSchema, versionSchema } from "@/lib/forge/schemas";
import { tokenMatches } from "@/lib/session/token";

const uuidSchema = z.string().uuid();

/** Turn a database row into the public shape. Hashes never leave the server. */
export function toSessionView(row: SessionRow): SessionView {
  return {
    id: row.id,
    status: z.enum(SESSION_STATUSES).catch("collecting").parse(row.status),
    originalInput: row.originalInput,
    contextText: row.contextText,
    detectedLanguage: languageSchema
      .nullable()
      .catch(null)
      .parse(row.detectedLanguage),
    understoodGoal: row.understoodGoal,
    taskType: z.enum(TASK_TYPES).nullable().catch(null).parse(row.taskType),
    target: z.enum(TARGETS).nullable().catch(null).parse(row.target),
    clarifyRound: Math.min(2, Math.max(0, row.clarifyRound)),
    rounds: z.array(roundSchema).catch([]).parse(row.messages),
    assumptions: z.array(z.string()).catch([]).parse(row.assumptions),
    pet: petSchema.nullable().catch(null).parse(row.pet),
    versions: z.array(versionSchema).catch([]).parse(row.versions),
  };
}

export async function createSessionRow(
  db: Database,
  values: typeof sessions.$inferInsert,
): Promise<SessionRow> {
  const [row] = await db.insert(sessions).values(values).returning();
  return row;
}

/**
 * Find a session only if the presented token matches. A bad id, a missing
 * session and a wrong token all return null, so callers answer 404 for all
 * three and reveal nothing about which sessions exist.
 */
export async function authenticateSession(
  db: Database,
  id: string,
  token: string | null,
): Promise<SessionRow | null> {
  if (!uuidSchema.safeParse(id).success) return null;
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
  if (!row) return null;
  return tokenMatches(token, row.tokenHash) ? row : null;
}

/**
 * Update a session only if it is still in the state the caller read. Two
 * requests racing on one session cannot both win: the loser gets null.
 */
export async function updateSessionRow(
  db: Database,
  current: Pick<SessionRow, "id" | "status" | "clarifyRound">,
  patch: Partial<
    Omit<
      typeof sessions.$inferInsert,
      "id" | "tokenHash" | "ipHash" | "createdAt"
    >
  > & { status?: SessionStatus },
): Promise<SessionRow | null> {
  const [row] = await db
    .update(sessions)
    .set({ ...patch, updatedAt: new Date() })
    .where(
      and(
        eq(sessions.id, current.id),
        eq(sessions.status, current.status),
        eq(sessions.clarifyRound, current.clarifyRound),
      ),
    )
    .returning();
  return row ?? null;
}
