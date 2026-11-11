import { MAX_ROUNDS, type SessionStatus } from "@/lib/session/schemas";

/**
 * The session state machine. Every status change goes through `transition`,
 * and nothing else decides what is allowed.
 *
 *   collecting ─► clarifying ─► choosing_target ─► ready
 *        │             ▲  │            ▲  │          │
 *        │             │  └────────────┘  └──────────┘
 *        └─────────────┼──► choosing_target       (edit answers, change tool)
 *
 * `generating` and `generated` are reserved for Phase 3 and have no
 * transitions yet.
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
  | "change_target";

export interface TransitionContext {
  /** How many clarifier rounds have run. */
  clarifyRound: number;
  /** Whether any round asked at least one question. */
  hasQuestions: boolean;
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
};

export function transition(
  from: SessionStatus,
  event: SessionEvent,
  context: TransitionContext,
): TransitionResult {
  const to = TABLE[event][from];
  if (!to) return { ok: false, error: new InvalidTransitionError(from, event) };

  if (event === "next_round" && context.clarifyRound >= MAX_ROUNDS) {
    return {
      ok: false,
      error: new InvalidTransitionError(
        from,
        event,
        `There can be at most ${MAX_ROUNDS} rounds of questions.`,
      ),
    };
  }
  if (event === "edit_answers" && !context.hasQuestions) {
    return {
      ok: false,
      error: new InvalidTransitionError(
        from,
        event,
        "There are no answers to edit.",
      ),
    };
  }
  return { ok: true, status: to };
}

/** Statuses in which the visitor can still change their answers. */
export function canEditAnswers(status: SessionStatus): boolean {
  return status === "choosing_target" || status === "ready";
}
