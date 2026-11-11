import { MAX_ROUNDS, type SessionStatus } from "@/lib/session/schemas";

/**
 * The session state machine. Every status change goes through `transition`,
 * and nothing else decides what is allowed.
 *
 *   collecting ─► clarifying ─► choosing_target ─► ready ─► generating ─► generated
 *        │             ▲  │            ▲  │          │          │  ▲          │
 *        │             │  └────────────┘  └──────────┘          │  └──────────┘
 *        └─────────────┼──► choosing_target (edit, change tool)  └─► ready / generated
 *                                                          (a generation that failed)
 */

export type SessionEvent =
  /** The first clarifier round returned questions. */
  | "start_with_questions"
  /** The first clarifier round found nothing to ask. */
  | "start_without_questions"
  /** Round 1 was answered and round 2 returned more questions. */
  | "next_round"
  /** The last round was answered, or there is nothing more to ask. */
  | "finish_clarifying"
  /** The visitor pressed "Skip questions". */
  | "skip"
  /** The visitor picked the AI tool. */
  | "choose_target"
  /** The visitor wants to change their answers. */
  | "edit_answers"
  /** The visitor wants to change the AI tool. */
  | "change_target"
  /** Generation, refining, rebuilding or re-forging started. */
  | "start_generating"
  /** The new version was saved. */
  | "generation_succeeded"
  /** The stream failed or was stopped before a version was saved. */
  | "generation_failed";

export interface TransitionContext {
  /** How many clarifier rounds have run. */
  clarifyRound: number;
  /** Whether any round asked at least one question. */
  hasQuestions: boolean;
  /** Whether at least one prompt version has been saved. */
  hasVersions?: boolean;
  /** Whether an earlier generation has been running too long to still be alive. */
  generationStale?: boolean;
}

export class InvalidTransitionError extends Error {
  readonly from: SessionStatus;
  readonly event: SessionEvent;

  constructor(from: SessionStatus, event: SessionEvent, reason?: string) {
    super(
      reason ??
        `Cannot ${event.replaceAll("_", " ")} while ${from.replaceAll("_", " ")}.`,
    );
    this.name = "InvalidTransitionError";
    this.from = from;
    this.event = event;
  }
}

export type TransitionResult =
  | { ok: true; status: SessionStatus }
  | { ok: false; error: InvalidTransitionError };

const TABLE: Record<
  SessionEvent,
  Partial<Record<SessionStatus, SessionStatus>>
> = {
  start_with_questions: { collecting: "clarifying" },
  start_without_questions: { collecting: "choosing_target" },
  next_round: { clarifying: "clarifying" },
  finish_clarifying: { clarifying: "choosing_target" },
  skip: { collecting: "choosing_target", clarifying: "choosing_target" },
  choose_target: { choosing_target: "ready" },
  edit_answers: { choosing_target: "clarifying", ready: "clarifying" },
  change_target: { ready: "choosing_target" },
  // A running generation can be started again only if it is stale (see below).
  start_generating: {
    ready: "generating",
    generated: "generating",
    generating: "generating",
  },
  generation_succeeded: { generating: "generated" },
  // Where a failed generation lands depends on whether a version exists.
  generation_failed: { generating: "ready" },
};

/** A generation older than this is assumed dead (the function was cut off). */
export const GENERATION_STALE_MS = 2 * 60 * 1000;

function refuse(
  from: SessionStatus,
  event: SessionEvent,
  reason?: string,
): TransitionResult {
  return { ok: false, error: new InvalidTransitionError(from, event, reason) };
}

export function transition(
  from: SessionStatus,
  event: SessionEvent,
  context: TransitionContext,
): TransitionResult {
  const to = TABLE[event][from];
  if (!to) return refuse(from, event);

  if (event === "next_round" && context.clarifyRound >= MAX_ROUNDS) {
    return refuse(
      from,
      event,
      `There can be at most ${MAX_ROUNDS} rounds of questions.`,
    );
  }
  if (event === "edit_answers" && !context.hasQuestions) {
    return refuse(from, event, "There are no answers to edit.");
  }
  if (
    event === "start_generating" &&
    from === "generating" &&
    !context.generationStale
  ) {
    return refuse(
      from,
      event,
      "A prompt is already being written. Wait for it to finish, or stop it.",
    );
  }
  if (event === "generation_failed") {
    return { ok: true, status: context.hasVersions ? "generated" : "ready" };
  }
  return { ok: true, status: to };
}

/** Statuses in which the visitor can still change their answers. */
export function canEditAnswers(status: SessionStatus): boolean {
  return status === "choosing_target" || status === "ready";
}
