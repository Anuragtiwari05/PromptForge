import type { Database } from "@/db/client";
import { getDb } from "@/db/client";
import { getServerEnv, type ServerEnv } from "@/env";
import {
  apiError,
  forbiddenOrigin,
  isSameOrigin,
  readJson,
} from "@/lib/api/http";
import { guardRequest } from "@/lib/limits/guard";
import { runClarifier, type ClarifierResult } from "@/lib/prompts/clarifier";
import { lastQuestionRound, normalizeAnswers } from "@/lib/session/answers";
import { buildAssumptions } from "@/lib/session/assumptions";
import {
  authenticateSession,
  createSessionRow,
  toSessionView,
  updateSessionRow,
} from "@/lib/session/repo";
import {
  answersRequestSchema,
  createSessionRequestSchema,
  MAX_ROUNDS,
  targetRequestSchema,
  type RoundRecord,
  type SessionResponse,
} from "@/lib/session/schemas";
import { transition, type SessionEvent } from "@/lib/session/state";
import {
  generateSessionToken,
  hashToken,
  SESSION_TOKEN_HEADER,
} from "@/lib/session/token";
import { verifyRequestTurnstile } from "@/lib/turnstile";
import type { SessionRow } from "@/db/schema";

/**
 * The session API, one function per route. Every handler checks the origin,
 * validates its input with zod, enforces the limits and verifies the session
 * token, in that order. A wrong or missing token is always a 404.
 */

const AI_DOWN_MESSAGE =
  "PromptForge couldn't reach its AI just now. Your idea is still here. Try again in a moment.";

interface Ctx {
  env: ServerEnv;
  db: Database;
}

async function context(): Promise<Ctx> {
  return { env: getServerEnv(), db: await getDb() };
}

function notFound(): Response {
  return apiError(
    404,
    "not_found",
    "That session was not found. Start a new one.",
  );
}

function conflict(message: string): Response {
  return apiError(409, "invalid_transition", message);
}

