import { getDb, type Database } from "@/db/client";
import type { SessionRow } from "@/db/schema";
import { getServerEnv, type ServerEnv } from "@/env";
import {
  apiError,
  forbiddenOrigin,
  isSameOrigin,
  readJson,
} from "@/lib/api/http";
import { runHardChecks } from "@/lib/forge/checks";
import {
  MAX_VERSIONS,
  refineRequestSchema,
  reforgeRequestSchema,
  scoreRequestSchema,
  type Pet,
  type StreamEvent,
  type Target,
  type Version,
} from "@/lib/forge/schemas";
import { guardRequest } from "@/lib/limits/guard";
import { judgePrompt } from "@/lib/prompts/judge";
import { buildPet, petInputFromSession } from "@/lib/prompts/pet";
import { streamPrompt } from "@/lib/prompts/prompt-builder";
import {
  authenticateSession,
  toSessionView,
  updateSessionRow,
} from "@/lib/session/repo";
import type { SessionResponse, SessionView } from "@/lib/session/schemas";
import { GENERATION_STALE_MS, transition } from "@/lib/session/state";
import { SESSION_TOKEN_HEADER } from "@/lib/session/token";

/**
 * Generation routes. Everything that can be refused (origin, token, input,
 * state, limits) is checked BEFORE the stream opens, so those failures are
 * ordinary JSON errors with the right status. Once the stream is open, events
 * are sent as one JSON object per line (NDJSON): the PET, the prompt text as it
 * is written, the saved version, and the score.
 */

type Plan =
  | { kind: "generate" }
  | { kind: "refine"; base: Version; instruction: string }
  | { kind: "rebuild"; base: Version; pet: Pet }
  | { kind: "reforge"; base: Version; target: Target };

const STREAM_FAILED =
  "The prompt stopped partway. What was written so far is still shown.";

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

/** A model sometimes wraps its answer in a code fence. Remove that wrapper. */
export function cleanPrompt(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  return (fenced ? fenced[1] : trimmed).trim();
}

function ndjson(
  run: (send: (event: StreamEvent) => void) => Promise<void>,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The visitor has gone away. Nothing more to send.
        }
      };
      try {
        await run(send);
      } catch (error) {
        console.error(
          JSON.stringify({
            event: "stream_error",
            name: error instanceof Error ? error.name : "unknown",
          }),
        );
        send({ type: "error", message: STREAM_FAILED, retryable: true });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}

function isStale(row: SessionRow): boolean {
  return Date.now() - row.updatedAt.getTime() >= GENERATION_STALE_MS;
}

/** Check the state, the limits and take the generating lock. Returns a Response on refusal. */
async function begin(
  request: Request,
  ctx: Ctx,
  row: SessionRow,
  view: SessionView,
): Promise<{ row: SessionRow; ipHash: string } | Response> {
  const moved = transition(view.status, "start_generating", {
    clarifyRound: view.clarifyRound,
    hasQuestions: view.rounds.some((r) => r.questions.length > 0),
    hasVersions: view.versions.length > 0,
    generationStale: view.status === "generating" && isStale(row),
  });
  if (!moved.ok) return conflict(moved.error.message);
  if (view.versions.length >= MAX_VERSIONS) {
    return conflict(
      `You've reached ${MAX_VERSIONS} versions. Start over to make more.`,
    );
  }

  const guard = await guardRequest(request, ctx, { startsSession: false });
  if (!guard.ok) return guard.response;

  const locked = await updateSessionRow(ctx.db, row, { status: moved.status });
  if (!locked)
    return conflict("This session just changed. Reload and try again.");
  return { row: locked, ipHash: guard.ipHash };
}

async function authenticated(request: Request, id: string, ctx: Ctx) {
  return authenticateSession(
    ctx.db,
    id,
    request.headers.get(SESSION_TOKEN_HEADER),
  );
}

function baseVersion(view: SessionView, number?: number): Version | null {
  if (view.versions.length === 0) return null;
  if (number === undefined) return view.versions[view.versions.length - 1];
  return view.versions.find((v) => v.number === number) ?? null;
}

