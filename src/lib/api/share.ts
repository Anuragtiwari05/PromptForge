import { getDb } from "@/db/client";
import { sharedPrompts } from "@/db/schema";
import { getServerEnv } from "@/env";
import {
  apiError,
  forbiddenOrigin,
  isSameOrigin,
  readJson,
} from "@/lib/api/http";
import { sessionTitle } from "@/lib/forge/title";
import { resolveIp } from "@/lib/limits/guard";
import { formatWait, secondsUntilAllowed } from "@/lib/limits/limits";
import { authenticateSession, toSessionView } from "@/lib/session/repo";
import { SESSION_TOKEN_HEADER } from "@/lib/session/token";
import {
  createShareRequestSchema,
  DELETE_TOKEN_HEADER,
  deleteShare as deleteShareRow,
  generateDeleteToken,
  generateSlug,
  hashDeleteToken,
  HOUR_MS,
  recentShareTimes,
  SHARES_PER_HOUR,
  type CreateShareResponse,
} from "@/lib/share/share";

async function guarded(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "api_error",
        name: error instanceof Error ? error.name : "unknown",
      }),
    );
    return apiError(
      500,
      "server_error",
      "Something went wrong on our side. Try again in a moment.",
    );
  }
}

/**
 * POST /api/share. The content comes from the visitor's own saved session, not
 * from the request, so a link can only ever show a prompt PromptForge forged.
 */
export function createShare(request: Request): Promise<Response> {
  return guarded(async () => {
    const env = getServerEnv();
    if (!isSameOrigin(request, env)) return forbiddenOrigin();

    const body = await readJson(request, createShareRequestSchema);
    if (!body.ok) return body.response;

    const db = await getDb();
    const row = await authenticateSession(
      db,
      body.data.sessionId,
      request.headers.get(SESSION_TOKEN_HEADER),
    );
    if (!row)
      return apiError(
        404,
        "not_found",
        "That session was not found. Start a new one.",
      );

    const view = toSessionView(row);
    const version = view.versions.find((v) => v.number === body.data.version);
    if (!version || !view.pet) {
      return apiError(
        409,
        "invalid_transition",
        "There is no saved prompt to share. Forge it first.",
      );
    }

    const { ipHash } = resolveIp(request, env);
    const times = await recentShareTimes(db, ipHash);
    const wait = secondsUntilAllowed(
      times,
      SHARES_PER_HOUR,
      HOUR_MS,
      new Date(),
    );
    if (wait > 0) {
      return apiError(
        429,
        "rate_limited",
        `You've shared ${SHARES_PER_HOUR} prompts in the last hour. Try again in ${formatWait(wait)}.`,
        { retryAfterSeconds: wait, headers: { "Retry-After": String(wait) } },
      );
    }

    const slug = generateSlug();
    const deleteToken = generateDeleteToken();
    await db.insert(sharedPrompts).values({
      slug,
      title: sessionTitle(view.understoodGoal, view.originalInput),
      target: version.target,
      content: version.content,
      pet: view.pet,
      deleteTokenHash: hashDeleteToken(deleteToken),
      ipHash,
    });

    const payload: CreateShareResponse = { slug, deleteToken };
    return Response.json(payload, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  });
}

/** DELETE /api/share/:slug with the delete token in x-delete-token. */
export function deleteShare(request: Request, slug: string): Promise<Response> {
  return guarded(async () => {
    const env = getServerEnv();
    if (!isSameOrigin(request, env)) return forbiddenOrigin();

    const db = await getDb();
    const outcome = await deleteShareRow(
      db,
      slug,
      request.headers.get(DELETE_TOKEN_HEADER),
    );
    if (outcome === "not_found") {
      return apiError(
        404,
        "not_found",
        "That link doesn't exist, or was already removed.",
      );
    }
    if (outcome === "forbidden") {
      return apiError(
        403,
        "forbidden",
        "That delete code isn't right, so the link was kept.",
      );
    }
    return Response.json(
      { deleted: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}