function jsonSession(row: SessionRow, status = 200, token?: string): Response {
  const body: SessionResponse = { session: toSessionView(row), token };
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** Run a handler and turn any unexpected failure into a plain 500. */
async function safely(run: () => Promise<Response>): Promise<Response> {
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

async function authenticated(
  request: Request,
  id: string,
  ctx: Ctx,
): Promise<SessionRow | null> {
  return authenticateSession(
    ctx.db,
    id,
    request.headers.get(SESSION_TOKEN_HEADER),
  );
}

function aiUnavailable(): Response {
  return apiError(503, "ai_unavailable", AI_DOWN_MESSAGE, { retryable: true });
}

/** The fields to store from a clarifier round. */
function roundPatch(result: ClarifierResult) {
  return {
    detectedLanguage: result.detectedLanguage,
    understoodGoal: result.understoodGoal,
    taskType: result.taskType,
  };
}

function roundRecord(result: ClarifierResult, round: number): RoundRecord {
  return {
    round,
    questions: result.questions,
    missingInfo: result.missingInfo,
    assumptions: result.assumptions,
    targetQuestionText: result.targetQuestionText,
    youDecideLabel: result.youDecideLabel,
  };
}

function currentRounds(row: SessionRow): RoundRecord[] {
  return toSessionView(row).rounds;
}

function hasQuestions(rounds: RoundRecord[]): boolean {
  return rounds.some((round) => round.questions.length > 0);
}

// ---------------------------------------------------------------------------
// POST /api/sessions
// ---------------------------------------------------------------------------

export function createSession(request: Request): Promise<Response> {
  return safely(async () => {
    const ctx = await context();
    if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();

    const body = await readJson(request, createSessionRequestSchema);
    if (!body.ok) return body.response;
    const { input, context: extraContext, turnstileToken } = body.data;

    // A new session counts toward the daily limit; every AI call counts toward
    // the per-minute limit.
    const guard = await guardRequest(request, ctx, { startsSession: true });
    if (!guard.ok) return guard.response;

    const human = await verifyRequestTurnstile(
      ctx.env,
      turnstileToken,
      guard.ip,
    );
    if (!human.success) {
      return apiError(
        403,
        "turnstile_failed",
        "We couldn't confirm you're human. Reload the page and try again.",
      );
    }

    // The session is stored only once the first AI call has worked, so a
    // provider outage never uses up a visitor's daily sessions.
    const outcome = await runClarifier({
      input,
      context: extraContext,
      round: 1,
      ipHash: guard.ipHash,
      signal: request.signal,
      enforceScript: !ctx.env.LLM_MOCK,
    });
    if (!outcome.ok) return aiUnavailable();
    const { result } = outcome;

    const event: SessionEvent =
      result.questions.length > 0
        ? "start_with_questions"
        : "start_without_questions";
    const moved = transition("collecting", event, {
      clarifyRound: 0,
      hasQuestions: result.questions.length > 0,
    });
    if (!moved.ok) return conflict(moved.error.message);

    const rounds = [roundRecord(result, 1)];
    const token = generateSessionToken();
    const row = await createSessionRow(ctx.db, {
      tokenHash: hashToken(token),
      ipHash: guard.ipHash,
      status: moved.status,
      originalInput: input,
      contextText:
        extraContext && extraContext.trim().length > 0 ? extraContext : null,
      ...roundPatch(result),
      clarifyRound: 1,
      messages: rounds,
      assumptions: buildAssumptions({ rounds, skipped: false }),
    });
    return jsonSession(row, 201, token);
  });
}

// ---------------------------------------------------------------------------
// GET /api/sessions/:id
// ---------------------------------------------------------------------------

export function getSession(request: Request, id: string): Promise<Response> {
  return safely(async () => {
    const ctx = await context();
    const row = await authenticated(request, id, ctx);
    return row ? jsonSession(row) : notFound();
  });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/answers
// ---------------------------------------------------------------------------

export function submitAnswers(request: Request, id: string): Promise<Response> {
  return safely(async () => {
    const ctx = await context();
    if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();

    const row = await authenticated(request, id, ctx);
    if (!row) return notFound();

    const body = await readJson(request, answersRequestSchema);
    if (!body.ok) return body.response;

    const rounds = currentRounds(row);
    const view = toSessionView(row);
    if (view.status !== "clarifying") {
      return conflict("This session is not waiting for answers.");
    }
    const round = lastQuestionRound(rounds);
    if (!round) return conflict("There are no questions to answer.");

    const normalized = normalizeAnswers(round, body.data.answers);
    if (!normalized.ok)
      return apiError(400, "invalid_request", normalized.message);

    const editing = round.answers !== undefined;
    const answered = rounds.map((r) =>
      r.round === round.round ? { ...r, answers: normalized.answers } : r,
    );

    // Editing earlier answers, or answering the last allowed round: no more AI.
    if (editing || view.clarifyRound >= MAX_ROUNDS) {
      const moved = transition("clarifying", "finish_clarifying", {
        clarifyRound: view.clarifyRound,
        hasQuestions: true,
      });
      if (!moved.ok) return conflict(moved.error.message);
      const updated = await updateSessionRow(ctx.db, row, {
        status: moved.status,
        messages: answered,
        assumptions: buildAssumptions({ rounds: answered, skipped: false }),
      });
      return updated
        ? jsonSession(updated)
        : conflict("This session just changed. Reload and try again.");
    }

    // First answers to a round: ask the clarifier whether anything is still missing.
    const guard = await guardRequest(request, ctx, { startsSession: false });
    if (!guard.ok) return guard.response;

    const nextRound = view.clarifyRound + 1;
    const outcome = await runClarifier({
      input: row.originalInput,
      context: row.contextText,
      previousRounds: answered,
      round: nextRound,
      ipHash: guard.ipHash,
      signal: request.signal,
      enforceScript: !ctx.env.LLM_MOCK,
    });
    if (!outcome.ok) return aiUnavailable();
    const { result } = outcome;

    const more = result.questions.length > 0;
    const moved = transition(
      "clarifying",
      more ? "next_round" : "finish_clarifying",
      {
        clarifyRound: view.clarifyRound,
        hasQuestions: true,
      },
    );
    if (!moved.ok) return conflict(moved.error.message);

    const nextRounds = [...answered, roundRecord(result, nextRound)];
    const updated = await updateSessionRow(ctx.db, row, {
      status: moved.status,
      clarifyRound: nextRound,
      messages: nextRounds,
      ...roundPatch(result),
      assumptions: buildAssumptions({ rounds: nextRounds, skipped: false }),
    });
    return updated
      ? jsonSession(updated)
      : conflict("This session just changed. Reload and try again.");
  });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/skip
// ---------------------------------------------------------------------------

export function skipQuestions(request: Request, id: string): Promise<Response> {
  return safely(async () => {
    const ctx = await context();
    if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();

    const row = await authenticated(request, id, ctx);
    if (!row) return notFound();

    const view = toSessionView(row);
    const moved = transition(view.status, "skip", {
      clarifyRound: view.clarifyRound,
      hasQuestions: hasQuestions(view.rounds),
    });
    if (!moved.ok) return conflict(moved.error.message);

    const updated = await updateSessionRow(ctx.db, row, {
      status: moved.status,
      assumptions: buildAssumptions({ rounds: view.rounds, skipped: true }),
    });
    return updated
      ? jsonSession(updated)
      : conflict("This session just changed. Reload and try again.");
  });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/target
// ---------------------------------------------------------------------------

export function chooseTarget(request: Request, id: string): Promise<Response> {
  return safely(async () => {
    const ctx = await context();
    if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();

    const row = await authenticated(request, id, ctx);
    if (!row) return notFound();

    const body = await readJson(request, targetRequestSchema);
    if (!body.ok) return body.response;

    const view = toSessionView(row);
    const ctxState = {
      clarifyRound: view.clarifyRound,
      hasQuestions: hasQuestions(view.rounds),
    };

    // Changing the tool from the ready screen goes back a step and forward again.
    let status = view.status;
    if (status === "ready") {
      const back = transition(status, "change_target", ctxState);
      if (!back.ok) return conflict(back.error.message);
      status = back.status;
    }
    const moved = transition(status, "choose_target", ctxState);
    if (!moved.ok) return conflict(moved.error.message);

    const updated = await updateSessionRow(ctx.db, row, {
      status: moved.status,
      target: body.data.target,
    });
    return updated
      ? jsonSession(updated)
      : conflict("This session just changed. Reload and try again.");
  });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/edit
// ---------------------------------------------------------------------------

/** Go back to the last round of questions with the answers prefilled. */
export function editAnswers(request: Request, id: string): Promise<Response> {
  return safely(async () => {
    const ctx = await context();
    if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();

    const row = await authenticated(request, id, ctx);
    if (!row) return notFound();

    const view = toSessionView(row);
    const moved = transition(view.status, "edit_answers", {
      clarifyRound: view.clarifyRound,
      hasQuestions: hasQuestions(view.rounds),
    });
    if (!moved.ok) return conflict(moved.error.message);

    const updated = await updateSessionRow(ctx.db, row, {
      status: moved.status,
    });
    return updated
      ? jsonSession(updated)
      : conflict("This session just changed. Reload and try again.");
  });
}