/** The streaming part, shared by generate, refine, rebuild and re-forge. */
function streamGeneration(
  request: Request,
  ctx: Ctx,
  locked: SessionRow,
  ipHash: string,
  plan: Plan,
): Response {
  return ndjson(async (send) => {
    let current = locked;
    const view = toSessionView(locked);

    /** Put the session back where it was and tell the browser. */
    const fail = async (message: string, retryable = true) => {
      const back = transition("generating", "generation_failed", {
        clarifyRound: view.clarifyRound,
        hasQuestions: true,
        hasVersions: view.versions.length > 0,
      });
      if (back.ok)
        await updateSessionRow(ctx.db, current, { status: back.status });
      send({ type: "error", message, retryable });
    };

    const target: Target =
      plan.kind === "generate"
        ? (view.target ?? "generic")
        : plan.kind === "reforge"
          ? plan.target
          : plan.base.target;

    // 1. The PET: built from the answers, taken from an edit, or reused.
    let pet: Pet;
    if (plan.kind === "generate") {
      send({ type: "stage", stage: "pet" });
      const built = await buildPet(petInputFromSession(view, target), {
        ipHash,
        signal: request.signal,
      });
      if (!built.ok) {
        await fail(
          "PromptForge couldn't build the breakdown just now. Try again in a moment.",
        );
        return;
      }
      pet = built.pet;
    } else if (plan.kind === "rebuild") {
      pet = plan.pet;
    } else if (view.pet) {
      pet = view.pet;
    } else {
      await fail(
        "There is no breakdown to rebuild from. Forge the prompt first.",
        false,
      );
      return;
    }
    send({ type: "pet", pet });

    // 2. The prompt, streamed.
    send({ type: "stage", stage: "prompt" });
    const stream = streamPrompt({
      pet,
      target,
      refine:
        plan.kind === "refine"
          ? { currentPrompt: plan.base.content, instruction: plan.instruction }
          : undefined,
      ipHash,
      signal: request.signal,
    });
    let text = "";
    try {
      for await (const chunk of stream.textStream) {
        text += chunk;
        send({ type: "text", delta: chunk });
      }
    } catch {
      await fail(STREAM_FAILED);
      return;
    }
    const content = cleanPrompt(text);
    if (content.length === 0) {
      await fail("The AI sent back an empty prompt. Try again.");
      return;
    }

    // 3. Save the version.
    const version: Version = {
      number: view.versions.length + 1,
      target,
      content,
      source:
        plan.kind === "generate"
          ? "generated"
          : plan.kind === "refine"
            ? "refined"
            : plan.kind === "rebuild"
              ? "edited"
              : "reforged",
      ...(plan.kind === "refine" ? { instruction: plan.instruction } : {}),
      createdAt: new Date().toISOString(),
      checks: runHardChecks(content, target),
      score: null,
    };
    const saved = await updateSessionRow(ctx.db, current, {
      status: "generated",
      pet,
      target,
      versions: [...view.versions, version],
    });
    if (!saved) {
      send({
        type: "error",
        message: "This session just changed. Reload and try again.",
        retryable: false,
      });
      return;
    }
    current = saved;
    send({ type: "version", version });

    // 4. The score. A failed score never loses the prompt.
    await scoreVersion(request, ctx, current, version, ipHash, send);
    send({ type: "done" });
  });
}

/** Run the judge for one saved version and store its score. */
async function scoreVersion(
  request: Request,
  ctx: Ctx,
  row: SessionRow,
  version: Version,
  ipHash: string,
  send: (event: StreamEvent) => void,
): Promise<void> {
  send({ type: "stage", stage: "score" });
  const view = toSessionView(row);
  const judged = await judgePrompt({
    idea: view.originalInput,
    rounds: view.rounds,
    target: version.target,
    prompt: version.content,
    ipHash,
    signal: request.signal,
  });
  if (!judged.ok) {
    send({
      type: "score_error",
      version: version.number,
      message: "The score isn't available right now. The prompt is saved.",
    });
    return;
  }
  const versions = view.versions.map((v) =>
    v.number === version.number ? { ...v, score: judged.score } : v,
  );
  const stored = await updateSessionRow(ctx.db, row, { versions });
  if (!stored) {
    send({
      type: "score_error",
      version: version.number,
      message: "This session just changed. Reload to see the score.",
    });
    return;
  }
  send({ type: "score", version: version.number, score: judged.score });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/generate
// ---------------------------------------------------------------------------

async function generateHandler(
  request: Request,
  id: string,
): Promise<Response> {
  const ctx = await context();
  if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();
  const row = await authenticated(request, id, ctx);
  if (!row) return notFound();

  const view = toSessionView(row);
  if (view.versions.length > 0) {
    return conflict(
      "A prompt already exists. Refine it or re-forge it for another tool.",
    );
  }
  const started = await begin(request, ctx, row, view);
  if (started instanceof Response) return started;
  return streamGeneration(request, ctx, started.row, started.ipHash, {
    kind: "generate",
  });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/refine
// ---------------------------------------------------------------------------

async function refineHandler(request: Request, id: string): Promise<Response> {
  const ctx = await context();
  if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();
  const row = await authenticated(request, id, ctx);
  if (!row) return notFound();

  const body = await readJson(request, refineRequestSchema);
  if (!body.ok) return body.response;

  const view = toSessionView(row);
  const base = baseVersion(view, body.data.baseVersion);
  if (!base) return conflict("Forge a prompt first, then refine it.");

  const started = await begin(request, ctx, row, view);
  if (started instanceof Response) return started;

  const plan: Plan = body.data.pet
    ? { kind: "rebuild", base, pet: body.data.pet }
    : { kind: "refine", base, instruction: body.data.instruction ?? "" };
  return streamGeneration(request, ctx, started.row, started.ipHash, plan);
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/reforge
// ---------------------------------------------------------------------------

async function reforgeHandler(request: Request, id: string): Promise<Response> {
  const ctx = await context();
  if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();
  const row = await authenticated(request, id, ctx);
  if (!row) return notFound();

  const body = await readJson(request, reforgeRequestSchema);
  if (!body.ok) return body.response;

  const view = toSessionView(row);
  const base = baseVersion(view, body.data.baseVersion);
  if (!base)
    return conflict("Forge a prompt first, then re-forge it for another tool.");

  const started = await begin(request, ctx, row, view);
  if (started instanceof Response) return started;
  return streamGeneration(request, ctx, started.row, started.ipHash, {
    kind: "reforge",
    base,
    target: body.data.target,
  });
}

// ---------------------------------------------------------------------------
// POST /api/sessions/:id/score
// ---------------------------------------------------------------------------

/** Score a saved version again, for when the first scoring failed. */
async function rescoreHandler(request: Request, id: string): Promise<Response> {
  const ctx = await context();
  if (!isSameOrigin(request, ctx.env)) return forbiddenOrigin();
  const row = await authenticated(request, id, ctx);
  if (!row) return notFound();

  const body = await readJson(request, scoreRequestSchema);
  if (!body.ok) return body.response;

  const view = toSessionView(row);
  const version = view.versions.find((v) => v.number === body.data.version);
  if (!version || view.status !== "generated") {
    return conflict("There is no saved prompt to score.");
  }

  const guard = await guardRequest(request, ctx, { startsSession: false });
  if (!guard.ok) return guard.response;

  const judged = await judgePrompt({
    idea: view.originalInput,
    rounds: view.rounds,
    target: version.target,
    prompt: version.content,
    ipHash: guard.ipHash,
    signal: request.signal,
  });
  if (!judged.ok) {
    return apiError(
      503,
      "ai_unavailable",
      "The score isn't available right now. Try again in a moment.",
      {
        retryable: true,
      },
    );
  }
  const versions = view.versions.map((v) =>
    v.number === version.number ? { ...v, score: judged.score } : v,
  );
  const stored = await updateSessionRow(ctx.db, row, { versions });
  if (!stored)
    return conflict("This session just changed. Reload and try again.");

  const response: SessionResponse = { session: toSessionView(stored) };
  return Response.json(response, { headers: { "Cache-Control": "no-store" } });
}

/** Turn anything unexpected, before a stream opens, into a plain JSON 500. */
function guarded(
  handler: (request: Request, id: string) => Promise<Response>,
): (request: Request, id: string) => Promise<Response> {
  return async (request, id) => {
    try {
      return await handler(request, id);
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
  };
}

export const generate = guarded(generateHandler);
export const refine = guarded(refineHandler);
export const reforge = guarded(reforgeHandler);
export const rescore = guarded(rescoreHandler);
